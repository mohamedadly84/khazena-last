import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const LEGACY_KNOWN_SECRET = 'treasury_v1_1_0_stable_jwt_super_secret_key_2026';

/**
 * سر توقيع JWT:
 *  1) من `.env` ‏(JWT_SECRET) إن وُجد وكان قوياً وغير معروف.
 *  2) وإلا يُولَّد عشوائياً ويُحفظ مرة واحدة في data/.jwt_secret (بصلاحيات مقيدة)
 *     ثم يُعاد استخدامه في كل تشغيل على نفس الجهاز/البيانات.
 * السر القديم المعروف من الكود لا يُقبل أبداً بعد اليوم.
 */
function resolveJwtSecret(): string {
  const fromEnv = (process.env.JWT_SECRET || '').trim();
  if (fromEnv && fromEnv !== LEGACY_KNOWN_SECRET && fromEnv.length >= 32) {
    return fromEnv;
  }

  const secretFile = path.join(process.cwd(), 'data', '.jwt_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32 && existing !== LEGACY_KNOWN_SECRET) return existing;
    }
  } catch (_) {}

  const generated = crypto.randomBytes(48).toString('hex');
  try {
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    fs.writeFileSync(secretFile, generated + '\n', { encoding: 'utf-8', mode: 0o600 });
    console.log('[Security] تم توليد JWT_SECRET عشوائي وحفظه محلياً في data/.jwt_secret');
  } catch (e) {
    console.error('[Security] تعذر حفظ JWT_SECRET المحلي، سيُستخدم سر مؤقت لهذه الجلسة فقط:', e);
  }
  return generated;
}

export const env = {
  PORT: process.env.PORT || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || 'postgresql://treasury:***@localhost:5432/treasury_db',
  JWT_SECRET: resolveJwtSecret(),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',
  // كلمة المرور الأولية لحساب admin عند إنشاء قاعدة فارغة:
  // من البيئة إن وُجدت، وإلا تُولَّد قوية وتُطبع في الكونسول مرة واحدة.
  ADMIN_INITIAL_PASSWORD: (process.env.ADMIN_INITIAL_PASSWORD || '').trim(),
};
