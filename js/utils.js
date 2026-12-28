/**
 * ============================================================================
 * اسم المشروع: برنامج إدارة الخزينة (Treasury Management System)
 * الإصدار: V1.1.0 Stable
 * المبرمج: أ/ محمد عدلي
 * الملف: js/utils.js
 * 
 * مسؤولية الملف:
 * --------------
 * يوفر هذا الملف الأدوات ودوال المساعدة العامة (Utility Functions) التي تُستخدم
 * عبر مختلف وحدات النظام، مثل:
 * - تنسيق المبالغ المالية بالشكل العربي والعملة الرسمية.
 * - تنسيق التواريخ والأوقات باللغة العربية.
 * - توليد المعرفات الفريدة (UUIDs / Unique IDs).
 * - أدوات التحقق من صحة المدخلات.
 * ============================================================================
 */

export const Utils = {
  /**
   * الحصول على التاريخ الحالي بتنسيق عربي واضح
   * @returns {string} التاريخ الحالي
   */
  getFormattedDate(dateInput = new Date()) {
    const date = new Date(dateInput);
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(date);
  },

  /**
   * تطهير النصوص لمنع هجمات الحقن النصي XSS
   * @param {any} str - النص المراد تطهيره
   * @returns {string} النص المطهّر
   */
  showToast(message, type = 'info') {
    const toast = document.getElementById('toast-notification');
    const toastMsg = document.getElementById('toast-message');
    const toastIcon = document.getElementById('toast-icon');

    if (toast && toastMsg) {
      toastMsg.textContent = message;
      if (toastIcon) {
        toastIcon.textContent = type === 'success' ? '✓' : 'ℹ️';
      }
      toast.classList.add('show');

      if (this._toastTimer) clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => {
        toast.classList.remove('show');
      }, 3500);
    }
  },

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
};

