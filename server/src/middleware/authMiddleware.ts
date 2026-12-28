import { Request, Response, NextFunction } from 'express';
import { verifyJwt, TokenPayload } from '../utils/jwt';
import { errorResponse } from '../utils/response';
import { db } from '../database/db';

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

/**
 * مصدر الهوية الوحيد = توكن JWT صالح الموقّع غير المنتهي،
 * ثم تُعاد قراءة المستخدم من قاعدة البيانات في كل طلب:
 *  - مستخدم محذوف/معطّل → 401 فوراً (حتى لو التوكن لسه ساري)
 *  - صلاحيات/دور حاليان من DB هما المعتدلان، لا نسخة التوكن القديمة
 *
 * لا يوجد أي مسار بديل: لا هيدر جلسة قابل للتزوير، ولا هوية افتراضية.
 */
function resolveLiveUser(req: AuthenticatedRequest, res: Response): boolean {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    errorResponse(res, 'UNAUTHORIZED', 401, 'لم يتم التحقق من هويتك — سجّل الدخول أولاً');
    return false;
  }

  const payload = verifyJwt(authHeader.substring(7));
  if (!payload) {
    errorResponse(res, 'UNAUTHORIZED', 401, 'جلسة غير صالحة أو منتهية — سجّل الدخول من جديد');
    return false;
  }

  const live = db.getUserById(payload.id);
  if (!live || !live.active) {
    errorResponse(res, 'UNAUTHORIZED', 401, 'الحساب لم يعد موجوداً أو تم تعطيله');
    return false;
  }

  // الهوية الحية: الدور والصلاحيات من DB الآن (تجاهل نسخة التوكن عند التعارض)
  req.user = {
    id: live.id,
    username: live.username,
    role: live.role,
    permissions: Array.isArray(live.permissions) ? live.permissions : [],
    must_change_password: !!live.must_change_password,
    iat: payload.iat,
    exp: payload.exp,
  };
  return true;
}

export function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!resolveLiveUser(req, res)) return;
  next();
}

/**
 * للمسارات العامة المقصودة (مثل قراءة الإعدادات العامة):
 * بلا توكن → يمر بدون مستخدم (req.user = undefined)،
 * وبتوكن صالح → تُحمَّل الهوية الحية،
 * وبتوكن فاسد/منتهٍ/لمستخدم معطّل → 401 (لا تجاوز صامت).
 * هذا الاختياري لا يمنح أي صلاحية بذاته؛ البوابات downstream تقرر.
 */
export function optionalAuthMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = undefined;
    return next();
  }
  if (!resolveLiveUser(req, res)) return;
  next();
}
