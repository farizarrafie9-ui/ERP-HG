# Panduan fitur baru (v4.3–v4.5)

Perubahan v4.3:

1. **Riwayat PO punya filter "Belum diterima"** — PIC langsung melihat item yang belum datang/terbeli.
2. **Laporan cashier dibaca dari file spreadsheet terpisah** (bukan dari tab di file ERP lagi).
3. **Reminder WA otomatis jam 21:00** — dikirim ke grup hanya jika hari itu belum ada PO yang diinput.

---

## 1. File yang berubah

| File | Perubahan |
|---|---|
| `Index.html` | versi v4.3 (kecil) |
| `JS1.html` | state filter riwayat PO |
| `Js3.html` | filter riwayat PO + teks reminder di halaman PO |
| `jspos.html` | tampilkan sumber file laporan cashier |
| `JSDASH.html` | teks widget penjualan |
| `Kode.gs` | **server** yang dipakai (sudah diperbarui; file `Kode.gs.txt` lama isinya Index v4.1, bukan server) |
| `Fitur.gs` | **FILE BARU**: laporan cashier + reminder WA |

**Tambahan v4.4/v4.5** (tidak mengubah server): `Index.html`, `JS1.html`, `Js2.html`, `Js3.html` — kartu mobile Riwayat PO dan **Manufacture multi-simpan**: isi satu manufacture → **Tambah ke Daftar** → ulangi untuk item lain → **Simpan Semua** (tiap item menjadi dokumen MFG terpisah agar stok & HPP akurat). Tidak ada tab/mode baru; tetap satu halaman Manufacture.

---

## 2. Cara pasang (Apps Script)

1. Buka project Apps Script yang dipakai web app ERP.
2. Tempel ulang isi file `Index.html`, `JS1.html`, `Js2.html`, `Js3.html`, `js4.html`, `JSDASH.html`, `jspos.html`, `JSUI.html` dari folder ini (nama file di Apps Script harus sama).
3. Tempel ulang `Kode.gs` (yang sudah diubah 1 baris di `getSalesDaily_`).4. Buat file script baru bernama **`Fitur`**, lalu tempel seluruh isi `Fitur.gs`.
5. Simpan, lalu **Deploy > Manage deployments > Edit > New version > Deploy**.

---

## 3. Aktifkan laporan cashier terpisah

Di editor Apps Script, jalankan sekali:

```js
aturLaporanCashier()
```

Default sudah memakai link file laporan cashier yang diberikan. Kalau nama tab-nya bukan `Laporan Cashier`:

```js
aturLaporanCashier('https://docs.google.com/spreadsheets/d/ID_FILE/edit', 'Nama Tab')
```

Syarat: akun pemilik web app harus punya akses ke file tersebut (minimal **Viewer**).

Cek hasil baca:

```js
tesLaporanCashier()
```

Kalau berhasil, `Logger` menampilkan nama file, tab, jumlah baris, dan tanggal data.

> Kalau file belum bisa dibuka, sistem otomatis kembali membaca tab `SALES HARIAN` di file ERP (cara lama), jadi aplikasi tidak rusak.

---

## 4. Aktifkan reminder WA jam 21:00

Pastikan Fonnte sudah diset (`aturFonnte` + `pilihGrupFonnte`). Lalu jalankan:

```js
pasangReminderPo()
```

Cek status:

```js
statusReminderPo()
```

Tes kirim sekarang (paksa, tanpa menunggu jam 21:00):

```js
tesReminderPo(true)
```

Matikan:

```js
matikanReminderPo()
```

Logika reminder:

- Jam 21:00 (zona waktu project) cek sheet `PURCHASE ORDER` + log `AUDIT`.
- Kalau **ada** PO bertanggal hari ini (atau ada aktivitas `PO BARU` hari ini) → **tidak kirim WA**.
- Kalau **tidak ada** → kirim ke grup pesan singkat: **"BUWAH BUWAH BUWAH"** + emoji + ajakan belanja (tanpa daftar item).
- Disimpan penanda `REMINDER_SENT` supaya tidak dobel kirim di hari yang sama.

---

## 5. Cara pakai filter PO

Buka **Purchasing > Riwayat PO**. Default filter **Semua**, urutan **paling baru di atas**.

- Chip: `Semua (n)` / `Belum diterima (n)` / `Sudah diterima (n)`.
- Kolom cari: No PO / supplier / nama barang.
- Centang item yang sudah datang → **Validasi Terpilih**.
- Pakai chip **Belum diterima** kalau hanya ingin melihat item yang belum datang/terbeli.
