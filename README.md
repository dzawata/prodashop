# Prodashop - Katalog Online (GitHub Pages + Google Sheets)

Katalog produk statis gratis. Data produk dikelola di Google Sheets, pesanan masuk ke Google Sheets, dan checkout otomatis membuka WhatsApp admin.

## Fitur
- Katalog produk (nama, harga, foto, kategori, stok, deskripsi)
- Keranjang (localStorage, tanpa login)
- Checkout: nama, no HP, alamat, pin lokasi peta (Leaflet + OpenStreetMap), metode bayar COD/Transfer Manual
- Pesanan tersimpan ke Google Sheets + auto-buka WhatsApp admin dengan ringkasan
- Status pesanan dikelola admin di sheet (`baru` / `diproses` / `selesai`)

## Struktur File
- `index.html` - halaman utama
- `styles.css` - styling
- `app.js` - logic katalog, keranjang, checkout, submit
- `config.js` - konfigurasi toko/admin/endpoint
- `apps-script/Code.gs` - backend Google Apps Script (Web App)
- `doc/prd.md` - PRD

## 1) Setup Google Sheets

Buat 1 spreadsheet dengan 3 sheet (nama persis):

### Sheet `Produk` (header baris 1)
`id | nama | harga | foto_url | kategori | stok | deskripsi | aktif`

Contoh:
| id | nama | harga | foto_url | kategori | stok | deskripsi | aktif |
|---|---|---:|---|---|---:|---|---|
| P001 | Kopi Susu | 18000 | https://...jpg | Minuman | 20 | Kopi susu gula aren | TRUE |
| P002 | Roti Coklat | 12000 | https://...jpg | Makanan | 15 | Roti isi coklat | TRUE |

### Sheet `Keranjang` (header baris 1)
`id_pesanan | produk_id | nama_produk | harga | qty | subtotal`

### Sheet `Checkout` (header baris 1)
`id_pesanan | timestamp | nama | no_hp | alamat | lat | lng | metode_bayar | total | status | catatan`

## 2) Publish Data Produk (untuk dibaca frontend)

1. Di Google Sheets: **File > Share > Publish to web**
2. Pilih sheet **`Produk`** dan format **CSV**
3. Klik **Publish**, lalu salin URL CSV
4. Masukkan ke `config.js` pada `productsCsvUrl`

Alternatif URL (ganti `<SPREADSHEET_ID>`):
`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/gviz/tq?tqx=out:csv&sheet=Produk`

> Pastikan sheet bisa diakses publik untuk dibaca (publish to web).

## 3) Setup Google Apps Script (endpoint pesanan)

1. Di spreadsheet yang sama: **Extensions > Apps Script**
2. Buat file script dan paste isi `apps-script/Code.gs`
3. Klik **Deploy > New deployment**
4. Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (atau Anyone with Google account sesuai kebutuhan)
5. Authorize saat diminta
6. Salin URL Web App (`.../exec`) ke `config.js` pada `orderEndpoint`

Catatan:
- Jika Anda mengubah kode Apps Script, lakukan **Deploy > New deployment** (atau manage deployment + new version) agar perubahan aktif.
- Script melakukan validasi ulang harga/stok terhadap sheet `Produk` saat pesanan masuk.

## 4) Konfigurasi Frontend (`config.js`)

Isi minimal:
- `storeName` : nama toko
- `adminWhatsApp` : nomor admin format `62xxxxxxxxxx`
- `productsCsvUrl` : URL CSV publish sheet `Produk`
- `orderEndpoint` : URL Web App Apps Script

## 5) Jalankan Lokal

Karena `fetch` digunakan untuk membaca CSV, buka lewat web server (bukan double-click file).

Contoh (PowerShell, jika ada Python):
```powershell
py -m http.server 8080
```
Lalu buka `http://localhost:8080`.

Atau gunakan ekstensi Live Server.

## 6) Deploy ke GitHub Pages

1. Push repo ke GitHub
2. Repo **Settings > Pages**
3. Source: `Deploy from a branch`, pilih branch (`main`) dan folder `/ (root)`
4. Simpan, tunggu URL GitHub Pages aktif

## 7) Alur Kerja Admin
- Ubah produk/harga/stok di sheet `Produk`
- Cek pesanan masuk di `Checkout` dan detail item di `Keranjang`
- Update kolom `status` di `Checkout`: `baru` -> `diproses` -> `selesai`

## Catatan & Keterbatasan
- Endpoint publik: ada risiko spam (sudah ada validasi dasar + honeypot + rate-limit sederhana di script).
- Google Sheets bukan database untuk trafik tinggi; cocok untuk skala UMKM kecil.
- Foto produk gunakan URL eksternal (Drive publik/hosting gambar).
- Frontend menghitung total, tetapi Apps Script **menghitung ulang & memvalidasi** harga/stok dari sheet `Produk`.

## Kustomisasi Cepat
- Aktifkan pengurangan stok otomatis setelah order: uncomment `decrementStock_(produkSheet, cleanItems);` di `apps-script/Code.gs`.
- Ubah pusat peta default di `config.js` (`defaultMapCenter`, `defaultMapZoom`).