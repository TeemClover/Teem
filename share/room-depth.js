import { kindOf, limit, off, pages } from './room-map.js';

const IDLE = 90000;

export function depth(y, height, viewport) {
  if (height <= viewport) return 100;
  if (y <= 0) return 0;
  return y >= height-viewport-1 ? 100 : Math.floor(100*y/(height-viewport));
}

/** ประเภทช่องทางที่มา ตอบได้แค่ชื่อในรายการ ไม่ส่งที่อยู่เว็บหรือลิงก์ออกไป */
export function sourceOf(referrer, agent, host) {
  let from = '';
  try { from = new URL(referrer).hostname.replace(/^www\./,''); } catch { /* เปิดตรง */ }
  if (from && from === String(host).replace(/^www\./,'')) return 'site';
  const seen = [
    ['line',/\bLine\//i,/(^|\.)(line\.me|lin\.ee)$/], ['instagram',/Instagram/i,/(^|\.)instagram\.com$/],
    ['facebook',/FBAN|FBAV|FB_IAB|Messenger/i,/(^|\.)(facebook\.com|messenger\.com|fb\.me)$/],
    ['tiktok',/TikTok|musical_ly|BytedanceWebview/i,/(^|\.)tiktok\.com$/],
    ['youtube',null,/(^|\.)(youtube\.com|youtu\.be)$/], ['search',null,/^(google|bing|duckduckgo)\.|(^|\.)search\.yahoo\./],
  ].find(([,app,site]) => app?.test(agent) || site.test(from));
  return seen ? seen[0] : from ? 'link' : 'direct';
}

export function track(w) {
  const { document: doc, navigator: nav } = w;
  const path = w.location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  const page = Object.keys(pages).find(key => pages[key].path === path);
  if (!page || !w.fetch || !w.crypto?.randomUUID || nav.globalPrivacyControl || nav.doNotTrack === '1') return;
  try { if (w.localStorage?.getItem(off)) return; } catch { /* เบราว์เซอร์ปิดที่เก็บ นับตามปกติ */ }
  // A reload gets a fresh key. No storage, cookies, ref, form values or URLs.
  const view = { page, visit:w.crypto.randomUUID(), depth:0, secs:0, from:sourceOf(doc.referrer, nav.userAgent, w.location.hostname), trail:[] };
  const controls = Object.entries(pages[page].actions);
  const sections = Object.entries(pages[page].sections)
    .map(([key,[selector]]) => ({key, el:doc.querySelector(selector)})).filter(s => s.el);
  const marked = new Set();
  let last = '', sentSecs = 0, timer, frame, dwell;

  // เวลาอ่านจริง: จอเปิดอยู่ และมีการเลื่อน แตะ หรือคลิปเดิน ภายใน 90 วินาทีที่ผ่านมา
  let active = 0, from = null, touched = 0;
  function clock(on = true) {
    const now = w.performance.now();
    if (from != null) active += Math.max(0, Math.min(now, touched+IDLE)-from);
    from = on ? now : null;
    view.secs = Math.min(3600, Math.round(active/1000));
    return now;
  }
  const touch = () => { touched = clock(); };

  function send(final) {
    w.clearTimeout(timer);
    timer = null;
    const key = view.depth+'|'+view.trail.length;
    if (key === last && !(final && view.secs-sentSecs >= 3)) return;
    last = key;
    sentSecs = view.secs;
    w.fetch('/api/share-stat?report=journey', {
      method:'POST', credentials:'omit', referrerPolicy:'origin', keepalive:true,
      headers:{'Content-Type':'application/json'}, body:JSON.stringify(view)
    }).then(r => {
      if (!r.ok && last === key) last = '';
    }).catch(() => { if (last === key) last = ''; });
  }
  function measure() {
    const current = depth(w.scrollY, doc.documentElement.scrollHeight, w.innerHeight);
    view.depth = Math.max(view.depth, current);
    return current;
  }
  function record(code, at) {
    if (view.trail.length < limit) view.trail.push(code + ':' + at);
  }
  const later = () => { timer ??= w.setTimeout(send, last ? 4500 : 650); };
  // เห็นอย่างน้อยหนึ่งในสี่ ทั้งแนวตั้งและแนวนอน (การ์ดที่ยังปัดไปไม่ถึงจึงไม่นับ)
  const shown = (from, to, size, screen) => !(Math.min(screen,to)-Math.max(0,from) < Math.min(size,screen)*0.25);
  function sample() {
    frame = null;
    if (doc.hidden) return;
    const at = measure();
    const now = w.performance.now();
    let wait = Infinity;
    for (const s of sections) {
      if (s.done) continue;
      const r = s.el.getBoundingClientRect();
      if (!r.height || !r.width || !shown(r.top,r.bottom,r.height,w.innerHeight) || !shown(r.left,r.right,r.width,w.innerWidth)) {
        s.since = null;
        continue;
      }
      s.since ??= now;
      const left = 400 - (now - s.since);
      if (left > 0) wait = Math.min(wait,left);
      else {
        s.done = true;
        record('s_'+s.key,at);
      }
    }
    w.clearTimeout(dwell);
    if (wait < Infinity) dwell = w.setTimeout(schedule,Math.ceil(wait));
    later();
  }
  function schedule() {
    if (!doc.hidden && frame == null) frame = w.requestAnimationFrame(sample);
  }
  function moved() { touch(); schedule(); }
  function leave() {
    if (!started) return;
    for (const s of sections) s.since = null;
    clock(false);
    send(true);
  }
  let started = false;
  function enter() {
    if (doc.hidden) return;
    started = true;
    moved();
  }
  doc.addEventListener('click', e => {
    if (!e.isTrusted || doc.hidden) return;
    touch();
    const path = e.composedPath().filter(el=>el.matches?.('a, button, summary, #mc-buy, #drift span'));
    const hit = controls.find(([, [selector]]) => path.some(el=>el.matches?.(selector)));
    if (!hit) return;
    started = true;
    record(hit[0],measure());
    // Capture before navigation, without delaying links, playback or checkout.
    send();
  },true);
  // จังหวะที่หน้าเว็บบอกเอง เช่น คลิปดูถึงครึ่ง นับครั้งเดียวต่อการเปิด และไม่นับเป็นการกด
  function mark(code) {
    touch();
    if (marked.has(code) || !code.startsWith('m_') || !kindOf(page,code)) return;
    marked.add(code);
    record(code,measure());
    later();
  }
  doc.addEventListener('rx:mark', e => mark(String(e.detail)));
  doc.addEventListener('scroll',moved,{passive:true,capture:true});
  w.addEventListener('resize',schedule);
  w.addEventListener('pageshow',enter);
  w.addEventListener('pagehide',leave);
  doc.addEventListener('visibilitychange',()=>doc.hidden ? leave() : enter());
  enter();
  // จังหวะที่เกิดก่อนไฟล์นี้โหลดเสร็จ เช่น เปิดหน้ารีวิวด้วยลิงก์คลิป
  for (const code of w.rxMarks || []) mark(String(code));
}
if (typeof window !== 'undefined') track(window);
