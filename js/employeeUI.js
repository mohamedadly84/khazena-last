/**
 * ============================================================================
 * اسم المشروع: برنامج إدارة الخزينة (Treasury Management System)
 * الإصدار: V1.1.0 Stable
 * المبرمج: أ/ محمد عدلي
 * الملف: js/employeeUI.js
 * 
 * مسؤولية الملف:
 * --------------
 * وحدة إدارة واجهة شاشة الموظفين (Employee UI Manager).
 * - عرض وحذف وتعديل وإضافة الموظفين بدون أي صلاحيات أو حسابات دخول.
 * - إظهار كروت الإحصائيات للعهد والسلف الخاصة بالموظفين بالاعتماد على AdvanceEngine.
 * - التفاعل الكامل مع النماذج، الجداول، المودالات، والبحث.
 * ============================================================================
 */

import { EmployeeService } from './employeeService.js';
import { ApiClient } from './apiClient.js';
import { AdvanceEngine } from './engines/advanceEngine.js';
import { StorageManager } from './storage.js';
import { DB_CONSTANTS } from './constants.js';
import { MESSAGES } from './messages.js';
import { SessionManager } from './sessionManager.js';
import { UIManager } from './ui.js';
import { Utils } from './utils.js';

export const EmployeeUI = {
  currentEditId: null,
  pendingDeleteId: null,
  currentStatementEmployeeId: null,
  currentStatementData: null,
  _statementEventsBound: false,

  init() {
    this.bindEvents();
    this.bindStatementEvents();
    console.log('[EmployeeUI] تم تهيئة الأحداث والواجهة لشاشة إدارة الموظفين.');
  },

  bindEvents() {
    // زر فتح نافذة إضافة موظف جديد
    const addBtn = document.getElementById('btn-add-employee');
    if (addBtn) {
      addBtn.addEventListener('click', () => this.openAddModal());
    }

    // إغلاق نموذج الموظف
    const closeBtn = document.getElementById('close-employee-modal-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.closeModal());
    }

    const cancelBtn = document.getElementById('cancel-employee-btn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => this.closeModal());
    }

    // نموذج حفظ الموظف
    const form = document.getElementById('employee-form');
    if (form) {
      form.addEventListener('submit', (e) => this.handleFormSubmit(e));
    }

    // إغلاق مودال الحذف
    const closeDeleteBtn = document.getElementById('close-employee-delete-modal-btn');
    if (closeDeleteBtn) {
      closeDeleteBtn.addEventListener('click', () => this.closeDeleteModal());
    }

    const cancelDeleteBtn = document.getElementById('cancel-employee-delete-btn');
    if (cancelDeleteBtn) {
      cancelDeleteBtn.addEventListener('click', () => this.closeDeleteModal());
    }

    // تأكيد الحذف
    const confirmDeleteBtn = document.getElementById('confirm-employee-delete-btn');
    if (confirmDeleteBtn) {
      confirmDeleteBtn.addEventListener('click', () => this.executeDelete());
    }

    // حقل البحث
    const searchInput = document.getElementById('employee-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => this.renderView());
    }

    // أحداث أزرار التعديل والحذف في الجدول
    const tableBody = document.getElementById('employees-table-body');
    if (tableBody) {
      tableBody.addEventListener('click', (e) => {
        const stmtBtn = e.target.closest('.btn-statement-employee');
        if (stmtBtn) {
          const id = stmtBtn.getAttribute('data-id');
          this.openCustodyStatementModal(id);
          return;
        }

        const editBtn = e.target.closest('.btn-edit-employee');
        if (editBtn) {
          const id = editBtn.getAttribute('data-id');
          this.openEditModal(id);
          return;
        }

        const deleteBtn = e.target.closest('.btn-delete-employee');
        if (deleteBtn) {
          const id = deleteBtn.getAttribute('data-id');
          this.openDeleteModal(id);
        }
      });
    }
  },

  async renderView() {
    const tableBody = document.getElementById('employees-table-body');
    if (!tableBody) return;

    try {
      console.log('[EmployeeUI] Rendering view...');
      const isReadOnly = SessionManager.isReadOnly();

      // جلب الموظفين والمصروفات والإيرادات لحساب العهد
      const employees = await EmployeeService.getAll() || [];
      console.log('[EmployeeUI] Employees count:', employees.length);
      
      const expenses = await StorageManager.getAllFromStore(DB_CONSTANTS.STORES.EXPENSES) || [];
      const incomes = await StorageManager.getAllFromStore(DB_CONSTANTS.STORES.INCOMES) || [];

      // حقل البحث
      const searchInput = document.getElementById('employee-search-input');
      const query = (searchInput ? searchInput.value : '').trim().toLowerCase();

      const filtered = employees.filter(emp => {
        if (!emp) return false;
        if (!query) return true;
        return (emp.name || '').toLowerCase().includes(query) ||
               (emp.phone || '').toLowerCase().includes(query) ||
               (emp.jobTitle || '').toLowerCase().includes(query) ||
               (emp.notes || '').toLowerCase().includes(query);
      });
      console.log('[EmployeeUI] Filtered count:', filtered.length);

      // الإحصائيات الكلية — تُجمع دائماً على كل الموظفين (لا على نتيجة البحث) حتى لا تختلف الكروت عن جدولها
      let grandTotalAdvances = 0;
      let grandTotalSettlements = 0;
      const custodyOf = (row) => row && row.employeeId && Number(row.employeeId) > 0 ? Number(row.employeeId) : null;
      employees.forEach(emp => {
        const a = expenses.filter(e => custodyOf(e) === Number(emp.id));
        const s = incomes.filter(i => custodyOf(i) === Number(emp.id));
        const t = AdvanceEngine.calculateEmployeeAdvanceBalance(a, s);
        grandTotalAdvances += t.totalAdvances;
        grandTotalSettlements += t.totalSettlements;
      });

      if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 2rem;">لا يوجد موظفون مسجلون حالياً.</td></tr>`;
      } else {
        tableBody.innerHTML = filtered.map((emp, index) => {
          // جلب مصروفات الموظف (صرف عهدة) وإيرادات الموظف (تصفية عهدة)
          // القاعدة: موظف مختار = عهدة (الكروت الكلية أعلاه محسوبة على نفس القاعدة)
          const empAdvances = expenses.filter(e => custodyOf(e) === Number(emp.id));
          const empSettlements = incomes.filter(i => custodyOf(i) === Number(emp.id));

          const { totalAdvances, totalSettlements, remainingBalance } = AdvanceEngine.calculateEmployeeAdvanceBalance(empAdvances, empSettlements);

          const balanceColor = remainingBalance > 0 ? '#dc2626' : (remainingBalance < 0 ? '#16a34a' : 'var(--text-muted)');

          return `
            <tr>
              <td style="text-align: center; font-weight: bold;">${index + 1}</td>
              <td style="font-weight: 700;">${Utils.escapeHtml(emp.name)}</td>
              <td style="text-align: center; font-weight: 600;">${Utils.escapeHtml(emp.phone || '—')}</td>
              <td style="text-align: center;">${Utils.escapeHtml(emp.jobTitle || '—')}</td>
              <td style="text-align: center; color: #dc2626; font-weight: bold;">${totalAdvances > 0 ? totalAdvances.toLocaleString('ar-EG', { minimumFractionDigits: 2 }) : '0.00'}</td>
              <td style="text-align: center; color: #16a34a; font-weight: bold;">${totalSettlements > 0 ? totalSettlements.toLocaleString('ar-EG', { minimumFractionDigits: 2 }) : '0.00'}</td>
              <td style="text-align: center; font-weight: bold; color: ${balanceColor};">${remainingBalance.toLocaleString('ar-EG', { minimumFractionDigits: 2 })}</td>
              <td style="text-align: center;">
                <button type="button" class="btn-sm btn-statement-employee" data-id="${emp.id}" title="كشف حساب العهدة">📋 كشف حساب</button>
                ${!isReadOnly ? `
                  <button type="button" class="btn-sm btn-edit-employee" data-id="${emp.id}" title="تعديل">✏️ تعديل</button>
                  <button type="button" class="btn-sm btn-danger btn-delete-employee" data-id="${emp.id}" title="حذف">🗑️ حذف</button>
                ` : '<span class="text-muted">عرض فقط</span>'}
              </td>
            </tr>
          `;
        }).join('');
      }

      // تحديث ملخص كروت الإحصائيات في شاشة الموظفين
      const totalCountElem = document.getElementById('emp-stat-total-count');
      const totalAdvancesElem = document.getElementById('emp-stat-total-advances');
      const totalSettlementsElem = document.getElementById('emp-stat-total-settlements');
      const totalBalanceElem = document.getElementById('emp-stat-total-balance');

      if (totalCountElem) totalCountElem.textContent = employees.length;
      if (totalAdvancesElem) totalAdvancesElem.textContent = grandTotalAdvances.toLocaleString('ar-EG', { minimumFractionDigits: 2 }) + ' ج.م';
      if (totalSettlementsElem) totalSettlementsElem.textContent = grandTotalSettlements.toLocaleString('ar-EG', { minimumFractionDigits: 2 }) + ' ج.م';
      if (totalBalanceElem) {
        const net = grandTotalAdvances - grandTotalSettlements;
        totalBalanceElem.textContent = net.toLocaleString('ar-EG', { minimumFractionDigits: 2 }) + ' ج.م';
      }

    } catch (e) {
      console.error('[EmployeeUI] خطأ أثناء عرض جدول الموظفين:', e);
      tableBody.innerHTML = `<tr><td colspan=\"8\" class=\"text-center\" style=\"padding: 2rem; color: #dc2626;\">خطأ في الاتصال بالخادم، يرجى تسجيل الخروج والدخول مجدداً.</td></tr>`;
    }
  },

  openAddModal() {
    this.currentEditId = null;
    const title = document.getElementById('employee-modal-title');
    if (title) title.textContent = 'إضافة موظف جديد';

    const form = document.getElementById('employee-form');
    if (form) form.reset();

    const idInput = document.getElementById('employee-id');
    if (idInput) idInput.value = '';

    this.clearAlert();
    const modal = document.getElementById('employee-modal');
    if (modal) {
      modal.classList.add('show');
      modal.style.display = 'flex';
    }
  },

  async openEditModal(id) {
    try {
      const emp = await EmployeeService.getById(id);
      if (!emp) return;

      this.currentEditId = Number(id);

      const title = document.getElementById('employee-modal-title');
      if (title) title.textContent = 'تعديل بيانات الموظف';

      const idInput = document.getElementById('employee-id');
      const nameInput = document.getElementById('employee-name');
      const phoneInput = document.getElementById('employee-phone');
      const jobInput = document.getElementById('employee-job-title');
      const notesInput = document.getElementById('employee-notes');

      if (idInput) idInput.value = emp.id;
      if (nameInput) nameInput.value = emp.name || '';
      if (phoneInput) phoneInput.value = emp.phone || '';
      if (jobInput) jobInput.value = emp.jobTitle || '';
      if (notesInput) notesInput.value = emp.notes || '';

      this.clearAlert();
      const modal = document.getElementById('employee-modal');
      if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
      }
    } catch (e) {
      console.error('[EmployeeUI] خطأ أثناء فتح مودال التعديل:', e);
    }
  },

  closeModal() {
    const modal = document.getElementById('employee-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = '';
    }
    this.currentEditId = null;
  },

  async handleFormSubmit(e) {
    e.preventDefault();
    this.clearAlert();

    const nameInput = document.getElementById('employee-name');
    const phoneInput = document.getElementById('employee-phone');
    const jobInput = document.getElementById('employee-job-title');
    const notesInput = document.getElementById('employee-notes');

    const name = (nameInput ? nameInput.value : '').trim();
    const phone = (phoneInput ? phoneInput.value : '').trim();
    const jobTitle = (jobInput ? jobInput.value : '').trim();
    const notes = (notesInput ? notesInput.value : '').trim();

    if (!name) {
      this.showAlert(MESSAGES.EMPLOYEE_NAME_REQUIRED, 'danger');
      return;
    }

    try {
      if (this.currentEditId) {
        await EmployeeService.update(this.currentEditId, { name, phone, jobTitle, notes });
        UIManager.showToast(MESSAGES.EMPLOYEE_UPDATE_SUCCESS, 'success');
      } else {
        await EmployeeService.add({ name, phone, jobTitle, notes });
        UIManager.showToast(MESSAGES.EMPLOYEE_ADD_SUCCESS, 'success');
      }

      this.closeModal();
      await this.renderView();
    } catch (err) {
      this.showAlert(err.message || MESSAGES.SYSTEM_ERROR, 'danger');
    }
  },

  openDeleteModal(id) {
    this.pendingDeleteId = Number(id);
    const modal = document.getElementById('employee-delete-modal');
    if (modal) {
      modal.classList.add('show');
      modal.style.display = 'flex';
    }
  },

  closeDeleteModal() {
    const modal = document.getElementById('employee-delete-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = '';
    }
    this.pendingDeleteId = null;
  },

  async executeDelete() {
    if (!this.pendingDeleteId) return;

    try {
      await EmployeeService.delete(this.pendingDeleteId);
      UIManager.showToast(MESSAGES.EMPLOYEE_DELETE_SUCCESS, 'success');
      this.closeDeleteModal();
      await this.renderView();
    } catch (err) {
      UIManager.showToast(err.message || MESSAGES.SYSTEM_ERROR, 'danger');
      this.closeDeleteModal();
    }
  },

  showAlert(msg, type = 'danger') {
    const alertBox = document.getElementById('employee-form-alert');
    if (alertBox) {
      alertBox.textContent = msg;
      alertBox.className = `alert-box alert-${type}`;
      alertBox.style.display = 'block';
    }
  },

  /* ---------------- كشف حساب عهدة الموظف ---------------- */
  fmtMoney(n) {
    const v = Number(n) || 0;
    return v.toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  bindStatementEvents() {
    // ربط مرة واحدة فقط (العناصر ثابتة في DOM) + تفويض على جذع النافذة حتى لو تغيّرت بنية الأزرار لاحقاً.
    // التفويض هو الإصلاح الجذري: كان الربط المباشر بالمعرفات يعتمد على توقيت init وحده فيفشل بصمت عند أي إعادة تهيئة.
    if (this._statementEventsBound) return;
    const modal = document.getElementById('employee-statement-modal');
    if (!modal) return;
    this._statementEventsBound = true;

    modal.addEventListener('click', (e) => {
      const targetId = e.target.id || (e.target.closest('button') ? e.target.closest('button').id : '');
      console.log('[EmployeeUI] Click on statement modal:', targetId);
      
      if (e.target.closest('#btn-apply-statement-filter-v2')) {
        e.preventDefault();
        console.log('[EmployeeUI] Filter button clicked (v2)');
        this.loadCustodyStatement();
      } else if (e.target.closest('#btn-print-employee-statement')) {
        e.preventDefault();
        this.printCustodyStatement();
      } else if (e.target.closest('#close-employee-statement-btn, #cancel-employee-statement-btn')) {
        e.preventDefault();
        this.closeCustodyStatementModal();
      }
    });

    ['employee-statement-from', 'employee-statement-to'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', () => this.loadCustodyStatement());
    });
  },

  async openCustodyStatementModal(employeeId) {
    const modal = document.getElementById('employee-statement-modal');
    if (!modal) return;
    // ضمان ربط أحداث النافذة عند أول فتح فعلي (يصلح أي حالة لم تُهيَّأ فيها الأحداث عند الإقلاع)
    this.bindStatementEvents();
    this.currentStatementEmployeeId = Number(employeeId);
    this.currentStatementData = null;
    const fromEl = document.getElementById('employee-statement-from');
    const toEl = document.getElementById('employee-statement-to');
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    modal.classList.add('show');
    modal.style.display = 'flex';
    await this.loadCustodyStatement();
  },

  closeCustodyStatementModal() {
    const modal = document.getElementById('employee-statement-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = '';
    }
    this.currentStatementEmployeeId = null;
    this.currentStatementData = null;
  },

  async loadCustodyStatement() {
    if (!this.currentStatementEmployeeId) return;
    const from = (document.getElementById('employee-statement-from')?.value || '').trim();
    const to = (document.getElementById('employee-statement-to')?.value || '').trim();
    const bodyEl = document.getElementById('employee-statement-body');
    const titleEl = document.getElementById('employee-statement-title');
    if (bodyEl) bodyEl.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:1.5rem;">جاري تحميل كشف الحساب…</td></tr>`;

    try {
      const data = await ApiClient.getEmployeeCustodyStatement(this.currentStatementEmployeeId, { from, to });
      this.currentStatementData = data;
      const emp = data.employee || {};
      if (titleEl) {
        titleEl.textContent = `📋 كشف حساب عهدة — ${emp.name || ''}${emp.phone ? ` (${emp.phone})` : ''}`;
      }
      const t = data.totals || {};
      const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
      setText('employee-statement-total-advances', `${this.fmtMoney(t.totalAdvances)} ج.م`);
      setText('employee-statement-total-settlements', `${this.fmtMoney(t.totalSettlements)} ج.م`);
      setText('employee-statement-balance', `${this.fmtMoney(t.remainingBalance)} ج.م`);
      const balEl = document.getElementById('employee-statement-balance');
      if (balEl) balEl.style.color = (Number(t.remainingBalance) || 0) > 0 ? '#dc2626' : (Number(t.remainingBalance) < 0 ? '#16a34a' : 'var(--text-muted)');

      const entries = Array.isArray(data.entries) ? data.entries : [];
      if (!bodyEl) return;
      if (!entries.length) {
        bodyEl.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:1.5rem;">لا توجد حركات عهدة في هذه الفترة.</td></tr>`;
        return;
      }
      bodyEl.innerHTML = entries.map((e, i) => {
        const isAdv = e.type === 'advance';
        return `<tr>
          <td style="font-weight:700;text-align:center;">${i + 1}</td>
          <td style="text-align:center;white-space:nowrap;">${Utils.escapeHtml(e.date || '—')}</td>
          <td>${isAdv
            ? '<span class="badge badge-danger">صرف عهدة</span>'
            : '<span class="badge badge-success">تصفية عهدة</span>'}</td>
          <td style="text-align:center;white-space:nowrap;">${Utils.escapeHtml(e.operationNumber || '—')}</td>
          <td>${Utils.escapeHtml(e.description || '—')}</td>
          <td style="text-align:center;font-weight:700;color:${isAdv ? '#dc2626' : '#16a34a'};">${isAdv ? '+' : '−'}${this.fmtMoney(e.amount)}</td>
        </tr>
        <tr style="background:rgba(37,99,235,0.04);">
          <td colspan="5" style="text-align:left;font-size:0.85rem;color:var(--text-muted);">الرصيد بعد الحركة</td>
          <td style="text-align:center;font-weight:700;color:#2563eb;">${this.fmtMoney(e.runningBalance)}</td>
        </tr>`;
      }).join('');
    } catch (err) {
      console.error('[EmployeeUI] خطأ في كشف حساب الموظف:', err);
      if (bodyEl) bodyEl.innerHTML = `<tr><td colspan="6" class="text-center" style="padding:1.5rem;color:var(--color-danger);">${Utils.escapeHtml(err.message || 'تعذر تحميل كشف الحساب')}</td></tr>`;
    }
  },

  printCustodyStatement() {
    const data = this.currentStatementData;
    if (!data) return;
    const emp = data.employee || {};
    const t = data.totals || {};
    const rows = (data.entries || []).map((e, i) => {
      const isAdv = e.type === 'advance';
      return `<tr><td>${i + 1}</td><td>${Utils.escapeHtml(e.date || '')}</td><td>${Utils.escapeHtml(e.typeLabel || (isAdv ? 'صرف عهدة' : 'تصفية عهدة'))}</td><td>${Utils.escapeHtml(e.operationNumber || '')}</td><td>${Utils.escapeHtml(e.description || '')}</td><td>${isAdv ? '+' : '−'}${this.fmtMoney(e.amount)}</td><td>${this.fmtMoney(e.runningBalance)}</td></tr>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>كشف حساب عهدة</title>
      <style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #999;padding:6px 8px;text-align:right;font-size:13px}th{background:#eee}.tot{margin-top:12px;font-size:14px;line-height:1.9}</style></head>
      <body><h1>كشف حساب عهدة موظف</h1>
      <p>الموظف: <b>${Utils.escapeHtml(emp.name || '')}</b> — الهاتف: ${Utils.escapeHtml(emp.phone || '—')} — الوظيفة: ${Utils.escapeHtml(emp.jobTitle || '—')}</p>
      <table><thead><tr><th>#</th><th>التاريخ</th><th>النوع</th><th>رقم المستند</th><th>البيان</th><th>المبلغ</th><th>الرصيد التراكمي</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tot">إجمالي العهد الصادرة: <b>${this.fmtMoney(t.totalAdvances)} ج.م</b><br>
      إجمالي العهد المصفاة: <b>${this.fmtMoney(t.totalSettlements)} ج.م</b><br>
      متبقي العهدة: <b>${this.fmtMoney(t.remainingBalance)} ج.م</b></div>
      <script>window.onload=()=>window.print()<\/script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { UIManager.showToast('المتصفح منع نافذة الطباعة — اسمح بالنوافذ المنبثقة', 'danger'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  },

  clearAlert() {
    const alertBox = document.getElementById('employee-form-alert');
    if (alertBox) {
      alertBox.textContent = '';
      alertBox.style.display = 'none';
    }
  }
};

