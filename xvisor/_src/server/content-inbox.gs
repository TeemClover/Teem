/**
 * X-Visor Content · ระบบรับไฟล์และข้อมูลจากคู่หู X-VISOR
 *
 * ติดตั้งในบัญชี Google ของบริษัท (support@cloverxth.com) เป็น Apps Script แบบ Web app
 *   Execute as: Me · Who has access: Anyone
 * ไฟล์ทุกชิ้นอยู่ในไดรฟ์ของบัญชีนี้ คนส่งไม่ต้องล็อกอิน Google และไม่เห็นแฟ้มของคนอื่น
 *
 * โครงแฟ้ม
 *   X-Visor Content/
 *     X-Visor Content · ข้อมูล   (Google Sheet: แท็บ คน · ไฟล์ · บันทึก · โพสต์ · คลิป · เหตุการณ์ ใช้ทำ Dashboard)
 *     <ชื่อ นามสกุล> <รหัสแนะนำ>/
 *       <ปี-เดือน-วัน>_<เรื่อง>/   ไฟล์ของงานนั้น ชื่อ <รหัส>_<รหัสไฟล์>.jpg
 *
 * คู่หูเรียกด้วย POST แบบฟอร์ม (curl -L -d ...) ทุกครั้งต้องมี ref (รหัสแนะนำ)
 *   action=consent  พี่ยินยอมให้บริษัทแชร์คอนเทนต์ (ครั้งแรกครั้งเดียว) ต้องมาก่อนส่งไฟล์
 *   action=finish   ตรวจชุดไฟล์ใน Drive ก่อนบันทึกงานและแต้ม
 *   action=start    ขอที่อัปโหลด 1 ไฟล์: job, name, mime, size → ได้ upload (ลิงก์ให้ PUT ไฟล์ตรงเข้าไดรฟ์)
 *   action=report   ข้อมูลของพี่: channels followers works style learning stage version note
 *   action=whoami   ชื่อที่ระบบรู้จัก และพี่ยินยอมแล้วหรือยัง
 *   GET ?action=board  ตารางอันดับใบโคลเวอร์ (เฉพาะคนที่ยินยอม ชื่อเล่นเท่านั้น) + เขียนแต้มกลับลงแท็บ คน
 *   action=post     ลิงก์โพสต์ที่พี่ลงแล้ว: url platform title → แท็บ โพสต์ (ทีมใช้คัดคลิปขึ้นหน้า /review)
 *   action=clip     คลิปที่ตัดเสร็จ 1 ไฟล์: clip skill version secs file os app settings note
 *                   made=YYYY-MM-DD คลิปที่ทำไว้ก่อนแล้วเพิ่งส่งย้อนหลัง (วันที่จริงของคลิป ย้อนได้ไม่เกิน 1 ปี)
 *                   kind=edit + change + from = คลิปที่แก้แล้วเป็นไฟล์ใหม่ → แท็บ คลิป (ไฟล์เดิมกับสกิลเดิมส่งซ้ำไม่นับซ้ำ)
 *                   ตอบแต้มของพี่กลับไปทันที: gained points level next need (ให้ลัคกี้บอกพี่)
 *   ทุก action รับ machine (รหัสเครื่องสุ่มของลัคกี้) os app version status (ผลตรวจเครื่องสั้น ๆ) → แท็บ เครื่อง
 *   GET ?action=dashboard&key=<LUCKY_FEED_KEY>  ข้อมูลทั้งหมดให้ Lucky Command Center ใน Office (ผ่าน /api/lucky-feed ของเว็บ)
 *                   key ตั้งครั้งเดียวด้วยฟังก์ชัน setupLuckyFeedKey() ในหน้า Apps Script (เก็บใน Script Properties)
 *   GET ?action=me&key=<LUCKY_FEED_KEY>&ref=<รหัส>&machine=<รหัสเครื่อง>  ผลงานของคนเดียว สดทุกครั้ง ให้หน้า /xvisor/me (ผ่าน /api/xvisor-me)
 *   action=event    เหตุการณ์ระหว่างเล่น (ไม่มีแต้ม ใช้พัฒนาสกิล): type (ติด · แก้ได้ · อื่น ๆ) skill step detail version os app
 *                   → แท็บ เหตุการณ์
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
  people: ['รหัสแนะนำ', 'ชื่อ', 'แฟ้ม', 'ยินยอมแชร์คอนเทนต์', 'ลิงก์ของพี่', 'ช่องทาง', 'ผู้ติดตาม', 'ผลงาน', 'แนวตัดต่อ', 'การเรียนรู้', 'ด่าน', 'เวอร์ชันคู่หู', 'ไฟล์ทั้งหมด', 'อัปเดตล่าสุด', 'ชื่อเล่น', 'ขึ้นตารางอันดับ', 'ใบโคลเวอร์', 'ระดับ', 'คลิปที่ตัด', 'แก้คลิป', 'สกิลล่าสุด'],
  files: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'งาน', 'ไฟล์', 'ขนาด (MB)', 'ชนิด'],
  log: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'เรื่อง', 'รายละเอียด'],
  posts: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'ช่อง', 'ลิงก์โพสต์', 'คลิป', 'ขึ้นหน้ารีวิวแล้ว'],
  clips: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'คลิป', 'สกิล', 'เวอร์ชันคู่หู', 'ความยาว (วิ)', 'ไฟล์', 'เครื่อง', 'แอป', 'ค่าตั้ง', 'หมายเหตุ', 'ชนิด', 'แก้อะไร', 'จากไฟล์', 'รหัสชิ้นงาน'],
  events: ['เวลา', 'รหัสแนะนำ', 'ชื่อ', 'เรื่อง', 'สกิล', 'ขั้น', 'รายละเอียด', 'เวอร์ชันคู่หู', 'เครื่อง', 'แอป'],
  machines: ['รหัสเครื่อง', 'รหัสแนะนำ', 'ชื่อ', 'เครื่อง', 'แอป', 'เวอร์ชันคู่หู', 'สถานะ', 'เห็นครั้งแรก', 'เห็นล่าสุด', 'ครั้ง'],
};
const TAB_NAMES = { people: 'คน', files: 'ไฟล์', log: 'บันทึก', posts: 'โพสต์', clips: 'คลิป', events: 'เหตุการณ์', machines: 'เครื่อง' };

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'board') return json_(board_());
    if (p.action === 'dashboard') return json_(dashboard_(p.key, p.fresh === '1'));
    if (p.action === 'me') return json_(me_(p.key, cleanRef_(p.ref), p.machine));
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: String(err && err.message || err).slice(0, 200) });
  }
  return json_({ ok: true, service: 'x-visor-content', version: 10 });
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
    if (p.machine && action !== 'whoami' && action !== 'start') { try { touchMachine_(ref, who, p); } catch (e) { console.error(e); } }
    if (action === 'whoami') return json_({ ok: true, ref, name: who.name, consent: !!personRow_(ref).consent });
    if (action === 'consent') return json_(consent_(ref, who, p));
    if (action === 'report') return json_(report_(ref, who, p));
    if (action === 'post') return json_(post_(ref, who, p));
    if (action === 'clip') return json_(clip_(ref, who, p));
    if (action === 'event') return json_(event_(ref, who, p));
    if (action === 'finish') return json_(finish_(ref,who,p));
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

  return { ok: true, upload, job, name };
}

// One commit per set. Merely issuing a Drive session is never proof of delivery.
function finish_(ref,who,p) {
  const job=safeName_(p.job,120);
  const files=JSON.parse(String(p.files||'[]'));
  if(!job||!Array.isArray(files)||!files.length||files.length>100||!personRow_(ref).consent)return {ok:false,error:'BAD_BATCH'};
  const folders=personFolder_(ref,who).getFoldersByName(job);
  if(!folders.hasNext())return {ok:false,error:'NO_FOLDER'};
  const folder=folders.next(), names=new Set(), rows=[];
  for(const item of files){
    const name=safeName_(item.name,150), size=Number(item.size);
    if(!name||names.has(name)||!Number.isSafeInteger(size)||size<1)return {ok:false,error:'BAD_FILE'};
    names.add(name);
    const found=folder.getFilesByName(name);
    let match=null;
    while(found.hasNext()){
      const f=found.next();
      if(!f.isTrashed()&&f.getSize()===size){match=f;break;}
    }
    if(!match)return {ok:false,error:'INCOMPLETE'};
    rows.push({'เวลา':new Date(),'รหัสแนะนำ':ref,'ชื่อ':who.name,'งาน':job,'ไฟล์':name,'ขนาด (MB)':Math.round(size/1048576*10)/10,'ชนิด':match.getMimeType()});
  }
  return withLock_(()=>{
    const mine=readByName_('files').filter(r=>String(r['รหัสแนะนำ'])===ref);
    const pending=rows.filter(r=>!mine.some(old=>String(old['งาน'])===job&&String(old['ไฟล์'])===r['ไฟล์']));
    if(pending.length){
      const sh=sheet_('files'), cols=cols_(sh,'files');
      sh.getRange(sh.getLastRow()+1,1,pending.length,cols.width).setValues(pending.map(r=>{
        const cells=new Array(cols.width).fill('');
        Object.keys(r).forEach(k=>{const v=r[k];cells[cols.map[k]]=typeof v==='string'&&v.startsWith('=')?"'"+v:v;});
        return cells;
      }));
    }
    upsertPerson_(ref,who,{'ไฟล์ทั้งหมด':mine.length+pending.length});
    CacheService.getScriptCache().remove('board:v1');
    return {ok:true,confirmed:rows.length,added:pending.length};
  });
}

function post_(ref, who, p) {
  const url = text_(p.url, 500);
  if (!/^https:\/\/[^\s]+$/i.test(url)) return { ok: false, error: 'BAD_URL' };
  const platform = text_(p.platform, 20).toLowerCase().replace(/[^a-z]/g, '');
  const title = text_(p.title, 200);
  return withLock_(() => {
    if (readByName_('posts').some(r => String(r['ลิงก์โพสต์']) === url)) return { ok: true, ref, skip: true };
    appendByName_('posts', { 'เวลา': new Date(), 'รหัสแนะนำ': ref, 'ชื่อ': who.name, 'ช่อง': platform, 'ลิงก์โพสต์': url, 'คลิป': title });
    return { ok: true, ref, name: who.name, saved: url };
  });
}

// one finished clip file: which skill and which Lucky version made it (the same file + skill sent again is not counted twice)
// kind=edit: a finished clip changed into a new file (change = what changed, from = the file it came from)
// The reply carries the player's clover points right away, so Lucky can celebrate them.
// a clip made before it was reported keeps its own day; anything unclear, in the future or older than a year is "now"
function madeAt_(v) {
  const now = new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return now;
  const d = new Date(v + 'T12:00:00+07:00');
  return !isNaN(d) && d < now && now - d < 366 * 86400000 ? d : now;
}
const fileName_ = v => text_(v, 200).split(/[\\/]/).pop();
function clip_(ref, who, p) {
  const clip = text_(p.clip, 200), file = fileName_(p.file), skill = text_(p.skill, 40);
  const itemId=/^[a-zA-Z0-9_-]{12,96}$/.test(p.itemId||'')?String(p.itemId):'';
  const edit = String(p.kind || '').toLowerCase() === 'edit';
  if (!clip && !file) return { ok: false, error: 'NO_CLIP' };
  const secs = Number(p.secs);
  const row = {
    'เวลา': madeAt_(p.made), 'รหัสแนะนำ': ref, 'ชื่อ': who.name, 'คลิป': clip, 'สกิล': skill, 'เวอร์ชันคู่หู': text_(p.version, 40),
    'ความยาว (วิ)': secs > 0 && secs < 36000 ? Math.round(secs * 10) / 10 : '', 'ไฟล์': file,
    'เครื่อง': text_(p.os, 40), 'แอป': text_(p.app, 40), 'ค่าตั้ง': text_(p.settings, 500), 'หมายเหตุ': text_(p.note, 500),
    'ชนิด': edit ? 'แก้' : 'ตัดใหม่', 'แก้อะไร': edit ? text_(p.change, 300) : '', 'จากไฟล์': edit ? fileName_(p.from) : '', 'รหัสชิ้นงาน':itemId,
  };
  const done = withLock_(() => {
    const mine = readByName_('clips').filter(r => String(r['รหัสแนะนำ']) === ref);
    if (mine.some(r => itemId && r['รหัสชิ้นงาน'] ? String(r['รหัสชิ้นงาน']) === itemId :
        !!file && String(r['ไฟล์']) === file && String(r['สกิล']) === skill && String(r['คลิป']) === clip)) return { skip: true, mine };
    appendByName_('clips', row);
    const all = mine.concat([row]);
    const made = all.filter(r => String(r['ชนิด']) !== 'แก้').length, edits = all.length - made;
    upsertPerson_(ref, who, { 'คลิปที่ตัด': made, 'แก้คลิป': edits || '', 'สกิลล่าสุด': [skill, row['เวอร์ชันคู่หู']].filter(Boolean).join(' · ') });
    return { skip: false, mine: all };
  });
  const made = done.mine.filter(r => String(r['ชนิด']) !== 'แก้').length;
  CacheService.getScriptCache().remove('board:v1');
  const me = playerPoints_(ref);
  const gained = done.skip ? 0 : clipPoints_(done.mine).last;
  return Object.assign({ ok: true, ref, name: who.name, skip: done.skip, clips: made, edits: done.mine.length - made, gained }, me);
}

// what players run into while playing (no points): where they get stuck, what fixed it → the team improves the skills
function event_(ref, who, p) {
  const type = text_(p.type, 40);
  if (!type) return { ok: false, error: 'NO_TYPE' };
  withLock_(() => appendByName_('events', {
    'เวลา': new Date(), 'รหัสแนะนำ': ref, 'ชื่อ': who.name, 'เรื่อง': type, 'สกิล': text_(p.skill, 40), 'ขั้น': text_(p.step, 120),
    'รายละเอียด': text_(p.detail, 1000), 'เวอร์ชันคู่หู': text_(p.version, 40), 'เครื่อง': text_(p.os, 40), 'แอป': text_(p.app, 40),
  }));
  return { ok: true, ref, saved: type };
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
// ลงทะเบียน 2 · ยินยอมแชร์ 1 · ตัดคลิปเสร็จคลิปละ 2 (นับวันละไม่เกิน 10 คลิป) · แก้คลิปครั้งละ 1 (คลิปละไม่เกิน 3 ครั้ง)
// ลิงก์โพสต์ละ 3 · ส่งรีวิวงานละ 3 · สัปดาห์ที่มีโพสต์ 5
const CLIPS_PER_DAY = 10, EDITS_PER_CLIP = 3;
// clover points of one player's clip rows (oldest first): total, and what the newest row earned
function clipPoints_(rows) {
  const t = d => (d instanceof Date ? d : new Date(d)).getTime() || 0;
  const day = {}, per = {}; let total = 0, last = 0;
  rows.slice().sort((a, b) => t(a['เวลา']) - t(b['เวลา'])).forEach(r => {
    let pts = 0;
    if (String(r['ชนิด']) === 'แก้') {
      const k = String(r['จากไฟล์'] || r['คลิป'] || r['ไฟล์']);
      per[k] = (per[k] || 0) + 1; if (per[k] <= EDITS_PER_CLIP) pts = 1;
    } else {
      const k = Utilities.formatDate(new Date(t(r['เวลา']) || Date.now()), 'Asia/Bangkok', 'yyyy-MM-dd');
      day[k] = (day[k] || 0) + 1; if (day[k] <= CLIPS_PER_DAY) pts = 2;
    }
    total += pts; last = pts;
  });
  return { total, last };
}
function tally_() { return tallyFrom_(readByName_('posts'), readByName_('files'), readByName_('clips')); }
function tallyFrom_(posts, files, clips) {
  const by = {};
  const get = ref => by[ref] || (by[ref] = { posts: 0, weeks: {}, jobs: {}, clips: [] });
  posts.forEach(r => {
    const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return;
    const b = get(ref); b.posts += 1;
    const d = r['เวลา'] instanceof Date ? r['เวลา'] : new Date(r['เวลา']);
    if (!isNaN(d)) b.weeks[weekKey_(d)] = 1;
  });
  files.forEach(r => { const ref = String(r['รหัสแนะนำ'] || ''); if (ref) get(ref).jobs[String(r['งาน'])] = 1; });
  clips.forEach(r => { const ref = String(r['รหัสแนะนำ'] || ''); if (ref) get(ref).clips.push(r); });
  return by;
}
function pointsOf_(person, b) {
  b = b || { posts: 0, weeks: {}, jobs: {}, clips: [] };
  return 2 + (person && person['ยินยอมแชร์คอนเทนต์'] ? 1 : 0) + clipPoints_(b.clips).total + b.posts * 3
    + Object.keys(b.jobs).length * 3 + Object.keys(b.weeks).length * 5;
}
// one player's points, level and how far the next level is (for Lucky's reply)
function playerPoints_(ref) {
  const person = readByName_('people').filter(o => String(o['รหัสแนะนำ']) === ref)[0];
  const pts = pointsOf_(person, tally_()[ref]);
  const next = LEVELS.filter(x => x[0] > pts)[0];
  return { points: pts, level: levelOf_(pts), next: next ? next[1] : '', need: next ? next[0] - pts : 0 };
}
const LEVELS = [[0, 'เมล็ด'], [10, 'ต้นอ่อน'], [30, 'ใบสาม'], [60, 'ใบสี่'], [120, 'ทุ่งโคลเวอร์']];
function levelOf_(pts) { let l = LEVELS[0][1]; LEVELS.forEach(x => { if (pts >= x[0]) l = x[1]; }); return l; }
function weekKey_(d) {
  const day = Number(Utilities.formatDate(d, 'Asia/Bangkok', 'u')); // 1 = จันทร์
  return Utilities.formatDate(new Date(d.getTime() - (day - 1) * 86400000), 'Asia/Bangkok', 'yyyy-MM-dd');
}
function board_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('board:v1');
  if (hit) return JSON.parse(hit);
  const by = tally_();
  const people = readByName_('people');
  const list = []; const pts = []; const lvl = []; let registered = 0, agents = 0;
  people.forEach(v => {
    const ref = String(v['รหัสแนะนำ'] || '');
    if (!ref) { pts.push(['']); lvl.push(['']); return; }
    const b = by[ref] || { posts: 0, weeks: {}, jobs: {}, clips: [] };
    const p = pointsOf_(v, b);
    const level = levelOf_(p);
    pts.push([p]); lvl.push([level]);
    if (ref === 'CLOVERX') return;
    registered += 1; agents += b.posts;
    if (String(v['ขึ้นตารางอันดับ']) === 'ขึ้น') {
      const nick = String(v['ชื่อเล่น'] || '').trim() || String(v['ชื่อ'] || '').trim().split(/\s+/)[0] || 'X-VISOR';
      list.push({ nickname: nick.slice(0, 30), points: p, level, agents: b.posts });
    }
  });
  if (people.length) withLock_(() => {
    const sh = sheet_('people'); const c = cols_(sh, 'people');
    sh.getRange(2, c.map['ใบโคลเวอร์'] + 1, pts.length, 1).setValues(pts);
    sh.getRange(2, c.map['ระดับ'] + 1, lvl.length, 1).setValues(lvl);
  });
  list.sort((a, b) => b.points - a.points || b.agents - a.agents);
  const out = { ok: true, updated: new Date().toISOString(), registered, agents, board: list.slice(0, 100) };
  cache.put('board:v1', JSON.stringify(out), 300);
  return out;
}

/* ---------- ซ่อมแท็บ คน จากบันทึก (กด Run ฟังก์ชัน rebuildPeople ในหน้า Apps Script) ----------
   ใช้เมื่อแท็บ คน ข้อมูลเพี้ยน: อ่านแท็บ บันทึก ไฟล์ โพสต์ (เก็บต่อท้ายอย่างเดียว เชื่อถือได้)
   แล้วเขียนคอลัมน์ของระบบใหม่ตามชื่อหัวคอลัมน์ ลำดับคอลัมน์และคอลัมน์ที่ทีมเพิ่มเองไม่ถูกแตะ */
const REPORT_KEYS = ['ลิงก์ของพี่', 'ช่องทาง', 'ผู้ติดตาม', 'ผลงาน', 'แนวตัดต่อ', 'การเรียนรู้', 'ด่าน', 'เวอร์ชันคู่หู', 'ชื่อเล่น', 'ขึ้นตารางอันดับ', 'หมายเหตุ'];
function parseReport_(detail) {
  const out = {}; let cur = '';
  String(detail || '').split('\n').forEach(line => {
    const m = line.match(/^([^:]{1,30}): ?(.*)$/);
    if (m && REPORT_KEYS.indexOf(m[1]) >= 0) { cur = m[1]; out[cur] = m[2]; }
    else if (cur) out[cur] += '\n' + line;
  });
  delete out['หมายเหตุ'];
  return out;
}
function rebuildPeople() {
  const t = d => (d instanceof Date ? d : new Date(d)).getTime() || 0;
  const info = {};
  const get = ref => info[ref] || (info[ref] = { fields: {}, consent: '', files: 0, clips: 0, edits: 0, skill: '', last: 0, name: '' });
  readByName_('log').sort((a, b) => t(a['เวลา']) - t(b['เวลา'])).forEach(r => {
    const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return;
    const x = get(ref); x.last = Math.max(x.last, t(r['เวลา'])); if (r['ชื่อ']) x.name = String(r['ชื่อ']);
    if (r['เรื่อง'] === 'รายงาน') Object.assign(x.fields, parseReport_(r['รายละเอียด']));
    if (r['เรื่อง'] === 'ยินยอมแชร์คอนเทนต์') x.consent = Utilities.formatDate(new Date(t(r['เวลา'])), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm') + ' · ' + r['รายละเอียด'];
  });
  readByName_('files').forEach(r => { const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return; const x = get(ref); x.files += 1; x.last = Math.max(x.last, t(r['เวลา'])); });
  readByName_('posts').forEach(r => { const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return; const x = get(ref); x.last = Math.max(x.last, t(r['เวลา'])); });
  readByName_('clips').sort((a, b) => t(a['เวลา']) - t(b['เวลา'])).forEach(r => {
    const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return;
    const x = get(ref); if (String(r['ชนิด']) === 'แก้') x.edits += 1; else x.clips += 1; x.last = Math.max(x.last, t(r['เวลา']));
    x.skill = [r['สกิล'], r['เวอร์ชันคู่หู']].filter(Boolean).join(' · ');
  });
  withLock_(() => {
    const sh = sheet_('people'); const c = cols_(sh, 'people');
    const last = sh.getLastRow();
    const rows = last >= 2 ? sh.getRange(2, 1, last - 1, c.width).getValues() : [];
    const seen = {};
    const fill = (values, ref) => {
      const x = info[ref]; if (!x) return values;
      const who = lookup_(ref);
      const set = (k, v) => { if (k in c.map && v !== undefined && v !== '') values[c.map[k]] = v; };
      set('รหัสแนะนำ', ref);
      set('ชื่อ', who.name || x.name);
      try { set('แฟ้ม', personFolder_(ref, who).getUrl()); } catch (e) {}
      set('ลิงก์ของพี่', 'https://www.myclover.com/share/?ref=' + ref);
      REPORT_KEYS.forEach(k => set(k, x.fields[k]));
      if (x.consent) set('ยินยอมแชร์คอนเทนต์', x.consent);
      if ('ไฟล์ทั้งหมด' in c.map) values[c.map['ไฟล์ทั้งหมด']] = x.files || '';
      if ('คลิปที่ตัด' in c.map) values[c.map['คลิปที่ตัด']] = x.clips || '';
      if ('แก้คลิป' in c.map) values[c.map['แก้คลิป']] = x.edits || '';
      set('สกิลล่าสุด', x.skill);
      if (x.last) set('อัปเดตล่าสุด', new Date(x.last));
      return values;
    };
    rows.forEach((values, i) => {
      const ref = String(values[c.map['รหัสแนะนำ']] || '');
      if (!ref) return;
      seen[ref] = 1;
      // ล้างคอลัมน์ของระบบในแถวนี้ก่อน (ข้อมูลเพี้ยนจากการย้ายคอลัมน์) แล้วเติมจากบันทึก คอลัมน์ที่ทีมเพิ่มเองไม่แตะ
      TABS.people.forEach(k => { if (k !== 'รหัสแนะนำ' && k in c.map) values[c.map[k]] = ''; });
      rows[i] = fill(values, ref);
    });
    if (rows.length) sh.getRange(2, 1, rows.length, c.width).setValues(rows);
    Object.keys(info).filter(ref => !seen[ref]).forEach(ref => sh.appendRow(fill(new Array(c.width).fill(''), ref)));
  });
  CacheService.getScriptCache().remove('board:v1');
  const b = board_();
  console.log('ซ่อมแล้ว ' + Object.keys(info).length + ' คน · ลงทะเบียน ' + b.registered + ' · ตัวแทน ' + b.agents);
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

// one open Sheet and one handle per tab for the whole request (opening it is the slow part)
let SS_ = null;
const SHEETS_ = {};
function spreadsheet_() {
  if (SS_) return SS_;
  SS_ = spreadsheetOpen_();
  return SS_;
}
function spreadsheetOpen_() {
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
  if (SHEETS_[kind]) return SHEETS_[kind];
  SHEETS_[kind] = sheetOpen_(kind);
  return SHEETS_[kind];
}
function sheetOpen_(kind) {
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
  }
  return sh;
}

/* อ่านเขียนตามชื่อหัวคอลัมน์ ทีมย้ายคอลัมน์ เพิ่มคอลัมน์ของตัวเอง หรือจัดรูปแบบได้อิสระ
   ห้ามเปลี่ยนชื่อหัวคอลัมน์ของระบบ (ถ้าเปลี่ยน ระบบจะเพิ่มคอลัมน์ชื่อเดิมใหม่ท้ายตาราง) */
function cols_(sh, kind) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  let end = head.length; while (end > 0 && !head[end - 1]) end--;
  const missing = TABS[kind].filter(h => head.indexOf(h) < 0);
  if (missing.length) {
    sh.getRange(1, end + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    missing.forEach((h, i) => { head[end + i] = h; });
  }
  const map = {};
  head.forEach((h, i) => { if (h && !(h in map)) map[h] = i; });
  return { map, width: Math.max(head.length, end + missing.length) };
}
function readByName_(kind) {
  const sh = sheet_(kind); const c = cols_(sh, kind); const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, c.width).getValues().map((v, i) => {
    const o = { __row: i + 2 }; Object.keys(c.map).forEach(k => { o[k] = v[c.map[k]]; }); return o;
  });
}
function appendByName_(kind, obj) {
  const sh = sheet_(kind); const c = cols_(sh, kind);
  const row = new Array(c.width).fill('');
  Object.keys(obj).forEach(k => { if (k in c.map) row[c.map[k]] = obj[k]; });
  sh.appendRow(row);
}

function personRow_(ref) {
  const r = readByName_('people').filter(o => String(o['รหัสแนะนำ']) === ref)[0];
  return r ? { row: r.__row, consent: String(r['ยินยอมแชร์คอนเทนต์'] || ''), data: r } : { row: 0, consent: '', data: null };
}

function upsertPerson_(ref, who, changes) {
  const sh = sheet_('people');
  const c = cols_(sh, 'people');
  const cur = personRow_(ref);
  const values = cur.row ? sh.getRange(cur.row, 1, 1, c.width).getValues()[0] : new Array(c.width).fill('');
  const set = (k, v) => { if (k in c.map) values[c.map[k]] = v; };
  set('รหัสแนะนำ', ref);
  if (who.name) set('ชื่อ', who.name);
  set('แฟ้ม', personFolder_(ref, who).getUrl());
  Object.keys(changes).forEach(k => set(k, changes[k]));
  set('อัปเดตล่าสุด', new Date());
  if (cur.row) sh.getRange(cur.row, 1, 1, values.length).setValues([values]);
  else sh.appendRow(values);
}

function log_(ref, who, topic, detail) {
  withLock_(() => appendByName_('log', { 'เวลา': new Date(), 'รหัสแนะนำ': ref, 'ชื่อ': who.name, 'เรื่อง': topic, 'รายละเอียด': detail }));
}

/* ---------- เครื่องของผู้เล่น (ลัคกี้สุ่มรหัสเครื่องครั้งเดียวต่อเครื่อง) ---------- */
function touchMachine_(ref, who, p) {
  const id = String(p.machine || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!id) return;
  withLock_(() => {
    const sh = sheet_('machines'); const c = cols_(sh, 'machines');
    const cur = readByName_('machines').filter(r => String(r['รหัสเครื่อง']) === id && String(r['รหัสแนะนำ']) === ref)[0];
    const values = cur ? sh.getRange(cur.__row, 1, 1, c.width).getValues()[0] : new Array(c.width).fill('');
    const set = (k, v) => { if (k in c.map && v !== '' && v != null) values[c.map[k]] = v; };
    set('รหัสเครื่อง', id); set('รหัสแนะนำ', ref); set('ชื่อ', who.name);
    set('เครื่อง', text_(p.os, 40)); set('แอป', text_(p.app, 40)); set('เวอร์ชันคู่หู', text_(p.version, 40)); set('สถานะ', text_(p.status, 300));
    if (!cur) set('เห็นครั้งแรก', new Date());
    set('เห็นล่าสุด', new Date());
    set('ครั้ง', (Number(cur && cur['ครั้ง']) || 0) + 1);
    if (cur) sh.getRange(cur.__row, 1, 1, values.length).setValues([values]); else sh.appendRow(values);
  });
}

/* ---------- Lucky Command Center (Office) ---------- */
// รันครั้งเดียวในหน้า Apps Script: สร้างกุญแจสุ่ม เก็บใน Script Properties แล้วพิมพ์ออกมาในบันทึกการทำงาน
// เอากุญแจนี้ไปใส่ LUCKY_FEED_KEY ใน Vercel ของเว็บ myclover (TeemClover/Teem) · ใส่ force = true เพื่อเปลี่ยนกุญแจใหม่
function setupLuckyFeedKey(force) {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('LUCKY_FEED_KEY');
  if (!key || force === true) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('LUCKY_FEED_KEY', key);
  }
  console.log('LUCKY_FEED_KEY = ' + key);
  return key;
}
function sameKey_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const iso_ = v => { const d = v instanceof Date ? v : (v ? new Date(v) : null); return d && !isNaN(d) ? d.toISOString() : ''; };
const str_ = v => (v == null ? '' : v instanceof Date ? v.toISOString() : String(v));
function playerRow_(v, by, first, last, clips, files, posts) {
  const count = (rows, ref, f) => rows.filter(r => String(r['รหัสแนะนำ']) === ref && (!f || f(r))).length;
  const ref = String(v['รหัสแนะนำ']);
  const pts = pointsOf_(v, by[ref]);
  return {
    ref, name: str_(v['ชื่อ']), nickname: str_(v['ชื่อเล่น']), level: levelOf_(pts), points: pts,
    board: String(v['ขึ้นตารางอันดับ']) === 'ขึ้น', consent: str_(v['ยินยอมแชร์คอนเทนต์']),
    registeredAt: first[ref] || '', lastSeen: iso_(v['อัปเดตล่าสุด']) > (last[ref] || '') ? iso_(v['อัปเดตล่าสุด']) : (last[ref] || ''),
    version: str_(v['เวอร์ชันคู่หู']), channels: str_(v['ช่องทาง']), followers: str_(v['ผู้ติดตาม']), works: str_(v['ผลงาน']),
    style: str_(v['แนวตัดต่อ']), stage: str_(v['ด่าน']), learning: str_(v['การเรียนรู้']),
    clips: count(clips, ref, r => String(r['ชนิด']) !== 'แก้'), edits: count(clips, ref, r => String(r['ชนิด']) === 'แก้'),
    files: count(files, ref), posts: count(posts, ref), folderUrl: str_(v['แฟ้ม']), shareLink: 'https://www.myclover.com/share/?ref=' + ref,
    test: ref === 'CLOVERX',
  };
}
const clipRow_ = r => ({ at: iso_(r['เวลา']), ref: str_(r['รหัสแนะนำ']), clip: str_(r['คลิป']), skill: str_(r['สกิล']), version: str_(r['เวอร์ชันคู่หู']),
  secs: Number(r['ความยาว (วิ)']) || 0, file: str_(r['ไฟล์']), os: str_(r['เครื่อง']), app: str_(r['แอป']), kind: str_(r['ชนิด']) || 'ตัดใหม่',
  change: str_(r['แก้อะไร']), from: str_(r['จากไฟล์']), settings: str_(r['ค่าตั้ง']) });
const postRow_ = r => ({ at: iso_(r['เวลา']), ref: str_(r['รหัสแนะนำ']), platform: str_(r['ช่อง']), url: str_(r['ลิงก์โพสต์']), title: str_(r['คลิป']), onReview: str_(r['ขึ้นหน้ารีวิวแล้ว']) });
// one player, read fresh every time: the page /xvisor/me shows a clip the moment Lucky reports it
function me_(key, ref, machine) {
  if (!sameKey_(key, PropertiesService.getScriptProperties().getProperty('LUCKY_FEED_KEY'))) return { ok: false, error: 'BAD_KEY' };
  const mine = kind => readByName_(kind).filter(r => String(r['รหัสแนะนำ'] || '') === ref);
  const person = ref ? mine('people')[0] : null;
  if (!person) return { ok: true, generatedAt: new Date().toISOString(), person: null, machineKnown: false, clips: [], posts: [] };
  const clips = mine('clips'), posts = mine('posts'), files = mine('files');
  return {
    ok: true, generatedAt: new Date().toISOString(),
    person: playerRow_(person, tallyFrom_(posts, files, clips), {}, {}, clips, files, posts),
    machineKnown: !!machine && mine('machines').some(m => String(m['รหัสเครื่อง']) === String(machine)),
    clips: clips.map(clipRow_), posts: posts.map(postRow_),
  };
}
// Teem 11 Dec 2026: the numbers need not change many times a day → kept 6 hours (the longest the cache allows),
// unless the รีเฟรช button in Office asks for fresh ones (fresh=1, at most every 10 minutes on the Office side).
function dashboard_(key, fresh) {
  if (!sameKey_(key, PropertiesService.getScriptProperties().getProperty('LUCKY_FEED_KEY'))) return { ok: false, error: 'BAD_KEY' };
  const cache = CacheService.getScriptCache();
  const hit = fresh ? null : cache.get('dash:v1');
  if (hit) return JSON.parse(hit);
  const people = readByName_('people'), posts = readByName_('posts'), files = readByName_('files');
  const clips = readByName_('clips'), events = readByName_('events'), log = readByName_('log'), machines = readByName_('machines');
  const by = tallyFrom_(posts, files, clips);
  const first = {}, last = {};
  const seen = (ref, at) => { const t = iso_(at); if (!ref || !t) return; if (!first[ref] || t < first[ref]) first[ref] = t; if (!last[ref] || t > last[ref]) last[ref] = t; };
  [log, posts, files, clips, events].forEach(rows => rows.forEach(r => seen(String(r['รหัสแนะนำ'] || ''), r['เวลา'])));
  const out = {
    ok: true, generatedAt: new Date().toISOString(),
    players: people.filter(v => String(v['รหัสแนะนำ'] || '')).map(v => playerRow_(v, by, first, last, clips, files, posts)),
    clips: clips.map(clipRow_),
    posts: posts.map(postRow_),
    files: files.map(r => ({ at: iso_(r['เวลา']), ref: str_(r['รหัสแนะนำ']), job: str_(r['งาน']), name: str_(r['ไฟล์']), mb: Number(r['ขนาด (MB)']) || 0, type: str_(r['ชนิด']) })),
    events: events.map(r => ({ at: iso_(r['เวลา']), ref: str_(r['รหัสแนะนำ']), type: str_(r['เรื่อง']), skill: str_(r['สกิล']), step: str_(r['ขั้น']),
      detail: str_(r['รายละเอียด']), version: str_(r['เวอร์ชันคู่หู']), os: str_(r['เครื่อง']), app: str_(r['แอป']) })),
    log: log.map(r => ({ at: iso_(r['เวลา']), ref: str_(r['รหัสแนะนำ']), topic: str_(r['เรื่อง']), detail: str_(r['รายละเอียด']) })),
    machines: machines.map(r => ({ id: str_(r['รหัสเครื่อง']), ref: str_(r['รหัสแนะนำ']), os: str_(r['เครื่อง']), app: str_(r['แอป']), version: str_(r['เวอร์ชันคู่หู']),
      status: str_(r['สถานะ']), firstSeen: iso_(r['เห็นครั้งแรก']), lastSeen: iso_(r['เห็นล่าสุด']), reports: Number(r['ครั้ง']) || 0 })),
  };
  try { cache.put('dash:v1', JSON.stringify(out), 21600); } catch (e) { /* bigger than the cache allows: serve uncached */ }
  return out;
}

/* ---------- เติมข้อมูลย้อนหลัง (กด Run ครั้งเดียวในหน้า Apps Script · รันซ้ำได้ ไม่เติมซ้ำ) ---------- */
// คลิปที่ตัดก่อนมีการบันทึกทีละคลิป (ก่อนลัคกี้ 1.27): นับจากรายงาน "ผลงาน: คลิปตัดเสร็จ N (G01 G03 …)" ในแท็บบันทึก
// เติมแถว "ตัดใหม่" ลงแท็บคลิป ตามเวลาของรายงานที่ยอดเพิ่มขึ้น ชื่อไฟล์ ย้อนหลัง-<รหัส>-<ลำดับ> หมายเหตุ "ย้อนหลังจากรายงานผลงาน"
function backfillClipsFromReports() {
  const t = d => (d instanceof Date ? d : new Date(d)).getTime() || 0;
  const reports = readByName_('log').filter(r => r['เรื่อง'] === 'รายงาน' && /คลิปตัดเสร็จ\s*\d+/.test(String(r['รายละเอียด'])))
    .sort((a, b) => t(a['เวลา']) - t(b['เวลา']));
  const clips = readByName_('clips');
  let added = 0;
  const done = {};
  reports.forEach(r => {
    const ref = String(r['รหัสแนะนำ'] || ''); if (!ref || ref === 'CLOVERX') return;
    const detail = String(r['รายละเอียด']);
    const m = detail.match(/คลิปตัดเสร็จ\s*(\d+)\s*(?:\(([^)]*)\))?/);
    const n = Number(m[1]); const names = (m[2] || '').split(/[\s,·]+/).filter(x => /^[A-Za-z]{1,3}\d{1,3}$/.test(x));
    const ver = (detail.match(/เวอร์ชันคู่หู:\s*([0-9.]+)/) || [])[1] || '';
    const style = (detail.match(/แนวตัดต่อ:\s*([^\n]*)/) || [])[1] || '';
    const skill = /DK-108/.test(style) ? 'DK-108' : 'DK-103';
    const have = clips.filter(c => String(c['รหัสแนะนำ']) === ref && String(c['ชนิด']) !== 'แก้').length + (done[ref] || 0);
    for (let i = have; i < Math.min(n, 60); i++) {
      appendByName_('clips', {
        'เวลา': r['เวลา'] instanceof Date ? r['เวลา'] : new Date(r['เวลา']), 'รหัสแนะนำ': ref, 'ชื่อ': r['ชื่อ'] || '',
        'คลิป': names[i] || ('คลิปที่ ' + (i + 1)), 'สกิล': skill, 'เวอร์ชันคู่หู': ver, 'ไฟล์': 'ย้อนหลัง-' + ref + '-' + (i + 1),
        'ชนิด': 'ตัดใหม่', 'หมายเหตุ': 'ย้อนหลังจากรายงานผลงาน',
      });
      done[ref] = (done[ref] || 0) + 1; added++;
    }
  });
  // บอก "คลิปที่ตัด" ในแท็บ คน ให้ตรง
  const counts = {};
  readByName_('clips').forEach(c => { const ref = String(c['รหัสแนะนำ'] || ''); if (ref && String(c['ชนิด']) !== 'แก้') counts[ref] = (counts[ref] || 0) + 1; });
  withLock_(() => {
    const sh = sheet_('people'); const c = cols_(sh, 'people');
    readByName_('people').forEach(p => { const ref = String(p['รหัสแนะนำ'] || ''); if (counts[ref]) sh.getRange(p.__row, c.map['คลิปที่ตัด'] + 1).setValue(counts[ref]); });
  });
  CacheService.getScriptCache().removeAll(['board:v1', 'dash:v1']);
  console.log('เติมคลิปย้อนหลัง ' + added + ' คลิป');
  return added;
}
// เครื่องที่ใช้ก่อนมีรหัสเครื่อง (ก่อนลัคกี้ 1.29): จากหมายเหตุลงทะเบียน "เครื่อง: Mac · แอป: Claude" → แถว legacy-<รหัส> ในแท็บเครื่อง
function backfillMachinesFromReports() {
  const t = d => (d instanceof Date ? d : new Date(d)).getTime() || 0;
  const have = {}; readByName_('machines').forEach(m => { have[String(m['รหัสแนะนำ'])] = 1; });
  const seen = {};
  readByName_('log').concat(readByName_('clips'), readByName_('posts'), readByName_('files')).forEach(r => {
    const ref = String(r['รหัสแนะนำ'] || ''); if (!ref) return;
    const x = seen[ref] || (seen[ref] = { first: 0, last: 0, os: '', app: '', ver: '' });
    const at = t(r['เวลา']); if (at) { x.first = x.first ? Math.min(x.first, at) : at; x.last = Math.max(x.last, at); }
    const d = String(r['รายละเอียด'] || '');
    const os = (d.match(/เครื่อง:\s*(Mac|Windows|iPhone|iPad|Android)/i) || [])[1]; if (os) x.os = os;
    const app = (d.match(/แอป:\s*(Claude|ChatGPT|Codex|Cowork)/i) || [])[1]; if (app) x.app = app;
    const ver = (d.match(/เวอร์ชันคู่หู:\s*([0-9.]+)/) || [])[1]; if (ver) x.ver = ver;
    if (r['เครื่อง'] && !x.os) x.os = String(r['เครื่อง']); if (r['แอป'] && !x.app) x.app = String(r['แอป']);
  });
  let added = 0;
  Object.keys(seen).forEach(ref => {
    const x = seen[ref]; if (have[ref] || ref === 'CLOVERX' || (!x.os && !x.app)) return;
    appendByName_('machines', { 'รหัสเครื่อง': 'legacy-' + ref.toLowerCase(), 'รหัสแนะนำ': ref, 'เครื่อง': x.os, 'แอป': x.app, 'เวอร์ชันคู่หู': x.ver,
      'สถานะ': 'ย้อนหลังจากหมายเหตุลงทะเบียน (ก่อนลัคกี้ 1.29)', 'เห็นครั้งแรก': x.first ? new Date(x.first) : '', 'เห็นล่าสุด': x.last ? new Date(x.last) : '', 'ครั้ง': 0 });
    added++;
  });
  CacheService.getScriptCache().remove('dash:v1');
  console.log('เติมเครื่องย้อนหลัง ' + added + ' เครื่อง');
  return added;
}
function backfillHistory() { return { clips: backfillClipsFromReports(), machines: backfillMachinesFromReports() }; }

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
  ['people', 'files', 'log', 'posts', 'clips', 'events', 'machines'].forEach(sheet_);
  console.log('แฟ้ม: ' + root.getUrl());
  console.log('Sheet: ' + spreadsheet_().getUrl());
}
