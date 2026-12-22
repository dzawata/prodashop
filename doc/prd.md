# PRD - Katalog Online (GitHub Pages + Google Sheets)

## 1. Ringkasan
- Katalog online statis berbiaya murah/gratis untuk UMKM kecil.
- Frontend di-host di GitHub Pages; data dikelola melalui Google Sheets.
- Pengunjung dapat melihat produk, menambah ke keranjang, dan checkout tanpa registrasi.
- Checkout disimpan ke Google Sheets dan otomatis membuka WhatsApp admin dengan ringkasan pesanan.
- Pembayaran: COD / transfer manual (tanpa payment gateway).

## 2. Tujuan
- Menyediakan katalog produk yang mudah diakses dan mudah dikelola.
- Meminimalkan biaya operasional (tanpa server/backend berbayar).
- Mempermudah admin mengelola produk dan status pesanan langsung dari spreadsheet.

## 3. Ruang Lingkup

### 3.1 Termasuk (v1)
- Katalog produk (nama, harga, foto, kategori, stok, deskripsi).
- Keranjang belanja (tanpa login).
- Checkout dengan form data pemesan + pemilihan lokasi via peta.
- Penyimpanan pesanan ke Google Sheets.
- Tombol/redirect otomatis ke WhatsApp admin dengan ringkasan pesanan.
- Pengelolaan status pesanan oleh admin di sheet.

### 3.2 Di Luar Ruang Lingkup (v1)
- Registrasi/login user.
- Payment gateway.
- Perhitungan ongkir otomatis.
- Dashboard admin berbasis web.
- Notifikasi otomatis selain tautan WhatsApp (yang dibuka saat checkout).

## 4. Arsitektur & Teknologi
- **Frontend:** HTML/CSS/JavaScript statis, hosting GitHub Pages.
- **Sumber data produk:** Google Sheets sheet `Produk` (dipublish CSV/JSON, dibaca saat halaman dimuat).
- **Penyimpanan pesanan:** Google Apps Script Web App (endpoint POST JSON) yang menulis ke sheet `Checkout` dan `Keranjang`.
- **Peta lokasi:** Leaflet + OpenStreetMap (gratis). Pengguna memilih pin lokasi; koordinat (lat/lng) disimpan.
- **Keranjang (runtime):** `localStorage` browser sebagai sumber utama selama sesi belanja.
- **Konfigurasi frontend (`config.js`):** ID/URL sumber data sheet, URL endpoint Apps Script, nomor WhatsApp admin, dan nama toko.

## 5. Struktur Google Sheets

Spreadsheet minimal terdiri dari 3 sheet berikut.

### 5.1 Sheet `Produk` (acuan admin)
| Kolom | Keterangan |
|---|---|
| `id` | ID unik produk |
| `nama` | Nama produk |
| `harga` | Harga (angka) |
| `foto_url` | URL foto produk (opsional, hosting eksternal) |
| `kategori` | Kategori produk |
| `stok` | Jumlah stok (angka; 0 = habis) |
| `deskripsi` | Deskripsi produk |
| `aktif` | TRUE/FALSE, apakah produk ditampilkan |

Catatan:
- Admin mengubah nama, harga, stok, dan data produk lain langsung di sheet ini.
- Foto diisi berupa URL (Google Drive publik/hosting gambar lain); Sheets bukan hosting gambar.

### 5.2 Sheet `Keranjang` (detail item pesanan / snapshot checkout)
| Kolom | Keterangan |
|---|---|
| `id_pesanan` | Referensi ke pesanan |
| `produk_id` | ID produk |
| `nama_produk` | Snapshot nama produk saat checkout |
| `harga` | Snapshot harga saat checkout |
| `qty` | Jumlah |
| `subtotal` | harga x qty |

Catatan:
- Diisi otomatis saat checkout (1 baris per item).
- Keranjang aktif pengguna tetap dikelola di `localStorage`; sheet ini menyimpan snapshot item saat pesanan dibuat.

### 5.3 Sheet `Checkout` (header pesanan)
| Kolom | Keterangan |
|---|---|
| `id_pesanan` | ID unik pesanan |
| `timestamp` | Waktu pesanan dibuat |
| `nama` | Nama pemesan |
| `no_hp` | Nomor HP/WhatsApp pemesan |
| `alamat` | Alamat teks (diisi manual) |
| `lat` | Latitude (dari pin peta) |
| `lng` | Longitude (dari pin peta) |
| `metode_bayar` | `COD` / `Transfer Manual` |
| `total` | Total belanja |
| `status` | `baru` / `diproses` / `selesai` |
| `catatan` | Catatan tambahan (opsional) |

Catatan:
- Status pesanan diubah oleh admin langsung di sheet (default: `baru`).

## 6. Alur Pengguna

### 6.1 Lihat katalog & keranjang
1. Pengunjung membuka situs katalog.
2. Sistem memuat data produk dari sheet `Produk` (hanya yang `aktif`).
3. Pengunjung melihat daftar produk (foto, nama, harga, kategori, stok, deskripsi).
4. Pengunjung menambah produk ke keranjang.
5. Pengunjung dapat mengubah qty / menghapus item di keranjang (keranjang tersimpan di `localStorage`).

### 6.2 Checkout
1. Pengunjung membuka halaman/section checkout.
2. Pengunjung mengisi: nama, no HP, alamat (teks).
3. Pengunjung memilih lokasi pada peta (pin) untuk mendapatkan koordinat `lat/lng`.
4. Pengunjung memilih metode pembayaran: `COD` atau `Transfer Manual`.
5. Pengunjung menekan tombol kirim pesanan.
6. Sistem memvalidasi input dan mengirim data ke endpoint Apps Script.
7. Apps Script menyimpan data ke sheet `Checkout` dan `Keranjang`.
8. Sistem menampilkan konfirmasi pesanan dan otomatis membuka WhatsApp admin dengan ringkasan pesanan.

### 6.3 Ringkasan WhatsApp (otomatis)
Pesan WhatsApp berisi minimal:
- ID pesanan
- Nama & no HP pemesan
- Alamat + tautan Google Maps (`https://maps.google.com/?q=lat,lng`)
- Daftar item (nama, qty, harga, subtotal)
- Total
- Metode pembayaran (`COD` / `Transfer Manual`)

## 7. Alur Admin
- Mengelola produk (tambah/ubah/hapus/nonaktifkan, atur stok & harga) melalui sheet `Produk`.
- Memantau pesanan masuk di sheet `Checkout` dan detail item di sheet `Keranjang`.
- Memperbarui status pesanan: `baru` -> `diproses` -> `selesai`.
- Mengonfirmasi pesanan ke pelanggan melalui WhatsApp.

## 8. Validasi & Aturan Bisnis
- Field wajib checkout: nama, no HP, alamat, lokasi pin (lat/lng), metode bayar, keranjang tidak kosong.
- Nomor HP divalidasi format dasar (angka, panjang minimal).
- Qty harus > 0 dan tidak melebihi stok.
- Produk dengan `aktif = FALSE` atau `stok = 0` tidak bisa ditambahkan/dicheckout.
- Harga/total dihitung ulang di frontend; Apps Script melakukan validasi ulang terhadap data `Produk` saat menerima pesanan.
- `id_pesanan` dibuat unik (timestamp + random/id sederhana).

## 9. Keamanan & Keterbatasan (Pendekatan Gratis)
- Endpoint Apps Script bersifat publik (tanpa auth user) sehingga ada risiko spam.
- Mitigasi minimal:
  - Validasi field & ukuran payload di Apps Script.
  - Cek ulang harga/stok terhadap sheet `Produk` di sisi Apps Script.
  - Honeypot field pada form.
  - Rate-limit sederhana di Apps Script (berbasis waktu/IP jika tersedia/logika dasar).
- Data pemesan (nama, no HP, alamat, lokasi) tersimpan di spreadsheet; akses dibatasi ke admin.
- Google Sheets bukan database untuk trafik tinggi; cocok untuk skala UMKM kecil.

## 10. Non-Functional Requirements
- **Biaya:** Rp0 (GitHub Pages + Google Sheets + Apps Script + OSM).
- **Performa:** katalog dimuat sebagai halaman statis; data produk diambil sekali saat load.
- **Responsif:** dapat digunakan di mobile dan desktop.
- **Kemudahan deploy:** update frontend via push ke GitHub; update produk via edit sheet.

## 11. Milestone Implementasi
1. **Setup data & backend gratis**
   - Buat spreadsheet (Produk, Keranjang, Checkout) + contoh data.
   - Publish data produk dan buat Apps Script Web App (POST).
2. **Frontend katalog & keranjang**
   - Halaman katalog, filter kategori, detail singkat, keranjang (localStorage).
3. **Checkout & integrasi**
   - Form checkout, peta pin + alamat teks, submit ke Apps Script.
   - Konfirmasi + auto-open WhatsApp ringkasan pesanan.
4. **Uji & rilis**
   - Uji validasi/stok/status, uji mobile, deploy ke GitHub Pages.

## 12. Keputusan yang Sudah Disepakati
1. Checkout disimpan ke sheet dan auto-buka WhatsApp admin dengan ringkasan pesanan.
2. Data produk: nama, harga, foto, kategori, stok, deskripsi.
3. Lokasi: pilih pin di peta dan isi alamat teks.
4. Pembayaran: COD/transfer manual tanpa gateway.
5. Status pesanan: `baru`, `diproses`, `selesai` (dikelola admin di sheet).