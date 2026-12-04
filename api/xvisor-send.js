/* /api/xvisor-send  (POST จากหน้า /xvisor/send/ เท่านั้น)
   ทางส่งข้อมูลของ X-VISOR ที่ใช้ AI แบบแชต (ChatGPT, Claude บนเว็บหรือมือถือ) ซึ่งรันคำสั่ง curl ไม่ได้
   ลัคกี้ส่งลิงก์หน้า /xvisor/send/?ref=…&post=… ให้พี่กด → พี่ติ๊กยินยอม กดส่ง → API นี้ส่งต่อเข้าระบบรับไฟล์ X-Visor Content
   (Apps Script ในบัญชี support@) ด้วยคำสั่งเดียวกับที่ลัคกี้บนคอมใช้: report (ลงทะเบียน เปิดแฟ้ม "ชื่อ รหัส") · consent · post */
import { createHash } from 'node:crypto';
import { database } from './_lib/core.js';
import { cleanRef, ensureShareStatSchema, sameOrigin } from './_lib/share-stat.js';

// บรรทัด send: ใน https://raw.githubusercontent.com/TeemClover/xvisor/main/LATEST.md (ถ้าเปลี่ยนที่ส่ง แก้ที่นี่ด้วย)
export const INBOX_URL = 'https://script.google.com/macros/s/AKfycbx_LEO1yjj_Rmi9arXsQ54B58FTgigbFA7CP0dLQISKDZnL-teuts9K51bSPf1bKy4E/exec';
const HOURLY_LIMIT = 30;
const MAX_POSTS = 10;
const hash = value => createHash('sha256').update(value).digest('hex');
const text = (value, max) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const lines = (value, max) => String(value == null ? '' : value).replace(/\r/g, '').split('\n').map(l => text(l, 300)).filter(Boolean).join('\n').slice(0, max);

export function platformOf(url) {
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)(facebook\.com|fb\.watch|fb\.com)$/.test(host)) return 'facebook';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return 'youtube';
  if (/(^|\.)threads\.(net|com)$/.test(host)) return 'threads';
  if (/(^|\.)line\.me$/.test(host)) return 'line';
  return 'other';
}

export function validate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ref = cleanRef(raw.ref);
  if (!ref || ref === 'CLOVERX') return null;
  const posts = [...new Set((Array.isArray(raw.posts) ? raw.posts : []).map(p => text(p, 500)))]
    .filter(p => /^https:\/\/[^\s]+$/i.test(p) && platformOf(p)).slice(0, MAX_POSTS);
  return {
    ref,
    nickname: text(raw.nickname, 60),
    name: text(raw.name, 120),
    channels: lines(raw.channels, 1000),
    posts,
    consent: raw.consent === true,
    board: raw.board === true,
    app: text(raw.app, 40),
  };
}

export function createHandler({ connect = database, ensure = ensureShareStatSchema, fetchImpl = globalThis.fetch } = {}) {
  async function inbox(params) {
    const res = await fetchImpl(INBOX_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      redirect: 'follow',
    });
    try { return await res.json(); } catch { return { ok: false, error: 'INBOX_UNAVAILABLE' }; }
  }

  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (code, body) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
    if (!sameOrigin(req)) return reply(403, { ok: false, error: 'BAD_ORIGIN' });

    let data;
    try {
      const raw = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? String(req.body) : JSON.stringify(req.body || null);
      if (!raw || Buffer.byteLength(raw) > 8000) return reply(413, { ok: false, error: 'BODY_TOO_LARGE' });
      data = validate(JSON.parse(raw));
    } catch { return reply(400, { ok: false, error: 'INVALID_DATA' }); }
    if (!data) return reply(400, { ok: false, error: 'BAD_REF' });

    try {
      const sql = connect();
      await ensure(sql);
      const hour = new Date().toISOString().slice(0, 13);
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const limits = await sql.query(`INSERT INTO mc_share_stat_limits(bucket,hits,expires_at) VALUES($1,1,now()+interval '2 hours')
        ON CONFLICT(bucket) DO UPDATE SET hits=mc_share_stat_limits.hits+1 WHERE mc_share_stat_limits.hits<$2 RETURNING hits`,
      [hash(`send-limit|${hour}|${ip}`), HOURLY_LIMIT]);
      if (!limits.length) return reply(429, { ok: false, error: 'TOO_MANY' });
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-send', event: 'limit-error', code: error?.code || 'STORAGE_UNAVAILABLE' }));
    }

    try {
      const note = ['ลงทะเบียนผ่านหน้า /xvisor/send', data.nickname && `ชื่อเล่น: ${data.nickname}`, data.name && `ชื่อที่พี่บอก: ${data.name}`, data.app && `แอป: ${data.app}`]
        .filter(Boolean).join(' · ');
      const reg = await inbox({ action: 'report', ref: data.ref, link: `https://www.myclover.com/share/?ref=${data.ref}`, channels: data.channels, nickname: data.nickname, ...(data.board ? { board: 'yes' } : {}), note });
      if (!reg.ok) return reply(reg.error === 'REF_NOT_FOUND' ? 404 : 502, { ok: false, error: reg.error || 'INBOX_ERROR' });
      let consent = false;
      if (data.consent) {
        const c = await inbox({ action: 'consent', ref: data.ref, by: 'พี่ติ๊กยินยอมในหน้า myclover.com/xvisor/send' });
        consent = !!c.ok;
      }
      let saved = 0;
      for (const url of data.posts) {
        const p = await inbox({ action: 'post', ref: data.ref, url, platform: platformOf(url) });
        if (p.ok) saved += 1;
      }
      return reply(200, { ok: true, ref: data.ref, name: reg.name || '', consent, board: data.board, posts: saved });
    } catch (error) {
      console.error(JSON.stringify({ route: 'xvisor-send', event: 'error', message: String(error?.message || error).slice(0, 120) }));
      return reply(502, { ok: false, error: 'INBOX_UNAVAILABLE' });
    }
  };
}

export default createHandler();
