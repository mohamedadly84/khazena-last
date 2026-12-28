import { Request, Response } from 'express';
import { db } from '../../database/db';
import { AuthenticatedRequest } from '../../middleware/authMiddleware';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';
import { ClosingProtectionService } from '../../services/closingProtectionService';
import {
  assertEmployeeExists,
  assertSettlementWithinBalance,
  effectiveVatRate,
  isAllowNegativeRequested,
  resolveCustody,
} from '../../utils/custody';

export class IncomeController {
  public static async getAll(req: Request, res: Response) {
    const list = Array.from(db.incomes.values());
    return successResponse(res, list);
  }

  public static async getById(req: Request, res: Response) {
    const id = parseInt(req.params.id, 10);
    const item = db.incomes.get(id);
    if (!item) return errorResponse(res, 'NOT_FOUND', 404, 'سند القبض غير موجود');
    return successResponse(res, item);
  }

  public static async create(req: AuthenticatedRequest, res: Response) {
    try {
      db.beginTransaction();

      const { operation_number, date, amount, vat_rate, category_id, job_file_id, employee_id, statement } = req.body;
      if (!date || amount === undefined) {
        db.rollbackTransaction();
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'برجاء تزويد المبلغ والتاريخ');
      }

      ClosingProtectionService.assertNotClosed(date);

      const numAmount = parseFloat(amount);
      if (isNaN(numAmount) || !isFinite(numAmount) || numAmount <= 0) {
        db.rollbackTransaction();
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'قيمة المبلغ يجب أن تكون رقماً موجباً أكبر من الصفر');
      }

      // --- قواعد العهدة: تصفية مرتبطة بموظف ---
      const custodyEmployeeId = resolveCustody(employee_id);
      if (custodyEmployeeId) {
        assertEmployeeExists(custodyEmployeeId, db.employees);
        assertSettlementWithinBalance({
          employeeId: custodyEmployeeId,
          settlementAmount: numAmount,
          expenses: Array.from(db.expenses.values()),
          incomes: Array.from(db.incomes.values()),
          allowNegative: isAllowNegativeRequested(req.body),
        });
      }

      // حركات العهدة بلا ضريبة قيمة مضافة حتى لا يتشوه رصيد العهدة
      const numVatRate = effectiveVatRate(custodyEmployeeId, vat_rate, 0.14);
      const vatAmount = numAmount * numVatRate;
      const netAmount = numAmount + vatAmount;

      const record = db.createIncome({
        operation_number,
        date,
        amount: numAmount,
        vat_rate: numVatRate,
        vat_amount: parseFloat(vatAmount.toFixed(2)),
        net_amount: parseFloat(netAmount.toFixed(2)),
        category_id: category_id ? parseInt(category_id, 10) : undefined,
        user_id: req.user?.id,
        job_file_id: job_file_id ? parseInt(job_file_id, 10) : undefined,
        employee_id: custodyEmployeeId ?? undefined,
        statement,
      });

      db.commitTransaction();
      return successResponse(res, record, 'تم تسجيل المقبوضات بنجاح', 201);
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'CREATE_INCOME_FAILED', 400, errorMessage(error));
    }
  }

  public static async update(req: Request, res: Response) {
    try {
      db.beginTransaction();

      const id = parseInt(req.params.id, 10);
      const existing = db.incomes.get(id);
      if (!existing) {
        db.rollbackTransaction();
        return errorResponse(res, 'NOT_FOUND', 404, 'سند القبض غير موجود');
      }

      ClosingProtectionService.assertNotClosed(existing.date);

      const { date, amount, vat_rate, category_id, job_file_id, employee_id, statement, operation_number } = req.body;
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

      // العهدة الجديدة في التعديل: القادم صراحة له الأسبقية، وإلا يُحتفظ بالسابق
      const updatedEmployeeId =
        employee_id !== undefined ? resolveCustody(employee_id) : resolveCustody(existing.employee_id);
      if (updatedEmployeeId) {
        assertEmployeeExists(updatedEmployeeId, db.employees);
        assertSettlementWithinBalance({
          employeeId: updatedEmployeeId,
          settlementAmount: updatedAmount,
          expenses: Array.from(db.expenses.values()),
          incomes: Array.from(db.incomes.values()),
          excludeIncomeId: id,
          allowNegative: isAllowNegativeRequested(req.body),
        });
      }

      const updatedVatRate = effectiveVatRate(
        updatedEmployeeId,
        vat_rate !== undefined ? vat_rate : existing.vat_rate,
        existing.vat_rate
      );
      const vatAmount = updatedAmount * updatedVatRate;
      const netAmount = updatedAmount + vatAmount;

      const updatedRecord = {
        ...existing,
        operation_number: operation_number !== undefined ? operation_number : existing.operation_number,
        date: updatedDate,
        amount: updatedAmount,
        vat_rate: updatedVatRate,
        vat_amount: parseFloat(vatAmount.toFixed(2)),
        net_amount: parseFloat(netAmount.toFixed(2)),
        category_id: category_id !== undefined ? parseInt(category_id, 10) : existing.category_id,
        job_file_id: job_file_id !== undefined ? parseInt(job_file_id, 10) : existing.job_file_id,
        employee_id: updatedEmployeeId ?? undefined,
        statement: statement !== undefined ? statement : existing.statement,
      };

      db.incomes.set(id, updatedRecord);
      db.commitTransaction();
      return successResponse(res, updatedRecord, 'تم تعديل سند القبض بنجاح');
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'UPDATE_INCOME_FAILED', 400, errorMessage(error));
    }
  }

  public static async delete(req: Request, res: Response) {
    try {
      db.beginTransaction();

      const id = parseInt(req.params.id, 10);
      const existing = db.incomes.get(id);
      if (!existing) {
        db.rollbackTransaction();
        return errorResponse(res, 'NOT_FOUND', 404, 'سند القبض غير موجود');
      }

      ClosingProtectionService.assertNotClosed(existing.date);

      db.incomes.delete(id);
      db.commitTransaction();
      return successResponse(res, { id }, 'تم حذف سند القبض بنجاح');
    } catch (error: unknown) {
      if ((db as any).inTransaction) db.rollbackTransaction();
      return errorResponse(res, 'DELETE_INCOME_FAILED', 400, errorMessage(error));
    }
  }
}
