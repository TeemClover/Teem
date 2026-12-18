/* LUCKY upgrades: which of the three upgrade modules this X-VISOR has installed.
   Kept in this browser only (localStorage). The X-VISOR ticks a module after following its guide,
   or after Lucky checks the machine with the copy prompt on /xvisor/tools/#upgrade.

   Markup it understands
   - [data-upgrade="voice|chrome|airova"]  gets .is-on when installed; children [data-upgrade-state]
     show data-on / data-off text.
   - button[data-upgrade-toggle="…"]       marks the module installed or not (aria-pressed).
   - [data-upgrade-done] [data-upgrade-left] [data-upgrade-level] [data-upgrade-title]  live counters.
   - .xp i                                  one bar per module, lit for each installed module.
   - ?installed=voice in the URL marks that module (links from the end of each guide). */
(() => {
  const KEY = 'xvisor.upgrades.v1';
  const MODULES = ['voice', 'chrome', 'airova'];
  const TITLES = ['คู่หูพร้อมงาน', 'คู่หูมีพลังเสริม', 'คู่หูตัวท็อป', 'ลัคกี้ร่างเต็ม'];

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
  }
  function write(value) {
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* private mode: the page still works for this visit */ }
  }

  let state = read();
  const query = new URLSearchParams(location.search).get('installed');
  if (MODULES.includes(query) && !state[query]) {
    state = { ...state, [query]: Date.now() };
    write(state);
  }

  const setText = (selector, text) => document.querySelectorAll(selector).forEach(node => { node.textContent = text; });

  function render() {
    const done = MODULES.filter(id => state[id]).length;
    document.querySelectorAll('[data-upgrade]').forEach(node => {
      const on = Boolean(state[node.dataset.upgrade]);
      node.classList.toggle('is-on', on);
      node.querySelectorAll('[data-upgrade-state]').forEach(label => {
        label.textContent = on ? 'พี่บันทึกว่าติดตั้งแล้ว' : label.dataset.off;
      });
    });
    document.querySelectorAll('[data-upgrade-toggle]').forEach(button => {
      const on = Boolean(state[button.dataset.upgradeToggle]);
      button.setAttribute('aria-pressed', String(on));
      const label = button.querySelector('[data-label]') || button;
      label.textContent = on ? 'บันทึกแล้ว ✓ · แตะเพื่อยกเลิก' : (button.dataset.off || 'ติดตั้งแล้ว กดบันทึก');
    });
    setText('[data-upgrade-done]', String(done));
    setText('[data-upgrade-left]', String(MODULES.length - done));
    setText('[data-upgrade-level]', String(done + 1));
    setText('[data-upgrade-title]', TITLES[done]);
    document.querySelectorAll('[data-ability-count]').forEach(node => {
      node.textContent = String(Number(node.dataset.base || 0) + done);
    });
    document.querySelectorAll('.xp').forEach(bar => {
      [...bar.children].forEach((cell, index) => cell.classList.toggle('on', index < done));
    });
    document.documentElement.dataset.luckyLevel = String(done + 1);
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-upgrade-toggle]');
    if (!button) return;
    const id = button.dataset.upgradeToggle;
    if (!MODULES.includes(id)) return;
    state = { ...state };
    if (state[id]) delete state[id];
    else state[id] = Date.now();
    write(state);
    render();
  });

  // Another tab (a guide page) may have marked a module.
  window.addEventListener('storage', event => {
    if (event.key !== KEY) return;
    state = read();
    render();
  });

  render();
})();
