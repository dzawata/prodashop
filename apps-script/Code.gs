/**
 * Prodashop - Google Apps Script Web App
 * Menerima pesanan (POST JSON) dan menyimpan ke sheet Checkout & Keranjang.
 *
 * Setup:
 * 1. Buka Google Spreadsheet yang berisi sheet: Produk, Keranjang, Checkout
 * 2. Extensions > Apps Script > paste kode ini
 * 3. Deploy > New deployment > Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin URL Web App ke config.js (orderEndpoint)
 */

var SHEET_PRODUK = 'Produk';
var SHEET_KERANJANG = 'Keranjang';
var SHEET_CHECKOUT = 'Checkout';

function doPost(e) {
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body) return json_({ ok: false, message: 'Body kosong.' });

    var data;
    try {
      data = JSON.parse(body);
    } catch (parseErr) {
      return json_({ ok: false, message: 'Format JSON tidak valid.' });
    }

    // Honeypot anti-spam
    if (data.website) {
      return json_({ ok: false, message: 'Spam terdeteksi.' });
    }

    // Rate limit sederhana (per IP tidak tersedia; ini limit global kasar)
    var rl = rateLimit_();
    if (!rl.allowed) {
      return json_({ ok: false, message: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
    }

    // Validasi field wajib
    var required = ['nama', 'no_hp', 'alamat', 'lat', 'lng', 'metode_bayar', 'items'];
    for (var i = 0; i < required.length; i++) {
      var k = required[i];
      if (data[k] === undefined || data[k] === null || String(data[k]).trim() === '') {
        return json_({ ok: false, message: 'Field wajib tidak lengkap: ' + k });
      }
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      return json_({ ok: false, message: 'Keranjang kosong.' });
    }
    if (data.items.length > 50) {
      return json_({ ok: false, message: 'Terlalu banyak item.' });
    }

    var nama = String(data.nama).trim().slice(0, 100);
    var noHp = normalizePhone_(String(data.no_hp).trim());
    var alamat = String(data.alamat).trim().slice(0, 500);
    var lat = Number(data.lat);
    var lng = Number(data.lng);
    var metode = String(data.metode_bayar).trim();
    var catatan = String(data.catatan || '').trim().slice(0, 500);
    var orderId = String(data.id_pesanan || '').trim() || ('ORD-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 9000 + 1000));

    if (nama.length < 2) return json_({ ok: false, message: 'Nama tidak valid.' });
    if (!/^62[0-9]{8,13}$/.test(noHp)) return json_({ ok: false, message: 'Nomor HP tidak valid.' });
    if (alamat.length < 5) return json_({ ok: false, message: 'Alamat terlalu singkat.' });
    if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return json_({ ok: false, message: 'Koordinat lokasi tidak valid.' });
    }
    if (metode !== 'COD' && metode !== 'Transfer Manual') {
      return json_({ ok: false, message: 'Metode bayar tidak valid.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var produkSheet = ss.getSheetByName(SHEET_PRODUK);
    var checkoutSheet = ss.getSheetByName(SHEET_CHECKOUT);
    var keranjangSheet = ss.getSheetByName(SHEET_KERANJANG);
    if (!produkSheet || !checkoutSheet || !keranjangSheet) {
      return json_({ ok: false, message: 'Sheet tidak ditemukan. Pastikan ada sheet: Produk, Keranjang, Checkout.' });
    }

    var products = getProductsMap_(produkSheet);

    // Validasi item & hitung ulang total dari data Produk
    var total = 0;
    var cleanItems = [];
    for (var j = 0; j < data.items.length; j++) {
      var it = data.items[j] || {};
      var pid = String(it.produk_id || '').trim();
      var qty = Number(it.qty);
      if (!pid || !isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) {
        return json_({ ok: false, message: 'Item tidak valid.' });
      }
      var p = products[pid];
      if (!p) return json_({ ok: false, message: 'Produk tidak ditemukan: ' + pid });
      if (!p.aktif) return json_({ ok: false, message: 'Produk tidak aktif: ' + p.nama });
      if (qty > p.stok) return json_({ ok: false, message: 'Stok tidak cukup untuk "' + p.nama + '". Tersisa: ' + p.stok });
      var harga = Number(p.harga) || 0;
      var subtotal = harga * qty;
      total += subtotal;
      cleanItems.push({
        produk_id: pid,
        nama_produk: p.nama,
        harga: harga,
        qty: qty,
        subtotal: subtotal
      });
    }

    var timestamp = new Date();
    var status = 'baru';

    // Simpan header pesanan
    checkoutSheet.appendRow([orderId, timestamp, nama, "'" + noHp, alamat, lat, lng, metode, total, status, catatan]);

    // Simpan detail item
    var rows = cleanItems.map(function (item) {
      return [orderId, item.produk_id, item.nama_produk, item.harga, item.qty, item.subtotal];
    });
    if (rows.length > 0) {
      keranjangSheet.getRange(keranjangSheet.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
    }

    // Opsional: kurangi stok otomatis. Aktifkan jika diinginkan.
    // decrementStock_(produkSheet, cleanItems);

    return json_({ ok: true, message: 'Pesanan berhasil disimpan.', id_pesanan: orderId, total: total });

  } catch (err) {
    return json_({ ok: false, message: 'Server error: ' + String(err) });
  }
}

function doGet() {
  return json_({ ok: true, message: 'Prodashop order endpoint aktif. Gunakan POST.' });
}

function getProductsMap_(sheet) {
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return {};
  var headers = values[0].map(function (h) { return String(h).trim().toLowerCase(); });
  function idx(name) { return headers.indexOf(name); }

  var map = {};
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var id = String(row[idx('id')] || '').trim();
    if (!id) continue;

    var aktifRaw = idx('aktif') >= 0 ? row[idx('aktif')] : true;
    var aktif = parseBool_(aktifRaw, true);

    var stokRaw = idx('stok') >= 0 ? row[idx('stok')] : 0;
    var stok = parseInt(stokRaw, 10);
    if (!isFinite(stok)) stok = 0;

    var hargaRaw = idx('harga') >= 0 ? row[idx('harga')] : 0;
    var harga = Number(String(hargaRaw).replace(/[^0-9.-]/g, ''));
    if (!isFinite(harga)) harga = 0;

    map[id] = {
      id: id,
      nama: String(idx('nama') >= 0 ? row[idx('nama')] : '').trim(),
      harga: Math.round(harga),
      stok: stok,
      aktif: aktif
    };
  }
  return map;
}

function parseBool_(v, defaultVal) {
  if (v === true || v === false) return v;
  var s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  if (s === '') return defaultVal;
  return s === 'true' || s === '1' || s === 'ya' || s === 'yes';
}

function normalizePhone_(phone) {
  var p = String(phone || '').replace(/[^0-9+]/g, '');
  if (p.charAt(0) === '+') p = p.slice(1);
  if (p.indexOf('0') === 0) p = '62' + p.slice(1);
  if (p.indexOf('8') === 0) p = '62' + p;
  return p;
}

function rateLimit_() {
  // Limit kasar: maks 30 request per 10 menit (global script)
  try {
    var cache = CacheService.getScriptCache();
    var key = 'rl_global';
    var raw = cache.get(key);
    var count = raw ? parseInt(raw, 10) : 0;
    if (count >= 30) return { allowed: false };
    cache.put(key, String(count + 1), 600);
    return { allowed: true };
  } catch (e) {
    return { allowed: true };
  }
}

// Opsional: kurangi stok di sheet Produk setelah pesanan masuk.
function decrementStock_(produkSheet, items) {
  var values = produkSheet.getDataRange().getValues();
  if (values.length < 2) return;
  var headers = values[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var idIdx = headers.indexOf('id');
  var stokIdx = headers.indexOf('stok');
  if (idIdx < 0 || stokIdx < 0) return;

  var stockMap = {};
  items.forEach(function (it) { stockMap[it.produk_id] = (stockMap[it.produk_id] || 0) + it.qty; });

  for (var i = 1; i < values.length; i++) {
    var id = String(values[i][idIdx] || '').trim();
    if (stockMap[id]) {
      var current = parseInt(values[i][stokIdx], 10) || 0;
      var next = Math.max(0, current - stockMap[id]);
      produkSheet.getRange(i + 1, stokIdx + 1).setValue(next);
    }
  }
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
