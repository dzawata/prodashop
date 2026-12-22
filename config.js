// Konfigurasi toko - ubah nilai di bawah sesuai data Anda
window.APP_CONFIG = {
  // Nama toko yang tampil di halaman
  storeName: "Prodashop",
  // Nomor WhatsApp admin (format internasional, tanpa +), contoh: 6281234567890
  adminWhatsApp: "6281234567890",

  // URL data produk dari Google Sheets yang sudah dipublish ke CSV.
  // Cara: File > Bagikan/Publish to web > pilih sheet "Produk" > format CSV > Publish
  // Contoh: "https://docs.google.com/spreadsheets/d/<ID>/gviz/tq?tqx=out:csv&sheet=Produk"
  // Untuk testing lokal, gunakan data dummy:
  productsCsvUrl: "./sample-products.csv",

  // URL Web App Google Apps Script (hasil deploy) untuk menerima pesanan (POST JSON)
  // Contoh: "https://script.google.com/macros/s/<DEPLOY_ID>/exec"
  orderEndpoint: "",

  // Koordinat default peta [lat, lng] dan zoom (default: Alun-alun Magetan)
  defaultMapCenter: [-7.6555, 111.3280],
  defaultMapZoom: 15,

  // Mata uang
  currency: "Rp"
};
