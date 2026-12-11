/* Dashboard.gs - data widget dashboard (v4.1, ES5)
   FILE BARU: tambahkan di project Apps Script (+ > Script), nama bebas (mis. Dashboard).
   Tidak mengubah Kode.gs; memakai helper yang sudah ada (sheet_, map_, parseDate, ymd_, clientErr_, MON_, PROP, TZ). */

// ID spreadsheet jadwal (Staff Schedule). Bisa diganti: aturJadwal('ID atau link'); beberapa file dipisah koma.
var SCHEDULE_ID_DEFAULT = '1V_gBDIF2zpQ5ffdqcddCCBYSC6Ka7VpLKR30U_yjn3c';

/* ============ SETUP (jalankan sekali dari editor) ============ */
// Contoh: aturBranding('Nama Perusahaan', 'https://drive.google.com/file/d/XXXX/view', 'https://drive.google.com/file/d/YYYY/view')
// File gambar di Drive harus dibagikan "Anyone with the link - Viewer". Parameter ke-2 = logo, ke-3 = gambar banner (opsional).
function aturBranding(nama, logoUrl, bannerUrl) {
  if (nama != null && String(nama) !== '') PROP.setProperty('BRAND_NAME', String(nama).substring(0, 60));
  if (logoUrl != null) PROP.setProperty('BRAND_LOGO', String(logoUrl).trim());
  if (bannerUrl != null) PROP.setProperty('BRAND_BANNER', String(bannerUrl).trim());
  if (typeof bumpData_ === 'function') bumpData_();
  return brand_();
}
// Contoh: aturJadwal('https://docs.google.com/spreadsheets/d/XXXX/edit')  atau  aturJadwal('ID1,ID2')
function aturJadwal(ids) {
  PROP.setProperty('SCHEDULE_ID', String(ids || '').trim());
  CacheService.getScriptCache().remove('sched_' + ymd_(Date.now()));
  if (typeof bumpData_ === 'function') bumpData_();
  return scheduleIds_();
}
// Cek hasil pembacaan jadwal hari ini (lihat Logger / Execution log)
function tesJadwal() {
  var r = buildSchedule_(ymd_(Date.now()));
  Logger.log(JSON.stringify(r, null, 1));
  return r;
}

/* ============ UTIL ============ */
function imgUrl_(u) {
  u = String(u || '').trim();
  if (!u) return '';
  var m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]{15,})/.exec(u);
  if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1200';
  return /^https:\/\//i.test(u) ? u : '';
}
function brand_() {
  return {
    name: PROP.getProperty('BRAND_NAME') || 'ERP Bar & Kitchen',
    logo: imgUrl_(PROP.getProperty('BRAND_LOGO')),
    banner: imgUrl_(PROP.getProperty('BRAND_BANNER'))
  };
}
function scheduleIds_() {
  var raw = String(PROP.getProperty('SCHEDULE_ID') || SCHEDULE_ID_DEFAULT || ''), parts = raw.split(','), out = [], i, m, id;
  for (i = 0; i < parts.length; i++) {
    id = String(parts[i]).trim(); if (!id) continue;
    m = /\/d\/([\w-]{20,})/.exec(id); if (m) id = m[1];
    out.push(id);
  }
  return out;
}

/* ============ ENTRY POINT ============ */
// Satu panggilan untuk semua widget yang butuh data server. Tiap bagian terisolasi: satu gagal, yang lain tetap tampil.
function getDashboardWidgets(force) {
  var canCache = (typeof dataVer_ === 'function' && typeof cacheGetObj_ === 'function' && typeof cachePutObj_ === 'function');
  var key = canCache ? 'dash_v' + dataVer_() : '', hit = canCache && !force ? cacheGetObj_(key) : null;
  if (hit) return hit;
  var out = { today: ymd_(Date.now()), brand: brand_(), minStok: {}, recent: [], po: { docs: [], nDocs: 0, rows: 0 }, sched: null, errs: {} };
  try { out.brand = brand_(); } catch (e0) { out.errs.brand = 'Branding gagal dibaca.'; }
  try { out.minStok = minStok_(); } catch (e1) { out.errs.min = clientErr_(e1, 'Kolom Min Stok gagal dibaca.'); }
  try { out.recent = recentActivity_(12); } catch (e2) { out.errs.act = clientErr_(e2, 'Aktivitas terakhir gagal dimuat.'); }
  try { out.po = pendingPo_(); } catch (e3) { out.errs.po = clientErr_(e3, 'Data PO gagal dimuat.'); }
  try { out.sched = todaySchedule_(); } catch (e4) { out.sched = { ok: false, err: clientErr_(e4, 'Jadwal gagal dimuat.'), groups: [], off: [] }; }
  if (canCache) cachePutObj_(key, out, typeof CACHE_TTL === 'number' ? CACHE_TTL : 300);
  return out;
}

/* ============ MIN STOK (opsional: kolom "Min Stok" di Master Item) ============ */
function minStok_() {
  var S = sheet_('Master Item'), out = {}, c = -1, i, k, n, h;
  if (!S.sh || !S.v.length) return out;
  h = S.v[0].map(function (x) { return String(x == null ? '' : x).trim().toLowerCase(); });
  var al = ['min stok', 'stok minimum', 'minimum stok', 'min stock', 'par stok', 'par level', 'par', 'min'];
  for (i = 0; i < al.length && c < 0; i++) c = h.indexOf(al[i]);
  if (c < 0) return out;
  for (i = 1; i < S.v.length; i++) {
    k = String(S.v[i][S.m.kode] || '').trim(); n = Number(S.v[i][c]);
    if (k && n > 0) out[k] = n;
  }
  return out;
}

/* ============ AKTIVITAS TERAKHIR (dari sheet AUDIT yang sudah terisi otomatis) ============ */
function recentActivity_(n) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('AUDIT');
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var from = Math.max(2, last - 99), v = sh.getRange(from, 1, last - from + 1, 6).getValues(), out = [], i, r;
  for (i = v.length - 1; i >= 0 && out.length < n; i--) {
    r = v[i];
    if (!r[0] || String(r[2] || '').indexOf('LOGIN') === 0) continue;
    out.push({
      t: r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, "yyyy-MM-dd'T'HH:mm:ss") : String(r[0]),
      act: String(r[2] || ''), doc: String(r[3] || ''), pic: String(r[4] || ''), det: String(r[5] || '')
    });
  }
  return out;
}

/* ============ PO BELUM DITERIMA ============ */
function pendingPo_() {
  var S = sheet_('PURCHASE ORDER'), m = S.m, map = {}, order = [], i, r, doc, o, pend = 0, docs;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; doc = String(r[m.doc] || '').trim();
    if (!doc) continue;
    o = map[doc];
    if (!o) {
      o = map[doc] = { doc: doc, d: parseDate(r[m.tgl]), sup: String(r[m.sup] || ''), pic: String(r[m.pic] || ''), total: 0, pending: 0, items: [] };
      order.push(doc);
    }
    o.total++;
    var st = String(r[m.status] || '').trim() || 'Pending';
    if (st !== 'Diterima' && !String(r[m.docIn] || '').trim()) {
      o.pending++; pend++;
      if (o.items.length < 3) o.items.push(String(r[m.nama] || r[m.kode] || ''));
    }
  }
  docs = order.map(function (k) { return map[k]; }).filter(function (x) { return x.pending > 0; });
  docs.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  return { docs: docs.slice(0, 8), nDocs: docs.length, rows: pend };
}

/* ============ JADWAL / IN CHARGE HARI INI (spreadsheet terpisah) ============ */
function nowMin_() {
  var p = Utilities.formatDate(new Date(), TZ, 'H:mm').split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}
function timeMin_(t) {
  var m = /^(\d{1,2})[.:](\d{2})$/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
}
function markNow_(s) {
  var now = nowMin_(), i, st, g;
  for (i = 0; i < (s.groups || []).length; i++) {
    g = s.groups[i]; st = timeMin_(g.t); g.now = false;
    if (st < 0) continue;
    // lama kerja 8,5 jam (510 menit); shift yang melewati tengah malam ikut dihitung
    g.now = (now >= st && now < st + 510) || (st + 510 > 1440 && now < st + 510 - 1440);
  }
  return s;
}
function todaySchedule_() {
  var cache = CacheService.getScriptCache(), today = ymd_(Date.now()), key = 'sched_' + today, hit = cache.get(key), s = null;
  if (hit) { try { s = JSON.parse(hit); } catch (e) { s = null; } }
  if (!s) {
    s = buildSchedule_(today);
    if (s.ok) { try { cache.put(key, JSON.stringify(s), 600); } catch (e2) { Logger.log('cache jadwal gagal: ' + e2); } }
  }
  return markNow_(s);
}
// Rentang tanggal dari nama tab, mis. "2nov-8nov", "16 Nov - 22 Nov", "2-8 Nov". Sisa teks nama tab = nama departemen (jika ada).
function tabRange_(name, today) {
  var y = Number(today.slice(0, 4)), s = String(name || ''), m, d1, m1, d2, m2, rest, from, to;
  function mon(t) { return MON_[String(t || '').toLowerCase().slice(0, 3)] || 0; }
  m = /(\d{1,2})\s*([A-Za-z]{3,9})\s*(?:-|–|—|s\/d|sd|to|sampai)\s*(\d{1,2})\s*([A-Za-z]{3,9})/i.exec(s);
  if (m) { d1 = +m[1]; m1 = mon(m[2]); d2 = +m[3]; m2 = mon(m[4]); }
  else {
    m = /(\d{1,2})\s*(?:-|–|—|s\/d|sd|to|sampai)\s*(\d{1,2})\s*([A-Za-z]{3,9})/i.exec(s);
    if (!m) return null;
    d1 = +m[1]; d2 = +m[2]; m1 = m2 = mon(m[3]);
  }
  if (!m1 || !m2) return null;
  var yf = y, yt = y;
  if (m2 < m1) { if (Number(today.slice(5, 7)) <= 6) yf = y - 1; else yt = y + 1; }
  from = yf + '-' + p2_(m1) + '-' + p2_(d1);
  to = yt + '-' + p2_(m2) + '-' + p2_(d2);
  rest = s.replace(m[0], '').replace(/^[\s\-–—_()\/]+|[\s\-–—_()\/]+$/g, '');
  return { from: from, to: to, rest: rest };
}
var DAY_TOK_ = [['minggu', 'sunday', 'sun', 'ming'], ['senin', 'monday', 'mon', 'sen'], ['selasa', 'tuesday', 'tue', 'sel'], ['rabu', 'wednesday', 'wed', 'rab'],
  ['kamis', 'thursday', 'thu', 'kam'], ['jumat', 'jum\'at', 'friday', 'fri', 'jum'], ['sabtu', 'saturday', 'sat', 'sab']];
function cellIsDate_(v, s, iso, mo, d) {
  var t = String(s == null ? '' : s).trim().toLowerCase(), m, k;
  if (v instanceof Date && ymd_(v.getTime()) === iso) return true;
  if (!t || t.length > 30) return false;
  if ((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return +m[1] * 10000 + +m[2] * 100 + +m[3] === Number(iso.replace(/-/g, ''));
  if ((m = /(\d{1,2})\s*([a-z]{3,9})\b/.exec(t))) { k = MON_[m[2].slice(0, 3)]; if (k) return +m[1] === d && k === mo; }
  if ((m = /\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-]\d{2,4})?\b/.exec(t))) return +m[1] === d && +m[2] === mo;
  return false;
}
function dayNameMatch_(s, wd) {
  var w = /^[a-z']+/.exec(String(s || '').trim().toLowerCase()), i;
  if (!w) return false;
  for (i = 0; i < DAY_TOK_[wd].length; i++) if (DAY_TOK_[wd][i] === w[0]) return true;
  return false;
}
function z_(v) { return String(v == null ? '' : v).replace(/[\u200B-\u200D\uFEFF]/g, '').trim(); }
var OFF_RE_ = /^(off|day\s*off|d\/o|libur|cuti|izin|sakit|alpha|alpa|-|—|x)$/i;
var SHIFT_RE_ = /^\d{1,2}[.:]\d{2}/;
var LEAD_RE_ = /\b(spv|supervisor|leader|captain|head|manager|manajer|incharge|in\s*charge|pic|koordinator|kepala)\b/i;
// Baca satu tab: temukan kolom hari ini, lalu kumpulkan nama + jam masuk
function readDay_(sh, iso, dflt) {
  var rng = sh.getDataRange(), vals = rng.getValues(), disp = rng.getDisplayValues(), p = iso.split('-'), y = +p[0], mo = +p[1], d = +p[2];
  var wd = new Date(y, mo - 1, d).getDay(), hr = -1, col = -1, r, c, lim = Math.min(vals.length, 12);
  for (r = 0; r < lim && col < 0; r++) for (c = 0; c < vals[r].length; c++) if (cellIsDate_(vals[r][c], disp[r][c], iso, mo, d)) { hr = r; col = c; break; }
  if (col < 0) for (r = 0; r < lim && col < 0; r++) for (c = 0; c < disp[r].length; c++) if (dayNameMatch_(disp[r][c], wd)) { hr = r; col = c; break; }
  if (col < 0) return { hit: false, people: [], off: [] };

  // kolom nama / jabatan / dept dari baris judul
  var nameCol = -1, roleCol = -1, deptCol = -1, hrows = [], rr;
  for (rr = Math.max(0, hr - 1); rr <= hr; rr++) hrows.push(rr);
  hrows.forEach(function (row) {
    for (c = 0; c < disp[row].length; c++) {
      var h = z_(disp[row][c]).toLowerCase();
      if (nameCol < 0 && /^(nama|name|nama karyawan|karyawan|employee|staff)$/.test(h)) nameCol = c;
      if (roleCol < 0 && /^(jabatan|posisi|role|level|title)$/.test(h)) roleCol = c;
      if (deptCol < 0 && /^(dept|departemen|bagian|divisi|section)$/.test(h)) deptCol = c;
    }
  });
  if (nameCol < 0) { // pilih kolom di kiri kolom tanggal yang paling banyak berisi teks nama
    var best = -1, bestN = 0, n;
    for (c = 0; c < col; c++) {
      n = 0;
      for (r = hr + 1; r < disp.length; r++) { var t = z_(disp[r][c]); if (t && /[A-Za-z]/.test(t) && !SHIFT_RE_.test(t) && !OFF_RE_.test(t)) n++; }
      if (n > bestN) { best = c; bestN = n; }
    }
    nameCol = best >= 0 ? best : 0;
  }
  var people = [], off = [], dept = dflt || '', name, cell, others, lead, role;
  for (r = hr + 1; r < disp.length; r++) {
    name = z_(disp[r][nameCol]);
    if (!name || /^\d+$/.test(name) || /^(total|jumlah|keterangan|catatan|nama|name)\b/i.test(name)) continue;
    others = 0;
    for (c = 0; c < disp[r].length; c++) if (c !== nameCol && z_(disp[r][c]) !== '') others++;
    if (others === 0) { dept = name; continue; }                 // baris judul bagian/departemen
    cell = z_(disp[r][col]);
    if (!cell) continue;
    if (OFF_RE_.test(cell)) { off.push(name); continue; }
    role = roleCol >= 0 ? z_(disp[r][roleCol]) : '';
    lead = LEAD_RE_.test(role) || LEAD_RE_.test(cell) || LEAD_RE_.test(name);
    people.push({
      n: name, sh: cell.replace(/\s*\(.*\)\s*$/, '').replace(':', '.'), lead: lead, role: role,
      dept: deptCol >= 0 ? (z_(disp[r][deptCol]) || dept) : dept
    });
  }
  return { hit: true, people: people, off: off };
}
function buildSchedule_(today) {
  var ids = scheduleIds_(), people = [], off = [], tabs = [], notes = [], i, j, ss, sheets, cand, rg, res;
  if (!ids.length) return { ok: false, err: 'ID spreadsheet jadwal belum diset. Jalankan aturJadwal(...) di editor Apps Script.', groups: [], off: [] };
  for (i = 0; i < ids.length; i++) {
    try { ss = SpreadsheetApp.openById(ids[i]); }
    catch (e) { notes.push('Spreadsheet jadwal tidak bisa dibuka. Pastikan akun yang menjalankan web app punya akses.'); continue; }
    sheets = ss.getSheets(); cand = [];
    for (j = 0; j < sheets.length; j++) {
      rg = tabRange_(sheets[j].getName(), today);
      if (rg && today >= rg.from && today <= rg.to) cand.push({ sh: sheets[j], dept: rg.rest });
    }
    if (!cand.length) for (j = 0; j < sheets.length && j < 14; j++) { if (!/template|rekap|master|finger|pengaturan|setting|absen/i.test(sheets[j].getName())) cand.push({ sh: sheets[j], dept: '' }); } // nama tab tak berpola: coba cari tanggalnya langsung
    for (j = 0; j < cand.length; j++) {
      res = readDay_(cand[j].sh, today, cand[j].dept || (ids.length > 1 ? ss.getName() : ''));
      if (!res.hit) continue;
      tabs.push(cand[j].sh.getName());
      people = people.concat(res.people); off = off.concat(res.off);
    }
  }
  if (!tabs.length) return { ok: false, err: notes.join(' ') || 'Tab / kolom jadwal untuk tanggal ' + today + ' tidak ditemukan. Cek nama tab (mis. 30nov-6des) dan baris tanggalnya.', groups: [], off: [] };
  var g = {}, order = [];
  people.forEach(function (p) { if (!g[p.sh]) { g[p.sh] = { t: p.sh, people: [] }; order.push(p.sh); } g[p.sh].people.push({ n: p.n, dept: p.dept, lead: p.lead, role: p.role }); });
  order.sort(function (a, b) { var x = timeMin_(a), y = timeMin_(b); return (x < 0 ? 9999 : x) - (y < 0 ? 9999 : y); });
  return { ok: true, date: today, tabs: tabs, groups: order.map(function (k) { return g[k]; }), off: off, n: people.length };
}
