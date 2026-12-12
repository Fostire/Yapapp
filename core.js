/* Productivity Tracker core: pure logic, no DOM. Works in browser (window.Core) and Node (tests). */
(function (root) {
'use strict';
var DEF = { ptsTask: 10, ptsHour: 15, taskThreshold: 4, taskBonus: 20, hourBlock: 4, hourBonus: 20,
            targetDaily: 200, targetWeekly: 190, targetYear: 180, u: 0 };
/* Colour schemes: 4 colours = [low (0), halfway (50% of target), on target (100%), above & beyond (200% of target)] */
var PRESETS = {
  classic:    ['#a50021', '#ffeb84', '#63be7b', '#2f9bff'],
  colorblind: ['#d55e00', '#f0e442', '#009e73', '#0072b2'],
  pastel:     ['#e57373', '#fff3a0', '#81c995', '#64b5f6']
};
var SCHEME = { preset: 'classic', mode: 'grad', c: PRESETS.classic.slice() }, SCHEME_RGB = null;
var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var DOW = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function p2(n) { return (n < 10 ? '0' : '') + n; }

/* ---- dates: a day is stored as 'YYYY-MM-DD'; dn() turns it into a day number for easy maths ---- */
function dn(key) { var p = key.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }
function dk(n) { var d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
function todayKey() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function wd(n) { return (((n + 3) % 7) + 7) % 7; }            // Mon = 0 ... Sun = 6
function fmtShort(n, withYear) { var d = new Date(n * 864e5); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + (withYear ? " '" + String(d.getUTCFullYear()).slice(2) : ''); }
function fmtDate(n, withYear) { var d = new Date(n * 864e5); return DOW[wd(n)] + ', ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + (withYear ? ' ' + d.getUTCFullYear() : ''); }

/* ---- scoring ---- */
function breakdown(t, h, s) {
  t = +t || 0; h = +h || 0;
  var b = { tasks: t * s.ptsTask, hours: h * s.ptsHour, taskBonus: t > s.taskThreshold ? s.taskBonus : 0,
            hourBonus: s.hourBlock > 0 ? Math.floor(h / s.hourBlock + 1e-9) * s.hourBonus : 0 };
  b.total = b.tasks + b.hours + b.taskBonus + b.hourBonus;
  return b;
}
function score(t, h, s) { return breakdown(t, h, s).total; }

function num(v, lo, hi, dflt) { v = parseFloat(String(v).replace(',', '.')); if (!isFinite(v)) return dflt; return Math.min(hi, Math.max(lo, v)); }
function cleanScheme(o) {
  o = o || {};
  var c = Array.isArray(o.c) && o.c.length === 4 && o.c.every(function (x) { return /^#[0-9a-f]{6}$/i.test(x); }) ? o.c.map(function (x) { return x.toLowerCase(); }) : PRESETS.classic.slice();
  return { preset: o.preset === 'custom' || PRESETS[o.preset] ? o.preset : 'classic', mode: o.mode === 'steps' ? 'steps' : 'grad', c: c };
}
function cleanSettings(o) {
  o = o || {}; var r = {}, k;
  for (k in DEF) r[k] = num(o[k], 0, 1e6, DEF[k]);
  r.scheme = cleanScheme(o.scheme);
  return r;
}
function hex2rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
function setScheme(o) { SCHEME = cleanScheme(o); SCHEME_RGB = SCHEME.c.map(hex2rgb); }
function cleanDay(x) {
  if (!x || !/^\d{4}-\d\d-\d\d$/.test(x.d)) return null;
  var r = { d: x.d, t: Math.floor(num(x.t, 0, 999, 0)), h: Math.round(num(x.h, 0, 24, 0) * 100) / 100, u: +x.u || 0 };
  if (x.del) r.del = 1;
  return r;
}

/* ---- main computation: one pass over entered days, sorted by date ---- */
function compute(recs, s) {
  var r = [], i, x;
  for (i = 0; i < recs.length; i++) { x = recs[i]; if (!x.del) r.push({ d: x.d, n: dn(x.d), t: x.t, h: x.h, s: score(x.t, x.h, s) }); }
  r.sort(function (a, b) { return a.n - b.n; });
  var lo = 0, sum = 0, ysum = 0, yc = 0, yr = null, asum = 0, c, y;
  for (i = 0; i < r.length; i++) {
    c = r[i]; sum += c.s;
    while (r[lo].n < c.n - 6) { sum -= r[lo].s; lo++; }
    c.w = sum / (i - lo + 1);                         // 7-day average (over days with an entry)
    y = +c.d.slice(0, 4);
    if (y !== yr) { yr = y; ysum = 0; yc = 0; }
    ysum += c.s; yc++; c.y = ysum / yc;               // year-to-date average
    asum += c.s; c.a = asum / (i + 1);                // all-time running average
    c.yr = y;
  }
  return r;
}

function weekdayAvg(rows) {
  var s = [0,0,0,0,0,0,0], c = [0,0,0,0,0,0,0];
  rows.forEach(function (r) { var w = wd(r.n); s[w] += r.s; c[w]++; });
  return s.map(function (v, i) { return c[i] ? v / c[i] : null; });
}
function monthAvg(rows, year) {
  var s = [], c = [], i;
  for (i = 0; i < 12; i++) { s.push(0); c.push(0); }
  rows.forEach(function (r) { if (r.yr === year) { var m = +r.d.slice(5, 7) - 1; s[m] += r.s; c[m]++; } });
  return s.map(function (v, i) { return c[i] ? v / c[i] : null; });
}
function streak(rows, target) {
  var k = 0, i = rows.length - 1;
  while (i >= 0 && rows[i].s >= target && (i === rows.length - 1 || rows[i + 1].n - rows[i].n === 1)) { k++; i--; }
  return k;
}
/* straight-line fit through the last 7 calendar days (days without an entry count as 0), projected 7 days ahead */
function forecast(rows) {
  if (!rows.length) return null;
  var m = {}, last = rows[rows.length - 1].n, ys = [], k, sy = 0;
  rows.forEach(function (r) { m[r.n] = r.s; });
  for (k = 1; k <= 7; k++) { ys.push(m[last - 7 + k] || 0); sy += ys[k - 1]; }
  var my = sy / 7, sxy = 0;
  for (k = 1; k <= 7; k++) sxy += (k - 4) * (ys[k - 1] - my);
  var b = sxy / 28, a = my - b * 4, fit = [];
  for (k = 1; k <= 14; k++) fit.push(Math.max(0, a + b * k));
  return { last: last, actual: ys, fit: fit, slope: b };
}
function trendLabel(slope, target) {
  var th = target * 0.02;
  return slope > th ? 'up' : slope < -th ? 'down' : 'steady';
}

/* ---- colour: smooth gradient low -> halfway -> target -> (2x target), or 4 flat steps ---- */
function color(s, t) {
  if (!SCHEME_RGB) setScheme(SCHEME);
  if (!(t > 0)) t = 1;
  var f = Math.max(0, s) / t, R = SCHEME_RGB, c;
  if (SCHEME.mode === 'steps') c = R[f < 0.5 ? 0 : f < 1 ? 1 : f < 1.5 ? 2 : 3];
  else {
    var a, b, u;
    if (f < 0.5) { a = R[0]; b = R[1]; u = f / 0.5; } else if (f < 1) { a = R[1]; b = R[2]; u = (f - 0.5) / 0.5; }
    else { a = R[2]; b = R[3]; u = Math.min(1, f - 1); }
    c = [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * u); });
  }
  return ['rgb(' + c.join(',') + ')', (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000 < 140 ? '#ffffff' : '#1a1a1a'];
}

/* ---- merging data from a backup / another device: newest edit per day wins ---- */
function mergeDays(map, list) {
  var changed = [];
  (list || []).forEach(function (x) {
    var c = cleanDay(x); if (!c) return;
    var o = map.get(c.d);
    if (!o || c.u > (o.u || 0)) { map.set(c.d, c); changed.push(c.d); }
  });
  return changed;
}

var api = { DEF: DEF, MON: MON, DOW: DOW, dn: dn, dk: dk, todayKey: todayKey, wd: wd, fmtShort: fmtShort, fmtDate: fmtDate,
  PRESETS: PRESETS, setScheme: setScheme, cleanScheme: cleanScheme, breakdown: breakdown, score: score, cleanSettings: cleanSettings, cleanDay: cleanDay, compute: compute,
  weekdayAvg: weekdayAvg, monthAvg: monthAvg, streak: streak, forecast: forecast, trendLabel: trendLabel,
  color: color, mergeDays: mergeDays };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(this);
