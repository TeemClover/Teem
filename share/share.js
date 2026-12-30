/* /share · หน้าเดียวที่ X-VISOR ส่งให้ลูกค้า
   อ่าน ?ref= แล้วใส่ให้ปุ่มสั่งซื้อ จำรหัสล่าสุดไว้ในเครื่อง เผื่อลูกค้ากลับมาเปิดลิงก์ที่ไม่มีรหัส */
(function () {
  'use strict';
  var S = window.MyCloverShare;
  if (!S) return;
  var KEY = 'myclover.share.ref';
  var root = document.documentElement;
  root.classList.add('js');

  var ref = '';
  try { ref = S.clean(new URLSearchParams(location.search).get('ref')); } catch (e) {}
  try {
    if (ref) localStorage.setItem(KEY, ref);
    else ref = S.clean(localStorage.getItem(KEY));
  } catch (e) {}

  var buy = document.getElementById('buy');
  if (buy) buy.href = S.buyUrl(ref);
  S.track('view', 'share', '', ref);

  /* 4 ปุ่มเปิดแท็บใหม่เสมอ หน้านี้จึงยังอยู่ให้ลูกค้ากลับมากดปุ่มอื่น
     ปุ่ม รูทีน เซอเคิล รีวิว พกรหัสไปด้วย ทุกทางจึงจบที่หน้าสั่งซื้อใต้รหัสของคนส่ง */
  document.querySelectorAll('.tile[data-go]').forEach(function (tile) {
    var go = tile.getAttribute('data-go');
    if (go !== 'buy') tile.href = S.withRef(tile.getAttribute('href'), ref);
    tile.addEventListener('click', function () { S.track('click', 'share', go, ref); S.opened(go); });
  });

  var sub = document.getElementById('buy-sub');
  if (sub && ref) sub.textContent = 'รหัส ' + ref;

  /* ป้ายบนการ์ด: ยังไม่เคยเปิด = ใหม่ · เปิดแล้ว = กดแล้ว · รูทีนกับเซอเคิลบอกด้วยว่าอ่านแล้วกี่ %
     อ่านจากความจำในเครื่องนี้ แล้วอัปเดตเองทันทีที่ลูกค้ากลับมาที่แท็บนี้ */
  function paint() {
    var seen = S.seen();
    document.querySelectorAll('.tile[data-go]').forEach(function (tile) {
      var parts = seen[tile.getAttribute('data-go')];
      var opened = typeof parts === 'string';
      var state = tile.querySelector('.tile__state');
      state.textContent = opened ? 'กดแล้ว' : 'ใหม่';
      state.hidden = false;
      tile.classList.toggle('is-seen', opened);
      var read = tile.querySelector('.tile__read');
      if (!read) return;
      var n = S.percent(parts);
      read.hidden = !n;
      read.querySelector('.tile__pct').textContent = n === 100 ? 'อ่านครบแล้ว' : 'อ่านแล้ว ' + n + '%';
      read.style.setProperty('--read', n);
    });
  }
  paint();
  window.addEventListener('storage', paint);

  /* ปุ่มส่งต่อ: ลิงก์ที่ส่งออกไปมีรหัสเดิมติดไปด้วยเสมอ */
  var fwd = document.getElementById('fwd');
  var fwdText = document.getElementById('fwd-text');
  var canShare = typeof navigator.share === 'function';
  var canCopy = !!(navigator.clipboard && navigator.clipboard.writeText);
  if (fwd && (canShare || canCopy)) {
    fwd.hidden = false;
    var label = fwdText.textContent;
    var timer = 0;
    fwd.addEventListener('click', function () {
      S.track('click', 'share', 'forward', ref);
      var url = S.shareUrl(location.origin, ref);
      function copied() {
        fwdText.textContent = 'คัดลอกลิงก์แล้ว';
        clearTimeout(timer);
        timer = setTimeout(function () { fwdText.textContent = label; }, 1800);
      }
      if (canShare) {
        navigator.share({ title: document.title, url: url }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (canCopy) navigator.clipboard.writeText(url).then(copied, function () {});
        });
      } else {
        navigator.clipboard.writeText(url).then(copied, function () {});
      }
    });
  }

  /* ฉากมีชีวิต: รอหน้าโหลดเสร็จก่อนค่อยขอคลิปกับปกรีวิว หน้าแรกจึงขึ้นเร็วเท่าเดิม
     เครื่องที่ตั้งลดการเคลื่อนไหวหรือประหยัดเน็ตไว้ได้ภาพนิ่ง · เครื่องที่ไม่ยอมให้เล่นเอง เอาคลิปออก ไม่มีปุ่มเล่นค้าง */
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saver = navigator.connection && navigator.connection.saveData;
  var clips = [];
  function play(v) {
    var p = v.play();
    if (p && p.catch) p.catch(function (err) { if (err && err.name === 'NotAllowedError') v.classList.remove('on'); });
  }
  function live() {
    if (still || saver) return;
    document.querySelectorAll('.tile__set[data-live]').forEach(function (img) {
      var v = document.createElement('video');
      v.className = 'tile__live';
      v.muted = v.defaultMuted = v.loop = v.playsInline = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
      v.disablePictureInPicture = true;
      v.tabIndex = -1;
      v.addEventListener('playing', function () { v.classList.add('on'); });
      v.src = img.getAttribute('data-live');
      img.after(v);
      clips.push(v);
      play(v);
    });
  }
  /* จอรีวิว: 3 คนแรกค้างคนละ 2.2 วิ ที่เหลือตัดรัวคนละ .34 วิ แล้ววนกลับ
     ภาพไหนโหลดไม่ได้เอาออกก่อนนับจังหวะ จึงไม่มีช่องว่าง · โหลดไม่ได้เลยสักภาพ จอชมพูเดิมยังอยู่ */
  function reel(box) {
    var list = Array.prototype.slice.call(box.querySelectorAll('.rv__s'));
    var hold = list.map(function (s) { return s.classList.contains('rv__s--star') ? 2200 : 340; });
    var total = hold.reduce(function (a, b) { return a + b; }, 0);
    var at = 0;
    if (!list.length || !box.animate) return;
    list.forEach(function (s, i) {
      var opt = { duration: total, delay: at, iterations: Infinity };
      var end = hold[i] / total;
      var pop = Math.min(300, hold[i]) / total;
      s.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: end }, { opacity: 0, offset: end }, { opacity: 0, offset: 1 }], opt);
      s.firstChild.animate([
        { transform: 'scale(1.16)', offset: 0, easing: 'cubic-bezier(.2,.8,.2,1)' },
        { transform: 'scale(1.02)', offset: pop },
        { transform: hold[i] > 1000 ? 'scale(1.08)' : 'scale(1.02)', offset: end },
        { transform: 'scale(1.16)', offset: 1 }
      ], opt);
      at += hold[i];
    });
    box.classList.add('on');
  }
  function faces() {
    var box = document.querySelector('.rv');
    if (!box || still || saver) return;
    var imgs = box.querySelectorAll('img[data-src]');
    var left = imgs.length;
    function done() { left -= 1; if (!left) reel(box); }
    imgs.forEach(function (img) {
      img.onload = done;
      img.onerror = function () { img.parentNode.remove(); done(); };
      img.src = img.getAttribute('data-src');
    });
  }
  function start() { setTimeout(function () { live(); faces(); }, 200); }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);

  /* กดแล้วปุ่มยุบลงเล็กน้อย ให้รู้ว่ากดติด แล้วคืนรูปเมื่อกลับมาที่แท็บนี้ */
  function settle() {
    document.querySelectorAll('.tile.is-going').forEach(function (t) { t.classList.remove('is-going'); });
  }
  document.querySelectorAll('.tile').forEach(function (tile) {
    tile.addEventListener('click', function () {
      tile.classList.add('is-going');
      setTimeout(settle, 900);
    });
  });
  function back() { settle(); paint(); clips.forEach(play); }
  window.addEventListener('pageshow', back);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) back(); });
})();
