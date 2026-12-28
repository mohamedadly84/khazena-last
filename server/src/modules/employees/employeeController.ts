import { Request, Response } from 'express';
import { db } from '../../database/db';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';
import { getCustodyEmployeeId, round2 } from '../../utils/custody';
import { EmployeeRecord } from '../../database/schema';


function dateKey(d: string): string {
  return String(d || '').split('T')[0];
}

export interface CustodyStatementEntry {
  date: string;
  type: 'advance' | 'settlement';
  typeLabel: string;
  id: number;
  operationNumber: string;
  description: string;
  amount: number;
  signedAmount: number;
  runningBalance: number;
  createdAt: string;
}

const EMPLOYEE_FIELDS = ['name', 'phone', 'job_title', 'notes'] as const;

export class EmployeeController {
  public static findDuplicateEmployee(data: { name?: string; phone?: string; job_title?: string }): EmployeeRecord | undefined {
    const name = String(data.name || '').trim().toLowerCase();
    const phone = String(data.phone || '').trim();
    const jobTitle = String(data.job_title || '').trim().toLowerCase();
    if (!name) return undefined;
    return Array.from(db.employees.values()).find((e) => {
      return String(e.name || '').trim().toLowerCase() === name &&
        String(e.phone || '').trim() === phone &&
        String((e as any).job_title || '').trim().toLowerCase() === jobTitle;
    });
  }

  public static async getAll(req: Request, res: Response) {
    return successResponse(res, Array.from(db.employees.values()));
  }

  /**
   * كشف حساب موظف (عهدة): كل صرف (+مدين) وتصفية (-دائن) مرتبة زمنياً برصيد تراكمي.
   * فلاتر اختيارية: ?from=YYYY-MM-DD&to=YYYY-MM-DD
   */
  public static async getCustodyStatement(req: Request, res: Response) {
    const id = parseInt(req.params.id, 10);
    const employee = db.employees.get(id);
    if (!employee) return errorResponse(res, 'NOT_FOUND', 404, 'الموظف غير موجود');

    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      return errorResponse(res, 'VALIDATION_ERROR', 400, 'صيغة تاريخ البداية غير صالحة (YYYY-MM-DD)');
    }
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return errorResponse(res, 'VALIDATION_ERROR', 400, 'صيغة تاريخ النهاية غير صالحة (YYYY-MM-DD)');
    }

    const raw: Array<Omit<CustodyStatementEntry, 'runningBalance'>> = [];

    for (const e of Array.from(db.expenses.values())) {
      if (getCustodyEmployeeId(e) !== id) continue;
      const amtE = round2(parseFloat(String(e.amount)) || 0);
      raw.push({
        date: dateKey(e.date),
        type: 'advance',
        typeLabel: 'صرف عهدة',
        id: e.id,
        operationNumber: e.operation_number || '',
        description: e.statement || '',
        amount: amtE,
        signedAmount: amtE,
        createdAt: e.created_at || '',
      });
    }
    for (const i of Array.from(db.incomes.values())) {
      if (getCustodyEmployeeId(i) !== id) continue;
      const amt = round2(parseFloat(String(i.amount)) || 0);
      raw.push({
        date: dateKey(i.date),
        type: 'settlement',
        typeLabel: 'تصفية عهدة',
        id: i.id,
        operationNumber: i.operation_number || '',
        description: i.statement || '',
        amount: amt,
        signedAmount: round2(-amt),
        createdAt: i.created_at || '',
      });
    }

    raw.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      // نفس اليوم: الصرف قبل التصفية (حتى لا يظهر سالب لحظي وهمي)، ثم أقدم إنشاءً أولاً
      if (a.type !== b.type) return a.type === 'advance' ? -1 : 1;
      return String(a.createdAt).localeCompare(String(b.createdAt)) || a.id - b.id;
    });

    let running = 0;
    let totalAdvances = 0;
    let totalSettlements = 0;
    const entries: CustodyStatementEntry[] = raw.map((r) => {
      running = round2(running + r.signedAmount);
      if (r.type === 'advance') totalAdvances = round2(totalAdvances + r.amount);
      else totalSettlements = round2(totalSettlements + r.amount);
      return { ...r, runningBalance: round2(running) };
    });

    const filtered = entries.filter((e) => {
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
      return true;
    });

    return successResponse(res, {
      employee: {
        id: employee.id,
        name: employee.name,
        phone: employee.phone || '',
        jobTitle: employee.job_title || '',
      },
      period: { from: from || null, to: to || null },
      totals: {
        totalAdvances,
        totalSettlements,
        remainingBalance: round2(totalAdvances - totalSettlements),
        advancesCount: entries.filter((e) => e.type === 'advance').length,
        settlementsCount: entries.filter((e) => e.type === 'settlement').length,
      },
      entries: filtered,
    });
  }

  public static async create(req: Request, res: Response) {
    try {
      const { name, phone, job_title, notes } = req.body;
      if (!name) return errorResponse(res, 'VALIDATION_ERROR', 400, 'اسم الموظف مطلوب');
      // حماية من التكرار (مثلما كان يحدث من الواجهة): نفس الاسم+الهاتف+المسمى = موجود أصلاً
      const duplicate = EmployeeController.findDuplicateEmployee({ name, phone, job_title });
      if (duplicate) {
        return errorResponse(res, 'DUPLICATE_EMPLOYEE', 409, 'هذا الموظف موجود من قبل (نفس الاسم ورقم الهاتف والمسمى الوظيفي)');
      }
      const record = db.createEmployee({ name, phone, job_title, notes });
      return successResponse(res, record, 'تم إضافة الموظف بنجاح', 201);
    } catch (error: unknown) {
      return errorResponse(res, 'CREATE_FAILED', 400, errorMessage(error));
    }
  }

  public static async update(req: Request, res: Response) {
    const id = parseInt(req.params.id, 10);
    const existing = db.employees.get(id);
    if (!existing) return errorResponse(res, 'NOT_FOUND', 404, 'الموظف غير موجود');
    if (req.body.name !== undefined && !String(req.body.name).trim()) {
      return errorResponse(res, 'VALIDATION_ERROR', 400, 'اسم الموظف مطلوب');
    }
    // قائمة بيضاء: لا يُكتب من الطلب إلا حقول الموظف المعروفة (لا id ولا حقول محقونة)
    const updated: any = { ...existing };
    for (const f of EMPLOYEE_FIELDS) {
      if (req.body[f] !== undefined) updated[f] = req.body[f];
    }
    db.employees.set(id, updated);
    db.saveToDisk();
    return successResponse(res, updated);
  }

  public static async delete(req: Request, res: Response) {
    const id = parseInt(req.params.id, 10);
    if (!db.employees.has(id)) return errorResponse(res, 'NOT_FOUND', 404, 'الموظف غير موجود');

    // حماية السيرفر (لا الواجهة فقط): لا حذف لموظف له حركات عهدة
    const hasExpense = Array.from(db.expenses.values()).some((e) => Number((e as any).employee_id) === id);
    const hasIncome = Array.from(db.incomes.values()).some((i) => Number((i as any).employee_id) === id);
    if (hasExpense || hasIncome) {
      return errorResponse(
        res,
        'REFERENCE_ERROR',
        400,
        'لا يمكن حذف موظف مرتبط بحركات مالية (عهد مسجلة). عطّل مرجعيته أولاً بتصفية عهده أو انقل حركاته.'
      );
    }

    const success = db.employees.delete(id);
    if (!success) return errorResponse(res, 'NOT_FOUND', 404, 'الموظف غير موجود');
    db.saveToDisk();
    return successResponse(res, { id });
  }
}
