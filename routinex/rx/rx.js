/* RoutineX ชุดใหม่ · ใช้ร่วมหน้าแรกและห้อง A B C D
   คลิปวนเงียบ, คลิปคุณทอมพร้อมสารบัญ, ฉากเปิดกล่อง, แถบล่าง, แผ่นถาม, รีวิว
   สิ่งที่วัด (ดูถึงไหน ฟังเรื่องไหน) ส่งผ่าน event "rx:mark" ให้ /share/room-depth.js เป็นคนนับ */
(() => {
  const d = document, w = window, root = d.documentElement;
  const $ = (s, r = d) => r.querySelector(s);
  const $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const slim = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
  const mark = (code) => d.dispatchEvent(new CustomEvent('rx:mark', { detail: code }));
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  root.classList.add('js');

  /* ----- ปรากฏเมื่อเลื่อนถึง ----- */
  const rise = $$('.rise');
  if ('IntersectionObserver' in w) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -7% 0px', threshold: 0.05 });
    rise.forEach((el) => io.observe(el));
  } else rise.forEach((el) => el.classList.add('in'));

  /* ต้องตรงกับ @media ของหน้าแบบจอกว้างใน rx.css และ room.css (จอกว้าง หรือมือถือแนวนอน) */
  const WIDE = '(min-width: 900px), (min-width: 560px) and (max-height: 500px) and (orientation: landscape)';

  /* ----- คลิปวนเงียบ: โหลดเมื่อใกล้ถึง เล่นเฉพาะตอนอยู่บนจอ ----- */
  const wide = matchMedia(WIDE);
  /* บางฉากมีภาพแนวตั้งกับแนวนอนคนละคลิป เลือกตามรูปจอ (ต้องตรงกับ <source> ของฉากกล่องและ rx.css) */
  const BROAD = matchMedia('(min-aspect-ratio: 3/4)');
  /* ฉากแรกใช้คลิปอีกชุดเมื่อภาพเป็นกรอบข้างข้อความ (WIDE) เพราะภาพก่อน-หลังวางซ้อนบนล่างแทนซ้ายขวา */
  const srcOf = (v) => (wide.matches && v.dataset.loopWide) || (BROAD.matches && v.dataset.loopBroad) || v.dataset.loop;
  const loops = $$('video[data-loop]').filter((v) => !(wide.matches && 'tall' in v.dataset)).map((v) => ({ v, near: false, seen: false }));
  const allow = () => !calm.matches && !slim;
  function runLoops() {
    for (const l of loops) {
      const want = allow() && l.seen && !d.hidden && !l.hold;
      if (allow() && l.near && l.src !== srcOf(l.v)) { l.v.classList.remove('on'); l.v.muted = true; l.v.src = l.src = srcOf(l.v); }
      if (want && l.v.src) l.v.play()?.then?.(() => l.v.classList.add('on'), () => {});
      else if (!l.v.paused) l.v.pause();
    }
  }
  if (loops.length && 'IntersectionObserver' in w) {
    const near = new IntersectionObserver((es) => { es.forEach((e) => { const l = loops.find((x) => x.v === e.target); if (e.isIntersecting) l.near = true; }); runLoops(); }, { rootMargin: '90% 0px 90% 0px' });
    const seen = new IntersectionObserver((es) => { es.forEach((e) => { loops.find((x) => x.v === e.target).seen = e.isIntersecting; }); runLoops(); }, { threshold: 0.12 });
    const go = () => loops.forEach((l) => { near.observe(l.v); seen.observe(l.v); });
    if (d.readyState === 'complete') go(); else { let once; const first = () => { if (once) return; once = 1; go(); }; w.addEventListener('load', first); setTimeout(first, 1600); }
    d.addEventListener('visibilitychange', runLoops);
    calm.addEventListener?.('change', runLoops);
    BROAD.addEventListener?.('change', runLoops);
    wide.addEventListener?.('change', runLoops);
  }

  /* ตัวคุมคลิป YouTube: โหลดเมื่อคนเริ่มกดเท่านั้น */
  let apiReady;
  const api = () => apiReady ??= new Promise((ok) => {
    if (w.YT?.Player) return ok(w.YT);
    const before = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => { before?.(); ok(w.YT); };
    const s = d.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.onerror = () => ok(null);
    d.head.append(s);
  });

  /* ----- คลิปคุณทอม ----- */
  const film = $('#film');
  if (film) {
    const frame = $('#filmFrame'), now = $('#now'), title = $('[data-now-title]'), toggle = $('[data-now-toggle]');
    const bg = loops.find((l) => film.contains(l.v)), segs = $$('.segs i', film), says = $$('.film__say span', film);
    const cuts = [0, 1.5, 4.23, 9.2, 10.92], toc = $$('.toc [data-at]', film), at = toc.map((b) => +b.dataset.at);
    const names = toc.map((b) => b.lastElementChild.textContent), id = film.dataset.film;
    let player, ifr, timer, playing = false, heard = 0, last = null, total = 300, seenFrame = true, pending = null;
    const inCh = at.map(() => 0), sent = new Set();
    const once = (code) => { if (!sent.has(code)) { sent.add(code); mark(code); } };

    /* แถบเวลาแบบสตอรี่ กับบรรทัดบอกเรื่องที่จะได้ฟัง เดินตามช็อตของลูป */
    let raf;
    const tick = () => {
      raf = null;
      if (!bg || film.classList.contains('is-on')) return;
      const t = bg.v.currentTime;
      let on = 0;
      segs.forEach((s, i) => { const p = clamp((t - cuts[i]) / (cuts[i + 1] - cuts[i])); s.style.setProperty('--p', p.toFixed(3)); if (t >= cuts[i]) on = i; });
      says.forEach((s, i) => s.classList.toggle('on', i === on));
      if (!bg.v.paused) raf = requestAnimationFrame(tick);
    };
    bg?.v.addEventListener('playing', () => { raf ??= requestAnimationFrame(tick); });
    /* คลิปเงียบเล่นเองไม่ได้ (โหมดประหยัดไฟ ลดการเคลื่อนไหว): บรรทัดบอกเรื่องยังสลับให้อ่าน */
    if (says.length) { let i = 0; setInterval(() => { if (d.hidden || (bg && !bg.v.paused)) return; i = (i + 1) % says.length; says.forEach((s, k) => s.classList.toggle('on', k === i)); }, 2600); }

    const chapter = (t) => { let k = 0; at.forEach((s, i) => { if (t >= s) k = i; }); return k; };
    const paint = (t) => {
      const k = chapter(t);
      toc.forEach((b, i) => {
        b.setAttribute('aria-current', String(i === k));
        b.style.setProperty('--p', i === k ? clamp((t - at[i]) / ((at[i + 1] ?? total) - at[i])).toFixed(3) : '0');
      });
      if (title.textContent !== names[k]) title.textContent = names[k];
      return k;
    };
    const showNow = () => now?.classList.toggle('on', !!ifr && !seenFrame && !film.classList.contains('is-done'));
    function setPlaying(v) {
      playing = v;
      now?.classList.toggle('is-paused', !v);
      toggle?.setAttribute('aria-label', v ? 'หยุดคลิปชั่วคราว' : 'เล่นคลิปต่อ');
      if (toggle) $('path', toggle)?.setAttribute('d', v ? 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z' : 'M8 5v14l11-7z');
    }
    function poll() {
      if (!player?.getCurrentTime) return;
      const t = player.getCurrentTime() || 0;
      total = player.getDuration?.() || total;
      const k = paint(t);
      if (playing && last != null) {
        const step = t - last;
        if (step > 0 && step < 2.5) {
          heard += step; inCh[k] += step;
          if (inCh[k] > 4) once('m_c' + k);
          for (const p of [10, 25, 50, 75, 90]) if (heard >= total * p / 100) once('m_v' + p);
        }
      }
      last = t;
    }
    function done() {
      once('m_end');
      clearInterval(timer);
      try { player?.destroy?.(); } catch { /* ปิดไปแล้ว */ }
      frame.textContent = ''; player = ifr = null; last = null;
      setPlaying(false);
      film.classList.add('is-done');
      showNow();
    }
    function open(start = 0) {
      film.classList.remove('is-done');
      film.classList.add('is-on');
      if (bg) { bg.hold = true; runLoops(); }
      once('m_play');
      if (ifr) return seek(start);
      ifr = d.createElement('iframe');
      ifr.id = 'filmPlayer';
      ifr.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&autoplay=1&playsinline=1&rel=0&modestbranding=1${start ? '&start=' + start : ''}`;
      ifr.title = film.dataset.title;
      ifr.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      ifr.allowFullscreen = true;
      ifr.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.append(ifr);
      paint(start);
      film.dispatchEvent(new CustomEvent('clip:play', { bubbles: true, detail: { id } }));
      const mine = ifr;
      api().then((YT) => {
        if (!YT || ifr !== mine) return;
        player = new YT.Player(mine, { events: {
          onReady: (e) => { e.target.playVideo?.(); if (pending != null) { e.target.seekTo(pending, true); pending = null; } },
          onStateChange: (e) => { setPlaying(e.data === 1); if (e.data === 1) last = null; if (e.data === 0) done(); }
        } });
        clearInterval(timer);
        timer = setInterval(poll, 500);
      });
    }
    function seek(t) {
      if (player?.seekTo) { last = null; player.seekTo(t, true); player.playVideo?.(); } else pending = t;
      paint(t);
    }
    $$('[data-film-play]').forEach((b) => {
      b.addEventListener('pointerdown', api, { once: true, passive: true });
      b.addEventListener('click', () => { open(0); if (film.getBoundingClientRect().top < -40) film.scrollIntoView({ behavior: 'smooth' }); });
    });
    toc.forEach((b) => b.addEventListener('click', () => (ifr ? seek(+b.dataset.at) : open(+b.dataset.at))));
    $('[data-film-again]')?.addEventListener('click', () => open(0));
    toggle?.addEventListener('click', () => (playing ? player?.pauseVideo?.() : player?.playVideo?.()));
    $('[data-now-back]')?.addEventListener('click', () => film.scrollIntoView({ behavior: 'smooth' }));
    if ('IntersectionObserver' in w) new IntersectionObserver((es) => { seenFrame = es[0].isIntersecting; showNow(); }, { threshold: 0.45 }).observe(film);
    /* ลิงก์จากหน้าอื่น เช่น /routinex/#film ให้เห็นคลิปทันที ไม่เล่นเอง */
  }

  /* ----- ฉากที่เลื่อนแล้วเปลี่ยนขั้น ----- */
  const scenes = $$('[data-scene]'), stack = $$('.room'), readEl = $('.read');
  const flat = matchMedia(WIDE + ', (min-width: 600px)');   // การ์ด A B C D วางเรียงกัน ไม่ซ้อน
  {
    let raf;
    const run = () => {
      raf = null;
      readEl?.style.setProperty('--read', clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight)).toFixed(3));
      /* การ์ดใบถัดไปทับขึ้นมาเท่าไร ใบล่างมืดลงเท่านั้น (จอกว้างไม่ซ้อนกัน จึงเป็น 0) */
      stack.forEach((el, i) => {
        const next = stack[i + 1];
        if (!next) return;
        const cover = flat.matches ? 0 : clamp(1 - (next.getBoundingClientRect().top - el.getBoundingClientRect().top) / el.offsetHeight);
        if (el._c !== cover) { el._c = cover; el.style.setProperty('--cover', cover.toFixed(3)); }
      });
      for (const s of scenes) {
        const r = s.getBoundingClientRect(), n = +(s.dataset.steps || 3);
        if (r.bottom < -200 || r.top > innerHeight + 200) continue;
        /* ระยะที่ฉากติดอยู่กับที่ = สูงทั้งหมดลบความสูงของฉาก แบ่งให้แต่ละขั้นเท่ากัน */
        const p = clamp(-r.top / Math.max(1, r.height - (s.firstElementChild?.offsetHeight || innerHeight)));
        s.style.setProperty('--sp', p.toFixed(4));
        const step = String(Math.min(n, 1 + Math.floor(p * n)));
        if (s.dataset.step !== step) s.dataset.step = step;
      }
    };
    const ask = () => { raf ??= requestAnimationFrame(run); };
    /* การ์ดที่สูงกว่าจอ: ให้เลื่อนดูจนสุดใบก่อน แล้วค่อยติดอยู่กับที่ */
    const tall = () => stack.forEach((el) => { const h = el.offsetHeight; if (el._h !== h) { el._h = h; el.style.setProperty('--rh', h + 'px'); } });
    if (stack.length && 'ResizeObserver' in w) { const ro = new ResizeObserver(tall); stack.forEach((el) => ro.observe(el)); }
    w.addEventListener('scroll', ask, { passive: true });
    w.addEventListener('resize', ask);
    run();
  }

  /* ----- แถบล่าง: ขึ้นหลังพ้นฉากแรก หลบเมื่อปุ่มสั่งซื้อใหญ่อยู่บนจอ ----- */
  const dock = $('#dock');
  if (dock && 'IntersectionObserver' in w) {
    const first = $('[data-first]') || film, big = $$('main [data-buy].btn, .order [data-buy].btn');
    let top = true; const live = new Set();
    const set = () => dock.classList.toggle('on', !top && !live.size);
    /* ฉากแรกยังทับเส้นที่ 45% ของจอ = ยังดูฉากแรกอยู่ */
    if (first) new IntersectionObserver((es) => { top = es[es.length - 1].isIntersecting; set(); }, { rootMargin: '-45% 0px -54% 0px' }).observe(first); else top = false;
    const io = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? live.add(e.target) : live.delete(e.target))); set(); }, { threshold: 0.7 });
    big.forEach((b) => io.observe(b));
    /* จอคอม: แถบอยู่มุมขวาล่าง ตรงกับปุ่มของการ์ด D พอดี ให้หลบตอนปุ่มนั้นผ่านมา */
    const last = $('.room--d .go');
    if (last) new IntersectionObserver((es) => { if (es[es.length - 1].isIntersecting && wide.matches) live.add(last); else live.delete(last); set(); }, { rootMargin: '-84% 0px 0px 0px' }).observe(last);
    set();
  }

  /* ----- แผ่นเลื่อนขึ้น (ถาม / อ่านเพิ่ม) ----- */
  const open = (dlg) => { if (!dlg || dlg.open) return; dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', ''); dlg.scrollTop = 0; root.style.overflow = 'hidden'; };
  $$('dialog.sheet').forEach((dlg) => {
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
    dlg.addEventListener('close', () => { if (!$('dialog.sheet[open]')) root.style.overflow = ''; });
  });
  $$('[data-ask]').forEach((b) => b.addEventListener('click', () => open($('#ask'))));
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dd],[data-dd-next]');
    if (!b) return;
    e.preventDefault();
    const next = $('#dd-' + (b.dataset.dd || b.dataset.ddNext));
    $$('dialog.sheet[open]').forEach((o) => o !== next && o.close());
    open(next);
  });

  /* ส่งคำถามเข้า LINE: มือถือเปิดหน้าเลือกแชต คอมใช้แผ่นแชร์หรือคัดลอก */
  const page = () => {
    const u = new URL(location.pathname, location.origin);
    const ref = w.MyCloverShare?.clean(new URLSearchParams(location.search).get('ref'));
    if (ref) u.searchParams.set('ref', ref);
    return u.href;
  };
  const touch = matchMedia('(pointer: coarse)').matches;
  $$('.asks a[data-q]').forEach((a) => {
    const text = () => a.dataset.q + '\n' + page();
    a.innerHTML += '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    a.addEventListener('click', (e) => {
      if (touch) { a.href = 'https://line.me/R/share?text=' + encodeURIComponent(text()); return; }
      e.preventDefault();
      w.RoutineX?.share({ title: 'RoutineX', text: a.dataset.q, url: page() });
    });
  });

  /* ----- รีวิวจริงจากหน้า /review ----- */
  const proof = $('[data-reviews]');
  if (proof && w.fetch) {
    const want = (proof.dataset.reviews || 'routinex').split(' ');
    const reel = $('[data-reel]', proof);
    const load = async () => {
      let ok = false;
      try {
        const r = await fetch('/review/api/items/?top=40&p=' + want[0], { credentials: 'omit' });
        if (!r.ok) return;
        const data = await r.json(), items = data.items || [];
        const n = data.total || items.length;
        if (n > 20) $$('[data-count]', proof).forEach((c) => { c.textContent = ' ทั้งหมด ' + n.toLocaleString('th-TH') + ' คลิป'; });
        const hl = new Set(data.hl || []);
        /* ช่องของแบรนด์เองและคลิปที่ผู้บริหารพูด ไม่นับเป็นรีวิวจากผู้ใช้
           หน้าขายไม่หยิบคลิปที่ชื่อหรือแคปชันพูดถึงโรค การรักษา หรือบอกว่าลดได้กี่กิโล */
        const ours = /habi ?x|clover ?x|xircle|routine ?x|myclover/i;
        const skip = /CPFO|CEO|ผู้บริหาร|ผู้ก่อตั้ง|มะเร็ง|เบาหวาน|ความดัน|ไขมันพอก|โรค|รักษา|หายขาด|ผู้ป่วย|\d\s*(กก|กิโล|โล|kg)/i;
        /* คลิปที่พูดถึง Band Scale หรือ Lean Lab ด้วย ไปอยู่หน้ารีวิว ตรงนี้เอาเฉพาะเรื่องกล่อง */
        const other = ['xircle', 'leanlab', 'community'];
        const pick = items.filter((x) => x.cover && x.v !== false && !x.off && !ours.test(x.by + ' ' + x.name) && !skip.test(x.name + ' ' + x.cap) && (x.prod || []).some((p) => want.includes(p)) && !x.prod.some((p) => other.includes(p)))
          .sort((a, b) => hl.has(b.id) - hl.has(a.id) || (b.views || 0) - (a.views || 0));
        /* บางช่องต่อท้ายชื่อด้วยแบรนด์อื่นหรืออีโมจิ ตรงนี้แสดงแค่ชื่อคน ชื่อเต็มอยู่ในหน้ารีวิว */
        const who = (x) => (x.name || '').split(/\s*[|｜]\s*/)[0].replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D/gu, '').trim() || x.by || 'ผู้ใช้จริง';
        /* Teem เลือกไว้ (29 ธ.ค. 2026): ใบสุดท้ายเป็นคลิป "ชุดนอนใหม่ของแฟน" ของ Teem แทนคลิปของ @panatdakongdee
           คลิปนี้เป็นของทีมเราเอง จึงติดป้าย CloverX แบบเดียวกับในหน้ารีวิว */
        const ourClip = { id: 'instagram-DgfJbF9yufz', name: 'Teem', cover: 'covers/instagram-DgfJbF9yufz.jpg', team: 'CloverX' };
        const seen = new Set(['panatdakongdee']), list = [];
        for (const x of pick) { const k = (x.by || x.name).replace(/^@/, ''); if (seen.has(k)) continue; seen.add(k); list.push(x); if (list.length === 5) break; }
        if (list.length < 3) return;
        list.push(ourClip);
        const cards = [];
        for (const x of list) {
          const a = d.createElement('a');
          a.className = 'tile';
          a.href = '/review/?clip=' + encodeURIComponent(x.id);
          a.dataset.tile = '';
          const img = new Image(); img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = /^https:|^\//.test(x.cover) ? x.cover : '/review/' + x.cover;
          img.onerror = () => a.remove();
          const s = d.createElement('span'); s.textContent = who(x);
          const i = d.createElement('i'); i.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.6v14.8a1 1 0 0 0 1.5.9l12-7.4a1 1 0 0 0 0-1.8l-12-7.4a1 1 0 0 0-1.5.9Z"/></svg>';
          a.append(img, s, i);
          if (x.team) { const t = d.createElement('em'); t.textContent = x.team; a.append(t); }
          cards.push(a);
        }
        reel.replaceChildren(...cards);
        ok = true;
      } catch { /* โหลดรีวิวไม่ได้ ปุ่มไปหน้ารีวิวยังใช้ได้ */ } finally {
        /* กรอบเปล่าในหน้าจองที่ไว้ก่อน เนื้อหาข้างล่างจึงไม่ขยับตอนรีวิวมาถึง ถ้าไม่มา เก็บกรอบออก */
        reel.removeAttribute('aria-busy'); reel.hidden = !ok;
      }
    };
    if ('IntersectionObserver' in w) { const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '900px 0px' }); io.observe(proof); } else load();
  }

  /* ----- แตะการ์ดแล้วภาพขยายเป็นฉากแรกของห้อง กดกลับก็หดลงที่การ์ดเดิม ----- */
  const roomOf = (u) => (/\/routinex\/(absorb|build|control|daily)\//.exec(u || '') || [])[1];
  const artOf = (u) => { const r = roomOf(u); return r && $(`.go[href*="/routinex/${r}/"],.next[href*="/routinex/${r}/"]`)?.closest('.room,.next')?.querySelector('.room__media,.next__m'); };
  const onScreen = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  // หน้าปลายทางที่ไม่เปิดรับฉากต่อเนื่อง (เช่น หน้าเริ่ม 28 วัน) เบราว์เซอร์ยกเลิกให้เอง ไม่ต้องฟ้องเป็นข้อผิดพลาด
  const hush = (t) => { for (const k of ['ready', 'finished']) t[k]?.catch(() => {}); };
  w.addEventListener('pageswap', (e) => {
    if (!e.viewTransition) return;
    hush(e.viewTransition);
    const el = artOf(e.activation?.entry?.url);
    root.classList.add('rx-leaving');
    if (onScreen(el)) el.style.viewTransitionName = 'rx-room';
    else if (scrollY < innerHeight) root.classList.remove('rx-leaving');
  });
  w.addEventListener('pagereveal', (e) => {
    $$('.room__media,.next__m').forEach((x) => { x.style.viewTransitionName = ''; });
    root.classList.remove('rx-leaving');
    if (!e.viewTransition) return;
    hush(e.viewTransition);
    const el = artOf(w.navigation?.activation?.from?.url);
    if (!onScreen(el)) return;
    root.classList.add('rx-leaving');
    el.style.viewTransitionName = 'rx-room';
    e.viewTransition.finished.finally(() => { el.style.viewTransitionName = ''; root.classList.remove('rx-leaving'); });
  });

  w.RX = { mark, open, allow, clamp, yt: api };
})();
