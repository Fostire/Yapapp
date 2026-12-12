(function () {
'use strict';
var C = Core;
function $(id) { return document.getElementById(id); }
var S = { settings: null, days: new Map(), rows: [], byN: {}, today: C.todayKey(), date: null, range: '30', year: null,
          meta: {}, prev: { t: 4, h: 4 }, histN: 50 };
S.date = S.today;
var db = null, saveTimer = null;

/* ================= storage (IndexedDB) ================= */
function openDB() {
  return new Promise(function (res, rej) {
    var q = indexedDB.open('pt', 1);
    q.onupgradeneeded = function () { q.result.createObjectStore('days', { keyPath: 'd' }); q.result.createObjectStore('meta'); };
    q.onsuccess = function () { res(q.result); };
    q.onerror = function () { rej(q.error); };
  });
}
function tx(store, mode, fn) {
  if (!db) return Promise.resolve(null);
  return new Promise(function (res, rej) {
    var t = db.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = function () { res(r && r.result); };
    t.onerror = t.onabort = function () { rej(t.error); };
  });
}
function metaSet(k, v) { S.meta[k] = v; return tx('meta', 'readwrite', function (s) { return s.put(v, k); }); }
function putDays(keys) { return tx('days', 'readwrite', function (s) { keys.forEach(function (k) { s.put(S.days.get(k)); }); }); }
function saveSettings() { S.settings.u = Date.now(); return metaSet('settings', S.settings); }

function recompute() {
  S.rows = C.compute(Array.from(S.days.values()), S.settings);
  S.byN = {}; S.rows.forEach(function (r) { S.byN[r.n] = r; });
}

/* ================= helpers ================= */
function toast(msg, ms) {
  var t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, ms || 2200);
}
function r0(v) { return Math.round(v); }
function fmtN(v) { return v == null ? '–' : String(r0(v)); }
function fmtH(h) { return String(+(+h).toFixed(2)); }
function dayLabel(key) {
  var n = C.dn(key), t = C.dn(S.today);
  return n === t ? 'Today' : n === t - 1 ? 'Yesterday' : C.DOW[C.wd(n)];
}
function tcol() { return S.settings.targetDaily; }
function chip(s, cls) { var c = C.color(s, tcol()); return '<span class="chip' + (cls ? ' ' + cls : '') + '" style="background:' + c[0] + ';color:' + c[1] + '">' + r0(s) + '</span>'; }
function last() { return S.rows.length ? S.rows[S.rows.length - 1] : null; }

/* ================= TODAY ================= */
function parseT(v) { v = v.trim(); if (v === '') return null; var n = Math.floor(parseFloat(v.replace(',', '.'))); return isFinite(n) ? Math.min(999, Math.max(0, n)) : null; }
function parseH(v) { v = v.trim(); if (v === '') return null; var n = parseFloat(v.replace(',', '.')); return isFinite(n) ? Math.round(Math.min(24, Math.max(0, n)) * 100) / 100 : null; }

function renderStrip() {
  var td = C.dn(S.today), h = '', i, n, key, r, c;
  for (i = 6; i >= 0; i--) {
    n = td - i; key = C.dk(n); r = S.byN[n];
    c = r ? C.color(r.s, tcol()) : null;
    h += '<button class="sd' + (key === S.date ? ' sel' : '') + (r ? '' : ' empty') + '" data-d="' + key + '"' + (r ? ' style="background:' + c[0] + ';color:' + c[1] + '"' : '') + '><small>' + (i === 0 ? 'Today' : C.DOW[C.wd(n)]) + '</small><b>' + (r ? r0(r.s) : '–') + '</b></button>';
  }
  $('strip').innerHTML = h;
}
function loadDay() {
  var rec = S.days.get(S.date), live = rec && !rec.del;
  $('t').value = live ? rec.t : ''; $('h').value = live ? fmtH(rec.h) : '';
  var n = C.dn(S.date);
  $('dl').textContent = dayLabel(S.date);
  $('ds').textContent = C.fmtDate(n, n < C.dn(S.today) - 300 || C.dn(S.today) - n < 0);
  $('next').disabled = S.date >= S.today;
  $('dpick').max = S.today; $('dpick').value = S.date;
  $('saved').textContent = '';
  renderStrip(); preview();
}
function preview() {
  var t = parseT($('t').value), h = parseH($('h').value), sc = $('sc');
  if (t == null && h == null) {
    sc.style.background = ''; sc.style.color = ''; $('scv').textContent = '–'; $('scs').textContent = 'Enter your numbers below';
  } else {
    var s = C.score(t, h, S.settings), c = C.color(s, tcol());
    sc.style.background = c[0]; sc.style.color = c[1]; $('scv').textContent = r0(s);
    $('scs').textContent = s > tcol() ? 'Above your target of ' + r0(tcol()) + ' 🎉' : r0(s / tcol() * 100) + '% of your daily target (' + r0(tcol()) + ')';
  }
}
function commit() {
  clearTimeout(saveTimer); saveTimer = null;
  var t = parseT($('t').value), h = parseH($('h').value), key = S.date, old = S.days.get(key), rec;
  if (t == null && h == null) {
    if (!old || old.del) return;
    rec = { d: key, t: 0, h: 0, u: Date.now(), del: 1 };            // tombstone, so deletions can sync later
  } else {
    if (old && !old.del && old.t === (t || 0) && old.h === (h || 0)) return;
    rec = { d: key, t: t || 0, h: h || 0, u: Date.now() };
  }
  S.days.set(key, rec); recompute(); putDays([key]).then(function () {
    $('saved').textContent = rec.del ? 'Cleared' : 'Saved ✓';
    if (!S.meta.persisted && navigator.storage && navigator.storage.persist) { navigator.storage.persist(); metaSet('persisted', 1); }
  }, function () { toast('Could not save. Is storage blocked?', 4000); });
  todayStats(); banner(); renderStrip();
}
function queueSave() { preview(); $('saved').textContent = ''; clearTimeout(saveTimer); saveTimer = setTimeout(commit, 500); }
function todayStats() {
  var l = last(), el = $('tstats');
  if (!l) { el.textContent = 'Your averages and streak will show up here.'; return; }
  el.innerHTML = '7-day avg <b>' + r0(l.w) + '</b> · Year avg <b>' + r0(l.y) + '</b> · Streak <b>' + C.streak(S.rows, tcol()) + '</b> day' + (C.streak(S.rows, tcol()) === 1 ? '' : 's') + ' on target';
}
function banner() {
  var b = $('banner'), lb = S.meta.lastBackup, n = S.days.size, due = n >= 14 && (!lb || Date.now() - lb > 30 * 864e5);
  b.hidden = !due;
  if (due) b.textContent = lb ? 'It has been over a month since your last backup. Tap to back up.' : 'You have ' + n + ' days of data and no backup yet. Tap to back up.';
}
function step(f, d) {
  var el = $(f), v = el.value.trim() === '' ? null : parseFloat(el.value.replace(',', '.')), inc = f === 't' ? 1 : 0.5;
  v = Math.max(0, (v || 0) + d * inc); if (f === 'h') v = Math.min(24, v);
  el.value = f === 't' ? Math.floor(v) : fmtH(v); queueSave();
}
function setDate(key) { commit(); S.date = key > S.today ? S.today : key; loadDay(); }

/* ================= CHARTS (tiny SVG helpers) ================= */
function niceStep(x) { var p = Math.pow(10, Math.floor(Math.log(x) / Math.LN10)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
function chart(o) {
  var W = 340, H = 175, L = 34, R = 8, T = 8, B = 22, pw = W - L - R, ph = H - T - B, n = o.n, i, k, out = [];
  var mx = 10;
  (o.bars || []).forEach(function (b) { if (b && b.v > mx) mx = b.v; });
  (o.lines || []).forEach(function (l) { l.v.forEach(function (v) { if (v != null && v > mx) mx = v; }); });
  (o.hl || []).forEach(function (h) { if (h.v > mx) mx = h.v; });
  var st = niceStep(mx * 1.05 / 4), top = st * Math.ceil(mx * 1.02 / st), slot = pw / n;
  function y(v) { return (T + ph * (1 - v / top)).toFixed(1); }
  function x(i) { return (L + slot * (i + 0.5)).toFixed(1); }
  for (k = 0; k * st <= top + 1e-9; k++) {
    out.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(k * st) + '" y2="' + y(k * st) + '" stroke="currentColor" opacity=".18"/>');
    out.push('<text x="' + (L - 4) + '" y="' + (+y(k * st) + 3.5) + '" font-size="10" text-anchor="end" fill="currentColor">' + (k * st) + '</text>');
  }
  if (o.bars) {
    var bw = Math.min(26, Math.max(1, slot * 0.78));
    o.bars.forEach(function (b, i) {
      if (!b || b.v == null) return;
      out.push('<rect x="' + (L + slot * (i + 0.5) - bw / 2).toFixed(1) + '" y="' + y(b.v) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.5, T + ph - y(b.v)).toFixed(1) + '" rx="' + (bw > 5 ? 2 : 0) + '" fill="' + b.c + '"/>');
    });
  }
  (o.hl || []).forEach(function (h) {
    out.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(h.v) + '" y2="' + y(h.v) + '" stroke="' + h.c + '" stroke-width="1.6" stroke-dasharray="5 4"/>');
  });
  (o.lines || []).forEach(function (l) {
    var d = '', pen = false;
    l.v.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i) + ' ' + y(v); pen = true; });
    out.push('<path d="' + d + '" fill="none" stroke="' + l.c + '" stroke-width="2" stroke-linejoin="round"' + (l.dash ? ' stroke-dasharray="5 3"' : '') + '/>');
    if (l.dots) l.v.forEach(function (v, i) { if (v != null && (!l.dotFrom || i >= l.dotFrom)) out.push('<circle cx="' + x(i) + '" cy="' + y(v) + '" r="3" fill="' + l.c + '"/>'); });
  });
  (o.ticks || []).forEach(function (t) {
    out.push('<text x="' + Math.min(W - 14, Math.max(L + 10, +x(t.i))) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="currentColor">' + t.l + '</text>');
  });
  return '<svg class="ch" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + o.title + '">' + out.join('') + '</svg>';
}
function legend(items) { return '<div class="lg">' + items.map(function (i) { return '<span><i class="' + (i.d ? 'd' : '') + '" style="border-color:' + i.c + '"></i>' + i.t + '</span>'; }).join('') + '</div>'; }
function card(title, svg, lg) { return '<div class="card"><h3>' + title + '</h3>' + svg + (lg || '') + '</div>'; }
function dateTicks(from, len) {
  var cnt = Math.min(5, len), t = [], i, long = len > 400;
  for (i = 0; i < cnt; i++) { var ix = cnt === 1 ? 0 : Math.round(i * (len - 1) / (cnt - 1)); t.push({ i: ix, l: C.fmtShort(from + ix, long) }); }
  return t;
}

/* ================= DASHBOARD ================= */
function yearsList() {
  var ys = {}, cy = +S.today.slice(0, 4); ys[cy] = 1; S.rows.forEach(function (r) { ys[r.yr] = 1; });
  return Object.keys(ys).map(Number).sort(function (a, b) { return b - a; });
}
function renderDash() {
  var el = $('dash'), st = S.settings, td = C.dn(S.today), ys = yearsList();
  if (S.year == null) S.year = ys[0];
  var from, to, ttl;
  if (S.range === '30') { from = td - 29; to = td; }
  else if (S.range === 'year') { from = C.dn(S.year + '-01-01'); to = Math.min(td, C.dn(S.year + '-12-31')); }
  else { from = S.rows.length ? S.rows[0].n : td; to = td; }
  var len = to - from + 1, inR = S.rows.filter(function (r) { return r.n >= from && r.n <= to; });
  var h = '<div class="seg"><button data-r="30"' + (S.range === '30' ? ' class="on"' : '') + '>30 days</button>' +
    '<div class="yw"><button data-r="year"' + (S.range === 'year' ? ' class="on"' : '') + '>' + (S.range === 'year' ? S.year + ' ▾' : 'Year') + '</button>' +
    (S.range === 'year' ? '<select id="ysel" aria-label="Choose year">' + ys.map(function (y) { return '<option' + (y === S.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select>' : '') + '</div>' +
    '<button data-r="all"' + (S.range === 'all' ? ' class="on"' : '') + '>All time</button></div>';
  if (!S.rows.length) { el.innerHTML = h + '<div class="card mini">No data yet. Enter today\'s numbers on the Today tab and your dashboard will appear here.</div>'; return; }
  var l = last(), sum = 0, best = 0, on = 0;
  inR.forEach(function (r) { sum += r.s; if (r.s > best) best = r.s; if (r.s >= st.targetDaily) on++; });
  var fc = C.forecast(S.rows), tr = C.trendLabel(fc.slope, st.targetDaily), sk = C.streak(S.rows, st.targetDaily);
  h += '<div class="tiles">' + [
    ['Days tracked', inR.length], ['Average', inR.length ? r0(sum / inR.length) : '–'], ['7-day average', r0(l.w)],
    ['Best day', r0(best)], ['Days on target', inR.length ? on + ' (' + r0(on / inR.length * 100) + '%)' : '–'], ['Streak on target', sk + ' d']
  ].map(function (t) { return '<div class="tile"><i>' + t[0] + '</i><b>' + t[1] + '</b></div>'; }).join('') + '</div>';
  h += '<p class="msg">' + 'Your 7-day average is ' + r0(Math.abs(l.w - st.targetWeekly)) + (l.w >= st.targetWeekly ? ' above' : ' below') + ' your weekly target (' + r0(st.targetWeekly) + '). Your year average is ' + r0(Math.abs(l.y - st.targetYear)) + (l.y >= st.targetYear ? ' above' : ' below') + ' your target (' + r0(st.targetYear) + '). Trend: ' + (tr === 'up' ? '▲ improving' : tr === 'down' ? '▼ declining' : '► steady') + '.</p>';

  var bars = [], w7 = [], yv = [], i, r, useA = S.range === 'all';
  for (i = 0; i < len; i++) {
    r = S.byN[from + i];
    bars.push(r ? { v: r.s, c: C.color(r.s, st.targetDaily)[0] } : null); w7.push(r ? r.w : null); yv.push(r ? (useA ? r.a : r.y) : null);
  }
  var ticks = dateTicks(from, len), RED = '#c62828';
  if (!inR.length) h += '<div class="card mini">No entries in this range yet.</div>';
  else {
    h += card('Daily score', chart({ n: len, bars: bars, hl: [{ v: st.targetDaily, c: RED }], ticks: ticks, title: 'Daily score' }), legend([{ c: RED, t: 'Daily target', d: 1 }]));
    h += card('7-day rolling average', chart({ n: len, lines: [{ v: w7, c: '#2e6fd0' }], hl: [{ v: st.targetWeekly, c: RED }], ticks: ticks, title: '7-day average' }), legend([{ c: '#2e6fd0', t: '7-day average' }, { c: RED, t: 'Target', d: 1 }]));
    h += card(useA ? 'All-time average' : 'Year average (to date)', chart({ n: len, lines: [{ v: yv, c: '#3f8f4a' }], hl: [{ v: st.targetYear, c: RED }], ticks: ticks, title: 'Year average' }), legend([{ c: '#3f8f4a', t: useA ? 'All-time average' : 'Year average' }, { c: RED, t: 'Target', d: 1 }]));
  }
  var f0 = fc.last - 6, act = fc.actual.concat([null, null, null, null, null, null, null]);
  h += card('Trendline: last 7 days → next 7 days', chart({ n: 14, lines: [{ v: fc.fit, c: '#e8710a', dash: 1, dots: 1, dotFrom: 7 }, { v: act, c: '#2e6fd0', dots: 1 }], hl: [{ v: st.targetDaily, c: RED }],
    ticks: [0, 6, 13].map(function (i) { return { i: i, l: C.fmtShort(f0 + i) }; }), title: 'Forecast' }),
    legend([{ c: '#2e6fd0', t: 'Actual' }, { c: '#e8710a', t: 'Trend & forecast', d: 1 }, { c: RED, t: 'Target', d: 1 }]) +
    '<div class="note">Straight-line trend of the last 7 days. Days without an entry count as 0 here.</div>');
  var fr = '';
  for (i = 0; i < 7; i++) fr += '<div class="row" style="cursor:default"><span>' + C.fmtDate(fc.last + 1 + i) + '</span>' + chip(fc.fit[7 + i]) + '</div>';
  h += '<div class="card"><h3>Forecast: next 7 days</h3>' + fr + '</div>';
  var wa = C.weekdayAvg(inR), tcl = function (v) { return v == null ? null : { v: v, c: C.color(v, st.targetDaily)[0] }; };
  h += card('Average score by weekday', chart({ n: 7, bars: wa.map(tcl), hl: [{ v: st.targetDaily, c: RED }], ticks: C.DOW.map(function (d, i) { return { i: i, l: d }; }), title: 'By weekday' }), legend([{ c: RED, t: 'Daily target', d: 1 }]));
  var my = S.range === 'year' ? S.year : (inR.length ? inR[inR.length - 1].yr : +S.today.slice(0, 4));
  h += card('Average score by month (' + my + ')', chart({ n: 12, bars: C.monthAvg(S.rows, my).map(tcl), hl: [{ v: st.targetDaily, c: RED }], ticks: C.MON.map(function (m, i) { return { i: i, l: m.slice(0, 1) }; }), title: 'By month' }), legend([{ c: RED, t: 'Daily target', d: 1 }]));
  el.innerHTML = h;
}

/* ================= HISTORY ================= */
function renderHist() {
  var el = $('hist'), rows = S.rows, h = '<h2>History</h2>';
  if (!rows.length) { el.innerHTML = h + '<div class="card mini">Nothing here yet.</div>'; return; }
  var cy = +S.today.slice(0, 4), shown = Math.min(rows.length, S.histN), i, r;
  h += '<div class="card" style="padding:4px 12px">';
  for (i = rows.length - 1; i >= rows.length - shown; i--) {
    r = rows[i];
    h += '<div class="row" data-d="' + r.d + '"><span>' + C.fmtDate(r.n, r.yr !== cy) + '<br><small>' + r.t + ' task' + (r.t === 1 ? '' : 's') + ' · ' + fmtH(r.h) + ' h</small></span>' + chip(r.s) + '</div>';
  }
  h += '</div>';
  if (shown < rows.length) h += '<button class="btn" id="more">Show older days (' + (rows.length - shown) + ' more)</button>';
  el.innerHTML = h;
}

/* ================= SETTINGS ================= */
var FIELDS = [
  ['SCORING'],
  ['ptsTask', 'Points per task', ''], ['ptsHour', 'Points per productive hour', ''],
  ['taskThreshold', 'Task bonus: more than this many tasks', 'Bonus applies when tasks are MORE than this number'], ['taskBonus', 'Task bonus points', ''],
  ['hourBlock', 'Hours bonus: block size (hours)', 'Set to 0 to turn the hours bonus off'], ['hourBonus', 'Hours bonus: points per full block', 'Default: 4 h = 20, 8 h = 40, 12 h = 60'],
  ['TARGETS'],
  ['targetDaily', 'Daily target score', 'Your colors reach "on target" at this score and "above and beyond" at twice it'], ['targetWeekly', 'Target for 7-day average', ''], ['targetYear', 'Target for year average', '']
];
function renderSet() {
  var el = $('set'), h = '<h2>Settings</h2><div class="card" style="padding:4px 14px">';
  FIELDS.forEach(function (f) {
    if (f.length === 1) h += '<div class="note" style="margin-top:12px"><b>' + f[0] + '</b></div>';
    else h += '<div class="fr"><label for="s_' + f[0] + '">' + f[1] + (f[2] ? '<small>' + f[2] + '</small>' : '') + '</label><input id="s_' + f[0] + '" data-k="' + f[0] + '" inputmode="decimal" value="' + S.settings[f[0]] + '"></div>';
  });
  h += '</div><div class="card"><h3>Score preview</h3><div class="fr" style="border:0"><label>Example day: tasks / hours</label><input id="pv_t" inputmode="numeric" value="' + S.prev.t + '" style="width:60px"><input id="pv_h" inputmode="decimal" value="' + S.prev.h + '" style="width:60px"></div><div id="pv" class="scorecard card" style="margin:6px 0 0"></div><div class="note">Tune the points until a day you consider "good" shows the score you want. Changing any value re-scores your entire history.</div></div>';
  h += colorsCard();
  var lb = S.meta.lastBackup;
  h += '<div class="card"><h3>Your data</h3><div class="note" style="margin:0 0 8px">' + S.days.size + ' day records stored on this device only. Last backup: ' + (lb ? new Date(lb).toLocaleDateString() : 'never') + '</div>' +
    '<button class="btn pri" id="bk">Back up (download file)</button><button class="btn" id="rs">Restore / merge from backup file</button><button class="btn" id="csv">Export CSV</button>' +
    '<input type="file" id="file" accept=".json,application/json" hidden><button class="btn bad" id="wipe">Delete all data</button></div>';
  h += '<div class="note" style="text-align:center">Productivity Tracker v3 · works offline · data stays on your device</div>';
  el.innerHTML = h; colorsUI();
}
var PNAMES = [['classic', 'Classic'], ['colorblind', 'Color-blind'], ['pastel', 'Pastel'], ['custom', 'Custom']];
var CLAB = [['Low score', 'Used at a score of 0'], ['Halfway', 'Half of your daily target'], ['On target', 'Your daily target'], ['Above and beyond', 'Twice your target (gradient) / 1.5x (steps)']];
function colorsCard() {
  var sc = S.settings.scheme;
  return '<div class="card" id="colors"><h3>Score colors</h3><div class="seg sm" id="presets">' + PNAMES.map(function (p) { return '<button data-p="' + p[0] + '"' + (sc.preset === p[0] ? ' class="on"' : '') + '>' + p[1] + '</button>'; }).join('') + '</div>' +
    '<div class="seg sm" id="modes"><button data-m="grad"' + (sc.mode === 'grad' ? ' class="on"' : '') + '>Smooth gradient</button><button data-m="steps"' + (sc.mode === 'steps' ? ' class="on"' : '') + '>4 steps</button></div>' +
    CLAB.map(function (l, i) { return '<div class="fr"><label for="ci' + i + '">' + l[0] + '<small>' + l[1] + '</small></label><input type="color" id="ci' + i + '" data-ci="' + i + '" value="' + sc.c[i] + '"></div>'; }).join('') +
    '<div id="cprev" class="cprev"></div><div class="cl"><span>0</span><span>target</span><span>2× target</span></div>' +
    '<div class="note">Gradient blends smoothly between the four colors. Steps shows four flat colors: low below 50% of target, then halfway, on target from 100%, and above and beyond from 150%.</div></div>';
}
function colorsUI() {
  var sc = S.settings.scheme, cells = '', i, v;
  for (i = 0; i <= 40; i++) { v = i / 40 * 2 * tcol(); cells += '<i style="background:' + C.color(v, tcol())[0] + '"></i>'; }
  $('cprev').innerHTML = cells;
  Array.prototype.forEach.call(document.querySelectorAll('#presets button'), function (b) { b.classList.toggle('on', b.dataset.p === sc.preset); });
  Array.prototype.forEach.call(document.querySelectorAll('#modes button'), function (b) { b.classList.toggle('on', b.dataset.m === sc.mode); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-ci]'), function (el) { el.value = sc.c[+el.dataset.ci]; });
  pv();
}
function schemeChanged(save) { C.setScheme(S.settings.scheme); S.settings.scheme = C.cleanScheme(S.settings.scheme); colorsUI(); if (save) saveSettings(); }
function pv() {
  var t = parseT($('pv_t').value) || 0, h = parseH($('pv_h').value) || 0, b = C.breakdown(t, h, S.settings), c = C.color(b.total, tcol()), el = $('pv');
  S.prev = { t: t, h: h };
  el.style.background = c[0]; el.style.color = c[1];
  el.innerHTML = '<div class="big" style="font-size:2.2rem">' + r0(b.total) + '</div><div class="sub">' + r0(b.tasks) + ' tasks + ' + r0(b.hours) + ' hours + ' + r0(b.taskBonus) + ' task bonus + ' + r0(b.hourBonus) + ' hours bonus</div>';
}
function download(name, text, type) {
  var a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: type }));
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
}
function doBackup() {
  var data = { app: 'productivity-tracker', version: 1, exported: new Date().toISOString(), settings: S.settings, days: Array.from(S.days.values()) };
  download('productivity-tracker-' + S.today + '.json', JSON.stringify(data), 'application/json');
  metaSet('lastBackup', Date.now()).then(function () { renderSet(); banner(); });
}
function doCSV() {
  var out = ['date,tasks,hours,score'];
  S.rows.forEach(function (r) { out.push(r.d + ',' + r.t + ',' + r.h + ',' + r.s); });
  download('productivity-tracker-' + S.today + '.csv', out.join('\n'), 'text/csv');
}
function doRestore(file) {
  var fr = new FileReader();
  fr.onload = function () {
    try {
      var d = JSON.parse(fr.result); if (d.app !== 'productivity-tracker' || !Array.isArray(d.days)) throw 0;
      var ch = C.mergeDays(S.days, d.days), msg = ch.length + ' day' + (ch.length === 1 ? '' : 's') + ' added or updated';
      if (d.settings && (+d.settings.u || 0) > (S.settings.u || 0)) { S.settings = C.cleanSettings(d.settings); S.settings.u = +d.settings.u; C.setScheme(S.settings.scheme); metaSet('settings', S.settings); msg += ', settings updated'; }
      recompute(); putDays(ch).then(function () { toast(msg); route(); });
    } catch (e) { toast('That does not look like a backup file from this app.', 4000); }
  };
  fr.readAsText(file);
}

/* ================= routing & events ================= */
function route() {
  var v = (location.hash || '#today').slice(1);
  if (['today', 'dash', 'hist', 'set'].indexOf(v) < 0) v = 'today';
  ['today', 'dash', 'hist', 'set'].forEach(function (id) { $(id).hidden = id !== v; });
  Array.prototype.forEach.call(document.querySelectorAll('nav a'), function (a) { a.classList.toggle('on', a.dataset.v === v); });
  if (v === 'today') { loadDay(); todayStats(); banner(); if (!S.days.get(S.date) && S.date === S.today) $('t').focus(); }
  else if (v === 'dash') renderDash();
  else if (v === 'hist') { S.histN = 50; renderHist(); }
  else renderSet();
  window.scrollTo(0, 0);
}
function rollover() {
  var t = C.todayKey(); if (t === S.today) return;
  var wasToday = S.date === S.today; S.today = t; if (wasToday) S.date = t; route();
}
function wire() {
  $('t').addEventListener('input', queueSave); $('h').addEventListener('input', queueSave);
  $('t').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('h').focus(); } });
  $('h').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); commit(); $('h').blur(); } });
  $('t').addEventListener('blur', commit); $('h').addEventListener('blur', commit);
  document.querySelectorAll('.step .ib').forEach(function (b) { b.addEventListener('click', function () { step(b.dataset.f, +b.dataset.d); }); });
  $('prev').addEventListener('click', function () { setDate(C.dk(C.dn(S.date) - 1)); });
  $('next').addEventListener('click', function () { setDate(C.dk(C.dn(S.date) + 1)); });
  $('dpick').addEventListener('change', function () { if ($('dpick').value) setDate($('dpick').value); });
  $('clr').addEventListener('click', function () { $('t').value = ''; $('h').value = ''; commit(); preview(); });
  $('strip').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.sd'); if (b) setDate(b.dataset.d); });
  $('banner').addEventListener('click', function () { location.hash = '#set'; });
  window.addEventListener('hashchange', function () { commit(); route(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) commit(); else rollover(); });
  window.addEventListener('pagehide', commit);

  $('dash').addEventListener('click', function (e) { var r = e.target.dataset && e.target.dataset.r; if (r) { S.range = r; renderDash(); } });
  $('dash').addEventListener('change', function (e) { if (e.target.id === 'ysel') { S.year = +e.target.value; renderDash(); } });
  $('hist').addEventListener('click', function (e) {
    if (e.target.id === 'more') { S.histN += 100; renderHist(); return; }
    var row = e.target.closest && e.target.closest('.row'); if (row && row.dataset.d) { S.date = row.dataset.d; location.hash = '#today'; }
  });
  var set = $('set');
  set.addEventListener('input', function (e) {
    if (e.target.id === 'pv_t' || e.target.id === 'pv_h') pv();
    else if (e.target.dataset && e.target.dataset.ci != null) { var sc = S.settings.scheme; sc.c[+e.target.dataset.ci] = e.target.value; sc.preset = 'custom'; schemeChanged(false); }
  });
  set.addEventListener('change', function (e) {
    if (e.target.dataset && e.target.dataset.ci != null) { saveSettings(); return; }
    var k = e.target.dataset && e.target.dataset.k; if (!k) return;
    var v = parseFloat(String(e.target.value).replace(',', '.'));
    if (!isFinite(v) || v < 0) { e.target.value = S.settings[k]; toast('Please enter a number, 0 or more'); return; }
    S.settings[k] = v; saveSettings(); recompute(); pv(); toast('Settings saved, history re-scored');
  });
  set.addEventListener('click', function (e) {
    var id = e.target.id, sc = S.settings.scheme, d = e.target.dataset || {};
    if (d.p) { if (d.p !== 'custom') sc.c = C.PRESETS[d.p].slice(); sc.preset = d.p; schemeChanged(true); return; }
    if (d.m) { sc.mode = d.m; schemeChanged(true); return; }
    if (id === 'bk') doBackup(); else if (id === 'csv') doCSV(); else if (id === 'rs') $('file').click();
    else if (id === 'wipe') {
      if (confirm('Delete ALL entries on this device? This cannot be undone. Back up first if unsure.')) {
        tx('days', 'readwrite', function (s) { return s.clear(); }).then(function () { S.days.clear(); recompute(); toast('All data deleted'); renderSet(); });
      }
    }
  });
  set.addEventListener('change', function (e) { if (e.target.id === 'file' && e.target.files[0]) { doRestore(e.target.files[0]); e.target.value = ''; } });
}

async function init() {
  try { db = await openDB(); } catch (e) { db = null; toast('Storage is unavailable, so entries will not be saved.', 6000); }
  var all = (await tx('days', 'readonly', function (s) { return s.getAll(); })) || [];
  all.forEach(function (x) { var c = C.cleanDay(x); if (c) S.days.set(c.d, c); });
  var m = (await tx('meta', 'readonly', function (s) { return s.getAll(); })) || [], ks = (await tx('meta', 'readonly', function (s) { return s.getAllKeys(); })) || [];
  ks.forEach(function (k, i) { S.meta[k] = m[i]; });
  S.settings = C.cleanSettings(S.meta.settings); S.settings.u = (S.meta.settings && +S.meta.settings.u) || 0; C.setScheme(S.settings.scheme);
  recompute(); wire(); route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}
init();
})();
