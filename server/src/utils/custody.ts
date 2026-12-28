/**
 * Custody / Advance helpers — مصدر واحد لقواعد العهدة في السيرفر.
 *
 * القاعدة المعتمدة (إصلاح تقرير مراجعة العهد):
 *  - اختيار موظف على حركة = الحركة عهدة (صرف أو تصفية). لا يُعتمد على is_advance وحده.
 *  - حركات العهدة بلا ضريبة قيمة مضافة (vat_rate = 0)
 *    حتى يتطابق amount مع net_amount ولا يتشوه الرصيد.
 *  - التصفية لا تتجاوز مستحق الموظف إلا بصلاحية تجاوز صريحة في الطلب
 *    (allow_negative_custody = true) — تسمح بها الواجهة فقط بعد تأكيد المستخدم.
 */
export function parseCustodyId(raw: any): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function getCustodyEmployeeId(row: any): number | null {
  if (!row) return null;
  return parseCustodyId(row.employee_id !== undefined && row.employee_id !== null ? row.employee_id : row.employeeId);
}

/** هل الحركة عهدة؟ (موظف مختار — القاعدة المعتمدة) */
export function resolveCustody(employeeIdRaw: any): number | null {
  return parseCustodyId(employeeIdRaw);
}

export interface CustodyTotals {
  totalAdvances: number;
  totalSettlements: number;
  remainingBalance: number;
}

export function computeCustodyTotals(
  expenses: any[],
  incomes: any[],
  employeeId: number,
  opts?: { excludeExpenseId?: number; excludeIncomeId?: number }
): CustodyTotals {
  let totalAdvances = 0;
  let totalSettlements = 0;
  for (const e of expenses || []) {
    if (opts?.excludeExpenseId && Number(e.id) === Number(opts.excludeExpenseId)) continue;
    if (getCustodyEmployeeId(e) === employeeId) totalAdvances += parseFloat(e.amount) || 0;
  }
  for (const i of incomes || []) {
    if (opts?.excludeIncomeId && Number(i.id) === Number(opts.excludeIncomeId)) continue;
    if (getCustodyEmployeeId(i) === employeeId) totalSettlements += parseFloat(i.amount) || 0;
  }
  return { totalAdvances, totalSettlements, remainingBalance: totalAdvances - totalSettlements };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function assertEmployeeExists(employeeId: number, employees: Map<number, any>): void {
  if (!employees.has(employeeId)) {
    throw new Error('الموظف المختار غير موجود');
  }
}

/**
 * يتحقق أن التسوية (بمبلغها الجديد) لا تتجاوز ما يستحقه الموظف.
 * على التعديل يُستثنى سند التصفية نفسه من المجموع.
 */
export function assertSettlementWithinBalance(args: {
  employeeId: number;
  settlementAmount: number;
  expenses: any[];
  incomes: any[];
  excludeIncomeId?: number;
  allowNegative?: boolean;
}): void {
  if (args.allowNegative) return;
  const totals = computeCustodyTotals(args.expenses, args.incomes, args.employeeId, {
    excludeIncomeId: args.excludeIncomeId,
  });
  const available = round2(totals.remainingBalance);
  const requested = round2(args.settlementAmount);
  if (requested > available) {
    throw new Error(
      `مبلغ التصفية (${requested.toFixed(2)}) يتجاوز رصيد العهدة المستحق للموظف (${available.toFixed(2)}). ` +
        `رصيد قديم سنة؟ صِفّر العهد أولاً أو قلّل مبلغ التصفية.`
    );
  }
}

/**
 * يتحقق أن تعديل/حذف صرف عهدة لا يجعل مجموع التسويات أكبر من السلف المتبقي.
 */
export function assertCustodyStillCovered(args: {
  employeeId: number;
  expensesAfter: any[];
  incomes: any[];
}): void {
  const totals = computeCustodyTotals(args.expensesAfter, args.incomes, args.employeeId);
  if (round2(totals.remainingBalance) < -0.001) {
    throw new Error(
      'لا يمكن تنفيذ التعديل/الحذف: سيجعل مجموع تصفيات العهدة أكبر من إجمالي السلف المستحق لهذا الموظف.'
    );
  }
}

/** ضريبة العهدة صفر: إن وُجد موظف فالنسبة صفر مهما أُرسل. */
export function effectiveVatRate(employeeId: number | null, requestedVatRate: any, fallback: number): number {
  if (employeeId) return 0;
  const n = requestedVatRate !== undefined && requestedVatRate !== null ? parseFloat(requestedVatRate) : fallback;
  return Number.isFinite(n) ? n : fallback;
}

export function isAllowNegativeRequested(body: any): boolean {
  if (!body) return false;
  return body.allow_negative_custody === true || body.allowNegativeCustody === true;
}
