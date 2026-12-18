/* /xvisor/prep: Windows/Mac + Claude/ChatGPT chooser, step checks, and the hand-held demos.
 * A demo is a fake screen (.scr) holding scenes (.sc). Each scene has a caption (data-say) and
 * targets (data-hit="1", "2"...) the cursor visits in order. A target may reveal more of the scene
 * (data-reveal="selector"), type text (data-type), or be dragged onto another element (data-drag).
 * Scenes hidden by the chooser (display:none) are skipped. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = 'xvisor.prep.v2';
  const STOP = Symbol('stop');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } };
  const ua = navigator.userAgent || '';
  const state = Object.assign({ os: /Mac|iPhone|iPad/.test(ua) ? 'mac' : 'win', ai: 'claude', done: {} }, read());

  class Demo {
    constructor(root) {
      this.root = root;
      this.scr = $('.dscr', root);
      this.cur = document.createElement('i');
      this.cur.className = 'cur';
      this.cur.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2 L4 19 L8.6 14.8 L11.6 21.4 L14.6 20 L11.7 13.6 L18 13.6 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg><b></b>';
      this.scr.append(this.cur);
      const bar = document.createElement('div');
      bar.className = 'demo-bar';
      bar.innerHTML = '<span class="demo-no"></span><p class="demo-say" aria-live="polite"></p>';
      const ctl = document.createElement('div');
      ctl.className = 'demo-ctl';
      ctl.innerHTML = '<button type="button" data-act="prev" aria-label="ภาพก่อนหน้า">◀</button><button type="button" data-act="play"></button><button type="button" data-act="next" aria-label="ภาพถัดไป">▶</button>';
      this.list = document.createElement('ol');
      this.list.className = 'demo-steps';
      root.append(bar, ctl, this.list);
      this.no = $('.demo-no', bar);
      this.say = $('.demo-say', bar);
      this.playBtn = $('[data-act="play"]', ctl);
      this.token = 0;
      this.index = 0;
      this.visible = false;
      this.auto = !reduce;
      ctl.addEventListener('click', e => {
        const act = e.target.closest('button')?.dataset.act;
        if (act === 'play') { this.auto = !this.auto; this.auto ? this.play() : this.stop(); this.paint(); }
        if (act === 'next' || act === 'prev') {
          const n = this.scenes().length;
          this.auto = false;
          this.show((this.index + (act === 'next' ? 1 : n - 1)) % n, true);
        }
      });
      this.list.addEventListener('click', e => {
        const li = e.target.closest('li');
        if (!li) return;
        this.auto = false;
        this.show(Number(li.dataset.i), true);
      });
      new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible && this.auto) this.play(); else this.stop();
      }, { threshold: 0.35 }).observe(this.scr);
      this.rebuild();
    }

    scenes() { return $$('.sc', this.scr).filter(sc => getComputedStyle(sc).display !== 'none'); }

    rebuild() {
      this.stop();
      this.list.innerHTML = this.scenes().map((sc, i) => `<li data-i="${i}">${sc.dataset.say}</li>`).join('');
      this.show(0, !this.auto);
      if (this.visible && this.auto) this.play();
    }

    paint() {
      this.playBtn.textContent = this.auto ? '⏸ หยุด' : '▶ เล่นต่อ';
      this.playBtn.setAttribute('aria-pressed', String(!this.auto));
    }

    reset(sc) {
      $$('.ghost', this.scr).forEach(g => g.remove());
      $$('.rv', sc).forEach(el => el.classList.remove('show'));
      $$('[data-hit]', sc).forEach(el => {
        el.classList.remove('hit', 'aim');
        if (el.dataset.type !== undefined) {
          if (el.dataset.orig === undefined) el.dataset.orig = el.textContent;
          el.textContent = el.dataset.orig;
          el.classList.remove('typing');
        }
      });
    }

    targets(sc) {
      return $$('[data-hit]', sc)
        .filter(el => getComputedStyle(el).display !== 'none' && !el.closest('[style*="display: none"]'))
        .filter(el => el.offsetParent !== null)
        .sort((a, b) => a.dataset.hit - b.dataset.hit);
    }

    show(i, finished) {
      this.stop();
      const all = this.scenes();
      this.index = i;
      $$('.sc', this.scr).forEach(sc => { if (sc !== all[i]) { sc.classList.remove('on'); this.reset(sc); } });
      all[i]?.classList.add('on');
      const sc = all[i];
      if (!sc) return;
      this.reset(sc);
      this.no.textContent = String(i + 1);
      this.say.textContent = sc.dataset.say;
      $$('li', this.list).forEach((li, k) => li.classList.toggle('on', k === i));
      this.cur.classList.add('jump');
      if (finished) {
        let last = null;
        for (const t of this.targets(sc)) {
          this.reveal(t, sc);
          if (t.dataset.type !== undefined) t.textContent = t.dataset.type;
          t.classList.add('hit');
          last = t.dataset.drag ? $(t.dataset.drag, sc) : t;
        }
        if (last) this.place(last); else this.park();
      } else {
        this.park();
      }
      void this.cur.offsetWidth;
      this.cur.classList.remove('jump');
      this.cur.querySelector('b').textContent = '';
      this.paint();
    }

    park() { this.cur.style.left = '88%'; this.cur.style.top = '86%'; }

    point(el) {
      const a = this.scr.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return [(b.left + b.width / 2 - a.left) / a.width * 100, (b.top + b.height / 2 - a.top) / a.height * 100];
    }

    place(el, ghost) {
      const [x, y] = this.point(el);
      for (const node of [this.cur, ghost]) {
        if (!node) continue;
        node.style.left = x + '%';
        node.style.top = y + '%';
      }
    }

    reveal(t, sc) {
      if (!t.dataset.reveal) return;
      $$(t.dataset.reveal, sc).forEach(el => el.classList.add('show'));
    }

    wait(ms, tok) {
      return new Promise((resolve, reject) => setTimeout(() => (tok === this.token ? resolve() : reject(STOP)), ms));
    }

    stop() { this.token++; }

    async play() {
      const tok = ++this.token;
      this.auto = true;
      this.paint();
      try {
        for (;;) {
          const all = this.scenes();
          this.show(this.index % all.length, false);
          this.token = tok;
          await this.wait(700, tok);
          await this.act(all[this.index % all.length], tok);
          await this.wait(2200, tok);
          this.index = (this.index + 1) % all.length;
          if (this.index === 0) await this.wait(600, tok);
        }
      } catch (err) {
        if (err !== STOP) throw err;
      }
    }

    async act(sc, tok) {
      const label = this.cur.querySelector('b');
      for (const t of this.targets(sc)) {
        label.textContent = '';
        this.place(t);
        t.classList.add('aim');
        await this.wait(900, tok);
        label.textContent = t.dataset.label || '';
        this.cur.classList.toggle('right', t.dataset.label === 'คลิกขวา');
        this.cur.classList.remove('click');
        void this.cur.offsetWidth;
        this.cur.classList.add('click');
        t.classList.remove('aim');
        t.classList.add('hit');
        if (t.dataset.drag) {
          const dest = $(t.dataset.drag, sc);
          const ghost = t.cloneNode(true);
          ghost.removeAttribute('data-hit');
          ghost.className += ' ghost';
          this.scr.append(ghost);
          this.place(t, ghost);
          void ghost.offsetWidth;
          await this.wait(250, tok);
          this.place(dest, ghost);
          await this.wait(900, tok);
          ghost.remove();
          dest.classList.add('hit');
        }
        await this.wait(350, tok);
        this.reveal(t, sc);
        if (t.dataset.type !== undefined) {
          const text = t.dataset.type;
          const speed = Number(t.dataset.speed || 130);
          t.classList.add('typing');
          t.textContent = '';
          for (const ch of text) {
            t.textContent += ch;
            await this.wait(speed, tok);
          }
          t.classList.remove('typing');
        }
        await this.wait(650, tok);
      }
      label.textContent = '';
    }
  }

  const demos = $$('[data-demo]').map(root => new Demo(root));

  function applyChoice() {
    document.body.dataset.os = state.os;
    document.body.dataset.ai = state.ai;
    $$('[data-set-os]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setOs === state.os)));
    $$('[data-set-ai]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setAi === state.ai)));
    demos.forEach(d => d.rebuild());
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-set-os], [data-set-ai]');
    if (!b) return;
    if (b.dataset.setOs) state.os = b.dataset.setOs;
    if (b.dataset.setAi) state.ai = b.dataset.setAi;
    save();
    applyChoice();
  });

  // Step 6 special case: copy one terminal command. Falls back to selecting it for a manual copy.
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-cmd]');
    if (!b) return;
    const code = $('code', b.closest('li'));
    let ok = false;
    try { await navigator.clipboard.writeText(code.textContent.trim()); ok = true; } catch { /* old browser or in-app view */ }
    if (!ok) {
      const range = document.createRange();
      range.selectNodeContents(code);
      const sel = getSelection();
      sel.empty();
      sel.addRange(range);
    }
    const mac = state.os === 'mac';
    b.textContent = ok
      ? `✓ คัดลอกแล้ว วาง (${mac ? '⌘+V' : 'Ctrl+V'}) แล้วกด Enter`
      : `เลือกข้อความให้แล้ว กด ${mac ? '⌘+C' : 'Ctrl+C'} เพื่อคัดลอก`;
    b.classList.toggle('copied', ok);
    clearTimeout(b.resetTimer);
    b.resetTimer = setTimeout(() => { b.textContent = 'คัดลอก'; b.classList.remove('copied'); }, 4000);
  });

  const checks = $$('.pcheck input');
  const done = $('#prepDone');
  function paintChecks() {
    const n = checks.filter(c => c.checked).length;
    checks.forEach(c => c.closest('.step').classList.toggle('done', c.checked));
    done.classList.toggle('all', n === checks.length);
    done.innerHTML = n === checks.length
      ? '<b>พร้อมครบ 6 ขั้น 🍀</b><span>เก่งมากครับพี่ วันเรียนเปิดคอม เปิดแอป แล้วเริ่มได้ทันที</span>'
      : `<b>เช็กแล้ว ${n} จาก ${checks.length} ขั้น</b><span>ติ๊กช่องท้ายแต่ละขั้นเมื่อทำเสร็จ หน้านี้จำไว้ให้</span>`;
    $$('[data-left]').forEach(el => { el.textContent = String(checks.length - n); });
  }
  checks.forEach(c => {
    c.checked = state.done[c.dataset.key] === true;
    c.addEventListener('change', () => { state.done[c.dataset.key] = c.checked; save(); paintChecks(); });
  });

  if (matchMedia('(max-width: 759px) and (pointer: coarse)').matches) $('#onPhone').hidden = false;

  applyChoice();
  paintChecks();
})();
