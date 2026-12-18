/* /qr/stat · อ่านสรุปจาก /api/qr-stat (ต้องล็อกอินหลังบ้าน รหัสเดียวกับ /share/stat) แล้ววาดตัวเลข กราฟ ตาราง */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var code = '1216';
  var days = 7, metric = 'visitors', last = null;
  try {
    var saved = localStorage.getItem('myclover.qrstat.days');
    if (saved !== null && [1, 7, 30, 90, 0].indexOf(Number(saved)) >= 0) days = Number(saved);
  } catch (e) {}

  // 15 ธ.ค. 2569 หน้าเป็น Digital Card: open = แตะเปิดการ์ด, intro = แตะคลิปพี่นุ่น/เปิดเสียง, line = ปุ่มสั่งซื้อ LINE · video = ปุ่มคลิปเปิดกล่องของหน้าเดิม (เก็บไว้ดูย้อนหลัง)
  var TARGETS = { open: 'แตะเปิดจดหมาย', intro: 'คลิปพี่นุ่น (เล่น/เปิดเสียง)', routinex: 'RoutineX', line: 'สั่งซื้อ/สอบถาม LINE', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', video: 'คลิปเปิดกล่อง (หน้าเดิม)' };
  var ORDER = ['open', 'intro', 'routinex', 'line', 'instagram', 'tiktok', 'facebook', 'video'];
  var OS = { ios: 'iPhone', android: 'Android', mobile: 'มือถืออื่น', desktop: 'คอมพิวเตอร์' };
  var APP = { line: 'ใน LINE', facebook: 'ใน Facebook', instagram: 'ใน Instagram', tiktok: 'ใน TikTok' };
  var METRICS = { visitors: 'เครื่องไม่ซ้ำ', views: 'เปิดหน้า', clicks: 'กดต่อ' };
  // 15 ธ.ค. 2569: ดูคลิปถึงไหน (watch) · เลื่อนถึงไหน (reach) · อยู่นานแค่ไหน (stay) จาก /qr/qr.js
  var WATCH = [['play', 'เริ่มดู'], ['10', '10%'], ['25', '25%'], ['50', 'ครึ่งคลิป'], ['75', '75%'], ['90', '90%'], ['100', 'ดูจบ']];
  var REACH = { hero: 'หน้าแรก', video: 'คลิป', product: 'สินค้า', order: 'ปุ่ม LINE', social: 'โซเชียล', end: 'ท้ายหน้า' };
  var REACH_ORDER = ['hero', 'video', 'product', 'order', 'social', 'end'];
  var STAY = [['0', 'ไม่ถึง 10 วิ'], ['10', '10–30 วิ'], ['30', '30 วิ – 1 นาที'], ['60', '1–3 นาที'], ['180', '3–5 นาที'], ['300', '5 นาทีขึ้นไป']];
  var SHORT = { routinex: 'สินค้า', line: 'LINE', video: 'คลิปเปิดกล่อง', instagram: 'IG', tiktok: 'TikTok', facebook: 'FB' };

  function n(v) { return Number(v || 0).toLocaleString('th-TH'); }
  function pct(a, b) { return b ? Math.round(a / b * 100) + '%' : '0%'; }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function deviceName(d) {
    var p = String(d || '').split('-');
    return (OS[p[0]] || p[0] || 'ไม่ทราบ') + (p[1] ? ' · ' + (APP[p[1]] || p[1]) : '');
  }
  function thaiDay(offset) { return new Date(Date.now() - offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); }
  function dm(day) { return Number(day.slice(8)) + '/' + Number(day.slice(5, 7)); }
  function status(text, error) {
    var s = $('status');
    s.textContent = text || '';
    s.hidden = !text;
    s.classList.toggle('is-error', !!error);
  }
  function request(url, body) {
    return fetch(url, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) { var err = new Error(data.error || 'HTTP_' + res.status); err.code = data.error || 'HTTP_' + res.status; err.status = res.status; throw err; }
        return data;
      });
    });
  }

  function bars(box, rows) {
    box.textContent = '';
    var max = rows.reduce(function (m, r) { return Math.max(m, r.value); }, 0);
    if (!max) { box.appendChild(el('p', 'empty', 'ยังไม่มีข้อมูลในช่วงนี้')); return; }
    rows.forEach(function (r) {
      var row = el('div', 'bar');
      row.appendChild(el('span', 'bar__name', r.label));
      var track = el('span', 'bar__track');
      var fill = el('span', 'bar__fill');
      fill.style.width = (r.value ? Math.max(3, r.value / max * 100) : 0) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', 'bar__num', n(r.value)));
      box.appendChild(row);
    });
  }

  /* แท่งแบบมี % เทียบฐาน (ใช้กับเส้นทางในหน้า) */
  function stepBars(box, rows, base) {
    box.textContent = '';
    if (!base) { box.appendChild(el('p', 'empty', 'ยังไม่มีข้อมูลในช่วงนี้')); return; }
    rows.forEach(function (r) {
      var row = el('div', 'bar');
      row.appendChild(el('span', 'bar__name', r.label));
      var track = el('span', 'bar__track');
      var fill = el('span', 'bar__fill');
      fill.style.width = (r.value ? Math.max(2, Math.min(100, r.value / base * 100)) : 0) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      var num = el('span', 'bar__num', n(r.value));
      num.appendChild(el('small', '', pct(r.value, base)));
      row.appendChild(num);
      box.appendChild(row);
    });
  }

  function table(id, rows, cells, cols) {
    var body = $(id).tBodies[0];
    body.textContent = '';
    if (!rows.length) {
      var tr = el('tr'); var td = el('td', 'empty', 'ยังไม่มีข้อมูลในช่วงนี้');
      td.colSpan = cols; tr.appendChild(td); body.appendChild(tr); return;
    }
    rows.forEach(function (r) {
      var tr = el('tr');
      cells(r).forEach(function (c) { tr.appendChild(el('td', c[1] || '', c[0])); });
      body.appendChild(tr);
    });
  }

  /* กราฟ: วันนี้ = 24 ชั่วโมง · ช่วงอื่น = ทุกวันในช่วง (วันที่ไม่มีคนเปิดเป็น 0) */
  function series(d) {
    if (days === 1) {
      var byHour = {};
      (d.hourly || []).forEach(function (r) { byHour[r.hour] = r; });
      return Array.from({ length: 24 }, function (_, h) {
        var r = byHour[h] || {};
        return { label: (h < 10 ? '0' : '') + h + ':00', v: { visitors: r.visitors || 0, views: r.views || 0, clicks: null } };
      });
    }
    var byDay = {};
    (d.daily || []).forEach(function (r) { byDay[r.day] = r; });
    var count = days;
    if (!count) {
      var first = d.coverage && d.coverage.first_at ? d.coverage.first_at.slice(0, 10) : thaiDay(0);
      count = Math.min(400, Math.max(1, Math.round((Date.parse(thaiDay(0)) - Date.parse(first)) / 86400000) + 1));
    }
    var out = [];
    for (var i = count - 1; i >= 0; i--) {
      var key = thaiDay(i), r = byDay[key] || {};
      out.push({ label: dm(key), v: { visitors: r.visitors || 0, views: r.views || 0, clicks: r.clicks || 0 } });
    }
    return out;
  }

  function renderChart(d) {
    var hourMode = days === 1;
    if (hourMode && metric === 'clicks') metric = 'visitors';
    document.querySelectorAll('#trend-metric [data-metric]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.metric === metric));
      b.hidden = hourMode && b.dataset.metric === 'clicks';
    });
    $('trend-title').textContent = hourMode ? 'วันนี้ รายชั่วโมง' : 'รายวัน';
    var items = series(d), total = 0, peak = null;
    items.forEach(function (it) { var v = it.v[metric] || 0; total += v; if (!peak || v > (peak.v[metric] || 0)) peak = it; });
    $('trend-note').textContent = !total ? METRICS[metric] + ' ยังไม่มีในช่วงนี้'
      : (hourMode || metric !== 'visitors' ? METRICS[metric] + ' รวม ' + n(total) + ' · ' : '') + 'เยอะสุด ' + peak.label + ' (' + n(peak.v[metric]) + ')';
    var chart = $('chart');
    chart.textContent = '';
    chart.setAttribute('aria-label', 'กราฟ' + METRICS[metric]);
    var max = Math.max(1, peak ? peak.v[metric] : 0);
    var plot = el('div', 'chart__plot');
    [1, 0.5, 0].forEach(function (f) {
      var line = el('div', 'chart__grid');
      line.style.bottom = (f * 100) + '%';
      line.appendChild(el('span', '', f ? n(Math.round(max * f * 10) / 10) : '0'));
      plot.appendChild(line);
    });
    var cols = el('div', 'chart__cols'), axis = el('div', 'chart__axis');
    var every = hourMode ? 3 : Math.max(1, Math.ceil(items.length / 7));
    items.forEach(function (it, i) {
      var v = it.v[metric] || 0;
      var col = el('div', 'col' + (v && it === peak ? ' is-peak' : ''));
      col.title = it.label + ' · เปิด ' + n(it.v.views) + ' · เครื่อง ' + n(it.v.visitors) + (it.v.clicks == null ? '' : ' · กดต่อ ' + n(it.v.clicks));
      var bar = el('span', 'col__bar');
      bar.style.height = v ? Math.max(2, v / max * 100) + '%' : '0';
      if (v && it === peak) bar.appendChild(el('span', 'col__val', n(v)));
      col.appendChild(bar);
      cols.appendChild(col);
      axis.appendChild(el('span', '', i % every === 0 ? it.label : ''));
    });
    plot.appendChild(cols);
    chart.appendChild(plot);
    chart.appendChild(axis);
  }

  function render(d) {
    last = d;
    var s = d.summary || {};
    $('k-views').textContent = n(s.views);
    $('k-last').textContent = s.last_at ? 'ล่าสุด ' + s.last_at.slice(8, 10) + '/' + s.last_at.slice(5, 7) + ' ' + s.last_at.slice(11) : 'ยังไม่มีคนเปิด';
    $('k-visitors').textContent = n(s.visitors);
    $('k-fresh').textContent = n(s.fresh) + ' เครื่องใหม่ในช่วงนี้';
    var steps = {};
    (d.steps || []).forEach(function (r) { steps[r.kind + ':' + r.target] = r; });
    var got = function (key) { return (steps[key] || {}).visitors || 0; };
    $('k-open').textContent = n(got('click:open'));
    $('k-open-rate').textContent = pct(got('click:open'), s.visitors) + ' ของเครื่อง';
    $('k-play').textContent = n(got('watch:play'));
    $('k-play-rate').textContent = n(got('watch:100')) + ' เครื่องดูจบ';
    $('k-line').textContent = n(got('click:line'));
    $('k-line-rate').textContent = pct(got('click:line'), s.visitors) + ' ของเครื่อง';
    $('k-return').textContent = n(s.returning);

    stepBars($('funnel'), [
      { label: 'สแกนเปิดหน้า', value: s.visitors || 0 },
      { label: 'แตะเปิดจดหมาย', value: got('click:open') },
      { label: 'เลื่อนถึงคลิป', value: got('reach:video') },
      { label: 'กดดูคลิป', value: got('watch:play') },
      { label: 'ดูถึงครึ่งคลิป', value: got('watch:50') },
      { label: 'ดูคลิปจบ', value: got('watch:100') },
      { label: 'เลื่อนถึงสินค้า', value: got('reach:product') },
      { label: 'กดดูรายละเอียดสินค้า', value: got('click:routinex') },
      { label: 'เลื่อนถึงปุ่ม LINE', value: got('reach:order') },
      { label: 'กดสั่งซื้อ/สอบถาม LINE', value: got('click:line') },
      { label: 'เลื่อนถึงท้ายหน้า', value: got('reach:end') },
    ], s.visitors || 0);
    stepBars($('watch'), WATCH.map(function (w) { return { label: w[1], value: got('watch:' + w[0]) }; }), s.visitors || 0);
    bars($('stay'), STAY.map(function (st) { return { label: st[1], value: (steps['stay:' + st[0]] || {}).events || 0 }; }));
    var rep = {};
    (d.repeat || []).forEach(function (r) { var k = Math.min(r.days, 4); rep[k] = (rep[k] || 0) + r.visitors; });
    bars($('repeat'), [[1, 'เข้า 1 วัน'], [2, 'เข้า 2 วัน'], [3, 'เข้า 3 วัน'], [4, '4 วันขึ้นไป']].map(function (x) { return { label: x[1], value: rep[x[0]] || 0 }; }));

    table('people', d.people || [], function (r) {
      var days = String(r.day_list || '').split(',').filter(Boolean).sort().map(dm).join(', ');
      var reached = String(r.reached || '').split(',');
      var far = REACH_ORDER.filter(function (k) { return reached.indexOf(k) >= 0; }).pop();
      var went = String(r.went || '').split(',').filter(Boolean).map(function (t) { return SHORT[t] || t; }).join(', ');
      var watched = r.watched == null ? (r.played ? 'เริ่มดู' : '-') : (r.watched >= 100 ? 'ดูจบ' : r.watched + '%');
      var stayed = r.stayed == null ? '-' : (STAY.filter(function (st) { return Number(st[0]) === r.stayed; })[0] || [0, '-'])[1];
      return [[r.id + ' · ' + deviceName(r.device)], [n(r.views) + ' ครั้ง'], [(r.days > 1 ? r.days + ' วัน: ' : '') + days, 'days'],
        [r.opened ? 'เปิด' : '-', r.opened ? 'yes' : 'muted'], [watched, r.watched >= 100 ? 'yes' : ''], [far ? REACH[far] : '-'],
        [went || '-'], [stayed], [r.last_at ? dm(r.last_at.slice(0, 10)) + ' ' + r.last_at.slice(11) : '-', 'muted']];
    }, 9);

    $('k-clicks').textContent = n(s.clicks);
    $('k-clickers').textContent = n(s.clickers) + ' เครื่อง';
    $('k-rate').textContent = pct(s.clickers, s.visitors);

    renderChart(d);
    table('daily', d.daily || [], function (r) {
      return [[r.day.slice(8) + '/' + r.day.slice(5, 7) + '/' + r.day.slice(2, 4)], [n(r.views)], [n(r.visitors)], [n(r.clicks)]];
    }, 4);

    var byTarget = {};
    (d.targets || []).forEach(function (r) { byTarget[r.target] = r; });
    var targets = ORDER.map(function (t) { return byTarget[t] || { target: t, clicks: 0, visitors: 0 }; })
      .sort(function (a, b) { return b.clicks - a.clicks; });
    table('targets', targets, function (r) {
      return [[TARGETS[r.target] || r.target, 'target'], [n(r.clicks)], [n(r.visitors)], [pct(r.visitors, s.visitors), 'muted']];
    }, 4);

    bars($('devices'), (d.devices || []).map(function (r) { return { label: deviceName(r.device), value: r.visitors || r.views }; }));
    var slots = [['ตี 0 – 6 โมง', 0, 6], ['6 โมง – เที่ยง', 6, 12], ['เที่ยง – 6 โมงเย็น', 12, 18], ['6 โมงเย็น – เที่ยงคืน', 18, 24]];
    bars($('hours'), slots.map(function (sl) {
      var v = (d.hourly || []).reduce(function (sum, r) { return r.hour >= sl[1] && r.hour < sl[2] ? sum + r.views : sum; }, 0);
      return { label: sl[0], value: v };
    }));

    var since = d.since ? new Date(d.since).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';
    $('foot').textContent = 'เวลาไทย · นับตั้งแต่ ' + since + ' (ไม่รวมช่วงทดลอง) · อัปเดต ' + new Date(d.generatedAt || Date.now()).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' · เครื่องไม่ซ้ำนับจากเบราว์เซอร์ (ล้างข้อมูลเบราว์เซอร์ = นับเป็นเครื่องใหม่)';
  }

  function load() {
    status('กำลังโหลด…');
    return request('/api/qr-stat?code=' + code + '&days=' + days).then(function (data) {
      $('login').hidden = true;
      $('range').hidden = false;
      $('dash').hidden = false;
      status('');
      render(data);
    }, function (err) {
      if (err.status === 401) { showLogin(); return; }
      status('โหลดไม่สำเร็จ (' + err.code + ') ลองใหม่อีกครั้ง', true);
    });
  }

  function showLogin() {
    $('dash').hidden = true;
    $('range').hidden = true;
    $('login').hidden = false;
    status('');
    $('password').focus();
  }

  $('login').addEventListener('submit', function (event) {
    event.preventDefault();
    var pw = $('password').value;
    var msg = $('login-msg');
    msg.hidden = true;
    if (!pw) { $('password').focus(); return; }
    request('/api/backoffice-auth', { action: 'login', password: pw }).then(function () {
      $('password').value = '';
      return load();
    }, function (err) {
      msg.textContent = err.code === 'TOO_MANY_ATTEMPTS' ? 'ลองผิดหลายครั้ง รอสักครู่แล้วลองใหม่' : err.code === 'BAD_PASSWORD' ? 'รหัสไม่ถูก' : 'เข้าไม่ได้ (' + err.code + ')';
      msg.hidden = false;
    });
  });

  var buttons = document.querySelectorAll('#range button');
  function mark() { buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days)); }); }
  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      days = Number(b.dataset.days);
      try { localStorage.setItem('myclover.qrstat.days', String(days)); } catch (e) {}
      mark();
      load();
    });
  });
  mark();
  document.querySelectorAll('#trend-metric [data-metric]').forEach(function (b) {
    b.addEventListener('click', function () { metric = b.dataset.metric; if (last) renderChart(last); });
  });
  $('logout').addEventListener('click', function () {
    request('/api/backoffice-auth', { action: 'logout' }).then(showLogin, showLogin);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !$('dash').hidden) load(); });
  load();
})();
