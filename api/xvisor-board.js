/* /api/xvisor-board  ตารางอันดับใบโคลเวอร์ของ X-VISOR (หน้า /xvisor/board/)
   อ่านจากระบบรับไฟล์ X-Visor Content (Apps Script ?action=board) ซึ่งนับแต้มจากสิ่งที่ส่งเข้าระบบจริง
   และส่งกลับเฉพาะคนที่ยินยอมขึ้นตาราง: ชื่อเล่น แต้ม ระดับ จำนวนคลิปที่โพสต์ (ฟิลด์ agents · ไม่มีชื่อจริง ไม่มีรหัส) */
import { INBOX_URL } from './xvisor-send.js';

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

export function shape(data) {
  if (!data || data.ok !== true) return null;
  const board = (Array.isArray(data.board) ? data.board : []).slice(0, 100).map(r => ({
    nickname: clean(r.nickname, 30) || 'X-VISOR',
    points: Math.max(0, Math.floor(Number(r.points) || 0)),
    level: clean(r.level, 20),
    agents: Math.max(0, Math.floor(Number(r.agents) || 0)),
  }));
  return {
    ok: true,
    updated: clean(data.updated, 40),
    registered: Math.max(0, Math.floor(Number(data.registered) || 0)),
    agents: Math.max(0, Math.floor(Number(data.agents) || 0)),
    board,
  };
}

export function createHandler({ fetchImpl = globalThis.fetch } = {}) {
  return async (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body, cache) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', cache || 'no-store');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    try {
      const r = await fetchImpl(`${INBOX_URL}?action=board`, { redirect: 'follow' });
      const out = shape(await r.json());
      if (!out) return reply(502, { ok: false, error: 'INBOX_ERROR' });
      return reply(200, out, 'public, s-maxage=300, stale-while-revalidate=600');
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-board', event: 'error', message: String(error?.message || error).slice(0, 120) }));
      return reply(502, { ok: false, error: 'INBOX_UNAVAILABLE' });
    }
  };
}

export default createHandler();
