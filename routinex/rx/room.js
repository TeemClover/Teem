/* RoutineX · ห้อง A B C D (โหลดหลัง rx.js)
   ฉากดำดิ่ง: มีช่องกลมเล็กบนภาพ เห็นโลกข้างในแวบหนึ่ง เลื่อนหรือแตะแล้วช่องขยายจนเต็มจอ */
(() => {
  const d = document, w = window, root = d.documentElement;
  const $ = (s, r = d) => r.querySelector(s);
  const $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const { allow, clamp, mark } = w.RX;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  root.classList.add('ready');
  const sent = new Set();
  const once = (c) => { if (!sent.has(c)) { sent.add(c); mark(c); } };

  /* ตัวเลขบนการ์ดวิ่งขึ้นครั้งเดียว ตอนฉากนั้นมาถึง */
  const count = (box) => $$('[data-count]', box).forEach((el) => {
    if (el._ran) return;
    el._ran = true;
    const to = +el.dataset.count, dp = (el.dataset.count.split('.')[1] || '').length, say = (v) => { el.textContent = v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }); };
    if (calm.matches) return say(to);
    let t0;
    const step = (t) => { t0 ??= t; const p = clamp((t - t0) / 1400); say(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });

  const dive = $('.dive');
  if (dive) {
    const pin = $('.dive__pin', dive), says = $$('.say', dive), dots = $$('.dots i', dive);
    const ring = $('.port', dive), hit = $('.port__hit', dive), tag = hit && $('span', hit);
    const L = $$('.lay', dive).map((el) => ({ el, inn: $('.lay__in', el), v: $('video[data-layer]', el), night: el.classList.contains('is-night'), dusk: el.dataset.foot ? el.dataset.foot === 'night' : el.classList.contains('is-night'), fx: +el.dataset.fx || .5, fy: +el.dataset.fy || .6, label: el.dataset.port || '' }));
    const n = L.length, R0 = 42, FROM = .34, LEN = .46, HOLD = .4, ALL = n - 1 + HOLD;   // HOLD: ฉากสุดท้ายอยู่ต่ออีกนิดก่อนปล่อย
    let vw = 1, vh = 1, raf = 0, started = false, playing = '', beat = -1;

    const far = (l, [a, b, c, e]) => Math.max(...[[a, b], [c, b], [a, e], [c, e]].map(([x, y]) => Math.hypot(x - l.x, y - l.y)));
    /* จุดกลางของช่อง คิดจากตำแหน่งจริงของภาพบนจอ */
    function measure() {
      vw = pin.clientWidth; vh = pin.clientHeight;
      const p = pin.getBoundingClientRect();
      for (const l of L) {
        const keep = l.inn.style.transform; l.inn.style.transform = 'none';
        const r = l.inn.getBoundingClientRect(); l.inn.style.transform = keep;
        l.x0 = r.left - p.left; l.y0 = r.top - p.top; l.W = r.width; l.H = r.height;
        l.x = Math.min(vw - 60, Math.max(60, l.x0 + l.fx * r.width)); l.y = Math.min(vh - 120, l.y0 + l.fy * r.height);
        l.R = far(l, [0, 0, vw, vh]) + 4;
      }
      /* ข้อความของฉากถัดไปขึ้นเมื่อวงกลมคลุมที่ของมันครบแล้วเท่านั้น จึงไม่มีช่วงที่ตัวหนังสือลอยอยู่บนภาพของฉากเก่า */
      const box = (e) => { const r = e.getBoundingClientRect(); return [r.left - p.left, r.top - p.top - 8, r.right - p.left, r.bottom - p.top + 8]; };
      const bar = $('.rbar', pin), top = bar && box(bar), note = $('.ai', pin), low = note && box(note);
      L.forEach((l, i) => {
        const nxt = L[i + 1]; if (!nxt) return;
        nxt.say = Math.max(...[says[i + 1], ...$$('.hud', says[i + 1])].map((e) => far(l, box(e))));
        nxt.top = top ? far(l, top) : 0;
        nxt.low = low ? far(l, low) : 0;
      });
    }

    function videos(list) {
      const key = allow() && !d.hidden && started ? list.join() : '';
      if (key === playing) return;
      playing = key;
      L.forEach((l, i) => {
        if (!l.v) return;
        if (key && list.includes(i)) {
          if (!l.v.src) { l.v.muted = true; l.v.src = l.v.dataset.layer; }
          l.v.play()?.then?.(() => l.v.classList.add('on'), () => {});
        } else if (!l.v.paused) l.v.pause();
      });
    }

    const show = (l, on) => { const s = on ? 'visible' : 'hidden'; if (l._s !== s) { l._s = s; l.el.style.visibility = s; } };
    const move = (l, s, x, y) => {
      /* ย่อขยายรอบจุดบนจอ (x,y) */
      const key = s.toFixed(4) + x + y;
      if (l._m === key) return; l._m = key;
      l.inn.style.transformOrigin = `${x - l.x0}px ${y - l.y0}px`;
      l.inn.style.transform = s === 1 ? 'none' : `scale(${s.toFixed(4)})`;
    };

    /* ป้ายใต้ช่องกลมย้ายขึ้นไปอยู่เหนือช่อง ถ้าจอเตี้ยจนป้ายไปทับปุ่มสั่งซื้อหรือคำชวนเลื่อน */
    const row = [$('.first-buy', pin), $('.cue', pin)];
    function lift(k) {
      hit.classList.remove('is-up');
      const a = tag.getBoundingClientRect();
      hit.classList.toggle('is-up', row.some((e, i) => {
        if (!e || (i && k) || !e.getClientRects().length) return false;
        const b = e.getBoundingClientRect();
        return a.right > b.left - 6 && a.left < b.right + 6 && a.bottom > b.top - 4 && a.top < b.bottom;
      }));
    }

    function draw() {
      raf = 0;
      const r = dive.getBoundingClientRect(), span = Math.max(1, r.height - vh);
      if (r.bottom < -40 || r.top > innerHeight + 40) { videos([]); return; }
      const t = clamp(-r.top / span) * ALL;
      const k = Math.min(n - 1, Math.floor(t + 1e-4)), last = k === n - 1, f = last ? 0 : t - k;
      const q = last ? 0 : clamp((f - FROM) / LEN);
      const cur = L[k], nxt = L[k + 1];
      let rad = 0;

      L.forEach((l, i) => show(l, (i === k && q < 1) || (i === k + 1 && !last)));
      const rest = 1 + .045 * clamp(f / FROM);
      if (calm.matches) {
        move(cur, 1, cur.x, cur.y); cur.el.style.opacity = 1; cur.el.style.clipPath = 'none';
        if (nxt) { move(nxt, 1, cur.x, cur.y); nxt.el.style.clipPath = 'none'; nxt.el.style.opacity = q; }
        if (ring) ring.style.opacity = 0;
      } else {
        cur.el.style.clipPath = 'none';
        move(cur, rest * Math.pow(2.1, Math.pow(q, 1.4)), cur.x, cur.y);
        if (nxt) {
          const pop = k === 0 ? 1 : clamp(f / .1);
          rad = R0 * (.2 + .8 * pop) * Math.pow(cur.R / R0, q);
          const { x, y } = cur, { x0, y0, W, H } = nxt;
          /* โลกข้างในเริ่มเล็ก แล้วโตพอให้เต็มช่องเสมอ */
          const need = Math.max(Math.min(rad, x) / (x - x0), Math.min(rad, vw - x) / (x0 + W - x), Math.min(rad, y) / (y - y0), Math.min(rad, vh - y) / (y0 + H - y));
          move(nxt, q >= 1 ? 1 : Math.min(1, Math.max(.34 + .5 * q, need * 1.03)), x, y);
          nxt.el.style.clipPath = q >= 1 ? 'none' : `circle(${rad.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
          ring.style.width = ring.style.height = (rad * 2).toFixed(1) + 'px';
          ring.style.transform = `translate(${(x - rad).toFixed(1)}px,${(y - rad).toFixed(1)}px)`;
          ring.style.opacity = q >= 1 ? 0 : clamp(1 - (rad / cur.R - .3) / .4) * pop;
        } else if (ring) ring.style.opacity = 0;
      }
      if (hit) {
        const on = !last && q < .03 && !calm.matches;
        if (hit.hidden === on) hit.hidden = !on;
        if (on && hit._k !== k) { hit._k = k; hit.style.left = cur.x + 'px'; hit.style.top = cur.y + 'px'; tag.textContent = cur.label; hit.setAttribute('aria-label', cur.label); lift(k); }
      }
      const full = (r) => q >= 1 || (calm.matches ? q > .8 : rad >= r);
      const at = nxt && full(nxt.say) ? k + 1 : q < .12 ? k : -1;
      if (at !== beat) {
        beat = at;
        says.forEach((s, i) => { s.classList.toggle('on', i === at); s.inert = i !== at; });
        if (at >= 0) { L[at].el.classList.add('is-at'); count(L[at].el); count(says[at]); dive.dataset.step = at + 1; dots.forEach((x, i) => x.classList.toggle('on', i === at)); if (at) once('m_d' + (at + 1)); }
      }
      const night = (nxt && full(nxt.top) ? nxt : cur).night;
      if (pin._n !== night) { pin._n = night; pin.classList.toggle('is-night', night); }
      /* แถวล่างของบางฉากมืดหรือสว่างไม่เท่าด้านบน (data-foot) */
      const dusk = (nxt && full(nxt.low) ? nxt : cur).dusk;
      if (pin._f !== dusk) { pin._f = dusk; pin.classList.toggle('foot-night', dusk); }
      videos(last ? [k] : q >= 1 ? [k + 1] : [k, k + 1]);
    }
    const ask = () => { raf ||= requestAnimationFrame(draw); };
    w.addEventListener('scroll', ask, { passive: true });
    let vwas = 0;
    d.fonts?.ready.then(() => { measure(); ask(); });   // ฟอนต์มาแล้วข้อความสูงไม่เท่าเดิม
    const re = () => { if (innerWidth === vwas && Math.abs(pin.clientHeight - vh) < 2) return ask(); vwas = innerWidth; measure(); L.forEach((l) => { l._m = null; }); if (hit) hit._k = null; ask(); };
    w.addEventListener('resize', re);
    d.addEventListener('visibilitychange', () => { playing = '-'; ask(); });
    calm.addEventListener?.('change', () => { playing = '-'; beat = -1; ask(); });
    measure(); draw();
    const start = () => { if (!started) { started = true; playing = '-'; measure(); ask(); } };
    if (d.readyState === 'complete') start(); else { w.addEventListener('load', start); setTimeout(start, 1500); }

    /* แตะช่องกลม = เลื่อนให้หนึ่งช่วง */
    const go = (i) => {
      const r = dive.getBoundingClientRect(), span = r.height - vh;
      w.scrollTo({ top: scrollY + r.top + span * (i + .03) / ALL, behavior: calm.matches ? 'auto' : 'smooth' });
    };
    hit?.addEventListener('click', () => go((hit._k || 0) + 1));
    w.RX.dive = { go, draw, measure };
  }

  /* ----- ถามตัวเองหนึ่งข้อ ----- */
  $$('[data-quiz]').forEach((box) => {
    const out = $('.ans', box), body = out.firstElementChild, opts = $$('.opt', box);
    opts.forEach((b) => b.addEventListener('click', () => {
      opts.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      const tpl = $(`template[data-ans="${b.dataset.a}"]`, box);
      body.textContent = ''; body.append(tpl.content.cloneNode(true));
      box.dataset.pick = b.dataset.a;
      requestAnimationFrame(() => out.classList.add('on'));
      once('m_quiz');
      box.dispatchEvent(new CustomEvent('quiz:pick', { detail: b.dataset.a }));
    }));
  });

  /* ----- จานเมื่อวาน: แตะอาหารได้หลายอย่าง ไฟของสารอาหารที่มีในจานจะติด ----- */
  $$('[data-plate]').forEach((box) => {
    const opts = $$('.opt', box), lamps = $$('[data-nut]', box), out = $('.plate', box), idle = out.textContent;
    opts.forEach((b) => b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      const have = new Set(opts.filter((o) => o.getAttribute('aria-pressed') === 'true').flatMap((o) => o.dataset.gives.split(' ')));
      lamps.forEach((l) => l.classList.toggle('on', have.has(l.dataset.nut)));
      const dark = lamps.filter((l) => !have.has(l.dataset.nut)).map((l) => l.dataset.name);
      const big = d.createElement('b'), sub = d.createElement('span');
      if (!have.size) out.textContent = idle;
      else if (!dark.length) { big.textContent = 'ติดครบ 7 ดวง'; sub.textContent = 'เก่งมาก วันแบบนี้ให้อาหารเป็นพระเอก'; out.replaceChildren(big, sub); }
      else { big.textContent = `ยังมืดอยู่ ${dark.length} ดวง`; sub.textContent = 'ซอง Core Duo มีกลุ่มเหล่านี้ให้'; out.replaceChildren(big, ' ' + dark.join(' '), sub); }
      once('m_quiz');
      box.dispatchEvent(new CustomEvent('quiz:pick', { detail: [...have].join() }));
    }));
  });

  /* ----- เปิดแคปซูล Vita Matrix: คลิปเปิดเล่นครั้งเดียว เม็ดสีกระจายออก แล้วเล่าทีละตัวจนกว่าคนจะแตะเอง ----- */
  const vita = $('#vita');
  if (vita && 'IntersectionObserver' in w) {
    const inn = $('.vita__in', vita), swirl = $('.vita__loop', vita), card = $('.vita__card', vita), nuts = $$('.nut button', vita), OPEN = 1.5;
    let at = 0, timer, open = false, seen = false, mine = false, asked = false;
    const show = (i) => {
      const b = nuts[at = i], put = (s, t) => { $(s, card).textContent = t; };
      nuts.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      put('b', $('b', b).textContent); put('small', b.dataset.form); const [fa, fb] = b.dataset.fn.split('|'), nb = d.createElement('span'); nb.className = 'nb'; nb.textContent = fb || ''; $('p', card).replaceChildren(fa, nb);   // ครึ่งหลังเป็นวลีเดียว ไม่ให้ตัดกลางคำ
      put('strong', b.dataset.day);
    };
    const tour = () => { clearInterval(timer); if (open && seen && !mine && !calm.matches && !d.hidden) timer = setInterval(() => show((at + 1) % nuts.length), 2600); };
    const burst = () => { if (open) return; open = true; vita.classList.add('open'); setTimeout(() => count(vita), 450); setTimeout(tour, 1800); };
    const still = () => { vita.classList.add('is-still'); burst(); };
    const start = () => {
      if (asked) { if (vita.classList.contains('is-loop')) swirl.play()?.catch?.(() => {}); return; }
      asked = true;
      if (!allow()) return still();
      inn.play()?.catch?.(still);
      setTimeout(burst, 4000);   // เน็ตช้า ตัวหนังสือไม่ต้องรอคลิป
    };
    inn.addEventListener('timeupdate', () => { if (inn.currentTime >= OPEN) burst(); });
    inn.addEventListener('ended', () => swirl.play()?.then?.(() => vita.classList.add('is-loop'), () => {}));
    const near = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      near.disconnect();
      if (allow()) [inn, swirl].forEach((v) => { v.muted = true; v.preload = 'auto'; v.src = v.dataset.src; });
    }, { rootMargin: '100% 0px' });
    near.observe(vita);
    new IntersectionObserver((es) => {
      seen = es[es.length - 1].isIntersecting;
      if (seen) start(); else swirl.pause();
      tour();
    }, { rootMargin: '-42% 0px -42% 0px' }).observe(vita);
    d.addEventListener('visibilitychange', tour);
    nuts.forEach((b, i) => b.addEventListener('click', () => { mine = true; clearInterval(timer); card.setAttribute('aria-live', 'polite'); show(i); once('m_vita'); }));
  }

  /* ----- 16 ขวดกลายเป็นซองเดียว เริ่มเมื่อเห็นแถวขวดแล้ว ----- */
  $$('.worth__box').forEach((box) => {
    if (!('IntersectionObserver' in w)) return box.classList.add('is-go');
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); box.classList.add('is-go'); } }, { rootMargin: '0px 0px -34% 0px' });
    io.observe(box);
  });

  /* ----- จำในเครื่องว่าอ่านห้องไหนแล้ว ใช้ติ๊กบนหัวหน้าและสรุปท้ายห้อง D เท่านั้น ไม่ส่งไปไหน ----- */
  const KEY = 'routinex.rooms.v1', ALL4 = ['absorb', 'build', 'control', 'daily'], here = d.body.dataset.rx;
  let seen = [];
  try { seen = (JSON.parse(localStorage.getItem(KEY)) || []).filter((x) => ALL4.includes(x)); } catch { /* ปิดที่เก็บข้อมูลไว้ */ }
  const tick = () => {
    $$('.rbar nav a').forEach((a) => {
      const on = ALL4.some((x) => seen.includes(x) && a.pathname.endsWith(`/${x}/`));
      a.classList.toggle('is-seen', on);
      if (on && !a.hasAttribute('aria-current') && !/อ่านแล้ว/.test(a.getAttribute('aria-label'))) a.setAttribute('aria-label', a.getAttribute('aria-label') + ' อ่านแล้ว');
    });
    $$('[data-seen]').forEach((a) => a.classList.toggle('is-seen', seen.includes(a.dataset.seen)));
    const t = $('[data-done]');
    if (t && ALL4.every((x) => seen.includes(x))) t.innerHTML = t.dataset.done;
  };
  tick();
  if (ALL4.includes(here) && !seen.includes(here) && 'IntersectionObserver' in w) {
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect(); seen.push(here);
      try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ไม่เป็นไร */ }
      tick();
    });
    const at = $('#pack'); if (at) io.observe(at);
  }

  /* ----- คุณทอมเล่าช่วงนี้เอง: เปิดคลิปตรงนาทีนั้น ไม่ต้องออกจากห้อง ----- */
  const clip = $('#clip');
  $$('[data-cut]').forEach((b) => {
    b.addEventListener('pointerdown', () => w.RX.yt?.(), { once: true, passive: true });
    b.addEventListener('click', () => {
      const [from, to, ch] = b.dataset.cut.split(',').map(Number), box = $('.clip__f', clip);
      const f = d.createElement('iframe');
      f.src = `https://www.youtube-nocookie.com/embed/8DXaeTJLENE?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&autoplay=1&playsinline=1&rel=0&modestbranding=1&start=${from}&end=${to}`;
      f.title = 'คุณทอมเล่าเรื่อง RoutineX'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
      box.replaceChildren(f);
      clip.showModal(); root.style.overflow = 'hidden';
      once('m_play');
      w.RX.yt?.().then((YT) => {
        if (!YT || !f.isConnected) return;
        let timer;
        new YT.Player(f, { events: {
          onReady: (e) => e.target.playVideo?.(),
          onStateChange: (e) => { clearTimeout(timer); if (e.data === 1) timer = setTimeout(() => once('m_c' + ch), 4000); if (e.data === 0) clip.close(); }
        } });
      });
    });
  });
  clip?.addEventListener('click', (e) => { if (e.target === clip || e.target.closest('[data-close]')) clip.close(); });
  clip?.addEventListener('close', () => { $('.clip__f', clip).replaceChildren(); root.style.overflow = ''; });
})();
