/* Preserve only the explicit referral on room links. The share and checkout
   scripts own attribution. Room metrics never include a ref, visitor or form. */
(() => {
  const params = new URLSearchParams(location.search);
  const ref = window.MyCloverShare?.clean(params.get('ref'));
  const page = location.pathname.startsWith('/xircle/') ? 'xircle' : 'routinex';
  const kept = location.pathname.startsWith('/routinex/v1/'); // the earlier pages, kept to look at: never counted
  const carry = link => {
    if (!ref || !link || !link.getAttribute('href')?.startsWith('/')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !/^\/(?:routinex\/(?:v1\/)?(?:absorb\/|build\/|control\/|daily\/|start\/)?|xircle\/|review\/)$/.test(url.pathname)) return;
    if (!url.searchParams.has('ref')) {
      url.searchParams.set('ref', ref);
      link.href = url.pathname + url.search + url.hash;
    }
  };
  document.querySelectorAll('a[href]').forEach(carry);
  document.addEventListener('click', e => carry(e.target.closest('a')), true);
  const report = target => {
    if (!target || kept || window.MyCloverShare?.off?.() || !window.fetch || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
    fetch('/api/share-stat', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ kind: 'room', page, target })
    }).catch(() => {});
  };
  document.addEventListener('click', e => report(e.target.closest('[data-room-event]')?.dataset.roomEvent));
  document.addEventListener('room-action', e => report(e.detail));
  if (location.pathname === '/' + page + '/') report('open');
})();
