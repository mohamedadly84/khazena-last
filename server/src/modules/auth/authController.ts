import { Request, Response } from 'express';
import { db } from '../../database/db';
import { generateSalt, hashPasswordWithSalt, verifyPassword } from '../../utils/crypto';
import { signJwt } from '../../utils/jwt';
import { successResponse, errorResponse, errorMessage } from '../../utils/response';

export class AuthController {
  public static async login(req: Request, res: Response) {
    try {
      const { username, password } = req.body;
      if (!username || !password) {
        return errorResponse(res, 'MISSING_CREDENTIALS', 400, 'برجاء تقديم اسم المستخدم وكلمة المرور');
      }

      const user = db.getUserByUsername(username);
      if (!user) {
        return errorResponse(res, 'INVALID_CREDENTIALS', 401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }

      if (!user.active) {
        return errorResponse(res, 'USER_DISABLED', 403, 'حساب المستخدم معطل برمجياً');
      }

      const isMatch = verifyPassword(password, user.salt, user.password_hash);
      if (!isMatch) {
        return errorResponse(res, 'INVALID_CREDENTIALS', 401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }

      const token = signJwt({
        id: user.id,
        username: user.username,
        role: user.role,
        permissions: user.permissions,
        must_change_password: !!user.must_change_password,
      });

      db.createAuditLog({
        user_id: user.id,
        username: user.username,
        action: 'LOGIN',
        entity: 'auth',
        details: { ip: req.ip },
        ip_address: req.ip,
      });

      return successResponse(
        res,
        {
          token,
          user: {
            id: user.id,
            username: user.username,
            role: user.role,
            permissions: user.permissions,
            must_change_password: !!user.must_change_password,
          },
        },
        'تم تسجيل الدخول بنجاح'
      );
    } catch (error: unknown) {
      return errorResponse(res, 'LOGIN_ERROR', 500, errorMessage(error));
    }
  }

  public static async me(req: any, res: Response) {
    if (!req.user) {
      return errorResponse(res, 'UNAUTHORIZED', 401, 'غير مسجل الدخول');
    }

    const user = db.getUserById(req.user.id);
    if (!user) {
      return errorResponse(res, 'USER_NOT_FOUND', 401, 'المستخدم غير موجود');
    }

    return successResponse(res, {
      id: user.id,
      username: user.username,
      role: user.role,
      permissions: user.permissions,
      must_change_password: !!user.must_change_password,
      active: user.active,
      created_at: user.created_at,
    });
  }

  /**
   * تغيير كلمة المرور الخاصة بالمستخدم الحالي (صاحب التوكن).
   * يُستخدم لفرض تغيير الكلمة الأولية (must_change_password) ولأي تغيير ذاتي لاحق.
   * بعد التغيير يُرفع العلم وتُبطل كل التوكنات السابقة عملياً عند الدخول التالي
   * (الهوية الحية تُقرأ من DB في كل طلب، لكن التوكنات القديمة تظل صالحة حتى انتهائها
   * ما لم يُعطَّل الحساب — انظر خطة الإصلاح: إعادة قراءة حية كل طلب).
   */
  public static async changePassword(req: any, res: Response) {
    try {
      if (!req.user) {
        return errorResponse(res, 'UNAUTHORIZED', 401, 'غير مسجل الدخول');
      }
      const { current_password, new_password } = req.body || {};
      if (!current_password || !new_password) {
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'برجاء تقديم كلمة المرور الحالية والجديدة');
      }
      if (String(new_password).length < 8) {
        return errorResponse(res, 'VALIDATION_ERROR', 400, 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
      }
      const user = db.getUserById(req.user.id);
      if (!user) {
        return errorResponse(res, 'USER_NOT_FOUND', 401, 'المستخدم غير موجود');
      }
      if (!verifyPassword(String(current_password), user.salt, user.password_hash)) {
        return errorResponse(res, 'INVALID_CREDENTIALS', 401, 'كلمة المرور الحالية غير صحيحة');
      }
      const salt = generateSalt();
      db.updateUser(user.id, {
        salt,
        password_hash: hashPasswordWithSalt(String(new_password), salt),
        must_change_password: false,
      });
      db.createAuditLog({
        user_id: user.id,
        username: user.username,
        action: 'CHANGE_PASSWORD',
        entity: 'auth',
        details: { ip: req.ip },
        ip_address: req.ip,
      });
      return successResponse(res, { changed: true }, 'تم تغيير كلمة المرور بنجاح — سجّل الدخول من جديد');
    } catch (error: unknown) {
      return errorResponse(res, 'CHANGE_PASSWORD_FAILED', 400, errorMessage(error));
    }
  }
}
