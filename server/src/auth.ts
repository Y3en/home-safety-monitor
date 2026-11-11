import crypto from 'node:crypto';
import type { RequestHandler } from 'express';

/** เทียบสตริงแบบ constant-time (ผ่าน hash ก่อนเพื่อให้ความยาวเท่ากัน) */
function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** ตรวจ Bearer token ของอุปกรณ์ (ใช้กับ POST /telemetry เท่านั้น) */
export function bearerAuth(expectedToken: string): RequestHandler {
  return (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match && match[1] !== undefined && safeEqual(match[1].trim(), expectedToken)) {
      next();
      return;
    }
    res.set('WWW-Authenticate', 'Bearer');
    res.status(401).json({ ok: false, error: 'unauthorized' });
  };
}
