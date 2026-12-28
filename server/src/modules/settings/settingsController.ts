import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authMiddleware';
import { db } from '../../database/db';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';

// مفاتيح عامة فقط تُقرأ بلا مصادقة (اسم/لوجو) — الباقي داخلي
const PUBLIC_SETTING_KEYS = new Set(['company_profile', 'company_info']);

export class SettingsController {
  public static async getSettings(req: AuthenticatedRequest, res: Response) {
    const list = Array.from(db.settings.values());
    const result: Record<string, any> = {};
    const isAuthed = !!req.user;
    for (const item of list) {
      if (!isAuthed && !PUBLIC_SETTING_KEYS.has(item.key)) continue;
      if (!isAuthed && item.key === 'company_profile') {
        // نسخة عامة مصغرة: اسم+لوجو فقط، بلا رقم ضريبي
        const v: any = item.value || {};
        result[item.key] = { companyName: v.companyName || '', logoPath: v.logoPath || '' };
        continue;
      }
      result[item.key] = item.value;
    }
    return successResponse(res, result);
  }

  public static async updateSettings(req: Request, res: Response) {
    try {
      const { key, value } = req.body;
      if (!key || value === undefined) {
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'المفتاح والقيمة مطلوبة');
      }

      const updatedRecord = {
        key,
        value,
        updated_at: new Date().toISOString(),
      };
      db.settings.set(key, updatedRecord);
      db.saveToDisk();
      return successResponse(res, updatedRecord, 'تم تحديث الإعدادات بنجاح');
    } catch (error: unknown) {
      return errorResponse(res, 'UPDATE_FAILED', 400, errorMessage(error));
    }
  }
}
