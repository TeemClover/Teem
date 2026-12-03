/* /api/xvisor-who?ref=CODE
   ชื่อเจ้าของรหัสแนะนำ ให้คู่หู X-VISOR ยืนยันชื่อพี่ และให้ระบบรับไฟล์ตั้งชื่อแฟ้มของพี่
   ใช้ชื่อที่หน้า /share/stat จำไว้ก่อน ไม่มีหรือเก่าแล้วค่อยถามหน้าสมัคร buy.xircle.health (ที่เดียวกับตอนพิมพ์รหัสในหน้า register)
   ผล status: valid (มีชื่อ) · not_found (รหัสผิด) · company (CLOVERX รหัสกลางของบริษัท) · error (ถามไม่สำเร็จ ลองใหม่) */
import { createHash } from 'node:crypto';
import { database } from './_lib/core.js';
import { cleanRef, createShareStatStore, ensureShareStatSchema } from './_lib/share-stat.js';

const HOURLY_LIMIT = 120;
const hash = value => createHash('sha256').update(value).digest('hex');

export function createHandler({ connect = database, ensure = ensureShareStatSchema, store = createShareStatStore } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Methods', 'GET'); res.statusCode = 204; return res.end(); }
    if (req.method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });

    const raw = req.query?.ref ?? new URL(req.url, 'https://localhost').searchParams.get('ref');
    const ref = cleanRef(raw);
    if (!ref) return reply(400, { ok: false, error: 'BAD_REF' });
    if (ref === 'CLOVERX') return reply(200, { ok: true, ref, status: 'company', name: '', role: '' });

    try {
      const sql = connect();
      await ensure(sql);
      // กันยิงไล่เดารหัส: ต่อ IP ไม่เกิน 120 ครั้งต่อชั่วโมง (เก็บแค่ hash ใช้ถังเดียวกับสถิติ)
      const hour = new Date().toISOString().slice(0, 13);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const limits = await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at) VALUES($1,1,now()+interval '2 hours')
        ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1 WHERE mc_share_stat_limits.hits<$2 RETURNING hits`,
      [hash(`who-limit|${hour}|${ip}`), HOURLY_LIMIT]);
      if (!limits.length) return reply(429, { ok: false, error: 'TOO_MANY' });
      const found = (await store(sql).names([ref]))[ref] || { status: 'pending', name: '', role: '' };
      const status = found.status === 'pending' ? 'error' : found.status;
      return reply(200, { ok: true, ref, status, name: status === 'valid' ? found.name : '', role: status === 'valid' ? found.role : '' });
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-who', event: 'error', code: error?.code || 'STORAGE_UNAVAILABLE' }));
      return reply(503, { ok: false, error: 'STORAGE_UNAVAILABLE' });
    }
  };
}

export default createHandler();
