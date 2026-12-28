import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './authMiddleware';
import { db } from '../database/db';

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'current_password',
  'new_password',
  'currentPassword',
  'newPassword',
  'salt',
]);

function scrubBody(body: any): any {
  if (body === null || body === undefined) return body;
  if (Array.isArray(body)) return body.map(scrubBody);
  if (typeof body === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(body)) {
      out[k] = SENSITIVE_KEYS.has(k) ? '[redacted]' : scrubBody(v);
    }
    return out;
  }
  return body;
}

export function auditMiddleware(action: string, entity: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const originalSend = res.send;

    res.send = function (body?: any): Response {
      if (res.statusCode >= 200 && res.statusCode < 300 && req.user) {
        try {
          db.createAuditLog({
            user_id: req.user.id,
            username: req.user.username,
            action,
            entity,
            entity_id: req.params.id || req.body?.id?.toString() || undefined,
            details: {
              method: req.method,
              url: req.originalUrl,
              params: req.params,
              query: req.query,
              body: req.method !== 'GET' ? scrubBody(req.body) : undefined,
            },
            ip_address: req.ip || req.socket.remoteAddress,
          });
        } catch (e) {
          console.error('[AuditMiddleware] Error writing audit log:', e);
        }
      }
      return originalSend.call(this, body);
    };

    next();
  };
}
