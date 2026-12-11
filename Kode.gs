/* ERP Bar & Kitchen - backend v4.0 (ES5, kompatibel Rhino/V8) */
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('ERP Bar & Kitchen')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

// Menyisipkan file HTML lain (JS1..JS4, JSPOS) ke dalam Index
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

var TZ = Session.getScriptTimeZone();
var PROP = PropertiesService.getScriptProperties();
var LOCS = ['Gudang', 'Bar', 'Kitchen', 'Bakery'];
var OUTS = ['Kalibrasi', 'Test Food', 'Waste / Spoil', 'Guest Compliment', 'Staff Meal', 'Expired', 'Lainnya'];
var SHIFTS = ['Shift 1', 'Shift 2', 'Shift 3'];
var SO_SHEET = 'Stok Opname'; // nama tab hasil SO tim lapangan (isi manual tiap bulan)

/* ============ CACHE BACA (mempercepat muat data) ============
   Data awal, POS, dan widget dashboard disimpan sementara di CacheService.
   Setiap penyimpanan (audit_) menaikkan DATA_VER sehingga cache lama tidak
   dipakai lagi. TTL tetap pendek agar perubahan manual di sheet ikut terbaca. */
var CACHE_TTL = 300;     // detik (5 menit; penyimpanan baru tetap langsung membuang cache)
var CACHE_MAX = 3000000; // batas ukuran JSON yang dicache (~3 MB)
function dataVer_() {
  try { return String(PROP.getProperty('DATA_VER') || '0'); } catch (e) { return '0'; }
}
function bumpData_() {
  try { PROP.setProperty('DATA_VER', String((Number(PROP.getProperty('DATA_VER')) || 0) + 1)); } catch (e) { Logger.log('bump cache gagal: ' + e); }
}
function cacheGetObj_(base) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get(base + '_n') || 0), i, s = '', vals, part;
    if (!(n > 0)) return null;
    var keys = [];
    for (i = 0; i < n; i++) keys.push(base + '_' + i);
    vals = c.getAll(keys);
    for (i = 0; i < n; i++) { part = vals[base + '_' + i]; if (part == null) return null; s += part; }
    return JSON.parse(s);
  } catch (e) { return null; }
}
function cachePutObj_(base, obj, ttl) {
  try {
    var s = JSON.stringify(obj);
    if (!s || s.length > CACHE_MAX) return;
    var size = 90000, n = Math.ceil(s.length / size), map = {}, i;
    if (n > 40) return;
    for (i = 0; i < n; i++) map[base + '_' + i] = s.substr(i * size, size);
    map[base + '_n'] = String(n);
    CacheService.getScriptCache().putAll(map, ttl || CACHE_TTL);
  } catch (e) { Logger.log('cache simpan gagal: ' + e); }
}

/* ============ SETUP (jalankan sekali dari editor) ============ */
// 1) Ganti PIN_BARU, jalankan aturPin(), lalu kembalikan nilainya ke 'ganti-ini'.
function aturPin() {
  var PIN_BARU = 'ganti-ini'; // isi PIN baru di sini sebelum menjalankan fungsi ini
  if (PIN_BARU === 'ganti-ini' || PIN_BARU.length < 4) throw new Error('Isi PIN_BARU (min. 4 karakter) dulu, lalu jalankan aturPin().');
  PROP.setProperty('ADMIN_PIN', hash_(String(PIN_BARU)));
  PIN_BARU = '';
  Logger.log('PIN admin tersimpan sebagai hash. Kembalikan PIN_BARU ke ganti-ini sebelum deploy.');
}

/* ============ FONNTE (WA) ============ */
// Jalankan aturFonnte(token) sekali dari editor; daftar grup akan tampil di Logger.
// Lalu jalankan pilihGrupFonnte('xxx@g.us') untuk memilih grup tujuan PO.
function aturFonnte(token){
  token=String(token||PROP.getProperty('FONNTE_TOKEN')||'').trim();
  if(!token) fail_('Token Fonnte belum diisi. Tambahkan Script Properties: FONNTE_TOKEN = token kamu, lalu jalankan aturFonnte().');
  PROP.setProperty('FONNTE_TOKEN',token);
  var g=[];
  try { g=fonnteGroups_(token); } catch (e) { Logger.log('Ambil grup pertama gagal: '+e); }
  if (!g.length) {
    try { fonnteRefreshGroups_(token); g=fonnteGroups_(token); } catch (e2) { Logger.log('Refresh grup gagal: '+e2); }
  }
  Logger.log('Token Fonnte tersimpan. Daftar grup: '+JSON.stringify(g));
  return {ok:1,groups:g};
}
// Dipanggil otomatis oleh aturFonnte bila daftar masih kosong; jalankan manual saat tim join grup baru.
function refreshGrupFonnte(){ return fonnteRefreshGroups_(PROP.getProperty('FONNTE_TOKEN')||''); }
function fonnteRefreshGroups_(token){
  token=String(token||PROP.getProperty('FONNTE_TOKEN')||'').trim();
  if(!token) fail_('Token Fonnte belum diset.');
  var r=UrlFetchApp.fetch('https://api.fonnte.com/fetch-group',{method:'post',headers:{Authorization:token},muteHttpExceptions:true});
  Logger.log('Hasil update daftar grup Fonnte: '+r.getResponseCode()+' '+r.getContentText().substring(0,300));
  return r;
}
function pilihGrupFonnte(group){
  group=String(group||PROP.getProperty('FONNTE_GROUP')||'').trim();
  if(!group) fail_('Group ID belum diisi. Tambahkan Script Properties: FONNTE_GROUP = xxx@g.us, lalu jalankan pilihGrupFonnte().');
  if(!/@g\.us$/.test(group)) fail_('Group ID Fonnte harus berakhir @g.us.');
  PROP.setProperty('FONNTE_GROUP',group);
  Logger.log('Grup WA untuk PO: '+group);
  return {ok:1,group:group};
}
function fonnteGroups_(token){
  token=String(token||PROP.getProperty('FONNTE_TOKEN')||'').trim();
  if(!token) fail_('Token Fonnte belum diset. Jalankan aturFonnte(token).');
  var r=UrlFetchApp.fetch('https://api.fonnte.com/get-whatsapp-group',{method:'post',headers:{Authorization:token},muteHttpExceptions:true});
  var j;
  try { j=JSON.parse(r.getContentText()||'{}'); } catch (e) { fail_('Respons Fonnte tidak terbaca.'); }
  if (j.status===false || j.Status===false) fail_('Gagal ambil grup Fonnte: '+String(j.detail||j.reason||'unknown'));
  return j.data||[];
}
function fmtNum_(n){ n=Number(n)||0; return n.toLocaleString('id-ID',{maximumFractionDigits:2}); }
function poMessage_(doc,d,pic,sup,note,rows){
  var a=['*PURCHASE ORDER*','No: '+doc,'Tanggal: '+d,'PIC: '+pic],i,r;
  if (sup) a.push('Supplier: '+sup);
  a.push('','*Barang:*');
  for (i=0;i<rows.length;i++) { r=rows[i]||{}; a.push('• '+(r.n||r.k)+' — '+fmtNum_(r.qty||r.q)+' '+(r.u||'')); }
  if (note) { a.push('','Catatan: '+note); }
  return a.join('\n');
}
function fonnteSendPo_(doc,d,pic,sup,note,rows){
  var token=PROP.getProperty('FONNTE_TOKEN')||'',target=PROP.getProperty('FONNTE_GROUP')||'',j,r;
  if (!token||!target) return {ok:false,err:'Token / grup Fonnte belum diset.'};
  try {
    r=UrlFetchApp.fetch('https://api.fonnte.com/send',{
      method:'post',
      headers:{Authorization:token},
      payload:{target:target,message:poMessage_(doc,d,pic,sup,note,rows),countryCode:'62',delay:'0'},
      muteHttpExceptions:true
    });
    try { j=JSON.parse(r.getContentText()||'{}'); } catch (e) { return {ok:false,err:'Respons Fonnte tidak terbaca.'}; }
    if (j.status===false || j.Status===false) return {ok:false,err:String(j.reason||j.detail||'Gagal kirim WA.')};
    return {ok:true};
  } catch (e) { return {ok:false,err:clientErr_(e,'Gagal kirim WA.')}; }
}
// Uji koneksi: jalankan setelah device connected & FONNTE_GROUP diisi.
function tesKirimWa(){
  var r=fonnteSendPo_('PO-TEST',ymd_(Date.now()),'Tes','','Tes koneksi Fonnte dari ERP',[{k:'TEST',n:'Item Tes',qty:1,u:'Pcs'}]);
  Logger.log('Tes kirim WA: '+JSON.stringify(r));
  return r;
}

/* ============ PURCHASE ORDER (tidak mengubah stok) ============ */
function poQtyBase_(k, u, raw, it, conv) {
  var m = 1, i;
  if (u !== it.u) {
    for (i = 0; i < conv.length; i++) if (conv[i].k === k && conv[i].u === u) { m = Number(conv[i].m) || 1; break; }
    if (m === 1 && u === 'Kemasan' && Number(it.c) > 0) m = Number(it.c);
  }
  return Math.round(raw * m * 1e4) / 1e4;
}
function savePurchaseOrder(req) {
  req = req || {};
  var d = String(req.d || ''), shift = String(req.shift || '');
  var pic = String(req.pic || '').trim().substring(0, 120);
  var sup = String(req.sup || '').trim().substring(0, 120);
  var note = String(req.note || '').trim().substring(0, 300);
  var rows = req.rows || [], i;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail_('Format tanggal tidak valid.');
  if (d <= closeDate_()) fail_('Tanggal ' + d + ' sudah ditutup (closing ' + closeDate_() + ').');
  if (d > ymd_(Date.now() + 864e5)) fail_('Tanggal tidak boleh lebih dari besok.');
  if (SHIFTS.indexOf(shift) < 0) fail_('Shift tidak valid.');
  if (!pic) fail_('PIC wajib diisi.');
  if (!rows.length) fail_('Isi minimal satu barang PO.');
  if (rows.length > 200) fail_('Maksimal 200 baris per PO.');

  var items = getMasterItems(), byK = {}, conv = getItemConversions(), clean = [], seen = {}, r, k, it, u, raw;
  for (i = 0; i < items.length; i++) byK[items[i].k] = items[i];
  for (i = 0; i < rows.length; i++) {
    r = rows[i] || {}; k = String(r.k || '').trim(); it = byK[k];
    if (!it) fail_('Kode barang tidak dikenal: ' + k);
    u = String(r.u || it.u).trim() || it.u;
    raw = Number(r.qty != null ? r.qty : r.q);
    if (!isFinite(raw) || raw <= 0 || raw > 1e7) fail_('Qty tidak valid untuk ' + (it.n || k) + '.');
    if (seen[k + '|' + u]) fail_('Barang ganda dalam PO: ' + (it.n || k) + ' (' + u + ').');
    seen[k + '|' + u] = 1;
    clean.push({ k: k, n: it.n || k, q: poQtyBase_(k, u, raw, it, conv), qty: raw, u: u });
  }

  var doc, lock = acquireSafeLock();
  try {
    doc = nextDoc_('PO');
    ensureSheet_('PURCHASE ORDER', ['Tanggal', 'No PO', 'Shift', 'PIC', 'Supplier', 'Catatan', 'Kode', 'Nama', 'Qty', 'Satuan', 'Status', 'Tgl Terima', 'PIC Terima', 'Doc IN', 'Qty Terima', 'Kode Terima', 'Nama Terima', 'Qty Order', 'Satuan Terima']);
    ensurePoColumns_();
    var S = sheet_('PURCHASE ORDER'), out = clean.map(function (x) {
      return { tgl: d, doc: doc, shift: shift, pic: safe_(pic), sup: safe_(sup), note: safe_(note), kode: x.k, nama: safe_(x.n), qty: x.q, satuan: safe_(x.u), status: 'Pending', qtyOrder: x.qty };
    });
    if (!S.sh) fail_('Gagal menulis sheet PURCHASE ORDER.');
    append_(S, out);
    audit_('PO BARU', doc, pic, clean.length + ' barang' + (sup ? ' · ' + sup : ''));
  } finally { releaseSafeLock_(lock); }

  var wa = fonnteSendPo_(doc, d, pic, sup, note, clean);
  return { ok: 1, doc: doc, waOk: !!wa.ok, waErr: wa.err || '' };
}

/* ============ RIWAYAT PO & VALIDASI PENERIMAAN ============ */
function getPurchaseOrders() {
  try {
    ensurePoColumns_();
    var S = sheet_('PURCHASE ORDER'), m = S.m, out = [], i, r;
    var items = getMasterItems(), byK = {}, conv = getItemConversions(), it, j;
    for (j = 0; j < items.length; j++) byK[items[j].k] = items[j];
    for (i = 1; i < S.v.length; i++) {
      r = S.v[i];
      if (!r[m.doc]) continue;
      var qo = Number(r[m.qtyOrder]) || 0;
      if (!qo) {
        it = byK[String(r[m.kode] || '').trim()];
        var u0 = String(r[m.satuan] || 'Pcs').trim() || 'Pcs';
        var mult = it ? poQtyBase_(it.k, u0, 1, it, conv) : 1;
        qo = mult > 0 ? (Number(r[m.qty]) || 0) / mult : (Number(r[m.qty]) || 0);
        qo = Math.round(qo * 1e4) / 1e4;
      }
      out.push({
        row: i + 1, doc: String(r[m.doc] || ''), d: parseDate(r[m.tgl]),
        shift: String(r[m.shift] || ''), pic: String(r[m.pic] || ''),
        sup: String(r[m.sup] || ''), note: String(r[m.note] || ''),
        k: String(r[m.kode] || ''), n: String(r[m.nama] || ''),
        q: Number(r[m.qty]) || 0, u: String(r[m.satuan] || ''), qtyIn: Number(r[m.qtyIn]) || 0,
        qtyOrder: qo, uIn: String(r[m.uIn] || ''),
        kIn: String(r[m.kIn] || ''), nIn: String(r[m.nIn] || ''),
        status: String(r[m.status] || '').trim() || 'Pending',
        tdt: parseDate(r[m.tdt]), pic2: String(r[m.pic2] || ''), docIn: String(r[m.docIn] || '')
      });
    }
    return { rows: out };
  } catch (e) { return { error: clientErr_(e, 'Gagal memuat riwayat PO.') }; }
}
function fonnteSendReceive_(done, loc, pic, d) {
  var token = PROP.getProperty('FONNTE_TOKEN') || '', target = PROP.getProperty('FONNTE_GROUP') || '', j, r, i;
  if (!token || !target) return { ok: false, err: 'Token / grup Fonnte belum diset.' };
  var a = ['*BARANG DATANG (PO)*', 'Tanggal: ' + d, 'Lokasi: ' + loc, 'PIC: ' + pic, ''];
  for (i = 0; i < done.length; i++) {
    var nm = done[i].n + (done[i].poN && done[i].poN !== done[i].n ? ' (PO: ' + done[i].poN + ')' : '');
    var beda = done[i].q !== done[i].poq || done[i].u !== done[i].poU;
    var q = fmtNum_(done[i].q) + ' ' + done[i].u + (beda ? ' (PO ' + fmtNum_(done[i].poq) + ' ' + done[i].poU + ')' : '');
    a.push('• ' + nm + ' — ' + q + ' · ' + done[i].docIn + ' (' + done[i].doc + ')');
  }
  try {
    r = UrlFetchApp.fetch('https://api.fonnte.com/send', {
      method: 'post', headers: { Authorization: token },
      payload: { target: target, message: a.join('\n'), countryCode: '62', delay: '0' }, muteHttpExceptions: true
    });
    try { j = JSON.parse(r.getContentText() || '{}'); } catch (e2) { return { ok: false, err: 'Respons Fonnte tidak terbaca.' }; }
    if (j.status === false || j.Status === false) return { ok: false, err: String(j.reason || j.detail || 'Gagal kirim WA.') };
    return { ok: true };
  } catch (e3) { return { ok: false, err: clientErr_(e3, 'Gagal kirim WA.') }; }
}
// rows: [{row:<baris sheet>, qty:<qty terima aktual>}], pic, loc. Satu baris PO = satu dokumen Barang Datang.
function receivePoItems(req) {
  req = req || {};
  var pic = String(req.pic || '').trim().substring(0, 120), loc = String(req.loc || '').trim();
  var rows = req.rows || [], i;
  if (!pic) fail_('PIC wajib diisi.');
  if (LOCS.indexOf(loc) < 0) fail_('Lokasi terima tidak valid.');
  if (!rows.length || rows.length > 200) fail_('Pilih minimal satu barang PO (maks 200).');
  var wanted = {}, rr;
  for (i = 0; i < rows.length; i++) {
    rr = rows[i] || {};
    wanted[Number(rr.row)] = { qty: Number(rr.qty), k: String(rr.k || '').trim(), n: String(rr.n || '').trim(), u: String(rr.u || '').trim() };
  }

  var d = ymd_(Date.now()), done = [], lock = acquireSafeLock();
  try {
    ensurePoColumns_();
    var S = sheet_('PURCHASE ORDER'), m = S.m, c = ctx_(), logs = [], updates = [], r;
    var items = getMasterItems(), byK = {}, conv = getItemConversions(), it, j;
    for (j = 0; j < items.length; j++) byK[items[j].k] = items[j];
    for (i = 1; i < S.v.length; i++) {
      if (!wanted[i + 1]) continue;
      r = S.v[i];
      if (!r[m.doc]) continue;
      if (String(r[m.status] || '').trim() === 'Diterima' || String(r[m.docIn] || '').trim()) fail_('Barang sudah divalidasi: ' + String(r[m.nama] || r[m.kode]));
      var wr = wanted[i + 1], poK = String(r[m.kode] || '').trim(), poN = String(r[m.nama] || poK).trim();
      var poU = String(r[m.satuan] || 'Pcs').trim() || 'Pcs', poq = Number(r[m.qtyOrder]) || 0;
      if (!poq) {
        var it0 = byK[poK], mult0 = it0 ? poQtyBase_(it0.k, poU, 1, it0, conv) : 1;
        poq = mult0 > 0 ? (Number(r[m.qty]) || 0) / mult0 : (Number(r[m.qty]) || 0);
        poq = Math.round(poq * 1e4) / 1e4;
      }
      var k = wr.k || poK; it = byK[k];
      if (!it) fail_('Kode barang terima tidak dikenal: ' + k);
      var u = wr.u || poU, raw = isFinite(wr.qty) && wr.qty > 0 ? wr.qty : poq;
      var base = poQtyBase_(k, u, raw, it, conv);
      if (!(poq > 0) || !(raw > 0) || !(base > 0) || base > 1e7) fail_('Qty terima tidak valid untuk ' + k);
      var docIn = nextDoc_('IN');
      logs.push({ d: d, shift: String(r[m.shift] || 'Shift 1'), dari: String(r[m.sup] || 'Supplier'), ke: loc, t: 'Barang Masuk', k: k, n: it.n || k, q: base, pic: pic, docIn: docIn });
      updates.push({ row: i + 1, docIn: docIn, tdt: d, pic2: pic, qtyIn: raw, uIn: u, kIn: k, nIn: it.n || k });
      done.push({ doc: String(r[m.doc]), n: it.n || k, poN: poN, q: raw, u: u, poq: poq, poU: poU, docIn: docIn });
    }
    if (!logs.length) fail_('Tidak ada barang PO yang cocok untuk divalidasi.');
    append_(sheet_('MUTASI BARANG'), logs.map(function (x) {
      return { tgl: x.d, shift: x.shift, dari: safe_(x.dari), ke: safe_(x.ke), jenis: 'Barang Masuk', kode: x.k, nama: x.n, qty: x.q, pic: safe_(x.pic), doc: x.docIn, hs: c.prices[x.k] || 0 };
    }));
    updates.forEach(function (u) {
      S.sh.getRange(u.row, m.status + 1).setValue('Diterima');
      S.sh.getRange(u.row, m.tdt + 1).setValue(u.tdt);
      S.sh.getRange(u.row, m.pic2 + 1).setValue(safe_(u.pic2));
      S.sh.getRange(u.row, m.docIn + 1).setValue(safe_(u.docIn));
      S.sh.getRange(u.row, m.qtyIn + 1).setValue(u.qtyIn);
      S.sh.getRange(u.row, m.uIn + 1).setValue(safe_(u.uIn));
      S.sh.getRange(u.row, m.kIn + 1).setValue(safe_(u.kIn));
      S.sh.getRange(u.row, m.nIn + 1).setValue(safe_(u.nIn));
    });
    audit_('TERIMA PO', done[0].doc, pic, done.length + ' barang → ' + loc);
  } finally { releaseSafeLock_(lock); }

  var wa = fonnteSendReceive_(done, loc, pic, d);
  return { ok: 1, n: done.length, waOk: !!wa.ok, waErr: wa.err || '' };
}

// Menambah kolom status penerimaan ke sheet PO yang sudah ada (aman, tidak menimpa data lama)
function ensurePoColumns_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('PURCHASE ORDER');
  if (!sh) return null;
  var last = Math.max(sh.getLastColumn(), 10);
  var hdr = sh.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  var add = ['Status', 'Tgl Terima', 'PIC Terima', 'Doc IN', 'Qty Terima', 'Kode Terima', 'Nama Terima', 'Qty Order', 'Satuan Terima'].filter(function (h) { return hdr.indexOf(h.toLowerCase()) < 0; });
  if (add.length) sh.getRange(1, last + 1, 1, add.length).setValues([add]);
  return sh;
}

// 2) Membuat sheet yang belum ada + header kolom harga di MUTASI BARANG (aman, tidak menimpa data)
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), made = [];
  function need(name, hdr) {
    var sh = ss.getSheetByName(name);
    if (!sh) { sh = ss.insertSheet(name); sh.appendRow(hdr); sh.setFrozenRows(1); made.push(name); }
    return sh;
  }
  need('MUTASI BARANG', ['Tanggal', 'Shift', 'Dari', 'Ke', 'Jenis', 'Kode', 'Nama', 'Qty', 'PIC', 'Doc', 'Harga/Sat']);
  need('LOG BOM', ['Tanggal', 'Shift', 'Dept', 'Jenis', 'Kode', 'Nama', 'Qty', 'Satuan', 'PIC', 'Doc']);
  need('MANUFACTURE', ['Tanggal', 'Shift', 'Kode', 'Nama', 'Batch', 'Qty', 'PIC', 'HPP', 'Total Cost', 'Lokasi', 'Doc']);
  need('SUPPLIER', ['Supplier']);
  need('KONVERSI', ['Kode', 'Satuan', 'Pengali']);
  need('RIWAYAT HARGA', ['Waktu', 'Kode', 'Nama', 'Harga Lama /Sat', 'Harga Baru /Sat', 'Doc', 'PIC']);
  need('OPNAME HARIAN', ['Tanggal', 'Shift', 'Dept', 'Kode', 'Nama', 'Sistem', 'Fisik', 'Selisih', 'PIC', 'Waktu Input']);
  need('PURCHASE ORDER', ['Tanggal', 'No PO', 'Shift', 'PIC', 'Supplier', 'Catatan', 'Kode', 'Nama', 'Qty', 'Satuan', 'Status', 'Tgl Terima', 'PIC Terima', 'Doc IN', 'Qty Terima', 'Kode Terima', 'Nama Terima', 'Qty Order', 'Satuan Terima']);
  ensurePoColumns_();
  need('SALES HARIAN', ['Tanggal', 'Shift', 'PIC', 'Payment Method', 'Jumlah Payment', 'Expense', 'Total Expense', 'Keterangan']);
  need('SALES DEPT', ['Tanggal', 'Departemen', 'Penjualan']);
  need(SO_SHEET, ['Tanggal', 'Lokasi', 'Kode', 'Nama', 'Qty Fisik', 'Doc']);
  if (!ss.getSheetByName('SALDO')) {
    var sv = ss.insertSheet('SALDO'); sv.getRange('A:A').setNumberFormat('@');
    sv.appendRow(['Tanggal Closing', 'Lokasi', 'Kode', 'Saldo']); made.push('SALDO');
  }
  var mb = ss.getSheetByName('MUTASI BARANG');
  if (mb && !String(mb.getRange(1, 11).getValue() || '').trim()) mb.getRange(1, 11).setValue('Harga/Sat');
  Logger.log(made.length ? 'Sheet dibuat: ' + made.join(', ') : 'Semua sheet sudah ada.');
}
// 3) Cek pemetaan kolom tiap sheet (lihat View > Logs / Execution log)
function cekStruktur() {
  Object.keys(POS).forEach(function (n) {
    var S = sheet_(n);
    Logger.log(n + (S.sh ? '' : ' [SHEET TIDAK ADA]') + ' => ' + JSON.stringify(S.m));
  });
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SO_SHEET);
  if (!sh) Logger.log(SO_SHEET + ' [SHEET TIDAK ADA] - jalankan setupSheets()');
  else {
    var c = soCols_(sh.getDataRange().getValues());
    Logger.log(SO_SHEET + ' => ' + (c.err ? c.err : JSON.stringify(c)));
  }
}
// 4) Audit Master Item: hanya menampilkan masalah, tidak mengubah data
function auditMasterItem() {
  var S = sheet_('Master Item'), m = S.m, i, r, k, n, u, row, seenK = {}, seenN = {}, units = {}, issues = [], kosong = 0;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; row = i + 1;
    k = String(r[m.kode] || '').trim(); n = String(r[m.nama] || '').trim(); u = String(r[m.satuan] || '').trim();
    if (!k && !n) continue;
    if (!k) issues.push('Baris ' + row + ': kode kosong (' + n + ')');
    if (!n) issues.push('Baris ' + row + ': nama kosong (' + k + ')');
    if (k) { if (seenK[k.toLowerCase()]) issues.push('Baris ' + row + ': kode ganda ' + k); seenK[k.toLowerCase()] = 1; }
    if (n) { if (seenN[n.toLowerCase()]) issues.push('Baris ' + row + ': nama ganda ' + n); seenN[n.toLowerCase()] = 1; }
    if (!u) issues.push('Baris ' + row + ': satuan kosong (' + k + ')'); else units[u] = (units[u] || 0) + 1;
    if (typeof r[m.pack] === 'string' && String(r[m.pack]).trim() !== '') kosong++;
    else if (Number(r[m.pack]) > 0 && !(Number(r[m.isi]) > 0)) issues.push('Baris ' + row + ': harga ada tetapi isi (Unit Cost) kosong (' + k + ')');
  }
  Logger.log(issues.length ? issues.join('\n') : 'Tidak ada masalah kode/nama/satuan.');
  Logger.log('Kolom Harga berisi teks (mis. KOSONG): ' + kosong + ' baris -> dibersihkan oleh perbaikiMasterItem()');
  Logger.log('Daftar satuan: ' + JSON.stringify(units) + ' (cek salah ketik, mis. Nan / Slop)');
}
// 5) Rapikan Master Item: teks di kolom Harga dikosongkan, Harga/Sat dibuat rumus = Harga / Unit Cost
function perbaikiMasterItem() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Rapikan Master Item', 'Teks di kolom Harga (mis. KOSONG) akan dikosongkan dan kolom Harga/Sat diisi rumus Harga / Unit Cost untuk item yang punya harga dan isi. Lanjut?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var S = sheet_('Master Item'), m = S.m, i, r, row, pk, isi, a = 0, b = 0;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; row = i + 1;
    if (!String(r[m.kode] || '').trim()) continue;
    if (typeof r[m.pack] === 'string' && String(r[m.pack]).trim() !== '') { S.sh.getRange(row, m.pack + 1).clearContent(); a++; }
    pk = Number(r[m.pack]) || 0; isi = Number(r[m.isi]) || 0;
    if (pk > 0 && isi > 0) {
      S.sh.getRange(row, m.harga + 1).setFormula('=IFERROR(' + col_(m.pack) + row + '/' + col_(m.isi) + row + ',0)'); b++;
    }
  }
  ui.alert('Selesai', a + ' sel teks dibersihkan, ' + b + ' rumus Harga/Sat dibuat.', ui.ButtonSet.OK);
}
// 6) Kosongkan semua transaksi (master tetap) -> aplikasi kosong & siap pakai
function resetKosong() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var n = 0;
  ['MUTASI BARANG', 'LOG BOM', 'MANUFACTURE', 'REKAP SALES', 'AUDIT', 'OPNAME HARIAN', 'PURCHASE ORDER', 'ITEM SALES', 'SALES HARIAN', 'SALES DEPT', SO_SHEET, 'RIWAYAT HARGA', 'SALDO'].forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() > 1) { 
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent(); 
      n++; 
    }
  });
  var keys = PROP.getKeys(), i;
  for (i = 0; i < keys.length; i++) if (keys[i] === 'CLOSE_DATE' || keys[i].indexOf('SEQ_') === 0) PROP.deleteProperty(keys[i]);
  Logger.log('Selesai, ' + n + ' sheet transaksi berhasil dikosongkan. Closing & nomor dokumen direset.');
}

/* ============ PEMETAAN KOLOM (header dulu, posisi lama sebagai cadangan) ============ */
var POS = {
  'MUTASI BARANG': { tgl: 0, shift: 1, dari: 2, ke: 3, jenis: 4, kode: 5, nama: 6, qty: 7, pic: 8, doc: 9, hs: 10 },
  'LOG BOM': { tgl: 0, shift: 1, dept: 2, jenis: 3, kode: 4, nama: 5, qty: 6, satuan: 7, pic: 8, doc: 9 },
  'MANUFACTURE': { tgl: 0, shift: 1, kode: 2, nama: 3, batch: 4, qty: 5, pic: 6, hpp: 7, total: 8, loc: 9, doc: 10 },
  'PURCHASE ORDER': { tgl: 0, doc: 1, shift: 2, pic: 3, sup: 4, note: 5, kode: 6, nama: 7, qty: 8, satuan: 9, status: 10, tdt: 11, pic2: 12, docIn: 13, qtyIn: 14, kIn: 15, nIn: 16, qtyOrder: 17, uIn: 18 },
  'Master Item': { kode: 0, nama: 1, kat: 2, satuan: 3, pack: 5, isi: 6, harga: 7 },
  'BOM': { resep: 0, namaResep: 1, yield: 2, bahan: 3, namaBahan: 4, qty: 5, satuan: 6 }
};
var ALIAS = {
  tgl: ['tanggal', 'tgl', 'date'], shift: ['shift'], dari: ['dari', 'asal', 'from'], ke: ['ke', 'tujuan', 'to'],
  jenis: ['jenis', 'tipe', 'type', 'keterangan'], kode: ['kode', 'kode item', 'kode barang', 'sku'],
  nama: ['nama', 'nama item', 'nama barang'], qty: ['qty', 'jumlah', 'kuantitas'], pic: ['pic', 'admin'],
  doc: ['doc', 'dokumen', 'no dokumen', 'no doc', 'nomor dokumen', 'no po'], dept: ['dept', 'departemen', 'lokasi'],
  sup: ['supplier', 'sup', 'vendor'], note: ['catatan', 'note', 'remarks'],
  status: ['status'], tdt: ['tgl terima', 'tanggal terima', 'tanggal diterima'],
  pic2: ['pic terima', 'penerima'], docIn: ['doc in', 'no doc in', 'dokumen in', 'dokumen barang datang'],
  qtyIn: ['qty terima', 'jumlah terima', 'qty diterima'],
  kIn: ['kode terima', 'kode barang terima'], nIn: ['nama terima', 'nama barang terima'],
  qtyOrder: ['qty order', 'qty po', 'jumlah po'], uIn: ['satuan terima', 'unit terima'],
  satuan: ['satuan', 'unit', 'uom'], batch: ['batch'], hpp: ['hpp', 'hpp/unit', 'hpp per unit'],
  total: ['total cost', 'total biaya', 'total'], loc: ['lokasi', 'loc', 'departemen', 'dept'],
  harga: ['harga satuan', 'harga/sat', 'harga per satuan', 'harga/unit'], pack: ['harga', 'harga pack', 'harga beli', 'harga kemasan'],
  isi: ['unit cost', 'isi', 'isi per kemasan', 'isi per pack', 'isi kemasan'], kat: ['kategori', 'category'],
  hs: ['harga/sat', 'harga satuan', 'harga per satuan'],
  namaResep: ['nama resep', 'nama menu'], yield: ['yield', 'hasil'], bahan: ['kode bahan', 'bahan'], namaBahan: ['nama bahan']
};
function map_(name, vals) {
  var pos = POS[name], hdr = ((vals && vals[0]) || []).map(function (h) { return String(h || '').trim().toLowerCase(); });
  var m = {}, seen = {}, ok = true, f;
  for (f in pos) {
    var c = -1, al = ALIAS[f] || [], a;
    for (a = 0; a < al.length; a++) { var j = hdr.indexOf(al[a]); if (j >= 0) { c = j; break; } }
    m[f] = c >= 0 ? c : pos[f];
  }
  for (f in m) { if (seen[m[f]]) ok = false; seen[m[f]] = 1; }
  if (ok) return m;
  var d = {}; for (f in pos) d[f] = pos[f];
  return d; // header ambigu -> pakai posisi asli
}
function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) return { sh: null, v: [], m: map_(name, [[]]), name: name };
  var v = sh.getDataRange().getValues();
  return { sh: sh, v: v, m: map_(name, v), name: name };
}
function rows_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  return sh ? sh.getDataRange().getValues() : [];
}
function append_(S, rows) {
  if (!rows.length) return;
  if (!S.sh) fail_('Sheet "' + S.name + '" tidak ditemukan.');
  var w = 0, k;
  for (k in S.m) if (S.m[k] + 1 > w) w = S.m[k] + 1;
  if (S.sh.getMaxColumns() < w) S.sh.insertColumnsAfter(S.sh.getMaxColumns(), w - S.sh.getMaxColumns());
  var out = rows.map(function (o) {
    var a = [], i, key;
    for (i = 0; i < w; i++) a.push('');
    for (key in o) if (S.m[key] !== undefined) a[S.m[key]] = o[key];
    return a;
  });
  S.sh.getRange(S.sh.getLastRow() + 1, 1, out.length, w).setValues(out);
}

/* ============ UTIL ============ */
function fail_(m) { throw new Error(m); }
function clientErr_(e, label) { Logger.log((label || 'Error') + ': ' + (e && e.stack ? e.stack : e)); return label || 'Terjadi kesalahan pada server.'; }
function parseDate(dt) { return dt instanceof Date ? Utilities.formatDate(dt, TZ, 'yyyy-MM-dd') : String(dt || ''); }
function ymd_(ms) { return Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd'); }
function safe_(s) { s = String(s == null ? '' : s).substring(0, 120); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function col_(i) { var s = '', r; i++; while (i > 0) { r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
function mutLoc_(r, m) {
  return String(r[m.jenis] || '').indexOf('Keluar') === 0 ? String(r[m.dari] || '').trim() : String(r[m.ke] || '').trim();
}
function closeDate_() { return PROP.getProperty('CLOSE_DATE') || ''; }
function acquireSafeLock() {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) fail_('Server sedang sibuk. Silakan klik Simpan sekali lagi.');
  return lock;
}
function releaseSafeLock_(lock) {
  try { SpreadsheetApp.flush(); } catch (e) { Logger.log('flush gagal: ' + e); }
  lock.releaseLock();
}
function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'erp|' + s));
}
function pinKey_() {
  var k = Session.getTemporaryActiveUserKey ? Session.getTemporaryActiveUserKey() : (Session.getActiveUser().getEmail() || 'anon');
  return 'pinfail_' + k;
}
function checkPin_(pin) {
  var h = PROP.getProperty('ADMIN_PIN');
  if (!h) fail_('PIN admin belum diset. Jalankan fungsi aturPin() di editor Apps Script.');
  var c = CacheService.getScriptCache(), key = pinKey_(), f = Number(c.get(key) || 0);
  if (f >= 5) fail_('Terlalu banyak PIN salah. Coba lagi 10 menit lagi.');
  if (hash_(String(pin || '')) !== h) { c.put(key, String(f + 1), 600); fail_('PIN salah.'); }
  c.remove(key);
}
// Dipanggil saat admin masuk (membuka menu Stock Opname dsb.)
function verifyAdmin(pin) {
  checkPin_(pin);
  audit_('LOGIN ADMIN', '', '', '');
  return { ok: 1 };
}
function audit_(act, doc, pic, detail) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('AUDIT') || ss.insertSheet('AUDIT');
    if (sh.getLastRow() === 0) sh.appendRow(['Waktu', 'Email', 'Aksi', 'Dokumen', 'PIC', 'Detail']);
    sh.appendRow([new Date(), safe_(Session.getActiveUser().getEmail() || '-'), safe_(act), safe_(doc), safe_(pic), safe_(detail)]);
  } catch (e) { Logger.log('AUDIT gagal: ' + e); }
  bumpData_(); // data berubah -> cache baca tidak dipakai lagi
}
// Nomor dokumen berurut per jenis per hari: IN-261028-001 (dipanggil di dalam lock)
function nextDoc_(prefix) {
  var d = Utilities.formatDate(new Date(), TZ, 'yyMMdd'), key = 'SEQ_' + prefix + '_' + d;
  var n = Number(PROP.getProperty(key) || 0) + 1;
  if (n === 1) {
    var all = PROP.getKeys(), i;
    for (i = 0; i < all.length; i++) if (all[i].indexOf('SEQ_') === 0 && all[i].slice(-6) !== d) PROP.deleteProperty(all[i]);
  }
  PROP.setProperty(key, String(n));
  return prefix + '-' + d + '-' + (n >= 1000 ? String(n) : ('00' + n).slice(-3));
}

/* ============ VALIDASI ============ */
function ctx_() {
  var S = sheet_('Master Item'), m = S.m, codes = {}, units = {}, prices = {}, i, k;
  for (i = 1; i < S.v.length; i++) {
    k = String(S.v[i][m.kode] || '').trim();
    if (k) {
      codes[k] = String(S.v[i][m.nama] || '').trim();
      units[k] = String(S.v[i][m.satuan] || '').trim() || 'Pcs';
      prices[k] = Number(S.v[i][m.harga]) || 0;
    }
  }
  return { codes: codes, units: units, prices: prices, close: closeDate_(), next: ymd_(Date.now() + 864e5) };
}
function chkCommon_(r, c) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.d || ''))) fail_('Format tanggal tidak valid.');
  if (r.d <= c.close) fail_('Tanggal ' + r.d + ' sudah ditutup (closing ' + c.close + ').');
  if (r.d > c.next) fail_('Tanggal tidak boleh lebih dari besok.');
  if (SHIFTS.indexOf(r.shift) < 0) fail_('Shift tidak valid.');
  if (!String(r.pic || '').trim()) fail_('PIC wajib diisi.');
}
function chkQty_(r, c, sign) {
  if (!c.codes.hasOwnProperty(r.k)) fail_('Kode barang tidak dikenal: ' + r.k);
  var q = Number(r.q);
  if (!isFinite(q) || q === 0 || Math.abs(q) > 1e7) fail_('Qty tidak valid untuk ' + r.k + '.');
  if (sign > 0 && q < 0) fail_('Qty harus positif untuk ' + r.k + '.');
  if (sign < 0 && q > 0) fail_('Qty harus negatif untuk ' + r.k + '.');
  r.q = q; r.n = c.codes[r.k];
}
function chkLog_(r, c, prefix) {
  chkCommon_(r, c);
  var t = String(r.t || ''), inLoc = LOCS.indexOf(r.ke) >= 0, outLoc = LOCS.indexOf(r.dari) >= 0;
  if (prefix === 'IN') {
    if (t !== 'Barang Masuk' || !inLoc) fail_('Data barang masuk tidak valid.');
    chkQty_(r, c, 1);
    r.p = Number(r.p) || 0;   // harga per SATUAN DASAR (0 = pakai harga Master Item)
    if (!isFinite(r.p) || r.p < 0 || r.p > 1e9) fail_('Harga tidak valid untuk ' + r.k + '.');
  } else if (prefix === 'TRF') {
    if ((t !== 'Transfer Out' && t !== 'Transfer In') || !outLoc || !inLoc) fail_('Data transfer tidak valid.');
    chkQty_(r, c, 0);
  } else if (prefix === 'OUT') {
    var cat = t.replace(/^Keluar - /, '').replace(/ \(.*\)$/, '');
    if (t.indexOf('Keluar - ') !== 0 || OUTS.indexOf(cat) < 0 || !outLoc) fail_('Data barang keluar tidak valid.');
    chkQty_(r, c, -1);
  } else if (prefix === 'SO') {
    if ((t !== 'Opname' && t !== 'Stok Awal') || !outLoc) fail_('Data opname tidak valid.');
    chkQty_(r, c, 0);
  } else fail_('Jenis dokumen tidak dikenal.');
}
// list: [{k, p}] p = harga per satuan dasar.
// fromPurchase=true: item yang punya "isi kemasan" -> kolom Harga (kemasan) diperbarui, Harga/Sat mengikuti rumus.
function setPrices_(list, fromPurchase) {
  var S = sheet_('Master Item'), m = S.m, idx = {}, i, done = [];
  for (i = 1; i < S.v.length; i++) idx[String(S.v[i][m.kode] || '').trim()] = i + 1;
  list.forEach(function (p) {
    var row = idx[p.k], v = Number(p.p);
    if (!row || !isFinite(v) || v <= 0) return;
    var isi = Number(S.v[row - 1][m.isi]) || 0, hc = S.sh.getRange(row, m.harga + 1);
    if (fromPurchase && isi > 0) {
      S.sh.getRange(row, m.pack + 1).setValue(Math.round(v * isi * 100) / 100);
      if (!hc.getFormula()) hc.setValue(Math.round(v * 1e6) / 1e6);   // bila Harga/Sat bukan rumus
    } else hc.setValue(Math.round(v * 1e4) / 1e4);
    done.push(p.k);
  });
  return done;
}
function priceLog_(chg, c, doc, pic) {
  try {
    var sh = ensureSheet_('RIWAYAT HARGA', ['Waktu', 'Kode', 'Nama', 'Harga Lama /Sat', 'Harga Baru /Sat', 'Doc', 'PIC']);
    var rows = chg.map(function (x) { return [new Date(), x.k, c.codes[x.k], x.old, Math.round(x.p * 1e6) / 1e6, doc, safe_(pic)]; });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, 7).setValues(rows);
  } catch (e) { }
}

/* ============ SHEET STOK OPNAME (hasil SO tim lapangan, diisi manual tiap bulan) ============ */
// 1. Membaca data dari sheet Stok Opname secara fleksibel berdasarkan kolom departemen
function soCols_(v) {
  // Sheet SO punya SATU baris header: data mulai baris 2 (indeks 1)
  var hdr = ((v && v[0]) || []).map(function (h) { return String(h || '').trim().toLowerCase(); });
  var c = { kode: 0, tanggal: -1, deptCols: {} };
  for (var j = 0; j < hdr.length; j++) {
    if (hdr[j].indexOf('kode') >= 0) c.kode = j;
    if (hdr[j].indexOf('tanggal') >= 0 || hdr[j] === 'date') c.tanggal = j;
    if (hdr[j] === 'bar') c.deptCols['Bar'] = j;
    if (hdr[j] === 'kitchen') c.deptCols['Kitchen'] = j;
    if (hdr[j] === 'bakery') c.deptCols['Bakery'] = j;
    if (hdr[j] === 'gudang') c.deptCols['Gudang'] = j;
  }
  return c;
}
function getOpnameData(pin) {
  checkPin_(pin);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SO_SHEET);
  if (!sh) return { rows: [], err: 'Sheet "' + SO_SHEET + '" belum ada.' };
  var v = sh.getDataRange().getValues(), cc = soCols_(v), dc = -1, j;
  for (j = 0; j < (v[0] || []).length; j++) if (String(v[0][j]).trim().toLowerCase() === 'doc') { dc = j; break; }
  var out = [], i, r, k, name, val, m, dcell, rowDate;
  for (i = 1; i < v.length && out.length < 20000; i++) {
    r = v[i]; k = String(r[cc.kode] || '').trim();
    if (!k) continue;
    rowDate = cc.tanggal >= 0 ? parseAnyDate_(r[cc.tanggal]) : '';
    if (!rowDate) continue; // baris tanpa tanggal valid dilewati
    dcell = dc >= 0 ? String(r[dc] || '') : '';
    for (name in cc.deptCols) {
      val = r[cc.deptCols[name]];
      if (!isNum_(val)) continue;
      m = new RegExp(name + ':([A-Z0-9-]+)').exec(dcell);
      out.push({ d: rowDate, l: name, k: k, q: num_(val), doc: m ? m[1] : '' });
    }
  }
  return { rows: out, noLoc: false };
}
function tandaiOpname(loc, tgl, pin) {
  checkPin_(pin);
  var lock = acquireSafeLock();
  try {
    var n = markOpname_(String(loc || ''), String(tgl || ''), 'TANPA-SELISIH');
    audit_('SO TANPA SELISIH', tgl, '', loc + ' / ' + n + ' baris');
    return { n: n };
  } finally { releaseSafeLock_(lock); }
}

/* ============ BACA DATA ============ */
function suppliers_() {
  var v = rows_('SUPPLIER'), out = [], i;
  for (i = 1; i < v.length; i++) if (v[i][0]) out.push(String(v[i][0]).trim());
  return out;
}
function getMasterItems() {
  var S = sheet_('Master Item'), m = S.m, items = [], i, r, k;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; k = String(r[m.kode] || '').trim();
    if (k) items.push({ k: k, n: String(r[m.nama] || '').trim(), u: String(r[m.satuan] || '').trim() || 'Pcs', p: Number(r[m.harga]) || 0, pk: Number(r[m.pack]) || 0, c: Number(r[m.isi]) || 0, kat: String(r[m.kat] || '').trim() });
  }
  return items;
}
function parseConv_(row) {
  var code = String(row[0] || '').trim();
  if (!code) return null;
  var unit = '', mult = 1, c, v;
  if (row.length >= 5 && row[3] !== '') { unit = String(row[3]).trim(); mult = Number(row[4]) || 1; }
  else {
    for (c = 1; c < row.length; c++) {
      v = row[c]; if (v === '') continue;
      if (isNaN(Number(v))) unit = String(v).trim(); else if (Number(v) > 0) mult = Number(v);
    }
  }
  return unit ? { k: code, u: unit, m: mult } : null;
}
function getItemConversions() {
  var d = rows_('KONVERSI'), out = [], i, c;
  for (i = 1; i < d.length; i++) { c = parseConv_(d[i]); if (c) out.push(c); }
  return out;
}
function getBOMRecipes() {
  var S = sheet_('BOM'), m = S.m, map = {}, order = [], i, r, rc, mc;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; rc = String(r[m.resep] || '').trim(); mc = String(r[m.bahan] || '').trim();
    if (!rc || !mc) continue;
    if (!map[rc]) { map[rc] = { k: rc, n: String(r[m.namaResep] || '').trim(), y: Number(r[m.yield]) || 1, t: 'prep', L: [] }; order.push(rc); }
    map[rc].L.push({ b: mc, n: String(r[m.namaBahan] || '').trim(), q: Number(r[m.qty]) || 0, u: String(r[m.satuan] || '').trim() || 'Pcs' });
  }
  return order.map(function (k) { return map[k]; });
}
// Log ringkas untuk hitung stok: tanggal > after dan (opsional) <= upto
function logs_(after, upto) {
  var out = [], i, r, d, S, m;
  function ok(d) { return d > after && (!upto || d <= upto); }
  S = sheet_('MUTASI BARANG'); m = S.m;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; if (!r[m.kode] || !r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (!ok(d)) continue;
    out.push({ d: d, doc: String(r[m.doc] || ''), k: String(r[m.kode]).trim(), l: mutLoc_(r, m), t: String(r[m.jenis] || ''), q: Number(r[m.qty]) || 0, p: Number(r[m.hs]) || 0 });
  }
  S = sheet_('LOG BOM'); m = S.m;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; if (!r[m.kode] || !r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (!ok(d)) continue;
    out.push({ d: d, doc: String(r[m.doc] || ''), k: String(r[m.kode]).trim(), l: String(r[m.dept] || '').trim(), t: String(r[m.jenis] || ''), q: Number(r[m.qty]) || 0 });
  }
  S = sheet_('MANUFACTURE'); m = S.m;
  for (i = 1; i < S.v.length; i++) {
    r = S.v[i]; if (!r[m.kode] || !r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (!ok(d)) continue;
    out.push({ d: d, doc: String(r[m.doc] || 'MFG'), k: String(r[m.kode]).trim(), l: String(r[m.loc] || 'Bar').trim(), t: 'Hasil Produksi', q: Number(r[m.qty]) || 0 });
  }
  return out;
}
function getTransactionLogs() { return logs_(closeDate_(), ''); }
function openBal_() {
  var cd = closeDate_();
  if (!cd) return [];
  var v = rows_('SALDO'), out = [], i;
  for (i = 1; i < v.length; i++) if (parseDate(v[i][0]) === cd) out.push({ l: String(v[i][1]), k: String(v[i][2]), q: Number(v[i][3]) || 0 });
  return out;
}
function getInitialData(force) {
  var key = 'init_v' + dataVer_(), hit = force ? null : cacheGetObj_(key);
  if (hit) return hit;
  var out;
  try {
    var close = closeDate_();
    out = { items: getMasterItems(), logs: logs_(close, ''), recipes: getBOMRecipes(), conversions: getItemConversions(), open: openBal_(), closeDate: close, sup: suppliers_(), salesH: getSalesDaily_(), salesD: getSalesDept_() };
  } catch (err) {
    return { items: [], logs: [], recipes: [], conversions: [], open: [], closeDate: '', sup: [], salesH: { rows: [] }, salesD: { rows: [] }, error: clientErr_(err, 'Gagal memuat data sistem.') };
  }
  cachePutObj_(key, out, CACHE_TTL);
  return out;
}

/* ============ TULIS DATA ============ */
// req: {prefix:'IN'|'TRF'|'OUT'|'SO', logs:[{d,shift,dari,ke,t,k,q,p?,pic}], pin?, mark?:{l,d}}
// IN: p = harga per satuan dasar. p kosong/0 -> pakai harga Master Item. Harga berbeda -> Master Item diperbarui.
function saveLogTransaction(req) {
  req = req || {};
  var prefix = String(req.prefix || ''), logs = req.logs || [];
  if (!logs.length || logs.length > 400) fail_('Data kosong atau terlalu banyak.');
  if (prefix === 'SO') checkPin_(req.pin);
  var lock = acquireSafeLock();
  try {
    var c = ctx_();
    logs.forEach(function (r) { chkLog_(r, c, prefix); });
    var doc = nextDoc_(prefix), chg = [];
    if (prefix === 'IN') logs.forEach(function (r) {
      var old = c.prices[r.k] || 0;
      r.hp = r.p > 0 ? r.p : old;
      if (r.p > 0 && Math.abs(r.p - old) > 1e-6 * Math.max(1, old)) chg.push({ k: r.k, p: r.p, old: old });
    });
    append_(sheet_('MUTASI BARANG'), logs.map(function (r) {
      var o = { tgl: r.d, shift: r.shift, dari: safe_(r.dari), ke: safe_(r.ke), jenis: safe_(r.t), kode: r.k, nama: r.n, qty: r.q, pic: safe_(r.pic), doc: doc };
      if (prefix === 'IN') o.hs = Math.round(r.hp * 1e6) / 1e6;
      return o;
    }));
    if (chg.length) { setPrices_(chg, true); priceLog_(chg, c, doc, logs[0].pic); }
    var marked = 0;
    if (prefix === 'SO' && req.mark && req.mark.l && req.mark.d) marked = markOpname_(String(req.mark.l), String(req.mark.d), doc);
    audit_('SIMPAN ' + prefix, doc, logs[0].pic, logs.length + ' baris' + (chg.length ? ', ' + chg.length + ' harga berubah' : ''));
    return { status: 'success', doc: doc, marked: marked, priceChanged: chg.length };
  } finally { releaseSafeLock_(lock); }
}

function bomRowsOut_(list, c, doc, jenis, dept) {
  return list.map(function (r) {
    chkCommon_(r, c); chkQty_(r, c, -1);
    if (LOCS.indexOf(r.dept) < 0) fail_('Departemen tidak valid.');
    return { tgl: r.d, shift: r.shift, dept: r.dept, jenis: jenis, kode: r.k, nama: r.n, qty: r.q, satuan: safe_(r.u), pic: safe_(r.pic), doc: doc };
  });
}

// Stok bahan yang minus TIDAK memblokir penyimpanan (peringatan ada di sisi aplikasi)
function saveManufactureTransaction(req) {
  var mf = req && req.mfg;
  if (!mf) fail_('Data produksi kosong.');
  var lock = acquireSafeLock();
  try {
    var c = ctx_();
    chkCommon_(mf, c);
    if (!c.codes.hasOwnProperty(mf.k)) fail_('Kode hasil produksi tidak dikenal: ' + mf.k);
    if (LOCS.indexOf(mf.loc) < 0) fail_('Departemen tidak valid.');
    var batch = Number(mf.batch), q = Number(mf.q), hpp = Number(mf.hpp) || 0, tc = Number(mf.totalCost) || 0;
    if (!(batch > 0) || !(q > 0) || !isFinite(batch + q + hpp + tc)) fail_('Batch / hasil tidak valid.');
    var bom = req.bomLogs || [];
    if (bom.length > 300) fail_('Terlalu banyak bahan.');
    var doc = nextDoc_('MFG');
    var bomRows = bomRowsOut_(bom, c, doc, 'Pemakaian Produksi (BOM)');
    append_(sheet_('MANUFACTURE'), [{ tgl: mf.d, shift: mf.shift, kode: mf.k, nama: c.codes[mf.k], batch: batch, qty: q, pic: safe_(mf.pic), hpp: hpp, total: tc, loc: mf.loc, doc: doc }]);
    append_(sheet_('LOG BOM'), bomRows);
    if (Number(req.newPrice) > 0) setPrices_([{ k: mf.k, p: req.newPrice }], false);
    audit_('SIMPAN MFG', doc, mf.pic, mf.k + ' x' + batch);
    return { status: 'success', doc: doc };
  } finally { releaseSafeLock_(lock); }
}

function saveSalesTransaction(req) {
  var sales = (req && req.sales) || [];
  if (!sales.length || sales.length > 400) fail_('Data penjualan kosong atau terlalu banyak.');
  var lock = acquireSafeLock();
  try {
    var c = ctx_(), recipes = {}, i;
    getBOMRecipes().forEach(function (r) { recipes[r.k] = 1; });
    var salesRows = sales.map(function (s) {
      chkCommon_(s, c);
      var q = Number(s.q);
      if (!recipes[s.k]) fail_('Menu tidak ada di BOM: ' + s.k);
      if (!(q > 0) || q > 1e6) fail_('Qty penjualan tidak valid.');
      return [s.d, s.shift, s.k, '', q, '', 'Jual'];
    });
    var doc = nextDoc_('JUAL');
    var bomRows = bomRowsOut_(req.bomLogs || [], c, doc, 'Penjualan (BOM)');
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('REKAP SALES');
    if (!sh) fail_('Sheet "REKAP SALES" tidak ditemukan.');
    sh.getRange(sh.getLastRow() + 1, 1, salesRows.length, salesRows[0].length).setValues(salesRows);
    append_(sheet_('LOG BOM'), bomRows);
    audit_('SIMPAN JUAL', doc, sales[0].pic, sales.length + ' menu');
    return { status: 'success', doc: doc };
  } finally { releaseSafeLock_(lock); }
}

/* ============ RIWAYAT & KOREKSI ============ */
function getHistory(fromDate, force) {
  var from = String(fromDate || ''), ckey = 'hist_v' + dataVer_() + '_' + from.replace(/[^0-9]/g, ''), chit = force ? null : cacheGetObj_(ckey);
  if (chit) return chit;
  try {
    var out = [], i, r, d, S, m;
    S = sheet_('MUTASI BARANG'); m = S.m;
    for (i = 1; i < S.v.length; i++) {
      r = S.v[i]; if (!r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (from && d < from) continue;
      out.push({ d: d, sh: r[m.shift], l: mutLoc_(r, m), t: r[m.jenis], k: r[m.kode], n: r[m.nama], q: Number(r[m.qty]) || 0, pic: r[m.pic], doc: String(r[m.doc] || ''), s: 'M' });
    }
    S = sheet_('LOG BOM'); m = S.m;
    for (i = 1; i < S.v.length; i++) {
      r = S.v[i]; if (!r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (from && d < from) continue;
      out.push({ d: d, sh: r[m.shift], l: r[m.dept], t: r[m.jenis], k: r[m.kode], n: r[m.nama], q: Number(r[m.qty]) || 0, u: r[m.satuan], pic: r[m.pic], doc: String(r[m.doc] || ''), s: 'B' });
    }
    S = sheet_('MANUFACTURE'); m = S.m;
    for (i = 1; i < S.v.length; i++) {
      r = S.v[i]; if (!r[m.tgl]) continue; d = parseDate(r[m.tgl]); if (from && d < from) continue;
      out.push({ d: d, sh: r[m.shift], l: String(r[m.loc] || 'Bar'), t: 'Hasil Produksi', k: String(r[m.kode]).trim(), n: r[m.nama], q: Number(r[m.qty]) || 0, pic: r[m.pic], doc: String(r[m.doc] || 'MFG'), s: 'F' });
    }
    var res = { rows: out, needPin: true };
    cachePutObj_(ckey, res, CACHE_TTL);
    return res;
  } catch (e) {
    return { rows: [], needPin: true, error: clientErr_(e, 'Gagal memuat riwayat.') };
  }
}

// Koreksi = baris pembalik dengan dokumen "VOID-<doc>"; data asli tidak dihapus
function voidDocument(doc, reason, pic, pin) {
  doc = String(doc || '').trim();
  if (!doc || doc.indexOf('VOID-') === 0) fail_('Dokumen tidak valid untuk dikoreksi.');
  if (!String(pic || '').trim()) fail_('Nama PIC wajib diisi.');
  if (!String(reason || '').trim()) fail_('Alasan koreksi wajib diisi.');
  checkPin_(pin);
  var lock = acquireSafeLock();
  try {
    var vdoc = 'VOID-' + doc, today = ymd_(Date.now());
    if (today <= closeDate_()) fail_('Tanggal hari ini sudah ditutup.');
    var note = 'Koreksi - ' + String(reason).trim().substring(0, 80);
    var M = sheet_('MUTASI BARANG'), B = sheet_('LOG BOM'), F = sheet_('MANUFACTURE'), i, r;
    var mm = M.m, bm = B.m, fm = F.m;
    for (i = 1; i < M.v.length; i++) if (String(M.v[i][mm.doc]) === vdoc) fail_('Dokumen ini sudah pernah dikoreksi.');
    for (i = 1; i < B.v.length; i++) if (String(B.v[i][bm.doc]) === vdoc) fail_('Dokumen ini sudah pernah dikoreksi.');
    for (i = 1; i < F.v.length; i++) if (String(F.v[i][fm.doc]) === vdoc) fail_('Dokumen ini sudah pernah dikoreksi.');
    var rm = [], rb = [], rf = [];
    for (i = 1; i < M.v.length; i++) {
      r = M.v[i];
      if (String(r[mm.doc]) !== doc) continue;
      var isOut = String(r[mm.jenis] || '').indexOf('Keluar') === 0;
      rm.push({ tgl: today, shift: r[mm.shift], dari: r[mm.dari], ke: isOut ? r[mm.dari] : r[mm.ke], jenis: safe_(note), kode: r[mm.kode], nama: r[mm.nama], qty: -(Number(r[mm.qty]) || 0), pic: safe_(pic), doc: vdoc, hs: r[mm.hs] });
    }
    for (i = 1; i < B.v.length; i++) {
      r = B.v[i];
      if (String(r[bm.doc]) === doc) rb.push({ tgl: today, shift: r[bm.shift], dept: r[bm.dept], jenis: safe_(note), kode: r[bm.kode], nama: r[bm.nama], qty: -(Number(r[bm.qty]) || 0), satuan: r[bm.satuan], pic: safe_(pic), doc: vdoc });
    }
    for (i = 1; i < F.v.length; i++) {
      r = F.v[i];
      if (String(r[fm.doc]) === doc) rf.push({ tgl: today, shift: r[fm.shift], kode: r[fm.kode], nama: r[fm.nama], batch: r[fm.batch], qty: -(Number(r[fm.qty]) || 0), pic: safe_(pic), hpp: r[fm.hpp], total: -(Number(r[fm.total]) || 0), loc: r[fm.loc], doc: vdoc });
    }
    var n = rm.length + rb.length + rf.length;
    if (!n) fail_('Dokumen tidak ditemukan.');
    append_(M, rm); append_(B, rb); append_(F, rf);
    audit_('VOID', doc, pic, note);
    return { n: n };
  } finally { releaseSafeLock_(lock); }
}

/* ============ CLOSING PERIODE ============ */
// Menyimpan saldo akhir per departemen per item ke sheet SALDO. Setelah itu aplikasi hanya memuat log setelah tanggal closing.
function closingPeriode(tgl, pin, pic) {
  tgl = String(tgl || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) fail_('Tanggal closing tidak valid.');
  if (!String(pic || '').trim()) fail_('Nama PIC wajib diisi.');
  checkPin_(pin);
  var lock = acquireSafeLock();
  try {
    var prev = closeDate_();
    if (tgl > ymd_(Date.now())) fail_('Tanggal closing tidak boleh di masa depan.');
    if (tgl <= prev) fail_('Tanggal closing harus setelah closing terakhir (' + prev + ').');
    var bal = {};
    openBal_().forEach(function (o) { bal[o.l + '|' + o.k] = o.q; });
    logs_(prev, tgl).concat(posCompute_(prev, tgl).logs).forEach(function (x) { var key = x.l + '|' + x.k; bal[key] = (bal[key] || 0) + x.q; });
    var rows = [];
    Object.keys(bal).forEach(function (key) {
      var q = Math.round(bal[key] * 1e4) / 1e4;
      if (Math.abs(q) < 1e-9) return;
      var l = key.split('|')[0];
      rows.push([tgl, l, key.substring(l.length + 1), q]);
    });
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('SALDO');
    if (!sh) {
      sh = ss.insertSheet('SALDO');
      sh.getRange('A:A').setNumberFormat('@');
      sh.appendRow(['Tanggal Closing', 'Lokasi', 'Kode', 'Saldo']);
    }
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
    PROP.setProperty('CLOSE_DATE', tgl);
    audit_('CLOSING', tgl, pic, rows.length + ' saldo');
    return { closeDate: tgl, rows: rows.length };
  } finally { releaseSafeLock_(lock); }
}


/* ============ MASTER DATA (PIC + PIN admin) ============ */
function mAdmin_(pic, pin) {
  if (!String(pic || '').trim()) fail_('Nama PIC wajib diisi.');
  checkPin_(pin);
}
function cleanTxt_(s, max, label) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!s || s.length > max) fail_(label + ' wajib diisi (maks ' + max + ' karakter).');
  return s;
}
function delRows_(S, pred) {
  var del = [], i;
  for (i = 1; i < S.v.length; i++) if (pred(S.v[i])) del.push(i + 1);
  for (i = del.length - 1; i >= 0; i--) S.sh.deleteRow(del[i]);
  return del.length;
}
// Harga item: jika ada isi kemasan + harga kemasan -> Harga/Sat otomatis (rumus); selain itu harga satuan diisi langsung
function setItemPrice_(S, row, pack, isi, hs) {
  var m = S.m, sh = S.sh, hc = sh.getRange(row, m.harga + 1);
  if (isi > 0 && pack > 0) {
    sh.getRange(row, m.pack + 1).setValue(pack);
    sh.getRange(row, m.isi + 1).setValue(isi);
    hc.setFormula('=IFERROR(' + col_(m.pack) + row + '/' + col_(m.isi) + row + ',0)');
  } else {
    sh.getRange(row, m.pack + 1).setValue(pack > 0 ? pack : '');
    sh.getRange(row, m.isi + 1).setValue(isi > 0 ? isi : '');
    hc.setValue(hs);
  }
}
function itemNums_(req) {
  var isi = Number(req.isi) || 0, pack = Number(req.pack) || 0, harga = Number(req.harga) || 0;
  if (!(harga >= 0) || harga > 1e9 || !(pack >= 0) || pack > 1e10 || !(isi >= 0) || isi > 1e9) fail_('Harga / isi kemasan tidak valid.');
  if (isi > 0 && pack > 0) harga = pack / isi;
  return { isi: isi, pack: pack, harga: harga };
}
function addItem(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var nama = cleanTxt_(req.nama, 80, 'Nama'), satuan = cleanTxt_(req.satuan, 15, 'Satuan');
  var kat = String(req.kat || '').replace(/\s+/g, ' ').trim().substring(0, 40);
  var nums = itemNums_(req), kode = String(req.kode || '').trim();
  var lock = acquireSafeLock();
  try {
    var S = sheet_('Master Item'), m = S.m, codes = {}, names = {}, i, mx = 0, lastRow = 1, c, mt;
    if (!S.sh) fail_('Sheet "Master Item" tidak ditemukan.');
    for (i = 1; i < S.v.length; i++) {
      c = String(S.v[i][m.kode] || '').trim();
      if (!c) continue;
      lastRow = i + 1;
      codes[c.toLowerCase()] = 1; names[String(S.v[i][m.nama] || '').trim().toLowerCase()] = 1;
      mt = /^ITM-(\d+)$/.exec(c); if (mt && Number(mt[1]) > mx) mx = Number(mt[1]);
    }
    var seqNum = 0;
    if (!kode) {
      // Counter permanen (tidak pernah turun) agar kode item yang pernah dihapus dari sheet tidak dipakai ulang
      var nx = Math.max(mx, Number(PROP.getProperty('ITEM_SEQ') || 0)) + 1, pad;
      while (true) {
        pad = String(nx); while (pad.length < 4) pad = '0' + pad;
        if (!codes['itm-' + pad.toLowerCase()]) break;
        nx++;
      }
      kode = 'ITM-' + pad; seqNum = nx;
    } else if (!/^[A-Za-z0-9._\-\/]{1,30}$/.test(kode)) fail_('Kode hanya boleh huruf, angka, titik, strip, garis miring (maks 30).');
    if (codes[kode.toLowerCase()]) fail_('Kode sudah dipakai: ' + kode);
    if (names[nama.toLowerCase()]) fail_('Nama sudah dipakai: ' + nama);
    var row = lastRow + 1;   // hanya sel yang dipetakan yang ditulis, kolom lain (rumus) tidak disentuh
    S.sh.getRange(row, m.kode + 1).setValue(kode);
    S.sh.getRange(row, m.nama + 1).setValue(safe_(nama));
    if (kat) S.sh.getRange(row, m.kat + 1).setValue(safe_(kat));
    S.sh.getRange(row, m.satuan + 1).setValue(safe_(satuan));
    setItemPrice_(S, row, nums.pack, nums.isi, nums.harga);
    if (seqNum) PROP.setProperty('ITEM_SEQ', String(seqNum));
    audit_('ITEM BARU', kode, pic, nama);
    return { kode: kode };
  } finally { releaseSafeLock_(lock); }
}
function updateItem(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var nama = cleanTxt_(req.nama, 80, 'Nama'), kode = String(req.kode || '').trim();
  var kat = String(req.kat || '').replace(/\s+/g, ' ').trim().substring(0, 40), nums = itemNums_(req);
  var lock = acquireSafeLock();
  try {
    var S = sheet_('Master Item'), m = S.m, i, row = 0, c;
    for (i = 1; i < S.v.length; i++) {
      c = String(S.v[i][m.kode] || '').trim();
      if (c === kode) row = i + 1;
      else if (c && String(S.v[i][m.nama] || '').trim().toLowerCase() === nama.toLowerCase()) fail_('Nama sudah dipakai item lain.');
    }
    if (!row) fail_('Item tidak ditemukan.');
    S.sh.getRange(row, m.nama + 1).setValue(safe_(nama));
    S.sh.getRange(row, m.kat + 1).setValue(safe_(kat));
    setItemPrice_(S, row, nums.pack, nums.isi, nums.harga);
    audit_('ITEM UBAH', kode, pic, nama + ' / ' + nums.harga);
    return { kode: kode };
  } finally { releaseSafeLock_(lock); }
}
// Resep: seluruh baris resep lama diganti dengan daftar bahan baru
function saveBOM(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var c = ctx_(), k = String(req.k || '').trim(), y = Number(req.y), lines = req.lines || [];
  if (!c.codes.hasOwnProperty(k)) fail_('Item hasil tidak ada di Master Item.');
  if (!(y > 0) || y > 1e7) fail_('Hasil per batch tidak valid.');
  if (!lines.length || lines.length > 100) fail_('Bahan kosong atau terlalu banyak.');
  var nama = cleanTxt_(req.n || c.codes[k], 80, 'Nama resep'), seen = {};
  lines.forEach(function (l) {
    if (!c.codes.hasOwnProperty(l.b)) fail_('Bahan tidak dikenal: ' + l.b);
    if (l.b === k) fail_('Bahan tidak boleh sama dengan item hasil.');
    if (seen[l.b]) fail_('Bahan ganda: ' + l.b);
    seen[l.b] = 1; l.q = Number(l.q);
    if (!(l.q > 0) || l.q > 1e7) fail_('Qty bahan tidak valid: ' + l.b);
  });
  var lock = acquireSafeLock();
  try {
    var S = sheet_('BOM'), m = S.m, i, exists = false, rc, ln = nama.toLowerCase();
    if (!S.sh) fail_('Sheet "BOM" tidak ditemukan.');
    for (i = 1; i < S.v.length; i++) {
      rc = String(S.v[i][m.resep] || '').trim();
      if (!rc) continue;
      if (rc === k) exists = true;
      else if (String(S.v[i][m.namaResep] || '').trim().toLowerCase() === ln) fail_('Nama resep sudah dipakai resep lain.');
    }
    if (req.isNew && exists) fail_('Resep untuk item ini sudah ada, gunakan Edit.');
    if (!req.isNew && !exists) fail_('Resep tidak ditemukan.');
    delRows_(S, function (r) { return String(r[m.resep] || '').trim() === k; });
    append_(S, lines.map(function (l) {
      return { resep: k, namaResep: safe_(nama), yield: y, bahan: l.b, namaBahan: c.codes[l.b], qty: l.q, satuan: c.units[l.b] };
    }));
    audit_(req.isNew ? 'BOM BARU' : 'BOM UBAH', k, pic, lines.length + ' bahan');
    return { k: k };
  } finally { releaseSafeLock_(lock); }
}
function deleteBOM(k, pic, pin) {
  mAdmin_(pic, pin);
  k = String(k || '').trim();
  var lock = acquireSafeLock();
  try {
    var S = sheet_('BOM'), m = S.m;
    var n = delRows_(S, function (r) { return String(r[m.resep] || '').trim() === k; });
    if (!n) fail_('Resep tidak ditemukan.');
    audit_('BOM HAPUS', k, pic, n + ' baris');
    return { n: n };
  } finally { releaseSafeLock_(lock); }
}
function addConversion(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var c = ctx_(), k = String(req.k || '').trim(), u = cleanTxt_(req.u, 15, 'Satuan'), mult = Number(req.m);
  if (!c.codes.hasOwnProperty(k)) fail_('Barang tidak dikenal.');
  if (!(mult > 0) || mult > 1e9) fail_('Pengali harus > 0.');
  if (u.toLowerCase() === c.units[k].toLowerCase()) fail_('Satuan sama dengan satuan dasar.');
  var lock = acquireSafeLock();
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('KONVERSI');
    if (!sh) { sh = ss.insertSheet('KONVERSI'); sh.appendRow(['Kode', 'Satuan', 'Pengali']); }
    var v = sh.getDataRange().getValues(), i, p;
    for (i = 1; i < v.length; i++) { p = parseConv_(v[i]); if (p && p.k === k && p.u.toLowerCase() === u.toLowerCase()) fail_('Konversi ini sudah ada.'); }
    var w = Math.max(sh.getLastColumn(), 3), row = [];
    for (i = 0; i < w; i++) row.push('');
    if (w >= 5) { row[0] = k; row[1] = c.codes[k]; row[2] = c.units[k]; row[3] = safe_(u); row[4] = mult; }
    else { row[0] = k; row[1] = safe_(u); row[2] = mult; }
    sh.getRange(sh.getLastRow() + 1, 1, 1, w).setValues([row]);
    audit_('KONVERSI BARU', k, pic, u + ' x' + mult);
    return { k: k };
  } finally { releaseSafeLock_(lock); }
}
function deleteConversion(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var k = String(req.k || '').trim(), u = String(req.u || '').trim().toLowerCase();
  var lock = acquireSafeLock();
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('KONVERSI');
    if (!sh) fail_('Sheet "KONVERSI" tidak ditemukan.');
    var v = sh.getDataRange().getValues(), i, p, row = 0;
    for (i = 1; i < v.length; i++) { p = parseConv_(v[i]); if (p && p.k === k && p.u.toLowerCase() === u) { row = i + 1; break; } }
    if (!row) fail_('Konversi tidak ditemukan.');
    sh.deleteRow(row);
    audit_('KONVERSI HAPUS', k, pic, req.u);
    return { k: k };
  } finally { releaseSafeLock_(lock); }
}
function addSupplier(name, pic, pin) {
  mAdmin_(pic, pin);
  name = cleanTxt_(name, 60, 'Nama supplier');
  var lock = acquireSafeLock();
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('SUPPLIER');
    if (!sh) { sh = ss.insertSheet('SUPPLIER'); sh.appendRow(['Supplier']); }
    var v = sh.getDataRange().getValues(), i;
    for (i = 1; i < v.length; i++) if (String(v[i][0]).trim().toLowerCase() === name.toLowerCase()) fail_('Supplier sudah ada.');
    sh.appendRow([safe_(name)]);
    audit_('SUPPLIER BARU', name, pic, '');
    return { name: name };
  } finally { releaseSafeLock_(lock); }
}
function deleteSupplier(name, pic, pin) {
  mAdmin_(pic, pin);
  name = String(name || '').trim().toLowerCase();
  var lock = acquireSafeLock();
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SUPPLIER');
    if (!sh) fail_('Sheet "SUPPLIER" tidak ditemukan.');
    var v = sh.getDataRange().getValues(), i, row = 0;
    for (i = 1; i < v.length; i++) if (String(v[i][0]).trim().toLowerCase() === name) { row = i + 1; break; }
    if (!row) fail_('Supplier tidak ditemukan.');
    sh.deleteRow(row);
    audit_('SUPPLIER HAPUS', name, pic, '');
    return { name: name };
  } finally { releaseSafeLock_(lock); }
}


/* ============ PENJUALAN POS (sheet ITEM SALES, ditempel manual dari export POS) ============ */
// Pengurangan bahan baku dihitung langsung dari sheet: tempel ulang / tambah baris, hasil otomatis ikut berubah.
// Pemetaan nama item -> resep: sheet MAP MENU. Kategori -> kelompok pendapatan & departemen: sheet MAP KATEGORI.
var KELOMPOK = ['Makanan', 'Minuman', 'Bakery', 'Promotions', 'Event'];
var POS_ALIAS = {
  date: ['date', 'tanggal', 'tgl'],
  items: ['items', 'item', 'item name', 'nama item', 'menu', 'product'],
  variant: ['variant', 'varian'],
  sku: ['sku'],
  qty: ['quantity', 'qty', 'jumlah'],
  cat: ['category', 'kategori'],
  kp: ['kategori produk', 'kategori product', 'product category'],
  amt: ['net sales', 'net sale', 'nett sales', 'net amount', 'subtotal', 'sub total', 'total sales', 'gross sales', 'total', 'amount', 'nilai'],
  price: ['price', 'harga', 'unit price']
};
var MON_ = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, agt: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };
function p2_(n) { return ('0' + n).slice(-2); }
function parseAnyDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '').trim(), m, mo;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + '-' + p2_(m[2]) + '-' + p2_(m[3]);
  if ((m = /^(\d{1,2})[-\/ ]([A-Za-z]{3,})[-\/ ,]*(\d{4})/.exec(s))) {
    mo = MON_[m[2].substr(0, 3).toLowerCase()];
    if (mo) return m[3] + '-' + p2_(mo) + '-' + p2_(m[1]);
  }
  if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(s))) return m[3] + '-' + p2_(m[2]) + '-' + p2_(m[1]);
  return '';
}
function num_(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).replace(/[^\d,.\-]/g, '');
  if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');      // 1.234.567,89
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');                     // 1,234,567.89
  else if (/,\d{1,2}$/.test(s)) s = s.replace(',', '.');                                        // 12,5
  else s = s.replace(/,/g, '');
  return Number(s) || 0;
}
// Normalisasi nama: huruf kecil, buang tag [..] seperti [OO] / [ONLINE ORDER], buang simbol
function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function defDept_(kp, cat) {
  if (/bakery|donut|pastry|bread|roti|cake/i.test(cat)) return 'Bakery';
  if (/b[ae]ver|minum|drink/i.test(kp)) return 'Bar';
  return 'Kitchen';
}
function defGroup_(kp, cat) {
  if (/event/i.test(cat)) return 'Event';
  if (/promo/i.test(cat)) return 'Promotions';
  if (/bakery|donut|pastry|bread|roti|cake/i.test(cat)) return 'Bakery';
  if (/b[ae]ver|minum|drink/i.test(kp)) return 'Minuman';
  return 'Makanan';
}
function cfg_(key) {
  var v = rows_('PENGATURAN'), i;
  for (i = 0; i < v.length; i++) if (String(v[i][0]).trim().toLowerCase() === key) return String(v[i][1] || '').trim();
  return '';
}
function hdrLow_(row) { return row.map(function (x) { return String(x == null ? '' : x).trim().toLowerCase(); }); }
function hasAny_(h, al) { var i; for (i = 0; i < al.length; i++) if (h.indexOf(al[i]) >= 0) return true; return false; }
function findHeader_(v) {
  var i, h, n = Math.min(v.length, 10);
  for (i = 0; i < n; i++) {
    h = hdrLow_(v[i]);
    if (hasAny_(h, POS_ALIAS.items) && hasAny_(h, POS_ALIAS.qty) && hasAny_(h, POS_ALIAS.date)) return i;
  }
  return -1;
}
function posCols_(hdr) {
  var h = hdrLow_(hdr), c = {}, k, al, a, j;
  for (k in POS_ALIAS) {
    c[k] = -1; al = POS_ALIAS[k];
    if (k === 'amt' && cfg_('kolom_nilai')) al = [cfg_('kolom_nilai').toLowerCase()].concat(al);
    for (a = 0; a < al.length; a++) { j = h.indexOf(al[a]); if (j >= 0) { c[k] = j; break; } }
  }
  return c;
}
function menuMap_() {
  var v = rows_('MAP MENU'), m = { sku: {}, nv: {}, n: {} }, i, r, k, f, d, nm, vr, sk, bucket, key;
  for (i = 1; i < v.length; i++) {
    r = v[i]; k = String(r[3] || '').trim();
    if (!k) continue;
    f = Number(r[4]); if (!(f > 0)) f = 1;
    d = String(r[5] || '').trim(); if (LOCS.indexOf(d) < 0) d = '';
    nm = norm_(r[0]); vr = norm_(r[1]); sk = String(r[2] || '').trim().toLowerCase();
    if (sk) { bucket = m.sku; key = sk; }
    else if (nm && vr) { bucket = m.nv; key = nm + '|' + vr; }
    else if (nm) { bucket = m.n; key = nm; }
    else continue;
    (bucket[key] = bucket[key] || []).push({ k: k, f: f, d: d });
  }
  return m;
}
function catMap_() {
  var v = rows_('MAP KATEGORI'), m = {}, i, g, d, key;
  for (i = 1; i < v.length; i++) {
    key = norm_(v[i][0]); if (!key) continue;
    g = String(v[i][1] || '').trim(); d = String(v[i][2] || '').trim();
    m[key] = { g: KELOMPOK.indexOf(g) >= 0 ? g : '', d: LOCS.indexOf(d) >= 0 ? d : '' };
  }
  return m;
}
function recipeIdx_() {
  var idx = { byCode: {}, byName: {}, byCodeLow: {} };
  getBOMRecipes().forEach(function (r) {
    idx.byCode[r.k] = r; idx.byCodeLow[r.k.toLowerCase()] = r;
    var n = norm_(r.n); if (n && !idx.byName[n]) idx.byName[n] = r;
  });
  return idx;
}
// Urutan: SKU -> (nama+variant) -> nama -> otomatis lewat nama/kode resep -> variant saja (untuk bundling)
function resolveMenu_(row, mm, rec) {
  var nm = norm_(row.name), vr = norm_(row.variant), sk = String(row.sku || '').trim().toLowerCase(), r;
  if (sk && mm.sku[sk]) return mm.sku[sk];
  if (vr && mm.nv[nm + '|' + vr]) return mm.nv[nm + '|' + vr];
  if (mm.n[nm]) return mm.n[nm];
  r = (sk && rec.byCodeLow[sk]) || (vr && rec.byName[nm + ' ' + vr]) || rec.byName[nm] || (vr && rec.byName[vr]);
  return r ? [{ k: r.k, f: 1, d: '' }] : null;
}
// Hitung dari sheet: pendapatan per hari x kelompok, pemakaian bahan per hari x dept x item, item belum dipetakan
function posCompute_(after, upto) {
  var out = { logs: [], rev: [], unm: [], cats: [], info: { exists: false, used: 0, skipped: 0, from: '', to: '', amtCol: '' } };
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ITEM SALES');
  if (!sh) return out;
  out.info.exists = true;
  var v = sh.getDataRange().getValues(), hr = findHeader_(v);
  if (hr < 0) { out.info.error = 'Baris judul (Items, Quantity, Date) tidak ditemukan di sheet ITEM SALES. Tempel data beserta baris judulnya.'; return out; }
  var c = posCols_(v[hr]), mm = menuMap_(), cm = catMap_(), rec = recipeIdx_();
  out.info.amtCol = c.amt >= 0 ? String(v[hr][c.amt]) : (c.price >= 0 ? String(v[hr][c.price]) + ' x qty' : '');
  var rev = {}, cons = {}, unm = {}, cats = {}, i, r, d, name, q, cat, kp, variant, sku, amt, ck, ce, g, cd, key, m, ok, uk, e;
  for (i = hr + 1; i < v.length; i++) {
    r = v[i];
    d = parseAnyDate_(r[c.date]); name = String(r[c.items] == null ? '' : r[c.items]).trim(); q = num_(r[c.qty]);
    if (!d || !name || !q) { if (name || d) out.info.skipped++; continue; }
    if (d <= after || (upto && d > upto)) continue;
    cat = c.cat >= 0 ? String(r[c.cat] || '').trim() : '';
    kp = c.kp >= 0 ? String(r[c.kp] || '').trim() : '';
    variant = c.variant >= 0 ? String(r[c.variant] || '').trim() : '';
    sku = c.sku >= 0 ? String(r[c.sku] || '').trim() : '';
    amt = c.amt >= 0 ? num_(r[c.amt]) : (c.price >= 0 ? num_(r[c.price]) * q : 0);
    ck = norm_(cat); ce = cm[ck];
    g = (ce && ce.g) || defGroup_(kp, cat);
    cd = (ce && ce.d) || defDept_(kp, cat);
    key = d + '|' + g; e = rev[key] = rev[key] || { d: d, g: g, a: 0, q: 0 }; e.a += amt; e.q += q;
    e = cats[ck] = cats[ck] || { cat: cat || '(tanpa kategori)', g: g, d: cd, mapped: !!(ce && (ce.g || ce.d)), qty: 0, amt: 0 };
    e.qty += q; e.amt += amt;
    m = resolveMenu_({ name: name, variant: variant, sku: sku }, mm, rec); ok = false;
    if (m) m.forEach(function (x) {
      var R = rec.byCode[x.k], dept = x.d || cd;
      if (!R) return;
      ok = true;
      R.L.forEach(function (L) { var kk = d + '|' + dept + '|' + L.b; cons[kk] = (cons[kk] || 0) + L.q * q * x.f / (R.y || 1); });
    });
    if (!ok) {
      uk = norm_(name) + '|' + norm_(variant);
      e = unm[uk] = unm[uk] || { name: name, variant: variant, sku: sku, cat: cat, kp: kp, qty: 0, amt: 0 };
      e.qty += q; e.amt += amt;
    }
    out.info.used++;
    if (!out.info.from || d < out.info.from) out.info.from = d;
    if (!out.info.to || d > out.info.to) out.info.to = d;
  }
  Object.keys(cons).forEach(function (kk) {
    var d2 = kk.substr(0, 10), rest = kk.substr(11), p = rest.indexOf('|');
    var qv = Math.round(cons[kk] * 1e4) / 1e4;
    if (qv) out.logs.push({ d: d2, doc: 'POS-' + d2, k: rest.substr(p + 1), l: rest.substr(0, p), t: 'Penjualan POS (BOM)', q: -qv });
  });
  Object.keys(rev).forEach(function (k2) { var o = rev[k2]; out.rev.push({ d: o.d, g: o.g, a: Math.round(o.a), q: o.q }); });
  out.unm = Object.keys(unm).map(function (k2) { return unm[k2]; }).sort(function (a, b) { return Math.abs(b.qty) - Math.abs(a.qty); }).slice(0, 300);
  out.cats = Object.keys(cats).map(function (k2) { return cats[k2]; }).sort(function (a, b) { return b.amt - a.amt; }).slice(0, 200);
  return out;
}
function getPosData(force) {
  var key = 'pos_v' + dataVer_(), hit = force ? null : cacheGetObj_(key);
  if (hit) return hit;
  var out;
  try { out = posCompute_(closeDate_(), ''); }
  catch (e) { return { error: clientErr_(e, 'Gagal memuat data POS.') }; }
  cachePutObj_(key, out, CACHE_TTL);
  return out;
}

/* ============ SALES HARIAN & SALES DEPT (sumber angka Dashboard) ============ */
function dateFlexible_(v) {
  var d = parseAnyDate_(v); if (d) return d;
  var s = String(v || '').trim(), m;
  if ((m = /^(\d{4})-(\d{1,2})$/.exec(s))) return m[1] + '-' + p2_(m[2]) + '-01';
  return '';
}
function deptNorm_(s) {
  var x = String(s || '').trim(), l = x.toLowerCase();
  if (/^(makanan|kitchen|dapur|food|f&b kitchen)$/.test(l)) return 'Kitchen';
  if (/^(minuman|bar|beverage|drink)$/.test(l)) return 'Bar';
  if (/^(bakery|pastry|roti|bread)$/.test(l)) return 'Bakery';
  if (l === 'gudang') return 'Gudang';
  return x;
}
function normHead_(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
function headHas_(hn, al) {
  var i, j, t;
  for (i = 0; i < al.length; i++) {
    t = normHead_(al[i]); if (!t) continue;
    for (j = 0; j < hn.length; j++) if (hn[j].indexOf(t) >= 0) return true;
  }
  return false;
}
function colAny_(h, al) {
  var i, j, t, hn = h.map(normHead_);
  for (i = 0; i < al.length; i++) {
    t = normHead_(al[i]); if (!t) continue;
    for (j = 0; j < hn.length; j++) if (hn[j].indexOf(t) >= 0) return j;
  }
  return -1;
}
function findTripleHeader_(v, dAl, xAl, aAl) {
  var i, hn, n = Math.min(v.length, 10);
  for (i = 0; i < n; i++) {
    hn = hdrLow_(v[i]).map(normHead_);
    if (headHas_(hn, dAl) && headHas_(hn, xAl) && headHas_(hn, aAl)) return i;
  }
  return -1;
}
function spanRows_(rows) {
  var i, from = '', to = '';
  for (i = 0; i < rows.length; i++) {
    if (!from || rows[i].d < from) from = rows[i].d;
    if (!to || rows[i].d > to) to = rows[i].d;
  }
  return { from: from, to: to };
}
// File harian fleksibel: Tanggal | Shift | PIC | ... | Pendapatan / Total Payment | Expense 1..4
function findPairHeader_(v, dAl, aAl) {
  var i, hn, n = Math.min(v.length, 12);
  for (i = 0; i < n; i++) {
    hn = hdrLow_(v[i]).map(normHead_);
    if (headHas_(hn, dAl) && headHas_(hn, aAl)) return i;
  }
  return -1;
}
function getSalesDaily_() {
  var out = { rows: [], exists: false, amtCol: '', expCols: [], source: '' };
  var sh = (typeof cashierSheet_ === 'function') ? cashierSheet_() : SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SALES HARIAN'); // file Laporan Cashier terpisah; fallback otomatis ke tab SALES HARIAN
  if (!sh) return out;
  out.exists = true;
  out.source = sh.getParent().getName() + ' / ' + sh.getName();
  var v = sh.getDataRange().getValues();
  var AMT = ['pendapatan', 'totalpayment', 'cashierreportsales', 'cashierreport', 'penjualan', 'omzet', 'sales', 'jumlahpayment', 'jumlahbayar', 'nominal', 'amount', 'total'];
  var METH = ['paymentmethod', 'paymentmethode', 'metodepembayaran', 'jenispembayaran', 'jenisbayar', 'pembayaran', 'paymentmeth', 'method', 'methode', 'meth'];
  var hr = findPairHeader_(v, ['tanggal', 'tgl', 'date', 'waktu'], AMT);
  if (hr < 0) { out.error = 'Baris judul (Tanggal + Pendapatan/Total Payment) tidak ditemukan di ' + (out.source || 'SALES HARIAN') + '.'; return out; }
  var h = hdrLow_(v[hr]), r, d, a, i, j, nh;
  var c = {
    d: colAny_(h, ['tanggal', 'tgl', 'date', 'waktu']),
    shift: colAny_(h, ['shift']),
    pic: colAny_(h, ['pic', 'admin', 'kasir']),
    m: colAny_(h, METH),
    a: colAny_(h, AMT),
    t: colAny_(h, ['totalexpense', 'totalbiaya', 'totalpengeluaran'])
  };
  out.amtCol = c.a >= 0 ? String(v[hr][c.a] || '') : '';
  var amtCols = [], seenA = {};
  for (j = 0; j < AMT.length; j++) {
    var aj = colAny_(h, [AMT[j]]);
    if (aj >= 0 && !seenA[aj]) { seenA[aj] = 1; amtCols.push(aj); }
  }
  var expCols = [], noteCols = [];
  for (j = 0; j < h.length; j++) {
    nh = normHead_(h[j]);
    if (/^expense\d*$/.test(nh)) expCols.push(j);
    if (/^namaexpense\d*$/.test(nh) || nh === 'keterangan' || nh === 'note' || nh === 'remarks' || nh === 'remark' || nh === 'description' || nh === 'desc') noteCols.push(j);
  }
  out.expCols = expCols.map(function (x) { return String(v[hr][x] || ''); });
  var lastDate = '', lastShift = '';
  for (i = hr + 1; i < v.length; i++) {
    r = v[i];
    d = dateFlexible_(r[c.d]);
    if (d) lastDate = d; else d = lastDate;
    var shf = c.shift >= 0 ? String(r[c.shift] || '').trim() : '';
    if (shf) lastShift = shf; else shf = lastShift;
    if (!d) continue;
    a = 0;
    for (j = 0; j < amtCols.length; j++) { a = num_(r[amtCols[j]]); if (a) break; }
    if (!a) continue;
    var e = 0;
    if (c.t >= 0) e = num_(r[c.t]);
    if (!e) for (j = 0; j < expCols.length; j++) e += num_(r[expCols[j]]);
    var notes = [];
    for (j = 0; j < noteCols.length; j++) {
      var nv = String(r[noteCols[j]] || '').trim();
      if (nv) notes.push(nv);
    }
    out.rows.push({
      d: d, shift: shf,
      pic: c.pic >= 0 ? String(r[c.pic] || '').trim() : '',
      m: c.m >= 0 ? String(r[c.m] || '').trim() : 'Cashier',
      a: Math.round(a), e: Math.round(e), t: Math.round(e),
      note: notes.join(' · ')
    });
  }
  var sp = spanRows_(out.rows); out.from = sp.from; out.to = sp.to;
  return out;
}
// Rekapan bulanan/harian: Tanggal | Departemen | Penjualan
function getSalesDept_() {
  var out = { rows: [], exists: false }, sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SALES DEPT');
  if (!sh) return out;
  out.exists = true;
  var v = sh.getDataRange().getValues();
  var DPT = ['departemen', 'department', 'dept', 'kategori', 'category', 'kelompok', 'bagian', 'unit'];
  var AMT = ['penjualan', 'omzet', 'sales', 'jumlah', 'nominal', 'amount', 'nilai', 'total'];
  var hr = findTripleHeader_(v,
    ['tanggal', 'tgl', 'date', 'periode', 'bulan', 'waktu'],
    DPT,
    AMT);
  if (hr < 0) { out.error = 'Baris judul (Tanggal, Departemen/Bagian, Penjualan/Omzet) tidak ditemukan di SALES DEPT.'; return out; }
  var h = hdrLow_(v[hr]), r, d, dept, a, i;
  var c = {
    d: colAny_(h, ['tanggal', 'tgl', 'date', 'periode', 'bulan', 'waktu']),
    dept: colAny_(h, DPT),
    a: colAny_(h, AMT)
  };
  for (i = hr + 1; i < v.length; i++) {
    r = v[i]; d = dateFlexible_(r[c.d]); dept = deptNorm_(r[c.dept]); a = num_(r[c.a]);
    if (!d || !dept || !a) continue;
    out.rows.push({ d: d, dept: dept, a: Math.round(a) });
  }
  var sp = spanRows_(out.rows); out.from = sp.from; out.to = sp.to;
  return out;
}
// Fungsi bantu cek apa yang terbaca dari sheet. Jalankan di editor Apps Script.
function tesSalesHarian() {
  var r = getSalesDaily_();
  return { exists: r.exists, error: r.error || '', from: r.from, to: r.to, n: r.rows.length, amtCol: r.amtCol || '', expCols: r.expCols || [], first: r.rows.slice(0, 3) };
}
function tesSalesDept() {
  var r = getSalesDept_();
  return { exists: r.exists, error: r.error || '', from: r.from, to: r.to, n: r.rows.length, first: r.rows.slice(0, 3) };
}

function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(headers); }
  return sh;
}
// Pemetaan satu item POS -> resep (boleh beberapa baris untuk item bundling)
function saveMenuMap(req, pic, pin) {
  mAdmin_(pic, pin);
  req = req || {};
  var name = cleanTxt_(req.name, 120, 'Nama item'), variant = String(req.variant || '').trim().substring(0, 120);
  var k = String(req.k || '').trim(), f = Number(req.f), d = String(req.dept || '').trim();
  if (!(f > 0) || f > 1000) fail_('Faktor tidak valid.');
  if (d && LOCS.indexOf(d) < 0) fail_('Departemen tidak valid.');
  var lock = acquireSafeLock();
  try {
    if (!recipeIdx_().byCode[k]) fail_('Resep tidak ditemukan: ' + k);
    var sh = ensureSheet_('MAP MENU', ['Nama POS', 'Variant', 'SKU', 'Kode Resep', 'Faktor', 'Dept']);
    var v = sh.getDataRange().getValues(), i, nm = norm_(name), vr = norm_(variant);
    for (i = 1; i < v.length; i++) {
      if (norm_(v[i][0]) === nm && norm_(v[i][1]) === vr && String(v[i][3] || '').trim() === k) fail_('Pemetaan ini sudah ada.');
    }
    sh.appendRow([safe_(name), safe_(variant), '', k, f, d]);
    audit_('MAP MENU', k, pic, name + (variant ? ' / ' + variant : ''));
    return { ok: 1 };
  } finally { releaseSafeLock_(lock); }
}
// Menambahkan semua item POS yang belum dipetakan ke sheet MAP MENU (kolom Kode Resep dikosongkan untuk diisi admin)
function fillMenuMap(pic, pin) {
  mAdmin_(pic, pin);
  var lock = acquireSafeLock();
  try {
    var p = posCompute_(closeDate_(), '');
    var sh = ensureSheet_('MAP MENU', ['Nama POS', 'Variant', 'SKU', 'Kode Resep', 'Faktor', 'Dept']);
    var v = sh.getDataRange().getValues(), have = {}, i, rows = [];
    for (i = 1; i < v.length; i++) have[norm_(v[i][0]) + '|' + norm_(v[i][1])] = 1;
    p.unm.forEach(function (x) {
      var key = norm_(x.name) + '|' + norm_(x.variant);
      if (!have[key]) { have[key] = 1; rows.push([safe_(x.name), safe_(x.variant), '', '', 1, '']); }
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
    audit_('MAP MENU ISI', '', pic, rows.length + ' baris');
    return { n: rows.length };
  } finally { releaseSafeLock_(lock); }
}
function fillCategoryMap(pic, pin) {
  mAdmin_(pic, pin);
  var lock = acquireSafeLock();
  try {
    var p = posCompute_(closeDate_(), '');
    var sh = ensureSheet_('MAP KATEGORI', ['Category', 'Kelompok', 'Dept']);
    var v = sh.getDataRange().getValues(), have = {}, i, rows = [];
    for (i = 1; i < v.length; i++) have[norm_(v[i][0])] = 1;
    p.cats.forEach(function (x) {
      var key = norm_(x.cat);
      if (x.cat && x.cat.charAt(0) !== '(' && !have[key]) { have[key] = 1; rows.push([safe_(x.cat), x.g, x.d]); }
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 3).setValues(rows);
    audit_('MAP KATEGORI ISI', '', pic, rows.length + ' baris');
    return { n: rows.length };
  } finally { releaseSafeLock_(lock); }
}
/* ============ LAPORAN PENJUALAN (baca ITEM SALES apa adanya) ============ */
function acc_(map, key, o) {
  var e = map[key] || (map[key] = { n: key, qty: 0, gross: 0, disc: 0, ref: 0, net: 0, rs: {} });
  e.qty += o.q; e.gross += o.g; e.disc += o.d; e.ref += o.r; e.net += o.n;
  if (o.rc) e.rs[o.rc] = 1;
  return e;
}
function getSalesReport(from, to) {
  try {
    from = String(from || ''); to = String(to || '');
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ITEM SALES');
    if (!sh) return { error: 'Sheet ITEM SALES tidak ditemukan.' };
    var v = sh.getDataRange().getValues(), hr = findHeader_(v);
    if (hr < 0) return { error: 'Baris judul (Items, Quantity, Date) tidak ditemukan di ITEM SALES.' };
    var h = hdrLow_(v[hr]);
    var col = function (al) { for (var a = 0; a < al.length; a++) { var j = h.indexOf(al[a]); if (j >= 0) return j; } return -1; };
    var c = {
      date: col(POS_ALIAS.date), items: col(POS_ALIAS.items), qty: col(POS_ALIAS.qty), cat: col(POS_ALIAS.cat),
      kp: col(POS_ALIAS.kp), rc: col(['receipt number', 'receipt', 'no struk']), gross: col(['gross sales']),
      disc: col(['discounts', 'discount']), ref: col(['refunds', 'refund']), net: col(['net sales']), shift: col(['shift'])
    };
    var cm = catMap_(), T = { n: 'T', qty: 0, gross: 0, disc: 0, ref: 0, net: 0, rs: {} }, day = {}, grp = {}, cat = {}, shf = {}, itm = {};
    var i, r, d, o, ck, ce, g, name, rows = 0, skipped = 0, tmin = '', tmax = '';
    var val = function (x) { return x >= 0 ? num_(r[x]) : 0; };
    for (i = hr + 1; i < v.length; i++) {
      r = v[i]; name = String(r[c.items] == null ? '' : r[c.items]).trim(); d = parseAnyDate_(r[c.date]);
      if (!name && !d) continue;
      if (!d || !name) { skipped++; continue; }
      if ((from && d < from) || (to && d > to)) continue;
      o = { q: val(c.qty), g: val(c.gross), d: val(c.disc), r: val(c.ref), n: val(c.net), rc: c.rc >= 0 ? String(r[c.rc] || '').trim() : '' };
      var catName = c.cat >= 0 ? String(r[c.cat] || '').trim() : '', kp = c.kp >= 0 ? String(r[c.kp] || '').trim() : '';
      ck = norm_(catName); ce = cm[ck]; g = (ce && ce.g) || defGroup_(kp, catName);
      T.qty += o.q; T.gross += o.g; T.disc += o.d; T.ref += o.r; T.net += o.n; if (o.rc) T.rs[o.rc] = 1;
      acc_(day, d, o); acc_(grp, g, o); acc_(cat, catName || '(tanpa kategori)', o);
      acc_(shf, c.shift >= 0 ? String(r[c.shift] || '-') : '-', o);
      acc_(itm, name, o);
      rows++;
      if (!tmin || d < tmin) tmin = d; if (!tmax || d > tmax) tmax = d;
    }
    var fin = function (map, sortKey, lim) {
      var a = Object.keys(map).map(function (k) {
        var e = map[k]; e.rc = Object.keys(e.rs).length; delete e.rs;
        e.qty = Math.round(e.qty * 100) / 100; e.gross = Math.round(e.gross); e.disc = Math.round(e.disc); e.ref = Math.round(e.ref); e.net = Math.round(e.net);
        return e;
      });
      a.sort(sortKey === 'n' ? function (x, y) { return x.n < y.n ? -1 : 1; } : function (x, y) { return y.net - x.net; });
      return lim ? a.slice(0, lim) : a;
    };
    var tot = fin({ T: T }, 'n')[0];
    return { tot: tot, diff: Math.round(tot.gross - tot.disc - tot.ref - tot.net), rows: rows, skipped: skipped, from: tmin, to: tmax,
      day: fin(day, 'n'), grp: fin(grp), cat: fin(cat), shf: fin(shf, 'n'), itm: fin(itm, 'x', 40),
      noNet: c.net < 0 };
  } catch (e) { return { error: clientErr_(e, 'Gagal memuat laporan penjualan.') }; }
}
// Catatan hitungan harian (tanpa mengubah stok). Hanya admin.
// Catatan hitungan harian (hanya mencatat di OPNAME HARIAN, tanpa mengubah stok/mutasi).
function saveDailyCount(req) {
  req = req || {};
  checkPin_(req.pin);
  var rows = req.rows || [], c = ctx_();
  if (!rows.length || rows.length > 500) fail_('Data kosong atau terlalu banyak.');
  if (LOCS.indexOf(req.loc) < 0) fail_('Departemen tidak valid.');
  chkCommon_({ d: req.d, shift: req.shift, pic: req.pic }, c);
  var lock = acquireSafeLock();
  try {
    var sh = ensureSheet_('OPNAME HARIAN', ['Tanggal', 'Shift', 'Dept', 'Kode', 'Nama', 'Sistem', 'Fisik', 'Selisih', 'PIC', 'Waktu Input']);
    var out = rows.map(function (r) {
      if (!c.codes.hasOwnProperty(r.k)) fail_('Kode tidak dikenal: ' + r.k);
      var s = Number(r.s) || 0, f = Number(r.f);
      if (!isFinite(f)) fail_('Fisik tidak valid: ' + r.k);
      return [req.d, req.shift, req.loc, r.k, c.codes[r.k], s, f, Math.round((f - s) * 1e4) / 1e4, safe_(req.pic), new Date()];
    });
    sh.getRange(sh.getLastRow() + 1, 1, out.length, 10).setValues(out);
    audit_('OPNAME HARIAN', req.loc, req.pic, out.length + ' item');
    return { n: out.length };
  } finally { releaseSafeLock_(lock); }
}

// Jalankan HANYA di SALINAN file untuk bulan baru
function siapkanFileBulanBaru() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Siapkan file bulan baru', 'Ini akan MENGOSONGKAN semua transaksi di file ini. Pastikan ini SALINAN, bukan file lama. Lanjut?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sv = ss.getSheetByName('SALDO');
  if (!sv || sv.getLastRow() < 2) throw new Error('Sheet SALDO kosong. Lakukan Closing di file lama dulu, lalu salin ulang file.');
  var v = sv.getDataRange().getValues(), last = '', i, d;
  for (i = 1; i < v.length; i++) { d = parseDate(v[i][0]); if (d > last) last = d; }
  var keep = [];
  for (i = 1; i < v.length; i++) if (parseDate(v[i][0]) === last) { v[i][0] = last; keep.push(v[i]); }
  sv.getRange(2, 1, Math.max(sv.getMaxRows() - 1, 1), 4).clearContent();
  sv.getRange('A:A').setNumberFormat('@');
  sv.getRange(2, 1, keep.length, 4).setValues(keep);
  ['MUTASI BARANG', 'LOG BOM', 'MANUFACTURE', 'REKAP SALES', 'AUDIT', 'OPNAME HARIAN', 'ITEM SALES', SO_SHEET, 'RIWAYAT HARGA'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent();
  });
  PROP.setProperty('CLOSE_DATE', last);
  ui.alert('Selesai', 'Tanggal closing: ' + last + '. Langkah berikutnya: isi PIN lalu jalankan aturPin(), kemudian Deploy > New deployment.', ui.ButtonSet.OK);
}
/* ============ PENJUALAN PER ITEM (riwayat harian) ============ */
function getItemSales(from, to) {
  try {
    from = String(from || ''); to = String(to || '');
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ITEM SALES');
    if (!sh) return { error: 'Sheet ITEM SALES tidak ditemukan.' };
    var v = sh.getDataRange().getValues(), hr = findHeader_(v);
    if (hr < 0) return { error: 'Baris judul (Items, Quantity, Date) tidak ditemukan di ITEM SALES.' };
    var h = hdrLow_(v[hr]);
    var col = function (al) { for (var a = 0; a < al.length; a++) { var j = h.indexOf(al[a]); if (j >= 0) return j; } return -1; };
    var c = { date: col(POS_ALIAS.date), items: col(POS_ALIAS.items), qty: col(POS_ALIAS.qty), net: col(['net sales']) };
    var map = {}, i, r, d, name, key, e, x, rows = 0;
    for (i = hr + 1; i < v.length; i++) {
      r = v[i];
      name = String(r[c.items] == null ? '' : r[c.items]).trim();
      d = parseAnyDate_(r[c.date]);
      if (!name || !d) continue;
      if ((from && d < from) || (to && d > to)) continue;
      key = norm_(name);                       // tag [OO] dll. diabaikan, jadi item online digabung
      if (!key) continue;
      e = map[key] || (map[key] = { n: name.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim() || name, q: 0, a: 0, d: {} });
      var q = num_(r[c.qty]), n = c.net >= 0 ? num_(r[c.net]) : 0;
      e.q += q; e.a += n;
      x = e.d[d] || (e.d[d] = [0, 0]); x[0] += q; x[1] += n;
      rows++;
    }
    var list = Object.keys(map).map(function (k) {
      var o = map[k], dd = {};
      Object.keys(o.d).forEach(function (t) { dd[t] = [Math.round(o.d[t][0] * 100) / 100, Math.round(o.d[t][1])]; });
      return { n: o.n, q: Math.round(o.q * 100) / 100, a: Math.round(o.a), d: dd };
    }).sort(function (a, b) { return b.q - a.q; });
    return { items: list, rows: rows, noNet: c.net < 0 };
  } catch (err) { return { error: clientErr_(err, 'Gagal memuat penjualan per item.') }; }
}
function isNum_(v) {
  if (typeof v === 'number') return isFinite(v);
  var s = String(v == null ? '' : v).trim();
  return s !== '' && /\d/.test(s) && /^-?[\d.,]+$/.test(s);
}
// Menandai sel SO per departemen: kolom Doc diisi mis. "Bar:SO-261130-001 | Gudang:SO-261130-002"
function markOpname_(loc, tgl, doc) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SO_SHEET);
  if (!sh) return 0;
  var v = sh.getDataRange().getValues(), cc = soCols_(v), ci = cc.deptCols[loc];
  if (ci === undefined || v.length < 2) return 0;
  var dc = -1, j;
  for (j = 0; j < v[0].length; j++) if (String(v[0][j]).trim().toLowerCase() === 'doc') { dc = j; break; }
  if (dc < 0) { dc = v[0].length; sh.getRange(1, dc + 1).setValue('Doc'); }
  var col = [], n = 0, i, r, cur, rowDate, ok;
  for (i = 1; i < v.length; i++) {
    r = v[i]; cur = r[dc] === undefined ? '' : String(r[dc]);
    ok = String(r[cc.kode] || '').trim() && isNum_(r[ci]) && cur.indexOf(loc + ':') < 0;
    if (ok && tgl && cc.tanggal >= 0) {
      rowDate = parseAnyDate_(r[cc.tanggal]);
      ok = rowDate === tgl;
    }
    if (ok) { cur = (cur ? cur + ' | ' : '') + loc + ':' + doc; n++; }
    col.push([cur]);
  }
  sh.getRange(2, dc + 1, col.length, 1).setValues(col);
  return n;
}