/**
 * X-Visor Content · ระบบรับไฟล์และข้อมูลจากคู่หู X-VISOR
 *
 * ติดตั้งในบัญชี Google ของบริษัท (support@cloverxth.com) เป็น Apps Script แบบ Web app
 *   Execute as: Me · Who has access: Anyone
 * ไฟล์ทุกชิ้นอยู่ในไดรฟ์ของบัญชีนี้ คนส่งไม่ต้องล็อกอิน Google และไม่เห็นแฟ้มของคนอื่น
 *
 * โครงแฟ้ม
 *   X-Visor Content/
 *     X-Visor Content · ข้อมูล   (Google Sheet: แท็บ คน · ไฟล์ · บันทึก ใช้ทำ Dashboard)
 *     <ชื่อ นามสกุล> <รหัสแนะนำ>/
 *       <ปี-เดือน-วัน>_<เรื่อง>/   ไฟล์ของงานนั้น ชื่อ <รหัส>_<รหัสไฟล์>.jpg
 *
 * คู่หูเรียกด้วย POST แบบฟอร์ม (curl -L -d ...) ทุกครั้งต้องมี ref (รหัสแนะนำ)
 *   action=consent  พี่ยินยอมให้บริษัทแชร์คอนเทนต์ (ครั้งแรกครั้งเดียว) ต้องมาก่อนส่งไฟล์
 *   action=start    ขอที่อัปโหลด 1 ไฟล์: job, name, mime, size → ได้ upload (ลิงก์ให้ PUT ไฟล์ตรงเข้าไดรฟ์)
 *   action=report   ข้อมูลของพี่: channels followers works style learning stage version note
 *   action=whoami   ชื่อที่ระบบรู้จัก และพี่ยินยอมแล้วหรือยัง
 *   GET ?action=board  ตารางอันดับใบโคลเวอร์ (เฉพาะคนที่ยินยอม ชื่อเล่นเท่านั้น) + เขียนแต้มกลับลงแท็บ คน
 *   action=post     ลิงก์โพสต์ที่พี่ลงแล้ว: url platform title → แท็บ โพสต์ (ทีมใช้คัดคลิปขึ้นหน้า /review)
 * ใส่ format=text กับ start ได้ลิงก์อัปโหลดเป็นข้อความล้วน (ใช้ใน bash ง่าย)
 *
 * ชื่อพี่ถามจาก https://www.myclover.com/api/xvisor-who (ชื่อในหน้า /share/stat ก่อน ไม่มีค่อยถาม buy.xircle.health)
 */

const ROOT_NAME = 'X-Visor Content';
const SHEET_NAME = 'X-Visor Content · ข้อมูล';
const WHO_URL = 'https://www.myclover.com/api/xvisor-who?ref=';
const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB ต่อไฟล์
const STARTS_PER_HOUR = 400; // ต่อรหัส
const TABS = {
  people: ['รหัสแนะนำ', 'ชื่อ', 'แฟ้ม', 'ยินยอมแชร์คอนเทนต์', 'ลิงก์ของพี่', 'ช่องทาง', 'ผู้ติดตาม', 'ผลงาน', 'แนวตัดต่อ', 'การเรียนรู้', 'ด่าน', 'เวอร์ชันคู่หู', 'ไฟล์ทั้งหมด', 'อัปเดตล่าสุด', 'ชื่อเล่น', 'ขึ้นตารางอันดับ', 'ใบโคลเวอร์', 'ระดับ'],
  files: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'งาน', 'ไฟล์', 'ขนาด (MB)', 'ชนิด'],
  log: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'เรื่อง', 'รายละเอียด'],
  posts: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'ช่อง', 'ลิงก์โพสต์', 'คลิป', 'ขึ้นหน้ารีวิวแล้ว'],
};
const TAB_NAMES = { people: 'คน', files: 'ไฟล์', log: 'บันทึก', posts: 'โพสต์' };

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'board') return json_(board_());
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: String(err && err.message || err).slice(0, 200) });
  }
  return json_({ ok: true, service: 'x-visor-content', version: 3 });
}

function doPost(e) {
  const p = (e && e.parameter) || {};
  try {
    const ref = cleanRef_(p.ref);
    if (!ref) return json_({ ok: false, error: 'BAD_REF' });
    const who = lookup_(ref);
    if (who.status === 'not_found') return json_({ ok: false, error: 'REF_NOT_FOUND', ref });
    if (who.status === 'company' && p.test !== '1') return json_({ ok: false, error: 'COMPANY_REF', ref });
    const action = String(p.action || '');
    if (action === 'whoami') return json_({ ok: true, ref, name: who.name, consent: !!personRow_(ref).consent });
    if (action === 'consent') return json_(consent_(ref, who, p));
    if (action === 'report') return json_(report_(ref, who, p));
    if (action === 'post') return json_(post_(ref, who, p));
    if (action === 'start') {
      const out = start_(ref, who, p);
      if (p.format === 'text') return ContentService.createTextOutput(out.ok ? (out.skip ? 'SKIP' : out.upload) : 'ERROR ' + out.error);
      return json_(out);
    }
    return json_({ ok: false, error: 'BAD_ACTION' });
  } catch (err) {
    console.error(err && err.stack || err);
    const msg = String(err && err.message || err).slice(0, 200);
    if (p.format === 'text') return ContentService.createTextOutput('ERROR ' + msg);
    return json_({ ok: false, error: msg });
  }
}

/* ---------- actions ---------- */

function consent_(ref, who, p) {
  const when = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm');
  const by = text_(p.by, 200) || 'พี่ยืนยันในแชตกับคู่หู';
  withLock_(() => upsertPerson_(ref, who, { 'ยินยอมแชร์คอนเทนต์': when + ' · ' + by }));
  log_(ref, who, 'ยินยอมแชร์คอนเทนต์', by);
  return { ok: true, ref, name: who.name, consent: when };
}

function start_(ref, who, p) {
  const person = personRow_(ref);
  if (!person.consent) return { ok: false, error: 'NEED_CONSENT' };
  const name = safeName_(p.name, 150);
  if (!name) return { ok: false, error: 'BAD_NAME' };
  const size = Math.max(0, Math.floor(Number(p.size) || 0));
  if (size > MAX_BYTES) return { ok: false, error: 'TOO_LARGE' };
  const mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(p.mime || '')) ? String(p.mime) : 'application/octet-stream';
  const job = safeName_(p.job, 120) || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd') + '_ส่งรีวิว';

  const cache = CacheService.getScriptCache();
  const key = 'starts:' + ref + ':' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMddHH');
  const count = Number(cache.get(key) || 0) + 1;
  if (count > STARTS_PER_HOUR) return { ok: false, error: 'TOO_MANY' };
  cache.put(key, String(count), 3700);

  const jobFolder = withLock_(() => child_(personFolder_(ref, who), job));
  // ส่งซ้ำ (เน็ตหลุดแล้วลองใหม่): ชื่อเดิม ขนาดเท่าเดิม ข้ามได้
  const same = jobFolder.getFilesByName(name);
  while (same.hasNext()) {
    const f = same.next();
    if (!f.isTrashed() && size && f.getSize() === size) return { ok: true, skip: true, job, name };
  }

  const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime };
  if (size) headers['X-Upload-Content-Length'] = String(size);
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({ name, parents: [jobFolder.getId()], description: 'X-VISOR ' + ref + ' · ' + who.name }),
    headers,
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('DRIVE_' + res.getResponseCode());
  const all = res.getAllHeaders();
  const upload = all.Location || all.location;
  if (!upload) throw new Error('NO_UPLOAD_URL');

  withLock_(() => {
    sheet_('files').appendRow([new Date(), ref, who.name, job, name, Math.round(size / 1048576 * 10) / 10, mime]);
    const row = personRow_(ref);
    upsertPerson_(ref, who, { 'ไฟล์ทั้งหมด': (Number(row.values && row.values[TABS.people.indexOf('ไฟล์ทั้งหมด')]) || 0) + 1 });
  });
  return { ok: true, upload, job, name };
}

function post_(ref, who, p) {
  const url = text_(p.url, 500);
  if (!/^https:\/\/[^\s]+$/i.test(url)) return { ok: false, error: 'BAD_URL' };
  const platform = text_(p.platform, 20).toLowerCase().replace(/[^a-z]/g, '');
  const title = text_(p.title, 200);
  return withLock_(() => {
    const sh = sheet_('posts');
    const last = sh.getLastRow();
    if (last >= 2) {
      const urls = sh.getRange(2, 5, last - 1, 1).getValues();
      for (let i = 0; i < urls.length; i++) if (String(urls[i][0]) === url) return { ok: true, ref, skip: true };
    }
    sh.appendRow([new Date(), ref, who.name, platform, url, title, '']);
    return { ok: true, ref, name: who.name, saved: url };
  });
}

function report_(ref, who, p) {
  const fields = {
    'ลิงก์ของพี่': text_(p.link, 300),
    'ช่องทาง': text_(p.channels, 2000),
    'ผู้ติดตาม': text_(p.followers, 1000),
    'ผลงาน': text_(p.works, 1000),
    'แนวตัดต่อ': text_(p.style, 2000),
    'การเรียนรู้': text_(p.learning, 2000),
    'ด่าน': text_(p.stage, 200),
    'เวอร์ชันคู่หู': text_(p.version, 40),
    'ชื่อเล่น': text_(p.nickname, 60),
    'ขึ้นตารางอันดับ': p.board === 'yes' ? 'ขึ้น' : p.board === 'no' ? 'ไม่ขึ้น' : '',
  };
  const changed = {};
  Object.keys(fields).forEach(k => { if (fields[k]) changed[k] = fields[k]; });
  withLock_(() => upsertPerson_(ref, who, changed));
  const detail = Object.keys(changed).map(k => k + ': ' + changed[k]).concat(p.note ? ['หมายเหตุ: ' + text_(p.note, 1000)] : []).join('\n');
  log_(ref, who, 'รายงาน', detail || '(ไม่มีข้อมูลใหม่)');
  return { ok: true, ref, name: who.name, saved: Object.keys(changed) };
}

/* ---------- ใบโคลเวอร์ และตารางอันดับ ---------- */
// แต้มนับจากสิ่งที่เข้าระบบจริงเท่านั้น (ตรงกับ lucky-points.md ของชุดสกิล):
// ลงทะเบียน 2 · ยินยอมแชร์ 1 · ลิงก์โพสต์ละ 3 · ส่งรีวิวงานละ 3 · สัปดาห์ที่มีโพสต์ 5
const LEVELS = [[0, 'เมล็ด'], [10, 'ต้นอ่อน'], [30, 'ใบสาม'], [60, 'ใบสี่'], [120, 'ทุ่งโคลเวอร์']];
function levelOf_(pts) { let l = LEVELS[0][1]; LEVELS.forEach(x => { if (pts >= x[0]) l = x[1]; }); return l; }
function weekKey_(d) {
  const day = Number(Utilities.formatDate(d, 'Asia/Bangkok', 'u')); // 1 = จันทร์
  return Utilities.formatDate(new Date(d.getTime() - (day - 1) * 86400000), 'Asia/Bangkok', 'yyyy-MM-dd');
}
function rows_(kind) {
  const sh = sheet_(kind); const last = sh.getLastRow();
  return last >= 2 ? sh.getRange(2, 1, last - 1, TABS[kind].length).getValues() : [];
}

function board_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('board:v1');
  if (hit) return JSON.parse(hit);
  const P = TABS.people; const col = k => P.indexOf(k);
  const by = {};
  const get = ref => by[ref] || (by[ref] = { posts: 0, weeks: {}, jobs: {} });
  rows_('posts').forEach(r => {
    const ref = String(r[1] || ''); if (!ref) return;
    const b = get(ref); b.posts += 1;
    const d = r[0] instanceof Date ? r[0] : new Date(r[0]);
    if (!isNaN(d)) b.weeks[weekKey_(d)] = 1;
  });
  rows_('files').forEach(r => { const ref = String(r[1] || ''); if (ref) get(ref).jobs[String(r[3])] = 1; });
  const people = rows_('people');
  const list = []; const scores = []; let registered = 0, agents = 0;
  people.forEach(v => {
    const ref = String(v[0] || '');
    const b = by[ref] || { posts: 0, weeks: {}, jobs: {} };
    const pts = 2 + (v[col('ยินยอมแชร์คอนเทนต์')] ? 1 : 0) + b.posts * 3 + Object.keys(b.jobs).length * 3 + Object.keys(b.weeks).length * 5;
    const level = levelOf_(pts);
    scores.push(ref ? [pts, level] : ['', '']);
    if (!ref || ref === 'CLOVERX') return;
    registered += 1; agents += b.posts;
    if (String(v[col('ขึ้นตารางอันดับ')]) === 'ขึ้น') {
      const nick = String(v[col('ชื่อเล่น')] || '').trim() || String(v[col('ชื่อ')] || '').trim().split(/\s+/)[0] || 'X-VISOR';
      list.push({ nickname: nick.slice(0, 30), points: pts, level, agents: b.posts });
    }
  });
  if (scores.length) withLock_(() => sheet_('people').getRange(2, col('ใบโคลเวอร์') + 1, scores.length, 2).setValues(scores));
  list.sort((a, b) => b.points - a.points || b.agents - a.agents);
  const out = { ok: true, updated: new Date().toISOString(), registered, agents, board: list.slice(0, 100) };
  cache.put('board:v1', JSON.stringify(out), 300);
  return out;
}

/* ---------- Drive and Sheet ---------- */

function root_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('rootId');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const found = DriveApp.getRootFolder().getFoldersByName(ROOT_NAME);
  const folder = found.hasNext() ? found.next() : DriveApp.getRootFolder().createFolder(ROOT_NAME);
  props.setProperty('rootId', folder.getId());
  return folder;
}

function personFolder_(ref, who) {
  const props = PropertiesService.getScriptProperties();
  const want = (who.name ? who.name + ' ' : '') + ref;
  let folder = null;
  const id = props.getProperty('folder:' + ref);
  if (id) { try { folder = DriveApp.getFolderById(id); if (folder.isTrashed()) folder = null; } catch (e) { folder = null; } }
  if (!folder) {
    const it = root_().getFolders();
    while (it.hasNext()) {
      const f = it.next();
      const n = f.getName();
      if (n === ref || n.slice(-(ref.length + 1)) === ' ' + ref) { folder = f; break; }
    }
  }
  if (!folder) folder = root_().createFolder(want);
  else if (who.name && folder.getName() !== want) folder.setName(want); // รู้ชื่อทีหลัง หรือชื่อเปลี่ยน
  props.setProperty('folder:' + ref, folder.getId());
  return folder;
}

function child_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function spreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('sheetId');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  const root = root_();
  const found = root.getFilesByName(SHEET_NAME);
  let ss;
  if (found.hasNext()) ss = SpreadsheetApp.open(found.next());
  else {
    ss = SpreadsheetApp.create(SHEET_NAME);
    DriveApp.getFileById(ss.getId()).moveTo(root);
  }
  props.setProperty('sheetId', ss.getId());
  return ss;
}

function sheet_(kind) {
  const ss = spreadsheet_();
  let sh = ss.getSheetByName(TAB_NAMES[kind]);
  if (!sh) {
    const names = Object.keys(TAB_NAMES).map(k => TAB_NAMES[k]);
    const only = ss.getSheets();
    // Sheet ใหม่มีแท็บว่าง 1 แท็บ (แผ่น1) ใช้แท็บนั้นเป็นแท็บแรก
    sh = only.length === 1 && only[0].getLastRow() === 0 && names.indexOf(only[0].getName()) < 0
      ? only[0].setName(TAB_NAMES[kind])
      : ss.insertSheet(TAB_NAMES[kind]);
    sh.appendRow(TABS[kind]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, TABS[kind].length).setFontWeight('bold');
  } else if (sh.getLastColumn() < TABS[kind].length) {
    // เวอร์ชันใหม่เพิ่มคอลัมน์ท้ายตาราง: เติมหัวคอลัมน์ให้ครบ
    sh.getRange(1, 1, 1, TABS[kind].length).setValues([TABS[kind]]).setFontWeight('bold');
  }
  return sh;
}

function personRow_(ref) {
  const sh = sheet_('people');
  const last = sh.getLastRow();
  if (last < 2) return { row: 0, consent: '', values: null };
  const refs = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < refs.length; i++) {
    if (String(refs[i][0]) === ref) {
      const values = sh.getRange(i + 2, 1, 1, TABS.people.length).getValues()[0];
      return { row: i + 2, consent: String(values[TABS.people.indexOf('ยินยอมแชร์คอนเทนต์')] || ''), values };
    }
  }
  return { row: 0, consent: '', values: null };
}

function upsertPerson_(ref, who, changes) {
  const sh = sheet_('people');
  const cur = personRow_(ref);
  const values = cur.values ? cur.values.slice() : TABS.people.map(() => '');
  const set = (k, v) => { values[TABS.people.indexOf(k)] = v; };
  set('รหัสแนะนำ', ref);
  if (who.name) set('ชื่อ', who.name);
  set('แฟ้ม', personFolder_(ref, who).getUrl());
  Object.keys(changes).forEach(k => set(k, changes[k]));
  set('อัปเดตล่าสุด', new Date());
  if (cur.row) sh.getRange(cur.row, 1, 1, values.length).setValues([values]);
  else sh.appendRow(values);
}

function log_(ref, who, topic, detail) {
  withLock_(() => sheet_('log').appendRow([new Date(), ref, who.name, topic, detail]));
}

/* ---------- helpers ---------- */

function lookup_(ref) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('who:' + ref);
  if (hit) return JSON.parse(hit);
  let who = { status: 'error', name: '' };
  try {
    const res = UrlFetchApp.fetch(WHO_URL + encodeURIComponent(ref), { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      const d = JSON.parse(res.getContentText());
      who = { status: String(d.status || 'error'), name: String(d.name || '').trim() };
    }
  } catch (e) {}
  if (who.status !== 'error') cache.put('who:' + ref, JSON.stringify(who), who.status === 'valid' ? 21600 : 600);
  return who;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function cleanRef_(v) { return String(v == null ? '' : v).trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32).toUpperCase(); }
function text_(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max); }
function safeName_(v, max) {
  return String(v == null ? '' : v).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, max);
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** กด Run ฟังก์ชันนี้ครั้งแรกในหน้า Apps Script เพื่อให้สิทธิ์ และสร้างแฟ้ม + Sheet ทันที */
function setup() {
  const root = root_();
  ['people', 'files', 'log', 'posts'].forEach(sheet_);
  console.log('แฟ้ม: ' + root.getUrl());
  console.log('Sheet: ' + spreadsheet_().getUrl());
}
