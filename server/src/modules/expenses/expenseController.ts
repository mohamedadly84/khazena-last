import { Request, Response } from 'express';
import { db } from '../../database/db';
import { AuthenticatedRequest } from '../../middleware/authMiddleware';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';
import { ClosingProtectionService } from '../../services/closingProtectionService';
import {
  assertCustodyStillCovered,
  assertEmployeeExists,
  computeCustodyTotals,
  effectiveVatRate,
  getCustodyEmployeeId,
} from '../../utils/custody';

type ExpenseType = 'general' | 'job' | 'custody';

function parsePositiveId(raw: any): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function resolveExpenseType(body: any, fallback?: any): ExpenseType {
  const requested = body?.expense_type ?? body?.expenseType;
  if (requested === 'general' || requested === 'job' || requested === 'custody') return requested;
  if (requested !== undefined && requested !== null && requested !== '') {
    throw new Error('نوع المصروف غير صالح. اختر: مصروف عام، مصروف بيان أعمال، أو صرف عهدة لموظف.');
  }

  const employeeId = parsePositiveId(body?.employee_id ?? body?.employeeId ?? fallback?.employee_id);
  if (employeeId) return 'custody';
  const jobFileId = parsePositiveId(body?.job_file_id ?? body?.jobFileId ?? fallback?.job_file_id);
  if (jobFileId) return 'job';
  return 'general';
}

function normalizeExpenseLinks(args: {
  expenseType: ExpenseType;
  employeeId?: number;
  jobFileId?: number;
  categoryId?: number;
}): { expenseType: ExpenseType; employeeId?: number; jobFileId?: number; categoryId?: number; isAdvance: boolean } {
  const { expenseType } = args;
  if (expenseType === 'custody') {
    if (!args.employeeId) throw new Error('اختر الموظف المستلم للعهدة.');
    // العهدة لا ترتبط ببيان أعمال ولا تحتاج فئة تشغيلية: رابط الموظف وحده هو المصدر
    return { expenseType, employeeId: args.employeeId, jobFileId: undefined, categoryId: undefined, isAdvance: true };
  }
  if (expenseType === 'job') {
    if (!args.jobFileId) throw new Error('اختر بيان الأعمال لهذا المصروف.');
    if (!args.categoryId) throw new Error('اختر فئة المصروف.');
    return { expenseType, employeeId: undefined, jobFileId: args.jobFileId, categoryId: args.categoryId, isAdvance: false };
  }
  if (!args.categoryId) throw new Error('اختر فئة المصروف.');
  return { expenseType, employeeId: undefined, jobFileId: undefined, categoryId: args.categoryId, isAdvance: false };
}

export class ExpenseController {
  public static async getAll(req: Request, res: Response) {
    const list = Array.from(db.expenses.values());
    return successResponse(res, list);
  }

  public static async getById(req: Request, res: Response) {
    const id = parseInt(req.params.id, 10);
    const item = db.expenses.get(id);
    if (!item) return errorResponse(res, 'NOT_FOUND', 404, 'سند الصرف غير موجود');
    return successResponse(res, item);
  }

  public static async create(req: AuthenticatedRequest, res: Response) {
    try {
      db.beginTransaction();

      const {
        operation_number,
        date,
        amount,
        vat_rate,
        category_id,
        job_file_id,
        employee_id,
        is_advance,
        statement,
      } = req.body;

      if (!date || amount === undefined) {
        db.rollbackTransaction();
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'برجاء تقديم المبلغ والتاريخ');
      }

      ClosingProtectionService.assertNotClosed(date);

      const numAmount = parseFloat(amount);
      if (isNaN(numAmount) || !isFinite(numAmount) || numAmount <= 0) {
        db.rollbackTransaction();
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'قيمة المبلغ يجب أن تكون رقماً موجباً أكبر من الصفر');
      }

      // صرف عهدة = موظف مختار. بدون ضريبة قيمة مضافة على حركات العهدة.
      const expenseType = resolveExpenseType(req.body);
      const links = normalizeExpenseLinks({
        expenseType,
        employeeId: parsePositiveId(employee_id),
        jobFileId: parsePositiveId(job_file_id),
        categoryId: parsePositiveId(category_id),
      });
      const custodyEmployeeId = links.employeeId ?? null;
      if (custodyEmployeeId) assertEmployeeExists(custodyEmployeeId, db.employees);
      const numVatRate = effectiveVatRate(custodyEmployeeId, vat_rate, 0.14);
      const vatAmount = numAmount * numVatRate;
      const netAmount = numAmount + vatAmount;

      const record = db.createExpense({
        operation_number,
        expense_type: links.expenseType,
        date,
        amount: numAmount,
        vat_rate: numVatRate,
        vat_amount: parseFloat(vatAmount.toFixed(2)),
        net_amount: parseFloat(netAmount.toFixed(2)),
        category_id: links.categoryId,
        user_id: req.user?.id,
        job_file_id: links.jobFileId,
        employee_id: links.employeeId,
        // القاعدة المعتمدة: نوع custody وحده يعني عهدة، ويُحفظ متسقاً مع الحقول القديمة.
        is_advance: links.isAdvance,
        statement,
      });

      db.commitTransaction();
      return successResponse(res, record, 'تم تسجيل سند الصرف بنجاح', 201);
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'CREATE_EXPENSE_FAILED', 400, errorMessage(error));
    }
  }

  public static async update(req: Request, res: Response) {
    try {
      db.beginTransaction();

      const id = parseInt(req.params.id, 10);
      const existing = db.expenses.get(id);
      if (!existing) {
        db.rollbackTransaction();
        return errorResponse(res, 'NOT_FOUND', 404, 'سند الصرف غير موجود');
      }

      ClosingProtectionService.assertNotClosed(existing.date);

      const {
        date,
        amount,
        vat_rate,
        category_id,
        job_file_id,
        employee_id,
        is_advance,
        statement,
        operation_number,
      } = req.body;

      if (date) ClosingProtectionService.assertNotClosed(date);

      const updatedDate = date || existing.date;
      let updatedAmount = existing.amount;
      if (amount !== undefined) {
        const numAmount = parseFloat(amount);
        if (isNaN(numAmount) || !isFinite(numAmount) || numAmount <= 0) {
          db.rollbackTransaction();
          return errorResponse(res, 'VALIDATION_ERROR', 400, 'قيمة المبلغ يجب أن تكون رقماً موجباً أكبر من الصفر');
        }
        updatedAmount = numAmount;
      }

      // النوع والروابط تُحلّ معاً: غياب الحقل يعني الاحتفاظ بالقيمة، وnull وحده يعني إلغاء الرابط
      const expenseType = resolveExpenseType(req.body, existing);
      const links = normalizeExpenseLinks({
        expenseType,
        employeeId: employee_id !== undefined ? parsePositiveId(employee_id) : parsePositiveId(existing.employee_id),
        jobFileId: job_file_id !== undefined ? parsePositiveId(job_file_id) : parsePositiveId(existing.job_file_id),
        categoryId: category_id !== undefined ? parsePositiveId(category_id) : parsePositiveId(existing.category_id),
      });
      const updatedEmployeeId = links.employeeId ?? null;
      const updatedVatRate = effectiveVatRate(
        updatedEmployeeId,
        vat_rate !== undefined ? vat_rate : existing.vat_rate,
        existing.vat_rate
      );
      const vatAmount = updatedAmount * updatedVatRate;
      const netAmount = updatedAmount + vatAmount;

      if (updatedEmployeeId) assertEmployeeExists(updatedEmployeeId, db.employees);

      const updatedRecord = {
        ...existing,
        expense_type: links.expenseType,
        operation_number: operation_number !== undefined ? operation_number : existing.operation_number,
        date: updatedDate,
        amount: updatedAmount,
        vat_rate: updatedVatRate,
        vat_amount: parseFloat(vatAmount.toFixed(2)),
        net_amount: parseFloat(netAmount.toFixed(2)),
        category_id: links.categoryId,
        job_file_id: links.jobFileId,
        employee_id: links.employeeId,
        is_advance: links.isAdvance,
        statement: statement !== undefined ? statement : existing.statement,
      };

      // حماية العهدة: التعديل لا يجعل التسويات أكبر من السلف المتبقي
      const prevEmployeeId = getCustodyEmployeeId(existing);
      const expensesAfter = Array.from(db.expenses.values()).map((e) => (e.id === id ? updatedRecord : e));
      const incomesAll = Array.from(db.incomes.values());
      if (prevEmployeeId) {
        assertCustodyStillCovered({ employeeId: prevEmployeeId, expensesAfter, incomes: incomesAll });
      }
      if (updatedEmployeeId && updatedEmployeeId !== prevEmployeeId) {
        assertCustodyStillCovered({ employeeId: updatedEmployeeId, expensesAfter, incomes: incomesAll });
      }

      db.expenses.set(id, updatedRecord);
      db.commitTransaction();
      return successResponse(res, updatedRecord, 'تم تعديل سند الصرف بنجاح');
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'UPDATE_EXPENSE_FAILED', 400, errorMessage(error));
    }
  }

  public static async delete(req: Request, res: Response) {
    try {
      db.beginTransaction();

      const id = parseInt(req.params.id, 10);
      const existing = db.expenses.get(id);
      if (!existing) {
        db.rollbackTransaction();
        return errorResponse(res, 'NOT_FOUND', 404, 'سند الصرف غير موجود');
      }

      ClosingProtectionService.assertNotClosed(existing.date);

      // حماية العهدة: حذف صرف لا يجعل التسويات أكبر من السلف المتبقي
      const custodyEmployeeId = getCustodyEmployeeId(existing);
      if (custodyEmployeeId) {
        const expensesAfter = Array.from(db.expenses.values()).filter((e) => e.id !== id);
        assertCustodyStillCovered({
          employeeId: custodyEmployeeId,
          expensesAfter,
          incomes: Array.from(db.incomes.values()),
        });
        const totals = computeCustodyTotals(expensesAfter, Array.from(db.incomes.values()), custodyEmployeeId);
        void totals;
      }

      db.expenses.delete(id);
      db.commitTransaction();
      return successResponse(res, { id }, 'تم حذف سند الصرف بنجاح');
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'DELETE_EXPENSE_FAILED', 400, errorMessage(error));
    }
  }
}
