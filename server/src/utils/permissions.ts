/**
 * كتالوج الصلاحيات التفصيلية (Fine-grained Permissions) — مصدر واحد للحقيقة.
 * كل مستخدم له role أساسي + قائمة permissions يقدر المدير يفعّل/يلغي منها أي صلاحية.
 * المستخدم ADMIN له كل الصلاحيات دائماً (يتجاهَل القائمة).
 */

export interface PermissionDefinition {
  key: string;
  label: string;
  group: string;
}

const crud = (prefix: string, group: string, names: { view: string; create: string; update: string; del: string }): PermissionDefinition[] => [
  { key: `${prefix}.view`, label: names.view, group },
  { key: `${prefix}.create`, label: names.create, group },
  { key: `${prefix}.update`, label: names.update, group },
  { key: `${prefix}.delete`, label: names.del, group },
];

export const PERMISSIONS: PermissionDefinition[] = [
  { key: 'dashboard.view', label: 'عرض لوحة التحكم', group: 'لوحة التحكم' },

  ...crud('users', 'المستخدمون', { view: 'عرض المستخدمين', create: 'إضافة مستخدم', update: 'تعديل مستخدم', del: 'حذف مستخدم' }),
  { key: 'online.view', label: 'عرض المستخدمين المتصلين', group: 'المستخدمون' },
  { key: 'activity.view', label: 'عرض سجل النشاط', group: 'المستخدمون' },

  ...crud('incomes', 'الإيرادات', { view: 'عرض الإيرادات', create: 'إضافة إيراد', update: 'تعديل إيراد', del: 'حذف إيراد' }),
  ...crud('expenses', 'المصروفات', { view: 'عرض المصروفات', create: 'إضافة مصروف', update: 'تعديل مصروف', del: 'حذف مصروف' }),
  ...crud('categories', 'التصنيفات', { view: 'عرض التصنيفات', create: 'إضافة تصنيف', update: 'تعديل تصنيف', del: 'حذف تصنيف' }),

  { key: 'statement.view', label: 'عرض كشف الحساب', group: 'التقارير' },
  { key: 'reports.view', label: 'عرض التقارير', group: 'التقارير' },
  { key: 'financialClosing.view', label: 'عرض شاشة التقفيل المالي', group: 'التقفيل المالي' },
  { key: 'financialClosing.create', label: 'تنفيذ تقفيل مالي', group: 'التقفيل المالي' },

  ...crud('cityAuthorities', 'أجهزة المدن', { view: 'عرض أجهزة المدن', create: 'إضافة جهاز مدينة', update: 'تعديل جهاز مدينة', del: 'حذف جهاز مدينة' }),
  ...crud('areas', 'المناطق', { view: 'عرض المناطق', create: 'إضافة منطقة', update: 'تعديل منطقة', del: 'حذف منطقة' }),

  ...crud('landParcels', 'قطع الأراضي', { view: 'عرض قطع الأراضي', create: 'إضافة قطعة أرض', update: 'تعديل قطعة أرض', del: 'حذف قطعة أرض' }),
  { key: 'landParcels.documents.view', label: 'عرض/تحميل أوراق قطعة الأرض', group: 'أوراق قطع الأراضي' },
  { key: 'landParcels.documents.upload', label: 'رفع أوراق قطعة الأرض', group: 'أوراق قطع الأراضي' },
  { key: 'landParcels.documents.delete', label: 'حذف أوراق قطعة الأرض', group: 'أوراق قطع الأراضي' },

  ...crud('clients', 'العملاء', { view: 'عرض العملاء', create: 'إضافة عميل', update: 'تعديل عميل', del: 'حذف عميل' }),
  ...crud('jobFiles', 'بيانات الأعمال', { view: 'عرض بيانات الأعمال', create: 'إضافة بيان أعمال', update: 'تعديل بيان أعمال', del: 'حذف بيان أعمال' }),
  ...crud('employees', 'الموظفون', { view: 'عرض الموظفين', create: 'إضافة موظف', update: 'تعديل موظف', del: 'حذف موظف' }),

  { key: 'backup.view', label: 'إنشاء/عرض النسخ الاحتياطي', group: 'النظام' },
  { key: 'backup.restore', label: 'استعادة نسخة احتياطية', group: 'النظام' },
  { key: 'settings.view', label: 'عرض الإعدادات', group: 'النظام' },
  { key: 'settings.update', label: 'تعديل الإعدادات', group: 'النظام' },
];

export const PERMISSION_KEYS: string[] = PERMISSIONS.map((p) => p.key);
/** تنظيف قائمة صلاحيات قادمة من العميل: مفاتيح معروفة فقط + إلغاء التكرار. */
export function normalizePermissions(input: unknown, role?: string): string[] {
  if (input === '*') return ['*'];
  if (!Array.isArray(input)) {
    return roleDefaultPermissions(role);
  }
  const cleaned = Array.from(new Set(input.filter((k): k is string => typeof k === 'string')));
  if (cleaned.includes('*')) return ['*'];
  return cleaned.filter((k) => PERMISSION_KEYS.includes(k));
}

/**
 * الصلاحيات الافتراضية حسب الدور — تُستخدم فقط عند إنشاء/ترحيل مستخدم قديم
 * لا توجد له قائمة صلاحيات أصلاً (حتى لا تنكسر صلاحياته الحالية فجأة).
 * بعد الترحيل القائمة مخزّنة صراحة، والمدير يقدر يعدّلها بحرية (بما فيها الإفراغ).
 */
export function roleDefaultPermissions(role?: string): string[] {
  const r = (role || '').toUpperCase();
  if (r === 'ADMIN') return ['*'];

  const all = (prefix: string) => [`${prefix}.view`, `${prefix}.create`, `${prefix}.update`, `${prefix}.delete`];
  const docsAll = ['landParcels.documents.view', 'landParcels.documents.upload', 'landParcels.documents.delete'];

  const base = [
    'dashboard.view',
    ...all('incomes'),
    ...all('expenses'),
    ...all('categories'),
    'statement.view',
    ...all('cityAuthorities'),
    ...all('areas'),
    ...all('landParcels'),
    ...docsAll,
    ...all('clients'),
    ...all('jobFiles'),
  ];

  if (r === 'ACCOUNTANT') {
    return [...base, 'reports.view', ...all('employees')];
  }
  if (r === 'TREASURER') {
    return [...base, 'employees.view'];
  }
  // VIEWER وأي دور غير معروف: عرض فقط
  return [
    'dashboard.view',
    'incomes.view', 'expenses.view', 'categories.view',
    'statement.view', 'reports.view',
    'cityAuthorities.view', 'areas.view',
    'landParcels.view', 'landParcels.documents.view',
    'clients.view', 'jobFiles.view', 'employees.view',
  ];
}

export function userHasPermission(
  user: { role?: string; permissions?: string[] } | null | undefined,
  required: string | string[]
): boolean {
  if (!user) return false;
  if ((user.role || '').toUpperCase() === 'ADMIN') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : roleDefaultPermissions(user.role);
  if (perms.includes('*')) return true;
  const requiredList = Array.isArray(required) ? required : [required];
  return requiredList.some((k) => perms.includes(k));
}
