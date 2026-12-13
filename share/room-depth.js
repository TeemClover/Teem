import { limit, pages } from './room-map.js';

export function depth(y, height, viewport) {
  if (height <= viewport) return 100;
  if (y <= 0) return 0;
  return y >= height-viewport-1 ? 100 : Math.floor(100*y/(height-viewport));
}

export function track(w) {
  const { document: doc, navigator: nav } = w;
  const path = w.location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  const page = Object.keys(pages).find(key => pages[key].path === path);
  if (!page || !w.fetch || !w.crypto?.randomUUID || nav.globalPrivacyControl || nav.doNotTrack === '1') return;
  // A reload gets a fresh key. No storage, cookies, ref, form values or URLs.
  const view = { page, visit:w.crypto.randomUUID(), depth:0, trail:[] };
  const controls = Object.entries(pages[page].actions);
  const sections = Object.entries(pages[page].sections)
    .map(([key,[selector]]) => ({key, el:doc.querySelector(selector)})).filter(s => s.el);
  let last = '', timer, frame, dwell;
  function send() {
    w.clearTimeout(timer);
    timer = null;
    const body = JSON.stringify(view);
    if (body === last) return;
    last = body;
    w.fetch('/api/share-stat?report=journey', {
      method:'POST', credentials:'omit', referrerPolicy:'origin', keepalive:true,
      headers:{'Content-Type':'application/json'}, body
    }).then(r => {
      if (!r.ok && last === body) last = '';
    }).catch(() => { if (last === body) last = ''; });
  }
  function measure() {
    const current = depth(w.scrollY, doc.documentElement.scrollHeight, w.innerHeight);
    view.depth = Math.max(view.depth, current);
    return current;
  }
  function record(code, at) {
    if (view.trail.length < limit) view.trail.push(code + ':' + at);
  }
  function sample() {
    frame = null;
    if (doc.hidden) return;
    const at = measure();
    const now = w.performance.now();
    let wait = Infinity;
    for (const s of sections) {
      if (s.done) continue;
      const r = s.el.getBoundingClientRect();
      const visible = Math.min(w.innerHeight,r.bottom) - Math.max(0,r.top);
      // The animated box stacks several panels at the same coordinates.
      if (!r.height || !r.width || visible < Math.min(r.height,w.innerHeight)*0.25 ||
          s.el.matches('.inbox.pin .stage:not(.is-on)')) {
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
    timer ??= w.setTimeout(send, last ? 4500 : 650);
  }
  function schedule() {
    if (!doc.hidden && frame == null) frame = w.requestAnimationFrame(sample);
  }
  function leave() {
    if (!started) return;
    for (const s of sections) s.since = null;
    send();
  }
  let started = false;
  function enter() {
    if (doc.hidden) return;
    started = true;
    schedule();
  }
  doc.addEventListener('click', e => {
    if (!e.isTrusted || doc.hidden) return;
    const path = e.composedPath().filter(el=>el.matches?.('a, button, summary, #mc-buy'));
    const hit = controls.find(([, [selector]]) => path.some(el=>el.matches?.(selector)));
    if (!hit) return;
    started = true;
    record(hit[0],measure());
    // Capture before navigation, without delaying links, playback or checkout.
    send();
  },true);
  w.addEventListener('scroll',schedule,{passive:true});
  w.addEventListener('resize',schedule);
  w.addEventListener('pageshow',enter);
  w.addEventListener('pagehide',leave);
  doc.addEventListener('visibilitychange',()=>doc.hidden ? leave() : enter());
  enter();
}
if (typeof window !== 'undefined') track(window);
