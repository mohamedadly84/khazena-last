import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './authMiddleware';
import { errorResponse } from '../utils/response';
import { userHasPermission } from '../utils/permissions';

/**
 * يتحقق من صلاحية تفصيلية واحدة (أو أي واحدة من قائمة).
 * المدير (ADMIN) يمر دائماً. غير المدير يحتاج الصلاحية مفعّلة صراحة في حسابه.
 */
export function permissionMiddleware(requiredPermission: string | string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return errorResponse(res, 'UNAUTHORIZED', 401, 'لم يتم التحقق من هويتك');
    }

    // كلمة أولية لم تُغيَّر بعد: يُسمح فقط بتغييرها وبجلب الهوية، وكل شيء آخر مؤجل
    const liveMustChange = (req.user as any).must_change_password === true;
    if (liveMustChange) {
      const p = req.path || '';
      const allowedWhileMustChange =
        p.endsWith('/auth/change-password') || p.endsWith('/auth/me') || p.endsWith('/permissions');
      if (!allowedWhileMustChange) {
        return errorResponse(
          res,
          'PASSWORD_CHANGE_REQUIRED',
          403,
          'يجب تغيير كلمة المرور الأولية قبل استخدام النظام'
        );
      }
    }

    if (userHasPermission(req.user, requiredPermission)) {
      return next();
    }

    const label = Array.isArray(requiredPermission) ? requiredPermission.join(' أو ') : requiredPermission;
    return errorResponse(
      res,
      'FORBIDDEN',
      403,
      `غير مصرح لك بالقيام بهذه العملية (تتطلب صلاحية: ${label})`
    );
  };
}
