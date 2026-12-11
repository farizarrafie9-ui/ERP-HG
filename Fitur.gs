/* Fitur.gs - Laporan Cashier (file terpisah) + Reminder WA harian (v1)
   FILE BARU: tambahkan di project Apps Script (+ > Script), nama bebas (mis. Fitur).
   Tidak mengubah Kode.gs, kecuali 1 baris di getSalesDaily_() yang memanggil cashierSheet_().

   SETUP (jalankan sekali dari editor Apps Script):
   1) aturLaporanCashier()                      -> memakai link file laporan cashier yang sudah diset di bawah
      atau  aturLaporanCashier('https://docs.google.com/spreadsheets/d/ID/edit', 'Nama Tab')
   2) pasangReminderPo()                        -> reminder WA otomatis tiap hari jam 21:00
   3) tesReminderPo(true)                       -> coba kirim WA sekarang (abaikan cek PO)
*/

/* ================= LAPORAN CASHIER (FILE TERPISAH) ================= */
// Link file "laporan cashier" (boleh diganti lewat aturLaporanCashier).
var CASHIER_ID_DEFAULT = '1AUfVT_NorItgTflvyksPcUMN6_A8WB4Y6zk3qAKobFc';
var CASHIER_SHEET_DEFAULT = 'Laporan Cashier';

// Simpan ID / link file laporan cashier. sheetName opsional (kalau tab-nya tidak bernama "Laporan Cashier").
function aturLaporanCashier(id, sheetName) {
  id = String(id || CASHIER_ID_DEFAULT || '').trim();
  var m = /\/d\/([\w-]{20,})/.exec(id);
  if (m) id = m[1];
  if (id) PROP.setProperty('CASHIER_ID', id);
  if (sheetName != null && String(sheetName).trim() !== '') PROP.setProperty('CASHIER_SHEET', String(sheetName).trim());
  if (typeof bumpData_ === 'function') bumpData_();
  var sh = cashierSheet_();
  if (!sh) throw new Error('File laporan cashier tidak bisa dibuka. Pastikan akun pemilik web app punya akses (minimal Viewer) ke file tersebut.');
  Logger.log('Laporan cashier: ' + sh.getParent().getName() + ' / ' + sh.getName());
  return { ok: 1, file: sh.getParent().getName(), sheet: sh.getName() };
}

// Ambil tab laporan cashier dari file terpisah. Kalau gagal / belum diset, pakai tab SALES HARIAN di file ERP (cara lama).
function cashierSheet_() {
  var id = String(PROP.getProperty('CASHIER_ID') || CASHIER_ID_DEFAULT || '').trim();
  if (!id) return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SALES HARIAN');
  try {
    var ss = SpreadsheetApp.openById(id);
    var name = String(PROP.getProperty('CASHIER_SHEET') || CASHIER_SHEET_DEFAULT || '').trim();
    var sh = name ? ss.getSheetByName(name) : null;
    if (!sh) {
      // cari tab yang namanya mirip
      var all = ss.getSheets(), i, re = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(/\s+/).join('.*'), 'i');
      for (i = 0; i < all.length && !sh; i++) if (re.test(all[i].getName())) sh = all[i];
    }
    if (!sh) {
      // cari tab yang baris judulnya berisi Tanggal + Pendapatan/Total Payment
      var all2 = ss.getSheets(), j;
      for (j = 0; j < all2.length && !sh; j++) if (looksCashier_(all2[j])) sh = all2[j];
    }
    if (!sh) sh = ss.getSheets()[0];
    return sh || null;
  } catch (e) {
    Logger.log('Gagal buka file laporan cashier: ' + e);
    return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('SALES HARIAN');
  }
}

function looksCashier_(sh) {
  try {
    if (!sh || sh.getLastRow() < 2) return false;
    var v = sh.getRange(1, 1, Math.min(12, sh.getLastRow()), Math.min(20, sh.getLastColumn())).getValues();
    return findPairHeader_(v,
      ['tanggal', 'tgl', 'date', 'waktu'],
      ['pendapatan', 'totalpayment', 'cashierreportsales', 'cashierreport', 'penjualan', 'omzet', 'sales']) >= 0;
  } catch (e) { return false; }
}

// Cek hasil pembacaan. Jalankan di editor; lihat Logger / Execution log.
function tesLaporanCashier() {
  var sh = cashierSheet_();
  if (!sh) return { ok: false, err: 'Tab laporan cashier tidak ditemukan.' };
  var r = getSalesDaily_();
  Logger.log(JSON.stringify({ file: sh.getParent().getName(), sheet: sh.getName(), exists: r.exists, error: r.error || '', from: r.from, to: r.to, rows: (r.rows || []).length, amtCol: r.amtCol || '', first: (r.rows || []).slice(0, 3) }, null, 1));
  return { ok: !r.error, file: sh.getParent().getName(), sheet: sh.getName(), rows: (r.rows || []).length, from: r.from, to: r.to, err: r.error || '' };
}

/* ================= REMINDER WA HARIAN (JAM 21:00) ================= */
var REMINDER_JAM = 21; // jam 21:00 waktu script (TZ)

// Ada PO yang diinput hari ini? Dicek dari sheet PURCHASE ORDER + log AUDIT (PO BARU).
function poMasukHariIni_(today) {
  var ada = false, n = 0, docs = {}, i;
  try {
    var S = sheet_('PURCHASE ORDER'), m = S.m;
    for (i = 1; i < S.v.length; i++) {
      var r = S.v[i];
      if (!r[m.doc]) continue;
      if (parseDate(r[m.tgl]) === today) { ada = true; n++; docs[String(r[m.doc])] = 1; }
    }
  } catch (e) { Logger.log('Cek PO hari ini gagal: ' + e); }
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('AUDIT');
    if (sh && sh.getLastRow() > 1) {
      var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues(), j;
      for (j = 0; j < v.length; j++) {
        if (parseDate(v[j][0]) === today && String(v[j][2] || '') === 'PO BARU') {
          ada = true;
          if (String(v[j][3] || '')) docs[String(v[j][3])] = 1;
        }
      }
    }
  } catch (e2) { Logger.log('Cek AUDIT gagal: ' + e2); }
  return { ada: ada, n: n, docs: Object.keys(docs) };
}

function pesanReminderPo_() {
  return [
    '*BUWAH BUWAH BUWAH* 🛒🛍️',
    '',
    'Waktunya belanja! 🛒',
    'Belum ada Purchase Order hari ini.',
    'Yuk cek kebutuhan lalu buat PO sekarang 📝'
  ].join('\n');
}

// Kirim teks apa pun ke grup WA (Fonnte).
function fonnteSend_(text) {
  var token = PROP.getProperty('FONNTE_TOKEN') || '', target = PROP.getProperty('FONNTE_GROUP') || '';
  if (!token || !target) return { ok: false, err: 'Token / grup Fonnte belum diset (jalankan aturFonnte & pilihGrupFonnte).' };
  try {
    var r = UrlFetchApp.fetch('https://api.fonnte.com/send', {
      method: 'post',
      headers: { Authorization: token },
      payload: { target: target, message: String(text || ''), countryCode: '62', delay: '0' },
      muteHttpExceptions: true
    });
    var j;
    try { j = JSON.parse(r.getContentText() || '{}'); } catch (e2) { return { ok: false, err: 'Respons Fonnte tidak terbaca.' }; }
    if (j.status === false || j.Status === false) return { ok: false, err: String(j.reason || j.detail || 'Gagal kirim WA.') };
    return { ok: true };
  } catch (e3) { return { ok: false, err: clientErr_(e3, 'Gagal kirim WA.') }; }
}

// Dipanggil otomatis oleh trigger tiap jam 21:00.
function reminderPoHarian() {
  var today = ymd_(Date.now());
  if (String(PROP.getProperty('REMINDER_SENT') || '') === today) {
    Logger.log('Reminder PO dilewati: sudah dikirim hari ini (' + today + ').');
    return { ok: 1, sent: false, alasan: 'Sudah dikirim hari ini.' };
  }
  var po = poMasukHariIni_(today);
  if (po.ada) {
    Logger.log('Reminder PO dilewati: sudah ada PO hari ini (' + po.docs.join(', ') + ').');
    return { ok: 1, sent: false, alasan: 'Sudah ada PO hari ini.', docs: po.docs };
  }
  var wa = fonnteSend_(pesanReminderPo_());
  if (wa.ok) {
    PROP.setProperty('REMINDER_SENT', today);
    audit_('REMINDER PO', '', 'Sistem', 'terkirim');
  } else {
    audit_('REMINDER PO', '', 'Sistem', 'gagal · ' + (wa.err || ''));
  }
  Logger.log('Reminder PO: ' + JSON.stringify(wa));
  return { ok: wa.ok ? 1 : 0, sent: !!wa.ok, err: wa.err || '', today: today };
}

// Pasang trigger harian jam 21:00 (menghapus trigger lama dulu supaya tidak dobel).
function pasangReminderPo() {
  matikanReminderPo();
  ScriptApp.newTrigger('reminderPoHarian').timeBased().atHour(REMINDER_JAM).nearMinute(0).everyDays(1).inTimezone(TZ).create();
  var st = statusReminderPo();
  Logger.log('Reminder PO harian aktif: ' + JSON.stringify(st));
  return st;
}

function matikanReminderPo() {
  var all = ScriptApp.getProjectTriggers(), n = 0, i;
  for (i = 0; i < all.length; i++) {
    if (all[i].getHandlerFunction() === 'reminderPoHarian') { ScriptApp.deleteTrigger(all[i]); n++; }
  }
  return { ok: 1, removed: n };
}

function statusReminderPo() {
  var all = ScriptApp.getProjectTriggers(), out = [], i;
  for (i = 0; i < all.length; i++) {
    if (all[i].getHandlerFunction() === 'reminderPoHarian') out.push(String(all[i].getEventType()));
  }
  return { ok: 1, jam: REMINDER_JAM + ':00', tz: TZ, triggers: out.length, detail: out, terakhir: PROP.getProperty('REMINDER_SENT') || '' };
}

// Tes: tesReminderPo() = ikut aturan (hanya kirim kalau belum ada PO hari ini).
// tesReminderPo(true) = paksa kirim sekarang, untuk memastikan token/grup benar.
function tesReminderPo(paksa) {
  if (paksa === true) {
    var wa = fonnteSend_(pesanReminderPo_());
    Logger.log('Tes reminder (paksa): ' + JSON.stringify(wa));
    return { ok: wa.ok ? 1 : 0, sent: !!wa.ok, err: wa.err || '' };
  }
  return reminderPoHarian();
}
