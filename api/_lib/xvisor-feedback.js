import { randomUUID } from 'node:crypto';
import { configuredAdminKeyMatches, sharedCourseAdminDecision } from './course-admin-auth.js';

// Post-class feedback for the X-VISOR classroom (/xvisor/feedback/).
// Same shape as the TheDent course review, without a course login or a TeamBook reward:
// the class is public, so the form only needs a browser-made participant UUID for retries.
// No answers or testimonials are ever returned publicly; GET ?summary=1 gives counts and averages only,
// so a future portfolio card can quote "N learners · x/10" without exposing anyone's words.
export const XVISOR_FEEDBACK_COHORT = 'xvisor-2026-12-01';
export const XVISOR_FEEDBACK_VERSION = 1;
const TAKEAWAYS = new Set(['install', 'chat', 'folder', 'sort', 'script', 'edit', 'cut']);
const CONSENTS = new Set(['private', 'anonymous', 'named']);
const BODY_LIMIT = 16 * 1024;

const SCHEMA = `CREATE TABLE IF NOT EXISTS xvisor_feedback (
  id BIGSERIAL PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  cohort_id TEXT NOT NULL,
  form_version INTEGER NOT NULL,
  participant_id UUID NOT NULL,
  display_name TEXT NOT NULL,
  before_score INTEGER NOT NULL CHECK (before_score BETWEEN 1 AND 5),
  after_score INTEGER NOT NULL CHECK (after_score BETWEEN 1 AND 5),
  takeaways JSONB NOT NULL DEFAULT '[]'::jsonb,
  first_clip TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
  feedback TEXT,
  testimonial TEXT,
  consent_mode TEXT NOT NULL DEFAULT 'private' CHECK (consent_mode IN ('private','anonymous','named')),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (cohort_id, participant_id)
)`;

class RequestError extends Error {
  constructor(status, code, message, field) { super(message); Object.assign(this, { status, code, field }); }
}
const fail = (status, code, message, field) => { throw new RequestError(status, code, message, field); };
function textField(value, field, max, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string') fail(400, 'INVALID_REQUEST', 'ตรวจข้อมูลที่กรอกอีกครั้งครับ', field);
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (clean.length > max || (required && !clean)) fail(400, 'INVALID_REQUEST', 'ตรวจข้อมูลที่กรอกอีกครั้งครับ', field);
  return clean;
}
function integer(value, field, max) {
  if (!Number.isInteger(value) || value < 1 || value > max) fail(400, 'INVALID_REQUEST', 'ตรวจคะแนนที่เลือกอีกครั้งครับ', field);
  return value;
}
export function feedbackSubmission(data) {
  const participantId = textField(data.participantId, 'participantId', 36, true).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(participantId)) {
    fail(400, 'INVALID_REQUEST', 'เปิดแบบสอบถามใหม่แล้วลองอีกครั้งครับ', 'participantId');
  }
  const consent = data.consent === undefined ? 'private' : data.consent;
  if (!CONSENTS.has(consent)) fail(400, 'INVALID_REQUEST', 'เลือกสิทธิ์การใช้คำตอบอีกครั้งครับ', 'consent');
  if (!Array.isArray(data.takeaways) || data.takeaways.length > TAKEAWAYS.size || data.takeaways.some(item => !TAKEAWAYS.has(item))) {
    fail(400, 'INVALID_REQUEST', 'ตรวจหัวข้อที่เลือกอีกครั้งครับ', 'takeaways');
  }
  return {
    participantId, name: textField(data.name, 'name', 80, true),
    before: integer(data.before, 'before', 5), after: integer(data.after, 'after', 5),
    takeaways: [...new Set(data.takeaways)], firstClip: textField(data.firstClip, 'firstClip', 600, true),
    score: integer(data.score, 'score', 10), feedback: textField(data.feedback, 'feedback', 1500),
    testimonial: textField(data.testimonial, 'testimonial', 1000), consent,
  };
}
function sameOrigin(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  if (typeof origin !== 'string' || typeof host !== 'string' || !host || /[\s/\\]/.test(host)) return false;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  return (proto === 'https' || proto === 'http') && origin === `${proto}://${host}`;
}
async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers?.['content-type'] || ''))) fail(415, 'JSON_REQUIRED', 'ส่งข้อมูลเป็น JSON ครับ');
  const length = req.headers?.['content-length'];
  if (length !== undefined && (!/^\d+$/.test(String(length)) || Number(length) > BODY_LIMIT)) fail(413, 'BODY_TOO_LARGE', 'ข้อมูลยาวเกินกำหนดครับ');
  let raw = req.body;
  if (raw === undefined && req[Symbol.asyncIterator]) {
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > BODY_LIMIT) fail(413, 'BODY_TOO_LARGE', 'ข้อมูลยาวเกินกำหนดครับ');
      chunks.push(bytes);
    }
    raw = Buffer.concat(chunks);
  }
  try {
    const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > BODY_LIMIT) fail(413, 'BODY_TOO_LARGE', 'ข้อมูลยาวเกินกำหนดครับ');
    const parsed = JSON.parse(text);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') fail(400, 'INVALID_REQUEST', 'ข้อมูลไม่ถูกรูปแบบครับ');
    return parsed;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    fail(400, 'INVALID_REQUEST', 'ข้อมูลไม่ถูกรูปแบบครับ');
  }
}
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(JSON.stringify(body));
}
async function defaultDatabase() { return (await import('./core.js')).database(); }
const round1 = value => (value == null ? null : Math.round(Number(value) * 10) / 10);

// Same key as the course review admin (/course/admin/reviews/): COURSE_REVIEW_ADMIN_KEY, then the legacy fallback.
function adminAuthorized(req, env) {
  const supplied = req.headers?.['x-admin-key'];
  const shared = sharedCourseAdminDecision(supplied, env);
  return shared === null ? configuredAdminKeyMatches(supplied, env.XTY_ADMIN_PASSWORD) : shared;
}
const iso = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toISOString() : null; };

export function createXvisorFeedbackHandler({ database = defaultDatabase, now = Date.now, env = process.env } = {}) {
  let schemaPromise;
  async function readyDatabase() {
    const sql = await database();
    if (!schemaPromise) schemaPromise = sql.query(SCHEMA).catch(error => { schemaPromise = undefined; throw error; });
    await schemaPromise;
    return sql;
  }
  return async function xvisorFeedback(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    try {
      const method = String(req.method || '').toUpperCase();
      if (method === 'GET' && (/(?:^|[?&])admin=1(?:&|$)/.test(String(req.url || '').split('?')[1] || '') || req.query?.admin === '1')) {
        if (!adminAuthorized(req, env)) fail(401, 'ADMIN_REQUIRED', 'รหัสผู้ดูแลไม่ถูกต้องครับ');
        const sql = await readyDatabase();
        const rows = await sql.query(`SELECT reference,display_name,before_score,after_score,takeaways,first_clip,score,feedback,testimonial,consent_mode,created_at
          FROM xvisor_feedback WHERE cohort_id=$1 ORDER BY created_at DESC, id DESC`, [XVISOR_FEEDBACK_COHORT]);
        const answers = rows.map(row => ({
          id: row.reference, name: row.display_name, before: Number(row.before_score), after: Number(row.after_score),
          takeaways: Array.isArray(row.takeaways) ? row.takeaways : [], firstClip: row.first_clip, score: Number(row.score),
          feedback: row.feedback || '', testimonial: row.testimonial || '', consent: CONSENTS.has(row.consent_mode) ? row.consent_mode : 'private',
          createdAt: iso(row.created_at),
        }));
        return send(res, 200, { ok: true, cohortId: XVISOR_FEEDBACK_COHORT, answers });
      }
      if (method === 'GET') {
        const sql = await readyDatabase();
        const wantsSummary = /(?:^|[?&])summary=1(?:&|$)/.test(String(req.url || '').split('?')[1] || '') || req.query?.summary === '1';
        if (!wantsSummary) return send(res, 200, { ok: true, service: 'xvisor-feedback', cohortId: XVISOR_FEEDBACK_COHORT });
        const rows = await sql.query(`SELECT COUNT(*)::int AS count, AVG(score) AS score, AVG(before_score) AS before, AVG(after_score) AS after
          FROM xvisor_feedback WHERE cohort_id=$1`, [XVISOR_FEEDBACK_COHORT]);
        const row = rows[0] || {};
        return send(res, 200, { ok: true, cohortId: XVISOR_FEEDBACK_COHORT, count: Number(row.count) || 0,
          averageScore: round1(row.score), averageBefore: round1(row.before), averageAfter: round1(row.after) });
      }
      if (method !== 'POST') { res.setHeader('Allow', 'GET, POST'); fail(405, 'METHOD_NOT_ALLOWED', 'วิธีเรียกไม่ถูกต้องครับ'); }
      if (!sameOrigin(req)) fail(403, 'ORIGIN_DENIED', 'ส่งแบบสอบถามจากหน้าเว็บ myClover ครับ');
      const answer = feedbackSubmission(await readBody(req));
      const time = new Date(now());
      const sql = await readyDatabase();
      // The first answers win on retries from the same browser (same participant UUID).
      const rows = await sql.query(`INSERT INTO xvisor_feedback
        (reference,cohort_id,form_version,participant_id,display_name,before_score,after_score,takeaways,first_clip,score,feedback,testimonial,consent_mode,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (cohort_id,participant_id) DO UPDATE SET participant_id=xvisor_feedback.participant_id
        RETURNING reference`, [
        `XV-${randomUUID()}`, XVISOR_FEEDBACK_COHORT, XVISOR_FEEDBACK_VERSION, answer.participantId, answer.name,
        answer.before, answer.after, JSON.stringify(answer.takeaways), answer.firstClip, answer.score,
        answer.feedback || null, answer.testimonial || null, answer.consent, time,
      ]);
      if (!rows[0]) throw new Error('Reference unavailable');
      return send(res, 200, { ok: true, cohortId: XVISOR_FEEDBACK_COHORT, reference: rows[0].reference });
    } catch (error) {
      if (error instanceof RequestError) return send(res, error.status, { ok: false, code: error.code, message: error.message, ...(error.field ? { field: error.field } : {}) });
      // Never log database errors or answers: SQL errors may echo submitted text.
      return send(res, 503, { ok: false, code: 'UNAVAILABLE', message: 'ระบบยังไม่พร้อม คำตอบยังอยู่ในหน้านี้ ลองกดส่งอีกครั้งได้ครับ' });
    }
  };
}

export const handleXvisorFeedback = createXvisorFeedbackHandler();
