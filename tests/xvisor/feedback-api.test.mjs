import test from 'node:test';
import assert from 'node:assert/strict';
import { createXvisorFeedbackHandler, XVISOR_FEEDBACK_COHORT } from '../../api/_lib/xvisor-feedback.js';

const participant = '171d0f02-bf94-4b8e-8674-22f56731d514';
const answer = (extra = {}) => ({ participantId: participant, name: 'Fixture', before: 2, after: 4,
  takeaways: ['chat', 'folder'], firstClip: 'Fixture first clip', score: 9, feedback: 'f', testimonial: 't', consent: 'anonymous', ...extra });
const post = (body, headers = {}) => ({ method: 'POST', url: '/api/xvisor-feedback', body,
  headers: { host: 'www.myclover.com', origin: 'https://www.myclover.com', 'content-type': 'application/json', ...headers } });
async function invoke(handler, req) {
  const res = { statusCode: 0, headers: {}, raw: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(v = '') { this.raw = v; } };
  await handler(req, res);
  return { ...res, data: res.raw ? JSON.parse(res.raw) : null };
}
// An injected in-memory database only: no DATABASE_URL, no network.
function memory() {
  const rows = new Map();
  return { rows, async query(sql, params = []) {
    if (sql.startsWith('CREATE TABLE')) return [];
    if (sql.startsWith('INSERT INTO xvisor_feedback')) {
      const key = `${params[1]}:${params[3]}`;
      if (!rows.has(key)) rows.set(key, { reference: params[0], score: params[9], before: params[5], after: params[6], name: params[4] });
      return [{ reference: rows.get(key).reference }];
    }
    if (sql.startsWith('SELECT COUNT')) {
      const all = [...rows.values()]; const avg = k => all.length ? all.reduce((s, r) => s + r[k], 0) / all.length : null;
      return [{ count: all.length, score: avg('score'), before: avg('before'), after: avg('after') }];
    }
    throw new Error('unexpected query');
  } };
}

test('stores one answer per participant and keeps the first on retry', async () => {
  const db = memory(); const handler = createXvisorFeedbackHandler({ database: async () => db, now: () => Date.UTC(2026, 11, 1) });
  const first = await invoke(handler, post(answer()));
  assert.equal(first.statusCode, 200); assert.equal(first.data.cohortId, XVISOR_FEEDBACK_COHORT);
  const again = await invoke(handler, post(answer({ score: 1 })));
  assert.equal(again.data.reference, first.data.reference);
  assert.equal([...db.rows.values()][0].score, 9);
});

test('summary returns counts and averages only, never names or text', async () => {
  const db = memory(); const handler = createXvisorFeedbackHandler({ database: async () => db });
  await invoke(handler, post(answer()));
  await invoke(handler, post(answer({ participantId: 'b386782b-04fd-4b03-9af4-e76610b8a561', score: 8, before: 1, after: 5 })));
  const res = await invoke(handler, { method: 'GET', url: '/api/xvisor-feedback?summary=1', headers: {} });
  assert.deepEqual(res.data, { ok: true, cohortId: XVISOR_FEEDBACK_COHORT, count: 2, averageScore: 8.5, averageBefore: 1.5, averageAfter: 4.5 });
  assert.ok(!res.raw.includes('Fixture'));
});

test('rejects other origins, bad scores, unknown takeaways and missing first clip', async () => {
  const handler = createXvisorFeedbackHandler({ database: async () => memory() });
  assert.equal((await invoke(handler, post(answer(), { origin: 'https://evil.example' }))).statusCode, 403);
  assert.equal((await invoke(handler, post(answer({ score: 11 })))).statusCode, 400);
  assert.equal((await invoke(handler, post(answer({ takeaways: ['hack'] })))).statusCode, 400);
  assert.equal((await invoke(handler, post(answer({ firstClip: '  ' })))).statusCode, 400);
  assert.equal((await invoke(handler, post(answer({ consent: 'public' })))).statusCode, 400);
});

test('database failure answers 503 without echoing the answer', async () => {
  const handler = createXvisorFeedbackHandler({ database: async () => ({ query: async () => { throw new Error('Fixture secret text'); } }) });
  const res = await invoke(handler, post(answer()));
  assert.equal(res.statusCode, 503); assert.ok(!res.raw.includes('secret'));
});

test('admin list needs the course admin key and returns every answer', async () => {
  const db = memory();
  db.query = (orig => async (sql, params) => sql.startsWith('SELECT reference') ? [...db.rows.values()].map(r => ({ reference: r.reference, display_name: r.name, before_score: r.before, after_score: r.after, takeaways: ['chat'], first_clip: 'c', score: r.score, feedback: '', testimonial: 't', consent_mode: 'named', created_at: new Date(0) })) : orig(sql, params))(db.query.bind(db));
  const handler = createXvisorFeedbackHandler({ database: async () => db, env: { COURSE_REVIEW_ADMIN_KEY: 'fixture-admin-key' } });
  await invoke(handler, post(answer()));
  const denied = await invoke(handler, { method: 'GET', url: '/api/xvisor-feedback?admin=1', headers: { 'x-admin-key': 'wrong' } });
  assert.equal(denied.statusCode, 401);
  const none = await invoke(handler, { method: 'GET', url: '/api/xvisor-feedback?admin=1', headers: {} });
  assert.equal(none.statusCode, 401);
  const ok = await invoke(handler, { method: 'GET', url: '/api/xvisor-feedback?admin=1', headers: { 'x-admin-key': 'fixture-admin-key' } });
  assert.equal(ok.statusCode, 200); assert.equal(ok.data.answers.length, 1); assert.equal(ok.data.answers[0].name, 'Fixture'); assert.equal(ok.data.answers[0].consent, 'named');
});

test('admin list is closed when no admin key is configured', async () => {
  const handler = createXvisorFeedbackHandler({ database: async () => memory(), env: {} });
  const res = await invoke(handler, { method: 'GET', url: '/api/xvisor-feedback?admin=1', headers: { 'x-admin-key': '' } });
  assert.equal(res.statusCode, 401);
});
