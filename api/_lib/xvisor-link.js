/* เชื่อมแอป AI ของสมาชิก (ChatGPT, Claude) กับ myClover ID: OAuth 2.1 แบบสั้นที่สุดที่แอปพวกนี้ใช้
   - อนุญาตด้วยการกดปุ่มบนเว็บเราเท่านั้น แอปไม่เคยเห็นอีเมลหรือรหัสผ่าน ได้แค่กุญแจของเรื่องคลิป
   - ส่งกุญแจกลับได้เฉพาะที่อยู่ของ ChatGPT กับ Claude ที่เขียนไว้ข้างล่าง ที่อยู่อื่นปฏิเสธทั้งหมด
   - ในฐานข้อมูลเก็บแค่ลายนิ้วมือ (sha256) ของกุญแจ กุญแจจริงอยู่ที่แอปฝั่งเดียว */
import { createHash, randomBytes } from 'node:crypto';

export const SITE = 'https://www.myclover.com';
export const RESOURCE = `${SITE}/mcp`;
export const SCOPE = 'clips';
const HOUR = 3600000, CODE_TTL = 5 * 60000, REFRESH_TTL = 90 * 24 * HOUR, GRACE = 60000;

export const LINK_TABLES = [
  `CREATE TABLE IF NOT EXISTS mc_ai_codes (
    code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, app TEXT NOT NULL, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL,
    challenge TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS mc_ai_links (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, app TEXT NOT NULL, client_id TEXT NOT NULL,
    access_hash TEXT NOT NULL UNIQUE, access_until TIMESTAMPTZ NOT NULL,
    refresh_hash TEXT NOT NULL UNIQUE, refresh_until TIMESTAMPTZ NOT NULL, old_refresh_hash TEXT, turned_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), used_at TIMESTAMPTZ)`,
  'CREATE INDEX IF NOT EXISTS idx_mc_ai_links_user ON mc_ai_links(user_id)',
];
export async function ensureLinks(sql) { for (const q of LINK_TABLES) await sql.query(q); }

const hash = v => createHash('sha256').update(String(v)).digest('hex');
const key = () => randomBytes(32).toString('base64url');
export class LinkError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

// the only places a key may be sent to, each with the name the person sees
const APPS = [
  ['ChatGPT', /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]{1,120})$/],
  ['Claude', /^https:\/\/claude\.(?:ai|com)\/api\/mcp\/auth_callback$/],
];
export const appOf = uri => (typeof uri === 'string' && APPS.find(([, rule]) => rule.test(uri))?.[0]) || '';

/* The question the app asks. A wrong address or client is never answered by a redirect, only shown on our own page. */
export function readAsk(q = {}) {
  const one = name => (typeof q[name] === 'string' ? q[name] : '');
  const ask = { app: appOf(one('redirect_uri')), redirectUri: one('redirect_uri'), clientId: one('client_id'), state: one('state'), challenge: one('code_challenge') };
  if (!ask.app || !ask.clientId || ask.clientId.length > 500 || ask.state.length > 2000) throw new LinkError('BAD_APP');
  if (one('response_type') !== 'code' || one('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(ask.challenge)) throw new LinkError('BAD_ASK');
  if (one('resource') && one('resource').replace(/\/$/, '') !== RESOURCE) throw new LinkError('BAD_ASK');
  return ask;
}
const back = (ask, values) => { const u = new URL(ask.redirectUri); for (const [k, v] of Object.entries({ ...values, iss: SITE, ...(ask.state ? { state: ask.state } : {}) })) u.searchParams.set(k, v); return u.href; };
export const refuse = ask => back(ask, { error: 'access_denied' });

export async function allow(sql, userId, ask, now = Date.now()) {
  const code = key();
  await sql.query('DELETE FROM mc_ai_codes WHERE expires_at < now()');
  await sql.query('INSERT INTO mc_ai_codes(code_hash,user_id,app,client_id,redirect_uri,challenge,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [hash(code), userId, ask.app, ask.clientId, ask.redirectUri, ask.challenge, new Date(now + CODE_TTL).toISOString()]);
  return back(ask, { code });
}

const answer = (access, refresh) => ({ access_token: access, token_type: 'Bearer', expires_in: HOUR / 1000, refresh_token: refresh, scope: SCOPE });
export async function trade(sql, body = {}, now = Date.now()) {
  const at = ms => new Date(now + ms).toISOString(), access = key(), refresh = key();
  if (body.resource && String(body.resource).replace(/\/$/, '') !== RESOURCE) throw new LinkError('invalid_target');
  if (body.grant_type === 'authorization_code') {
    // taken out of the table before it is looked at, so one code can never be used twice
    const row = (await sql.query('DELETE FROM mc_ai_codes WHERE code_hash=$1 RETURNING user_id,app,client_id,redirect_uri,challenge,expires_at', [hash(body.code)]))[0];
    const proof = createHash('sha256').update(String(body.code_verifier || '')).digest('base64url');
    if (!row || new Date(row.expires_at).getTime() <= now || row.client_id !== body.client_id || row.redirect_uri !== body.redirect_uri || row.challenge !== proof) throw new LinkError('invalid_grant');
    // one link for each app: connecting again replaces the old one
    await sql.query('DELETE FROM mc_ai_links WHERE user_id=$1 AND app=$2', [row.user_id, row.app]);
    await sql.query('INSERT INTO mc_ai_links(id,user_id,app,client_id,access_hash,access_until,refresh_hash,refresh_until) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomBytes(12).toString('hex'), row.user_id, row.app, row.client_id, hash(access), at(HOUR), hash(refresh), at(REFRESH_TTL)]);
    return answer(access, refresh);
  }
  if (body.grant_type === 'refresh_token') {
    // a new pair every time; the last one still works for a minute, in case the answer was lost on the way
    const old = hash(body.refresh_token);
    const rows = await sql.query(`UPDATE mc_ai_links SET access_hash=$1,access_until=$2,old_refresh_hash=refresh_hash,refresh_hash=$3,refresh_until=$4,turned_at=$5
      WHERE client_id=$6 AND refresh_until > $5 AND (refresh_hash=$7 OR (old_refresh_hash=$7 AND turned_at > $8)) RETURNING id`,
    [hash(access), at(HOUR), hash(refresh), at(REFRESH_TTL), at(0), String(body.client_id || ''), old, at(-GRACE)]);
    if (!rows.length) throw new LinkError('invalid_grant');
    return answer(access, refresh);
  }
  throw new LinkError('unsupported_grant_type');
}

export async function whoHolds(sql, header) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(String(header || ''))?.[1];
  if (!token) return null;
  return (await sql.query(`UPDATE mc_ai_links k SET used_at=now() FROM mc_accounts a WHERE k.access_hash=$1 AND k.access_until > now() AND a.id=k.user_id
    RETURNING a.id,a.display_name,a.member_no,k.app`, [hash(token)]))[0] || null;
}
export const linksOf = async (sql, userId) => (await sql.query('SELECT id,app,created_at,used_at FROM mc_ai_links WHERE user_id=$1 AND refresh_until > now() ORDER BY created_at DESC', [userId]))
  .map(r => ({ id: r.id, app: r.app, at: new Date(r.created_at).toISOString(), used: r.used_at ? new Date(r.used_at).toISOString() : '' }));
export const cut = (sql, userId, id) => sql.query('DELETE FROM mc_ai_links WHERE user_id=$1 AND id=$2 RETURNING id', [userId, String(id || '')]);

export const resourceCard = () => ({ resource: RESOURCE, authorization_servers: [SITE], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'myClover X-VISOR', resource_documentation: `${SITE}/xvisor/connect/` });
export const serverCard = () => ({
  issuer: SITE, authorization_endpoint: `${SITE}/xvisor/connect/`, token_endpoint: `${SITE}/mcp/token`, registration_endpoint: `${SITE}/mcp/register`,
  response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'], client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true, scopes_supported: [SCOPE],
});
// nothing to remember: the address list above decides who may receive a key, not the id
export function register(body = {}) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [], app = appOf(uris[0]);
  if (!uris.length || uris.length > 5 || !uris.every(u => appOf(u) === app && app)) throw new LinkError('invalid_redirect_uri');
  return { client_id: `myclover-${app.toLowerCase()}`, client_name: app, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE };
}
