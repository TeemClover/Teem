/* /xvisor/pocket/: the reading meter and the moving phones.
 * A film (.mg-film) holds a phone (.mg-ph) with scenes (.mg-sc). Each scene has a caption (data-cap)
 * and targets the finger visits in order (data-tap="1", "2"...). A target may show more of the scene
 * (data-show="selector, selector"), put something away (data-hide) or type text (data-type, into data-into="selector").
 * Things marked data-h wait for their tap; data-h="auto" ones come in by themselves once the taps are done. */
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* reading meter: the page asks to be read to the end, so it shows how far the reader is */
  const meter = document.querySelector('[data-mg-meter]');
  if (meter) {
    const label = meter.querySelector('span');
    const KEY = 'xvisor.pocket.read';
    let done = false;
    try { done = localStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
    const paint = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const part = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 1;
      if (part >= 0.985 && !done) { done = true; try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ } }
      const full = part >= 0.985;
      meter.style.setProperty('--read', String(full ? 1 : part));
      meter.classList.toggle('is-done', full);
      label.textContent = full ? 'อ่านจบแล้ว 🎉' : `อ่านแล้ว ${Math.round(part * 100)}%${done ? ' · เคยอ่านจบแล้ว' : ''}`;
    };
    addEventListener('scroll', paint, { passive: true });
    addEventListener('resize', paint);
    paint();
  }

  class Film {
    constructor(root) {
      this.root = root;
      this.phone = root.querySelector('.mg-ph');
      this.scenes = $$('.mg-sc', root);
      this.cap = root.querySelector('.mg-cap');
      this.nav = root.querySelector('.mg-nav');
      this.finger = document.createElement('i');
      this.finger.className = 'mg-fg';
      this.phone.append(this.finger);
      this.token = 0;
      this.index = 0;
      this.visible = false;
      this.scenes.forEach((sc, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `ภาพที่ ${i + 1}: ${sc.dataset.cap}`);
        b.addEventListener('click', () => this.go(i));
        this.nav.append(b);
        // keep what a typing target starts with, so the scene can be played again
        $$('[data-into]', sc).forEach(t => { const f = sc.querySelector(t.dataset.into); if (f && f.dataset.first === undefined) f.dataset.first = f.textContent; });
      });
      this.phone.addEventListener('click', () => this.go((this.index + 1) % this.scenes.length));
      new IntersectionObserver(([e]) => {
        this.visible = e.isIntersecting;
        if (this.visible) this.go(this.index); else this.token++;
      }, { threshold: 0.4 }).observe(this.phone);
      this.show(0);
    }
    show(i) {
      this.index = i;
      this.scenes.forEach((sc, k) => sc.classList.toggle('is-on', k === i));
      [...this.nav.children].forEach((b, k) => b.setAttribute('aria-current', String(k === i)));
      const sc = this.scenes[i];
      this.cap.textContent = sc.dataset.cap;
      $$('[data-h]', sc).forEach(el => el.classList.toggle('is-in', reduce));
      $$('[data-into]', sc).forEach(t => { const f = sc.querySelector(t.dataset.into); if (f) f.textContent = reduce ? t.dataset.type : f.dataset.first; });
      this.finger.classList.remove('is-on', 'is-tap');
      return sc;
    }
    async go(i) {
      const tok = ++this.token;
      const sc = this.show(i);
      if (reduce) return;
      const alive = () => tok === this.token && this.visible;
      await wait(500);
      const taps = $$('[data-tap]', sc).sort((a, b) => Number(a.dataset.tap) - Number(b.dataset.tap));
      for (const el of taps) {
        if (!alive()) return;
        const box = this.phone.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        this.finger.style.transform = `translate(${r.left - box.left + r.width / 2}px,${r.top - box.top + r.height / 2}px)`;
        this.finger.classList.add('is-on');
        await wait(750);
        if (!alive()) return;
        this.finger.classList.add('is-tap');
        await wait(320);
        this.finger.classList.remove('is-tap');
        if (el.dataset.type) {
          const field = sc.querySelector(el.dataset.into);
          field.textContent = '';
          for (const ch of [...el.dataset.type]) { if (!alive()) return; field.textContent += ch; await wait(55); }
        }
        if (el.dataset.hide) $$(el.dataset.hide, sc).forEach(node => node.classList.remove('is-in'));
        if (el.dataset.show) {
          for (const node of $$(el.dataset.show, sc)) { if (!alive()) return; node.classList.add('is-in'); await wait(260); }
        }
        await wait(450);
      }
      this.finger.classList.remove('is-on');
      for (const node of $$('[data-h="auto"]', sc)) { if (!alive()) return; node.classList.add('is-in'); await wait(420); }
      await wait(1900);
      if (alive()) this.go((i + 1) % this.scenes.length);
    }
  }
  $$('[data-mg-film]').forEach(root => new Film(root));
})();
