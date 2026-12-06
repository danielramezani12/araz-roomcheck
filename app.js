// آدرس Web App گوگل (Deploy > Manage deployments). با New version همین آدرس می‌ماند.
var GOOGLE_API = 'https://script.google.com/macros/s/AKfycbw5YxgvUZ0RGgtEQu5KdBSaTIzhgYaeCE9XeIByjlb2lUUOHCnVDU9GMO0OBYZwZ24R/exec';
// روی GitHub Pages مستقیم به گوگل؛ روی سرور داخلی هتل به خود سرور (که تیک‌ها را نگه می‌دارد و به گوگل می‌فرستد)
var LOCAL = !/github\.io$/.test(location.hostname);
var API = LOCAL ? 'api' : GOOGLE_API;
var LABELS = ['وضعیت کنترل', 'داخلی TV', 'وضعیت IPTV', 'تلفن داخلی', 'Time', 'DND', 'Menu'];
var GUEST = 'مهمان دارد', NO_GUEST = 'بدون مهمان', OOS = 'خارج از سرویس';
var S = { init: null, people: [], me: null, from: 0, to: 9999999, floor: null, rooms: [] };
var NET = { online: true, busy: false, wasOffline: false };
function el(id) { return document.getElementById(id); }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function toast(m, ms) { var t = el('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, ms || 2600); }
function mem(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
function memJson(k, d) { try { var v = mem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
// ---------- کد شخصی کارشناس (از لینک ?k=… یک بار روی گوشی ذخیره می‌شود) ----------
mem('rc_view', null);  // نسخه‌های قبلی این را نگه می‌داشتند
var TOKEN = (function () {
  var m = location.search.match(/[?&]k=([A-Za-z0-9]+)/);
  if (m) { mem('rc_k', m[1]); return m[1]; }
  return mem('rc_k') || '';
})();
// درخواست به Apps Script به صورت simple request (POST با text/plain) تا preflight لازم نشود
function api(fn, args) {
  var ctl = window.AbortController ? new AbortController() : null;
  var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 30000);
  return fetch(API, { method: 'POST', body: JSON.stringify({ k: TOKEN, fn: fn, a: args || {} }), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { clearTimeout(tm); if (!r.ok) throw new Error('net'); return r.json(); })
    .then(function (o) {
      if (o && o.auth) { askToken(o.error); var e = new Error(o.error); e.auth = true; throw e; }
      if (!o || !o.ok) { var e2 = new Error((o && o.error) || 'خطا'); e2.server = true; throw e2; }
      return o.data;
    }, function (e) { clearTimeout(tm); throw e; });
}
function askToken(msg) {
  el('nav').innerHTML = ''; el('prog').style.width = '0';
  el('main').innerHTML = '<div class="msg">' + esc(msg || 'لینک شخصی خود را کپی کنید و اینجا بچسبانید (یا فقط کد بعد از k=).') + '</div>' +
    '<div class="login"><input id="tok" autocomplete="off" autocapitalize="off" placeholder="کد شخصی یا کل لینک"><button data-tok="1">ورود</button></div>';
}
function normMac(v) { var h = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, ''); return h.length === 12 ? h.match(/../g).join(':') : null; }

// ---------- آفلاین: هر تغییر اول در صف گوشی ذخیره و بعد به شیت فرستاده می‌شود ----------
function qLoad() { return memJson('rc_q', []); }
function qStore(q) { mem('rc_q', JSON.stringify(q)); }
function setNet(online) {
  if (!online) NET.wasOffline = true;
  NET.online = online;
  var n = qLoad().length, b = el('net');
  if (!online) { b.className = 'net off'; b.textContent = '● آفلاین' + (n ? ' | ' + n + ' مورد روی گوشی ذخیره شده' : '') + ' | با وصل شدن اینترنت خودکار ارسال می‌شود'; }
  else if (n) {
    // ارسال‌های معمولی زیر یک ثانیه تمام می‌شوند؛ نوار فقط اگر طول بکشد ظاهر شود،
    // وگرنه بالا آمدن ناگهانی‌اش دکمه‌های بالای صفحه را زیر انگشت جابه‌جا می‌کند و ضربه گم می‌شود
    if (b.className.indexOf('wait') < 0) {
      clearTimeout(setNet.h);
      setNet.h = setTimeout(function () { var m = qLoad().length; if (m && NET.online) { b.className = 'net wait'; b.textContent = 'در حال ارسال ' + m + ' مورد…'; } }, 1500);
    } else b.textContent = 'در حال ارسال ' + n + ' مورد…';
  }
  else if (PRE.busy) { b.className = 'net wait'; b.textContent = 'در حال ذخیرهٔ طبقه‌ها روی گوشی: ' + PRE.done + ' از ' + PRE.total; }
  else { b.className = 'net'; b.textContent = ''; }
}
function sync() {
  var q = qLoad();
  if (!q.length) { setNet(navigator.onLine !== false); return; }
  if (NET.busy) return;
  if (navigator.onLine === false) { setNet(false); return; }
  NET.busy = true;
  var batch = q.slice(0, 50), ids = batch.map(function (x) { return x.id; });
  api('save', { list: batch }).then(function (res) {
    NET.busy = false;
    qStore(qLoad().filter(function (x) { return ids.indexOf(x.id) < 0; }));
    (res.errors || []).forEach(function (er) { toast('ذخیره نشد (اتاق ' + er.room + '): ' + er.msg, 5000); });
    var left = qLoad().length;
    if (NET.wasOffline && !left) { NET.wasOffline = false; toast('✓ اینترنت وصل شد و ' + (res.done || 0) + ' مورد ' + (LOCAL ? 'به سرور هتل' : 'به گوگل شیت') + ' منتقل شد', 4500); }
    setNet(true);
    if (left) sync();
  }, function (e) {
    NET.busy = false;
    setNet(!!e.server || !!e.auth);
    if (e.server) toast('ذخیره نشد: ' + e.message, 5000);
  });
}
window.addEventListener('online', sync);
window.addEventListener('offline', function () { setNet(false); });
setInterval(sync, 15000);

function applyField(r, f, v) {
  if (f === 'note') r.note = v;
  else if (f === 'all') r.items = r.items.map(function () { return v; });
  else if (f === 'ap') { r.ap = v; if (!v) r.mac = ''; }
  else if (f === 'mac') { r.ap = true; r.mac = v; }
  else if (/^i[0-6]$/.test(f)) r.items[+f.charAt(1)] = v;
}
// تغییرهایی که هنوز ارسال نشده‌اند روی دادهٔ رسیده از شیت اعمال می‌شوند تا چیزی برنگردد
function overlay(rows, floor) {
  rows = JSON.parse(JSON.stringify(rows));
  qLoad().forEach(function (x) {
    // MAC منتقل‌شده به اتاق دیگر (هر طبقه‌ای): از اتاق قبلی برداشته شود
    if (x.field === 'mac' && x.value) rows.forEach(function (y) { if (y.mac === x.value && Number(y.room) !== Number(x.room)) { y.ap = false; y.mac = ''; } });
    // کارهای صفحهٔ اکسس پوینت‌ها (بر اساس شماره اتاق)
    if (x.field === 'apset') rows.forEach(function (y) {
      if (Number(y.room) === Number(x.room)) { y.ap = true; y.mac = x.value || ''; }
      else if (x.value && y.mac === x.value) { y.ap = false; y.mac = ''; }
    });
    if (x.field === 'apdel') rows.forEach(function (y) { if (Number(y.room) === Number(x.room)) { y.ap = false; y.mac = ''; } });
    if (x.field === 'apset' || x.field === 'apdel') return;
    if (x.pid !== S.init.pid || x.floor !== floor) return;
    var r = rows.filter(function (y) { return y.row === x.row; })[0];
    if (r) applyField(r, x.field, x.value);
  });
  return rows;
}
// هر طبقه کامل (همهٔ اتاق‌ها) روی گوشی ذخیره می‌شود؛ هنگام نمایش فقط بازهٔ کارشناس جدا می‌شود
function cacheKey(floor) { return 'rc_f|' + S.init.pid + '|' + floor; }
function cacheSet(floor, rows) { mem(cacheKey(floor), JSON.stringify(rows)); }
function cacheGet(floor) { return memJson(cacheKey(floor), null); }
function inRange(rows) { return rows.filter(function (r) { var n = Number(r.room); return n >= S.from && n <= S.to; }); }
function view(rows, floor) { return overlay(inRange(rows), floor); }
// تغییر اتاق‌های نمایش‌داده‌شده در نسخهٔ کامل طبقه روی گوشی
function cacheMerge(floor, rooms) {
  var full = cacheGet(floor);
  if (!full) return;
  rooms.forEach(function (r) { for (var j = 0; j < full.length; j++) if (full[j].row === r.row) full[j] = r; });
  cacheSet(floor, full);
}
// اول طبقه‌های خود کارشناس (طبقهٔ فعلی اول)، بعد بقیهٔ طبقه‌ها
function allFloorsOrdered(first) {
  var mine = myFloors().map(function (f) { return f.name; });
  return S.init.floors.slice().sort(function (a, b) {
    var ka = a.name === first ? 0 : mine.indexOf(a.name) >= 0 ? 1 : 2, kb = b.name === first ? 0 : mine.indexOf(b.name) >= 0 ? 1 : 2;
    return ka - kb;
  });
}
function cleanCache() {
  try {
    for (var i = localStorage.length - 1; i >= 0; i--) {
      var k = localStorage.key(i);
      if (k && k.indexOf('rc_f|') === 0 && (k.indexOf('rc_f|' + S.init.pid + '|') !== 0 || k.split('|').length !== 3)) localStorage.removeItem(k);
    }
  } catch (e) {}
}
// همهٔ طبقه‌های این کارشناس از قبل روی گوشی ذخیره می‌شوند تا بدون اینترنت هم باز شوند
// همین که صفحه با اینترنت باز شد، همهٔ طبقه‌های کارشناس (سه‌تا سه‌تا) روی گوشی ذخیره می‌شوند
var PRE = { busy: false, done: 0, total: 0, run: 0 };
function preload(list) {
  if (!list.length || navigator.onLine === false || !S.init) return;
  var run = ++PRE.run, names = list.map(function (f) { return f.name; }), pid = S.init.pid;
  PRE.busy = true; PRE.done = 0; PRE.total = names.length; setNet(NET.online);
  (function next() {
    if (run !== PRE.run) return;  // کارشناس یا دوره عوض شد
    var part = names.slice(PRE.done, PRE.done + 3);
    if (!part.length) {
      PRE.busy = false; setNet(true);
      fetchAps();
      toast('✓ همهٔ اتاق‌های هتل روی گوشی ذخیره شد؛ بدون اینترنت هم باز می‌شود', 3500);
      return;
    }
    api('floors', { names: part, from: 0, to: 9999999, pid: pid }).then(function (map) {
      if (run !== PRE.run) return;
      Object.keys(map).forEach(function (n) {
        cacheSet(n, map[n]);
        if (!S.apView && n === S.floor && S.shown !== n) { S.rooms = view(map[n], n); render(); }  // طبقه‌ای که منتظرش بود
      });
      PRE.done += part.length; setNet(true); next();
    }, function (e) {
      if (run !== PRE.run) return;
      PRE.busy = false; setNet(!!e.server);  // با وصل شدن دوباره ادامه پیدا می‌کند
    });
  })();
}
function missingFloors() {
  return S.init ? S.init.floors.filter(function (f) { return !cacheGet(f.name); }) : [];
}
window.addEventListener('online', function () {
  if (!S.init || S.me === null || S.me === undefined) return;
  if (S.apView) loadAps();
  else if (S.floor && S.shown !== S.floor) loadFloor(S.floor);
  if (!PRE.busy && missingFloors().length) preload(allFloorsOrdered(S.floor));
});

function start(d) {
  S.init = d; S.people = d.people || []; el('sub').textContent = d.label || '';
  mem('rc_init', JSON.stringify(d));
  cleanCache();
  // بار اول: کارشناس از روی کد شخصی خودش شناخته می‌شود (مدیر: همهٔ طبقه‌ها)
  var me = mem('rc_me');
  if (me === null || (me !== '' && !findPerson(me))) me = findPerson(d.me) ? d.me : (d.admin ? '' : null);
  if (me !== null) choose(me); else pickName();
  sync();
}
// اول دادهٔ ذخیره‌شده روی گوشی نشان داده می‌شود (بدون اینترنت هم)، بعد نسخهٔ تازه از شیت
function boot() {
  if (!TOKEN) { askToken(); return; }
  var d = memJson('rc_init', null);
  if (d) start(d);
  api('init').then(function (fresh) {
    // اگر دوره عوض شده یا اطلاعات تغییر کرده، صفحه با دادهٔ تازه ساخته می‌شود
    if (!d || JSON.stringify(fresh) !== JSON.stringify(d)) {
      if (d && fresh.pid === d.pid) { S.init = fresh; S.people = fresh.people || []; mem('rc_init', JSON.stringify(fresh)); if (S.floor && !S.apView) loadFloor(S.floor); }
      else start(fresh);
    }
  }, function (e) {
    if (e.auth) return;
    if (!d) el('main').innerHTML = '<div class="msg">' + (e.server ? esc(e.message) : 'بارگذاری نشد. اولین بار باید با اینترنت باز شود.') + '</div>';
    else setNet(!!e.server);
  });
}
// آیفون user-scalable=no را نادیده می‌گیرد؛ زوم با دو انگشت این‌جا گرفته می‌شود (دوبار ضربه را CSS می‌گیرد)
['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) { document.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false }); });
document.addEventListener('touchmove', function (e) { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { r.update(); }).catch(function () {});

function findPerson(name) { return S.people.filter(function (p) { return p.name === name; })[0] || null; }

function pickName() {
  var h = '<p>نام خودت را انتخاب کن:</p><div class="pick">';
  S.people.forEach(function (p) {
    var range = p.from && p.to < 9999999 ? '<small>' + p.from + ' تا ' + p.to + '</small>' : '';
    h += '<button data-me="' + esc(p.name) + '">' + esc(p.name) + range + '</button>';
  });
  h += '<button data-me="">همهٔ طبقه‌ها</button>';
  h += '<button class="apbtn" data-aps="1"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="19" r="1.8" fill="currentColor"/><path d="M8.46 15.46A5 5 0 0 1 15.54 15.46M5.28 12.28A9.5 9.5 0 0 1 18.72 12.28M2.1 9.1A14 14 0 0 1 21.9 9.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>اکسس پوینت‌ها</button></div>';
  S.apView = false;
  warn(true);  // صفحهٔ اول: فقط «دوره امروز تمام می‌شود» و مانند آن، بدون تعداد اتاق
  el('main').innerHTML = h; el('prog').style.width = '0';
  el('nav').innerHTML = ''; el('sub').textContent = S.init.label || '';
}
function myFloors() {
  if (!S.me) return S.init.floors;
  return S.init.floors.filter(function (f) { return S.from <= f.lastRoom && S.to >= f.firstRoom; });
}
// همیشه با اتاق‌ها شروع می‌شود؛ لیست اکسس پوینت‌ها فقط با زدن دکمه‌اش باز می‌شود
function choose(me) {
  S.me = me; mem('rc_me', me);
  var p = findPerson(me);
  S.from = p ? p.from : 0; S.to = p ? p.to : 9999999;
  var fl = myFloors(), last = mem('rc_floor');
  var f = fl.filter(function (x) { return x.name === last; })[0] || fl[0];
  if (!f) { el('nav').innerHTML = ''; el('main').innerHTML = '<div class="msg">این دوره طبقه‌ای به نام شما ثبت نشده.</div><button class="who" data-who="1">تغییر نام</button>'; return; }
  loadFloor(f.name);
  preload(allFloorsOrdered(f.name));
}
function loadFloor(name) {
  S.apView = false;
  S.floor = name; S.shown = null; mem('rc_floor', name);
  var cached = cacheGet(name);
  renderNav();  // دکمهٔ بازگشت و طبقه‌ها همیشه هست، حتی وقتی طبقه هنوز نیامده
  if (cached) { S.rooms = view(cached, name); render(); window.scrollTo(0, 0); }
  else el('main').innerHTML = '<div class="msg">در حال بارگذاری ' + esc(name) + '…</div>';
  api('floor', { name: name, from: 0, to: 9999999, pid: S.init.pid }).then(function (rows) {
    cacheSet(name, rows);
    if (!qLoad().length) setNet(true);
    if (S.floor !== name || S.apView) return;  // کاربر رفته سراغ طبقهٔ دیگر یا لیست اکسس پوینت‌ها
    var fresh = view(rows, name), a = document.activeElement;
    if (JSON.stringify(fresh) === JSON.stringify(S.rooms)) return;
    if (cached && a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) return;  // وسط تایپ صفحه عوض نشود
    S.rooms = fresh; render(); if (!cached) window.scrollTo(0, 0);
  }, function (e) {
    if (e.auth) return;
    setNet(!!e.server);
    if (!cached && S.floor === name && !S.apView) el('main').innerHTML = '<div class="msg">' + (e.server ? esc(e.message) : 'اینترنت وصل نیست و ' + esc(name) + ' هنوز روی گوشی ذخیره نشده.<br>با وصل شدن اینترنت دوباره بزنید.') + '</div>';
  });
}
// ---------- لیست اکسس پوینت‌ها (از لیست دائمی فایل اصلی؛ روی گوشی هم ذخیره می‌شود) ----------
function apsKey() { return 'rc_aps'; }
// یک تغییر AP روی لیست: mac = MAC جدید (همان MAC از هر اتاق دیگر برداشته می‌شود = انتقال)، remove = حذف اتاق از لیست
function apApply(list, room, mac, remove) {
  room = Number(room);
  if (mac) list = list.filter(function (a) { return a.mac !== mac || a.room === room; });
  var cur = list.filter(function (a) { return a.room === room; })[0];
  if (remove) return list.filter(function (a) { return a.room !== room; });
  if (!cur) { cur = { room: room, floor: Math.floor(room / 100), mac: '', date: '', who: S.me || '' }; list.push(cur); }
  if (mac !== null && mac !== undefined) cur.mac = mac;
  cur.who = S.me || cur.who;
  return list.sort(function (a, b) { return a.room - b.room; });
}
// تغییرهای AP که هنوز به شیت نرفته‌اند روی لیست رسیده از سرور
function apOverlay(list) {
  qLoad().forEach(function (x) {
    if (x.field === 'ap') list = apApply(list, x.room, null, x.value !== true);
    else if (x.field === 'mac' || x.field === 'apset') list = apApply(list, x.room, x.value || '', false);
    else if (x.field === 'apdel') list = apApply(list, x.room, null, true);
  });
  return list;
}
function apsLocal() { return memJson(apsKey(), null) || S.aps || []; }
function apLocal(room, mac, remove) {
  var list = apApply(apsLocal(), room, mac, remove);
  mem(apsKey(), JSON.stringify(list)); S.aps = list;
}
// اتاق دیگری که همین MAC را دارد
function apOwner(mac, room) {
  return apsLocal().filter(function (a) { return a.mac && a.mac === mac && Number(a.room) !== Number(room); })[0] || null;
}
// AP از اتاق قبلی برداشته شد: روی نسخهٔ گوشیِ طبقهٔ آن اتاق هم اعمال شود
function apClearRoom(room) { apSetRoom(room, false, ''); }
// وضعیت AP یک اتاق روی نسخهٔ گوشیِ طبقه‌اش (و صفحهٔ باز)
function apSetRoom(room, on, mac) {
  var fname = 'طبقه ' + Math.floor(Number(room) / 100), full = cacheGet(fname);
  if (full) { full.forEach(function (r) { if (Number(r.room) === Number(room)) { r.ap = on; r.mac = on ? mac : ''; } }); cacheSet(fname, full); }
  if (!S.apView) S.rooms.forEach(function (r, i) { if (S.floor === fname && Number(r.room) === Number(room)) { r.ap = on; r.mac = on ? mac : ''; redraw(i); } });
}
// یک کار صفحهٔ اکسس پوینت‌ها: در صف گوشی، روی لیست و طبقه‌های ذخیره‌شده، بعد ارسال
function apOp(field, room, mac) {
  room = Number(room);
  var key = S.init.pid + '|ap|' + room + '|' + field;
  var q = qLoad().filter(function (x) { return x.key !== key; });
  q.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), key: key, pid: S.init.pid, floor: '', row: 0,
    room: room, field: field, value: field === 'apset' ? (mac || '') : false, who: S.me || '' });
  qStore(q);
  if (field === 'apset') {
    var dup = mac ? apOwner(mac, room) : null;
    apLocal(room, mac || '', false); apSetRoom(room, true, mac || '');
    if (dup) apSetRoom(dup.room, false, '');
  } else { apLocal(room, null, true); apSetRoom(room, false, ''); }
  setNet(NET.online && navigator.onLine !== false);
  sync();
}
function validRoom(v) {
  var n = Number(String(v || '').replace(/[^0-9۰-۹]/g, '').replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }));
  return n >= 101 && n < 10000 && n % 100 >= 1 && n % 100 <= 60 ? n : null;
}
function apOf(room) { return apsLocal().filter(function (a) { return Number(a.room) === Number(room); })[0] || null; }

// ---------- پنجرهٔ کوچک پایین صفحه برای کارهای اکسس پوینت ----------
function sheet(html) {
  closeSheet();
  var d = document.createElement('div');
  d.id = 'sheet'; d.className = 'sheetbg';
  d.innerHTML = '<div class="sheetbox">' + html + '</div>';
  d.addEventListener('click', function (e) { if (e.target === d) closeSheet(); });
  document.body.appendChild(d);
  var f = d.querySelector('input'); if (f) setTimeout(function () { f.focus(); }, 50);
}
function closeSheet() { var d = el('sheet'); if (d) d.remove(); }
function apRefresh() { if (S.apView && el('apq')) renderAps(apsLocal()); }
function apMenu(room) {
  var a = apOf(room); if (!a) return;
  sheet('<div class="sheettitle">اتاق ' + esc(a.room) + (a.mac ? '<span dir="ltr">' + esc(a.mac) + '</span>' : '<span class="nomac">MAC ثبت نشده</span>') + '</div>' +
    '<button class="sbtn" data-apact="move" data-room="' + a.room + '">انتقال به اتاق دیگر</button>' +
    '<button class="sbtn" data-apact="edit" data-room="' + a.room + '">ویرایش MAC</button>' +
    '<button class="sbtn danger" data-apact="del" data-room="' + a.room + '">حذف اکسس پوینت</button>' +
    '<button class="sbtn ghost" data-apact="close">بستن</button>');
}
function apForm(kind, room) {
  var a = room ? apOf(room) : null, h = '';
  if (kind === 'move') h = '<div class="sheettitle">انتقال اکسس پوینت اتاق ' + esc(room) + '</div><label>شماره اتاق جدید</label>' +
    '<input id="f_room" inputmode="numeric" autocomplete="off" placeholder="مثلاً 1203">';
  if (kind === 'edit') h = '<div class="sheettitle">ویرایش MAC اتاق ' + esc(room) + '</div><label>MAC</label>' +
    '<input id="f_mac" dir="ltr" autocomplete="off" autocapitalize="characters" placeholder="AA:BB:CC:DD:EE:FF" value="' + esc(a && a.mac || '') + '">';
  if (kind === 'add') h = '<div class="sheettitle">افزودن اکسس پوینت</div><label>شماره اتاق</label>' +
    '<input id="f_room" inputmode="numeric" autocomplete="off" placeholder="مثلاً 1203"><label>MAC (اختیاری)</label>' +
    '<input id="f_mac" dir="ltr" autocomplete="off" autocapitalize="characters" placeholder="AA:BB:CC:DD:EE:FF">';
  sheet(h + '<button class="sbtn ok" data-apdo="' + kind + '" data-room="' + (room || '') + '">ثبت</button><button class="sbtn ghost" data-apact="close">انصراف</button>');
}
// MAC تکراری: تأیید انتقال از اتاق قبلی
function macOk(mac, room) {
  var dup = mac ? apOwner(mac, room) : null;
  return !dup || confirm('این MAC (' + mac + ') قبلاً برای اتاق ' + dup.room + ' ثبت شده است.\n\nاکسس پوینت به اتاق ' + room + ' منتقل شود و از اتاق ' + dup.room + ' حذف شود؟');
}
function apDo(kind, from) {
  var fr = el('f_room'), fm = el('f_mac');
  var to = fr ? validRoom(fr.value) : Number(from);
  if (fr && !to) { toast('شماره اتاق درست نیست', 3000); return; }
  var mac = null;
  if (fm) { mac = fm.value.trim() ? normMac(fm.value) : ''; if (mac === null) { toast('MAC باید ۱۲ کاراکتر باشد، مثل AA:BB:CC:DD:EE:FF', 4000); return; } }
  if (kind === 'move') {
    var src = apOf(from);
    if (!src) { closeSheet(); return; }
    if (to === Number(from)) { toast('همان اتاق است', 2500); return; }
    var there = apOf(to);
    if (there && !confirm('اتاق ' + to + ' خودش اکسس پوینت دارد' + (there.mac ? ' (MAC: ' + there.mac + ')' : '') + '.\nجایگزین شود؟')) return;
    if (!confirm('اکسس پوینت اتاق ' + from + (src.mac ? ' (MAC: ' + src.mac + ')' : '') + ' به اتاق ' + to + ' منتقل شود؟')) return;
    apOp('apset', to, src.mac || '');
    apOp('apdel', from);
    toast('اکسس پوینت از اتاق ' + from + ' به اتاق ' + to + ' منتقل شد', 3500);
  } else if (kind === 'edit') {
    if (!macOk(mac, to)) return;
    apOp('apset', to, mac);
    toast(mac ? 'MAC اتاق ' + to + ' ثبت شد' : 'MAC اتاق ' + to + ' پاک شد', 3000);
  } else if (kind === 'add') {
    var ex = apOf(to);
    if (ex && !mac) { toast('اتاق ' + to + ' از قبل در لیست هست', 3000); return; }
    if (ex && ex.mac && mac !== ex.mac && !confirm('اتاق ' + to + ' از قبل اکسس پوینت دارد (MAC: ' + ex.mac + ').\nMAC جدید جایگزین شود؟')) return;
    if (!macOk(mac, to)) return;
    apOp('apset', to, mac);
    toast('اکسس پوینت اتاق ' + to + ' ثبت شد', 3000);
  }
  closeSheet(); apRefresh();
}
function fetchAps() {
  return api('aps').then(function (list) { list = apOverlay(list); mem(apsKey(), JSON.stringify(list)); return list; });
}
function loadAps() {
  S.apView = true; S.shown = null; hideWarn();
  renderNav(); window.scrollTo(0, 0);
  el('prog').style.width = '0';
  el('sub').innerHTML = esc((S.me ? S.me + ' | ' : '') + 'اکسس پوینت‌ها') + (S.init.label ? '<br>' + esc(S.init.label) : '');
  var cached = memJson(apsKey(), null);
  if (cached) renderAps(cached);
  else el('main').innerHTML = '<div class="msg">در حال بارگذاری لیست اکسس پوینت‌ها…</div>';
  fetchAps().then(function (list) { if (!S.apView) return; if (el('apq')) { S.aps = list; apFilter(); } else renderAps(list); }, function (e) {
    if (e.auth) return;
    setNet(!!e.server);
    if (!cached && S.apView) el('main').innerHTML = '<div class="msg">' + (e.server ? esc(e.message) : 'اینترنت وصل نیست و لیست اکسس پوینت‌ها هنوز روی گوشی ذخیره نشده.') + '</div>';
  });
}
function renderAps(list) {
  var q = (el('apq') && el('apq').value) || '';
  var h = '<button class="apadd" data-apact="add">+ افزودن اکسس پوینت</button>' +
    '<input id="apq" class="apq" placeholder="جستجو: شماره اتاق، طبقه یا MAC" value="' + esc(q) + '" autocomplete="off">';
  h += '<div class="apcount">' + list.length + ' اتاق دارای اکسس پوینت' + (list.filter(function (a) { return !a.mac; }).length ? ' | ' + list.filter(function (a) { return !a.mac; }).length + ' اتاق بدون MAC' : '') + '</div><div id="aplist"></div>';
  el('main').innerHTML = h;
  S.aps = list; apFilter();
  el('apq').addEventListener('input', apFilter);
}
function apFilter() {
  // MAC با یا بدون جداکننده: 12:be:dx ، 12-BE-DX و 12bedx همه پیدا می‌شوند
  var q = String(el('apq').value || '').trim().toUpperCase();
  var qn = q.replace(/[^0-9A-Z]/g, '');
  var list = (S.aps || []).filter(function (a) {
    return !q || String(a.room).indexOf(q) >= 0 || String(a.floor) === q ||
      (qn && String(a.mac).toUpperCase().replace(/[^0-9A-Z]/g, '').indexOf(qn) >= 0);
  });
  var h = '', last = null;
  list.forEach(function (a) {
    if (a.floor !== last) { h += '<div class="apfloor">طبقه ' + esc(a.floor) + '</div>'; last = a.floor; }
    h += '<div class="aprow" data-aproom="' + esc(a.room) + '"><span class="aproom">' + esc(a.room) + '</span><span class="apmac" dir="ltr">' + (a.mac ? esc(a.mac) : '<i>MAC ثبت نشده</i>') + '</span>' +
      '<span class="apmeta">' + esc([a.date, a.who].filter(Boolean).join(' | ')) + '</span></div>';
  });
  el('aplist').innerHTML = h || '<div class="msg">چیزی پیدا نشد.</div>';
}
// توضیحات اتاق می‌تواند هم وضعیت داشته باشد هم متن: «خارج از سرویس | لوله ترکیده»
var SEP = ' | ';
function noteTag(n) {
  n = String(n || '');
  if (n === GUEST || n.indexOf(GUEST + SEP) === 0) return GUEST;
  if (n === OOS || n.indexOf(OOS + SEP) === 0) return OOS;
  return '';
}
function noteText(n) {
  n = String(n || ''); var t = noteTag(n);
  if (t) return n.slice(t.length + SEP.length).trim();
  return n === NO_GUEST ? '' : n;
}
function makeNote(tag, text) { text = String(text || '').trim(); return tag ? (text ? tag + SEP + text : tag) : text; }
function status(r) {
  var tag = noteTag(r.note);
  if (tag === GUEST) return ['guest', 'مهمان دارد'];
  if (tag === OOS) return ['oos', OOS];
  if (r.note && r.note !== NO_GUEST) return ['defect', 'نقص'];
  var n = r.items.filter(Boolean).length;
  if (n === 7) return ['done', 'چک شد'];
  return n ? ['part', 'ناقص'] : ['', 'مانده'];
}
// متن توضیحات همان لحظه (حتی اگر هنوز از کادر بیرون نیامده باشد)
function cardText(i) {
  var ta = document.querySelector('#r' + i + ' textarea');
  return ta ? ta.value : noteText(S.rooms[i].note);
}
function card(i) {
  var r = S.rooms[i], s = status(r), h = '';
  h += '<div class="room ' + s[0] + '" id="r' + i + '"><div class="top"><span class="num">' + esc(r.room) + '</span><span class="st">' + s[1] + '</span></div>';
  var c = (S.init.carry || {})[r.room];
  if (c) h += '<div class="carry' + (c.d ? ' d' : '') + '">' + (c.m ? '⚠ ' + c.m + ' دوره چک نشده' : 'نقص دورهٔ قبل: ' + esc(c.d)) + '</div>';
  h += '<div class="grid">';
  r.items.forEach(function (v, k) { h += '<button class="t' + (v ? ' on' : '') + '" data-i="' + i + '" data-k="' + k + '">' + LABELS[k] + '</button>'; });
  h += '<button class="t' + (r.ap ? ' on' : '') + '" data-i="' + i + '" data-k="ap">AP</button></div>';
  h += '<div class="acts"><button class="big all" data-i="' + i + '" data-a="all">همه ✓</button><button class="big gst" data-i="' + i + '" data-a="guest">مهمان دارد</button><button class="big oosb" data-i="' + i + '" data-a="oos">خارج از سرویس</button></div>';
  var note = noteText(r.note);
  h += '<textarea data-i="' + i + '" dir="rtl" placeholder="توضیحات و نواقص (اختیاری)">' + esc(note) + '</textarea>';
  if (r.ap) h += '<div class="macbox"><label>MAC اکسس پوینت</label><input class="mac" id="mac' + i + '" data-i="' + i + '" dir="ltr" autocomplete="off" autocapitalize="characters" placeholder="AA:BB:CC:DD:EE:FF" value="' + esc(r.mac || '') + '"></div>';
  h += '</div>';
  return h;
}
// دکمهٔ بازگشت و طبقه‌ها داخل نوار بالا (چسبیده به بالای صفحه) تا موقع پایین رفتن هم دیده شوند
function renderNav() {
  var nav = '<button class="back" data-who="1">→ بازگشت</button><div class="chips">';
  myFloors().forEach(function (f) { nav += '<button class="chip' + (!S.apView && f.name === S.floor ? ' on' : '') + '" data-f="' + esc(f.name) + '">' + esc(f.name) + '</button>'; });
  nav += '<button class="chip apchip' + (S.apView ? ' on' : '') + '" data-aps="1">اکسس پوینت‌ها</button>';
  el('nav').innerHTML = nav + '</div>';
  var on = document.querySelector('.chip.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function render() {
  if (S.apView) return;  // وقتی لیست اکسس پوینت‌ها باز است، جوابِ دیرتر رسیدهٔ طبقه‌ها صفحه را عوض نکند
  renderNav(); S.shown = S.floor;
  var h = '';
  h += '<div id="notice"></div>';
  S.rooms.forEach(function (r, i) { h += card(i); });
  el('main').innerHTML = h; progress();
}
// فقط رنگ و برچسب وضعیت کارت (بدون ساختن دوبارهٔ دکمه‌ها و کادر متن)
function restatus(i) {
  var c = el('r' + i); if (!c) return;
  var s = status(S.rooms[i]);
  c.className = 'room ' + s[0];
  var b = c.querySelector('.st'); if (b) b.textContent = s[1];
  progress();
}
function redraw(i) { var c = el('r' + i); if (c) c.outerHTML = card(i); progress(); }
// بالای طبقه: اتاق‌هایی که این دوره هنوز چک نشده‌اند (وضعیت «مانده» یا «مهمان دارد»)، و از بین آن‌ها اتاق‌های پیگیری دورهٔ قبل
function notice() {
  var n = el('notice'); if (!n) return;
  // «مهمان دارد» هم چک‌نشده حساب می‌شود (مثل گزارش‌ها)
  var left = S.rooms.filter(function (r) { var st = status(r)[0]; return st === '' || st === 'guest'; });
  var carry = left.filter(function (r) { return (S.init.carry || {})[r.room]; });
  var rooms = function (a) { return a.map(function (r) { return esc(r.room); }).join('، '); };
  n.className = left.length ? 'notice' : '';
  n.innerHTML = left.length ? 'هنوز چک نشده (' + left.length + '): ' + rooms(left) +
    (carry.length ? '<br><b>از دورهٔ قبل پیگیری شود: ' + rooms(carry) + '</b>' : '') : '';
}
// ---------- هشدار روزهای آخر دوره (روز آخر دوره = استراحت) ----------
function tehranToday() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}
function dayNum(iso) { var p = String(iso).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; }
// اتاق‌های چک‌نشدهٔ این کارشناس در همهٔ طبقه‌هایش (از نسخهٔ روی گوشی)
function myLeft() {
  var n = 0;
  myFloors().forEach(function (f) {
    var full = cacheGet(f.name); if (!full) return;
    view(full, f.name).forEach(function (r) { var st = status(r)[0]; if (st === '' || st === 'guest') n++; });
  });
  return n;
}
// تقویم جلالی (همان توابع Apps Script) برای وقتی که تاریخ پایان دوره از سرور نرسیده
var BREAKS_ = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
function div_(a, b) { return ~~(a / b); }
function mod_(a, b) { return a - ~~(a / b) * b; }
function jalCal_(jy, withoutLeap) {
  var gy = jy + 621;
  var leapJ = -14, jp = BREAKS_[0], jm, jump, n;
  for (var i = 1; i < BREAKS_.length; i++) {
    jm = BREAKS_[i]; jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div_(jump, 33) * 8 + div_(mod_(jump, 33), 4);
    jp = jm;
  }
  n = jy - jp;
  leapJ = leapJ + div_(n, 33) * 8 + div_(mod_(n, 33) + 3, 4);
  if (mod_(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  var leapG = div_(gy, 4) - div_((div_(gy, 100) + 1) * 3, 4) - 150;
  var march = 20 + leapJ - leapG;
  if (withoutLeap) return { gy: gy, march: march };
  if (jump - n < 6) n = n - jump + div_(jump + 4, 33) * 33;
  var leap = mod_(mod_(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap: leap, gy: gy, march: march };
}
function g2d_(gy, gm, gd) {
  var d = div_((gy + div_(gm - 8, 6) + 100100) * 1461, 4) + div_(153 * mod_(gm + 9, 12) + 2, 5) + gd - 34840408;
  return d - div_(div_(gy + 100100 + div_(gm - 8, 6), 100) * 3, 4) + 752;
}
function d2g_(jdn) {
  var j = 4 * jdn + 139361631;
  j = j + div_(div_(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  var i = div_(mod_(j, 1461), 4) * 5 + 308;
  var gd = div_(mod_(i, 153), 5) + 1;
  var gm = mod_(div_(i, 153), 12) + 1;
  var gy = div_(j, 1461) - 100100 + div_(8 - gm, 6);
  return { gy: gy, gm: gm, gd: gd };
}
function j2d_(jy, jm, jd) {
  var r = jalCal_(jy, true);
  return g2d_(r.gy, 3, r.march) + (jm - 1) * 31 - div_(jm, 7) * (jm - 7) + jd - 1;
}
function d2j_(jdn) {
  var gy = d2g_(jdn).gy;
  var jy = gy - 621;
  var r = jalCal_(jy, false);
  var k = jdn - g2d_(gy, 3, r.march);
  if (k >= 0) {
    if (k <= 185) return { jy: jy, jm: 1 + div_(k, 31), jd: mod_(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1; k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy: jy, jm: 7 + div_(k, 30), jd: mod_(k, 30) + 1 };
}
var MONTHS_ = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
function isoOf(jdn) { var g = d2g_(jdn); return g.gy + '-' + ('0' + g.gm).slice(-2) + '-' + ('0' + g.gd).slice(-2); }
// «دوره اول آذر (...)» → تاریخ پایان دوره (نزدیک‌ترین سال به امروز)
function endFromLabel(label) {
  var m = String(label || '').match(/دوره?\s+(اول|دوم|سوم|چهارم)\s+(\S+)/);
  if (!m) return '';
  var part = ['اول', 'دوم', 'سوم', 'چهارم'].indexOf(m[1]), jm = MONTHS_.indexOf(m[2]) + 1;
  if (part < 0 || !jm) return '';
  var t = tehranToday().split('-').map(Number), today = g2d_(t[0], t[1], t[2]), ty = d2j_(today).jy, best = null;
  [ty - 1, ty, ty + 1].forEach(function (jy) {
    var start = j2d_(jy, jm, [1, 8, 16, 24][part]);
    var endDay = part < 3 ? [1, 8, 16, 24][part + 1] - 1 : (jm <= 6 ? 31 : jm <= 11 ? 30 : (jalCal_(jy, false).leap === 0 ? 30 : 29));
    if (!best || Math.abs(start - today) < Math.abs(best.start - today)) best = { start: start, end: j2d_(jy, jm, endDay) };
  });
  return isoOf(best.end);
}
function hideWarn() { var w = el('warn'); if (w) { w.className = 'warn'; w.textContent = ''; } }
function warn(general) {
  try { warnInner(general); } catch (e) { var w = el('warn'); if (w) w.className = 'warn'; }  // هشدار هیچ‌وقت برنامه را خراب نکند
}
// general = صفحهٔ اول (انتخاب اسم): فقط روز پایان دوره، بدون تعداد اتاق
function warnInner(general) {
  var w = el('warn'); if (!w) return;
  w.className = 'warn'; w.textContent = '';
  var end = S.init && (S.init.end || endFromLabel(S.init.label));
  if (!end || (!general && !S.me)) return;
  var d = dayNum(end) - dayNum(tehranToday());  // ۰ = روز آخر (استراحت)
  if (d < 0 || d > 2) return;
  var msg = d === 2 ? 'فردا آخرین روز کاری این دوره است' : d === 1 ? 'امروز آخرین روز کاری این دوره است' : 'دوره امروز تمام می‌شود';
  if (general) { w.className = 'warn on'; w.textContent = msg; return; }
  var left = myLeft(); if (!left) return;
  w.className = 'warn on';
  w.textContent = msg + ' | ' + left + ' اتاق شما هنوز چک نشده';
}
function progress() {
  notice();
  warn();
  var done = S.rooms.filter(function (r) { return status(r)[0] !== ''; }).length;
  el('prog').style.width = (S.rooms.length ? Math.round(100 * done / S.rooms.length) : 0) + '%';
  // خط اول: نام و پیشرفت طبقه؛ خط دوم: نام و تاریخ دوره
  el('sub').innerHTML = esc((S.me ? S.me + ' | ' : '') + S.floor + ': ' + done + ' از ' + S.rooms.length) +
    (S.init.label ? '<br>' + esc(S.init.label) : '');
}
// تغییر در صف گوشی (جایگزین تغییر قبلی همان خانه) + ذخیرهٔ طبقه روی گوشی + ارسال
function save(i, field, value) {
  var r = S.rooms[i], key = S.init.pid + '|' + S.floor + '|' + r.row + '|' + field;
  var q = qLoad().filter(function (x) { return x.key !== key; });
  q.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), key: key, pid: S.init.pid, floor: S.floor,
    row: r.row, room: r.room, field: field, value: value, who: S.me || '' });
  qStore(q);
  cacheMerge(S.floor, S.rooms);
  setNet(NET.online && navigator.onLine !== false);
  sync();
}
document.addEventListener('click', function (e) {
  var row = e.target.closest('.aprow');
  if (row) { apMenu(row.getAttribute('data-aproom')); return; }
  var b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-apact')) {
    var act = b.getAttribute('data-apact'), rm = b.getAttribute('data-room');
    if (act === 'close') closeSheet();
    else if (act === 'add') apForm('add');
    else if (act === 'move' || act === 'edit') apForm(act, rm);
    else if (act === 'del') {
      var a0 = apOf(rm);
      if (a0 && confirm('اکسس پوینت اتاق ' + rm + (a0.mac ? ' (MAC: ' + a0.mac + ')' : '') + ' از لیست دائمی حذف شود؟')) {
        apOp('apdel', rm); closeSheet(); apRefresh(); toast('اکسس پوینت اتاق ' + rm + ' حذف شد', 3000);
      }
    }
    return;
  }
  if (b.hasAttribute('data-apdo')) { apDo(b.getAttribute('data-apdo'), b.getAttribute('data-room')); return; }
  if (b.hasAttribute('data-tok')) {
    var raw = el('tok').value || '', km = raw.match(/[?&]k=([A-Za-z0-9]+)/);
    var v = (km ? km[1] : raw).replace(/[^A-Za-z0-9]/g, '');  // کل لینک هم قبول است
    if (!v) return;
    TOKEN = v; mem('rc_k', v); mem('rc_init', null); mem('rc_me', null);
    el('main').innerHTML = '<div class="msg">در حال بارگذاری…</div>'; boot(); return;
  }
  if (b.hasAttribute('data-me')) { choose(b.getAttribute('data-me')); return; }
  if (b.hasAttribute('data-who')) { pickName(); return; }
  if (b.hasAttribute('data-f')) { loadFloor(b.getAttribute('data-f')); return; }
  if (b.hasAttribute('data-aps')) { loadAps(); return; }
  if (!b.hasAttribute('data-i')) return;
  var i = +b.getAttribute('data-i'), r = S.rooms[i];
  var k = b.getAttribute('data-k'), a = b.getAttribute('data-a');
  if (k === 'ap') {
    // AP و MAC در لیست دائمی می‌مانند؛ برداشتن تیک یعنی حذف از لیست، پس اول تأیید گرفته می‌شود
    if (r.ap && !confirm('اکسس پوینت اتاق ' + r.room + (r.mac ? ' (MAC: ' + r.mac + ')' : '') + ' از لیست دائمی حذف شود؟')) return;
    r.ap = !r.ap; if (!r.ap) r.mac = '';
    save(i, 'ap', r.ap);
    apLocal(r.room, null, !r.ap);
    redraw(i);
    if (r.ap) { var m = el('mac' + i); if (m) m.focus(); }
    return;
  }
  else if (k !== null) { k = +k; r.items[k] = !r.items[k]; save(i, 'i' + k, r.items[k]); }
  else if (a === 'all') {
    var v = !r.items.every(Boolean);
    r.items = r.items.map(function () { return v; });
    if (v && noteTag(r.note)) { r.note = makeNote('', cardText(i)); save(i, 'note', r.note); }  // متن توضیحات می‌ماند
    save(i, 'all', v);
  } else if (a === 'guest' || a === 'oos') {
    // وضعیت مهمان / خارج از سرویس روشن یا خاموش می‌شود ولی متن توضیحات پاک نمی‌شود
    var tag = a === 'guest' ? GUEST : OOS;
    r.note = makeNote(noteTag(r.note) === tag ? '' : tag, cardText(i));
    save(i, 'note', r.note);
  }
  redraw(i);
});
document.addEventListener('change', function (e) {
  var t = e.target; if (!t.hasAttribute('data-i')) return;
  var i = +t.getAttribute('data-i'), r = S.rooms[i];
  if (!r) return;
  // کارت دوباره ساخته نمی‌شود تا زدن دکمه‌ای (مثل «خارج از سرویس») بلافاصله بعد از تایپ گم نشود
  if (t.tagName === 'TEXTAREA') { r.note = makeNote(noteTag(r.note), t.value); save(i, 'note', r.note); restatus(i); }
  else if (t.classList.contains('mac')) {
    var raw = t.value.trim(), mac = raw ? normMac(raw) : '';
    if (mac === null) { toast('MAC باید ۱۲ کاراکتر باشد، مثل AA:BB:CC:DD:EE:FF', 4000); t.value = r.mac || ''; return; }
    if (mac === (r.mac || '')) return;
    // MAC تکراری = همان دستگاه از اتاق دیگر آمده؛ با تأیید منتقل و از اتاق قبلی حذف می‌شود
    var dup = mac ? apOwner(mac, r.room) : null;
    if (dup && !confirm('این MAC (' + mac + ') قبلاً برای اتاق ' + dup.room + ' ثبت شده است.\n\n' +
        'اکسس پوینت به اتاق ' + r.room + ' منتقل شود و از اتاق ' + dup.room + ' حذف شود؟')) { t.value = r.mac || ''; return; }
    r.mac = mac; r.ap = true; save(i, 'mac', mac);
    apLocal(r.room, mac, false);
    if (dup) apClearRoom(dup.room);
    redraw(i);
    toast(dup ? 'اکسس پوینت از اتاق ' + dup.room + ' به اتاق ' + r.room + ' منتقل شد' : mac ? 'MAC ثبت شد' : 'MAC پاک شد', 3500);
  }
});
// شروع برنامه آخر فایل: همهٔ متغیرها و کلیک‌ها باید قبلش آماده باشند (با دادهٔ ذخیره‌شده، صفحه همین‌جا ساخته می‌شود)
boot();
