(() => {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const STORAGE_KEY = 'prodashop_cart';
  const $ = (id) => document.getElementById(id);

  const state = {
    products: [],
    cart: loadCart(),
    selectedCategory: 'all',
    map: null,
    marker: null,
    lat: null,
    lng: null,
    submitting: false,
  };

  // ---------- Utilities ----------
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtPrice(n) {
    const num = Number(n) || 0;
    const prefix = cfg.currency || 'Rp';
    return prefix + num.toLocaleString('id-ID');
  }

  function parsePrice(v) {
    if (v === null || v === undefined) return 0;
    const s = String(v).replace(/[^0-9,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const n = parseFloat(s);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }

  function parseBool(v) {
    const s = String(v ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'ya' || s === 'yes';
  }

  function parseIntSafe(v, def = 0) {
    const n = parseInt(String(v ?? '').replace(/[^0-9-]/g, ''), 10);
    return Number.isFinite(n) ? n : def;
  }

  function uid() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ts = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'ORD-' + ts + '-' + rand;
  }

  function normalizePhone(phone) {
    let p = String(phone || '').replace(/[^0-9+]/g, '');
    if (p.startsWith('+')) p = p.slice(1);
    if (p.startsWith('0')) p = '62' + p.slice(1);
    return p;
  }

  function isValidPhone(phone) {
    const p = normalizePhone(phone);
    return /^62[0-9]{8,13}$/.test(p);
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(it => it && it.id && Number(it.qty) > 0) : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cart));
  }

  function cartCount() {
    return state.cart.reduce((s, it) => s + (Number(it.qty) || 0), 0);
  }

  function cartTotal() {
    return state.cart.reduce((s, it) => s + (Number(it.harga) || 0) * (Number(it.qty) || 0), 0);
  }

  function getProduct(id) {
    return state.products.find(p => p.id === id);
  }

  // ---------- CSV Parsing ----------
  function parseCSV(text) {
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { cur += ch; }
      } else {
        if (ch === '"') { inQuotes = true; }
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
        else if (ch === '\r') { /* skip */ }
        else { cur += ch; }
      }
    }
    if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
    return rows;
  }

  function rowsToObjects(rows) {
    if (!rows.length) return [];
    const headers = rows[0].map(h => String(h || '').trim().toLowerCase());
    const out = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.every(c => String(c || '').trim() === '')) continue;
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = r[idx] !== undefined ? String(r[idx]).trim() : ''; });
      out.push(obj);
    }
    return out;
  }

  function normalizeProduct(row, index) {
    const id = row.id || row.kode || row.sku || ('P' + (index + 1));
    const nama = row.nama || row.name || row.produk || '';
    const harga = parsePrice(row.harga || row.price || '0');
    const foto = row.foto_url || row.foto || row.gambar || row.image || '';
    const kategori = row.kategori || row.category || 'Lainnya';
    const stok = parseIntSafe(row.stok || row.stock || '0', 0);
    const deskripsi = row.deskripsi || row.deskripsi_produk || row.description || '';
    const aktif = row.aktif === '' || row.aktif === undefined ? true : parseBool(row.aktif);
    return { id: String(id), nama, harga, foto_url: foto, kategori, stok, deskripsi, aktif };
  }

  // ---------- Data Loading ----------
  async function loadProducts() {
    const url = (cfg.productsCsvUrl || '').trim();
    if (!url) {
      showSetupNotice();
      return;
    }
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal memuat data produk (' + res.status + ')');
      const text = await res.text();
      const rows = parseCSV(text);
      const objects = rowsToObjects(rows);
      state.products = objects.map(normalizeProduct).filter(p => p.nama && p.aktif);
      buildCategoryFilters();
      renderProducts();
    } catch (err) {
      console.error(err);
      showLoadError(err.message || 'Gagal memuat produk.');
    }
  }

  function showSetupNotice() {
    const grid = $('productGrid');
    grid.innerHTML = '<div class="empty-state">' +
      '<h3>Konfigurasi belum diatur</h3>' +
      '<p>Isi <code>productsCsvUrl</code> di <code>config.js</code> dengan URL CSV Google Sheets (sheet Produk) yang sudah dipublish.</p>' +
      '<p style="margin-top:10px;font-size:12px;">Lihat <code>README.md</code> untuk panduan setup.</p>' +
      '</div>';
    $('productCount').textContent = '';
  }

  function showLoadError(msg) {
    const grid = $('productGrid');
    grid.innerHTML = '<div class="empty-state">' +
      '<h3>Produk tidak dapat dimuat</h3>' +
      '<p>' + esc(msg) + '</p>' +
      '<p style="margin-top:10px;font-size:12px;">Pastikan Google Sheets sudah dipublish ke web (CSV) dan URL di <code>config.js</code> benar.</p>' +
      '</div>';
    $('productCount').textContent = '';
  }

  // ---------- Rendering: Products ----------
  function buildCategoryFilters() {
    const wrap = $('categoryFilters');
    const cats = [];
    state.products.forEach(p => {
      const c = (p.kategori || 'Lainnya').trim();
      if (c && !cats.includes(c)) cats.push(c);
    });
    wrap.innerHTML = '<button class="filter-btn active" data-category="all">Semua</button>' +
      cats.map(c => '<button class="filter-btn" data-category="' + esc(c) + '">' + esc(c) + '</button>').join('');
    wrap.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        state.selectedCategory = btn.getAttribute('data-category') || 'all';
        renderProducts();
      });
    });
  }

  function renderProducts() {
    const grid = $('productGrid');
    const cat = state.selectedCategory;
    const list = cat === 'all' ? state.products : state.products.filter(p => p.kategori === cat);
    $('productCount').textContent = list.length + ' produk';

    if (!list.length) {
      grid.innerHTML = '<div class="empty-state"><h3>Belum ada produk</h3><p>Produk untuk kategori ini belum tersedia.</p></div>';
      return;
    }

    grid.innerHTML = list.map(p => {
      const out = p.stok <= 0;
      const img = p.foto_url
        ? '<img src="' + esc(p.foto_url) + '" alt="' + esc(p.nama) + '" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">'
          + '<div class="product-placeholder" style="display:none" aria-hidden="true">' + placeholderSvg() + '</div>'
        : '<div class="product-placeholder" aria-hidden="true">' + placeholderSvg() + '</div>';
      return '<article class="product-card" data-id="' + esc(p.id) + '">' +
        '<div class="product-media">' +
          img +
          (out ? '<span class="badge-out">Stok habis</span>' : '') +
        '</div>' +
        '<div class="product-body">' +
          '<p class="product-category">' + esc(p.kategori || 'Lainnya') + '</p>' +
          '<h3 class="product-name">' + esc(p.nama) + '</h3>' +
          '<p class="product-desc">' + esc(p.deskripsi || 'Tidak ada deskripsi.') + '</p>' +
          '<div class="product-bottom">' +
            '<div>' +
              '<p class="product-price">' + esc(fmtPrice(p.harga)) + '</p>' +
              '<p class="product-stock">' + (out ? 'Stok habis' : 'Stok: ' + esc(p.stok)) + '</p>' +
            '</div>' +
            '<button class="btn-add" data-add="' + esc(p.id) + '"' + (out ? ' disabled' : '') + '>' + (out ? 'Habis' : 'Tambah') + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    grid.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', () => addToCart(btn.getAttribute('data-add')));
    });
  }

  function placeholderSvg() {
    return '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="8.5" cy="9" r="1.2"/><path d="m3 16 4.5-4.5 3 3L14 11l7 7"/></svg>';
  }

  // ---------- Cart ----------
  function addToCart(productId) {
    const p = getProduct(productId);
    if (!p) { toast('Produk tidak ditemukan.'); return; }
    if (p.stok <= 0) { toast('Stok produk habis.'); return; }
    const existing = state.cart.find(it => it.id === p.id);
    const currentQty = existing ? existing.qty : 0;
    if (currentQty + 1 > p.stok) { toast('Jumlah melebihi stok tersedia.'); return; }
    if (existing) {
      existing.qty += 1;
      existing.nama = p.nama;
      existing.harga = p.harga;
      existing.foto_url = p.foto_url;
    } else {
      state.cart.push({ id: p.id, nama: p.nama, harga: p.harga, foto_url: p.foto_url, qty: 1 });
    }
    saveCart();
    renderCartBadge();
    renderCart();
    toast('Ditambahkan ke keranjang.');
  }

  function updateQty(productId, delta) {
    const item = state.cart.find(it => it.id === productId);
    if (!item) return;
    const p = getProduct(productId);
    const max = p ? p.stok : 999;
    const next = item.qty + delta;
    if (next <= 0) {
      state.cart = state.cart.filter(it => it.id !== productId);
    } else if (next > max) {
      toast('Jumlah melebihi stok tersedia.');
      return;
    } else {
      item.qty = next;
    }
    saveCart();
    renderCartBadge();
    renderCart();
  }

  function removeFromCart(productId) {
    state.cart = state.cart.filter(it => it.id !== productId);
    saveCart();
    renderCartBadge();
    renderCart();
  }

  function renderCartBadge() {
    $('cartBadge').textContent = String(cartCount());
  }

  function renderCart() {
    const wrap = $('cartItems');
    const totalEl = $('cartTotal');
    const btnCheckout = $('btnCheckout');

    if (state.cart.length === 0) {
      wrap.innerHTML = '<div class="empty-cart" id="emptyCart">' +
        '<div class="empty-cart-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 7V6a6 6 0 1 1 12 0v1"/><path d="M3 7h18l-1 14H4L3 7Z"/></svg>' +
        '</div>' +
        '<p class="empty-cart-title">Keranjang masih kosong</p>' +
        '<p class="empty-cart-sub">Yuk, pilih produk dulu.</p>' +
      '</div>';
      totalEl.textContent = fmtPrice(0);
      btnCheckout.disabled = true;
      return;
    }

    wrap.innerHTML = state.cart.map(it => {
      const sub = (Number(it.harga) || 0) * (Number(it.qty) || 0);
      const thumb = it.foto_url
        ? '<img class="cart-item-img" src="' + esc(it.foto_url) + '" alt="' + esc(it.nama) + '" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">' +
          '<div class="cart-item-placeholder" style="display:none" aria-hidden="true">' + placeholderSvg() + '</div>'
        : '<div class="cart-item-placeholder" aria-hidden="true">' + placeholderSvg() + '</div>';
      return '<div class="cart-item">' +
        thumb +
        '<div>' +
          '<p class="cart-item-name">' + esc(it.nama) + '</p>' +
          '<p class="cart-item-price">' + esc(fmtPrice(it.harga)) + '</p>' +
          '<div class="qty-control" aria-label="Jumlah">' +
            '<button type="button" class="qty-btn" data-qty-dec="' + esc(it.id) + '" aria-label="Kurangi">-</button>' +
            '<span class="qty-num">' + esc(it.qty) + '</span>' +
            '<button type="button" class="qty-btn" data-qty-inc="' + esc(it.id) + '" aria-label="Tambah">+</button>' +
          '</div>' +
        '</div>' +
        '<div class="cart-item-right">' +
          '<span class="cart-item-sub">' + esc(fmtPrice(sub)) + '</span>' +
          '<button type="button" class="btn-remove" data-remove="' + esc(it.id) + '">Hapus</button>' +
        '</div>' +
      '</div>';
    }).join('');

    wrap.querySelectorAll('[data-qty-dec]').forEach(b => b.addEventListener('click', () => updateQty(b.getAttribute('data-qty-dec'), -1)));
    wrap.querySelectorAll('[data-qty-inc]').forEach(b => b.addEventListener('click', () => updateQty(b.getAttribute('data-qty-inc'), 1)));
    wrap.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => removeFromCart(b.getAttribute('data-remove'))));

    totalEl.textContent = fmtPrice(cartTotal());
    btnCheckout.disabled = state.cart.length === 0;
  }

  // ---------- Drawer / Modals ----------
  function openCart() {
    $('drawerOverlay').classList.add('open');
    $('drawerOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeCart() {
    $('drawerOverlay').classList.remove('open');
    $('drawerOverlay').setAttribute('aria-hidden', 'true');
    if (!$('checkoutOverlay').classList.contains('open') && !$('successOverlay').classList.contains('open')) {
      document.body.style.overflow = '';
    }
  }

  function openCheckout() {
    if (state.cart.length === 0) { toast('Keranjang masih kosong.'); return; }
    closeCart();
    renderOrderSummary();
    clearFormError();
    $('checkoutOverlay').classList.add('open');
    $('checkoutOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => { initMap(); if (state.map) state.map.invalidateSize(); }, 60);
  }
  function closeCheckout() {
    $('checkoutOverlay').classList.remove('open');
    $('checkoutOverlay').setAttribute('aria-hidden', 'true');
    if (!$('successOverlay').classList.contains('open')) document.body.style.overflow = '';
  }

  function openSuccess(orderId, waUrl) {
    $('successOrderId').textContent = orderId;
    const link = $('successWaLink');
    link.href = waUrl;
    $('successOverlay').classList.add('open');
    $('successOverlay').setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }
  function closeSuccess() {
    $('successOverlay').classList.remove('open');
    $('successOverlay').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function renderOrderSummary() {
    const wrap = $('orderSummary');
    wrap.innerHTML = state.cart.map(it => {
      const sub = (Number(it.harga) || 0) * (Number(it.qty) || 0);
      return '<div class="summary-item">' +
        '<div>' +
          '<p class="summary-item-name">' + esc(it.nama) + '</p>' +
          '<p class="summary-item-meta">' + esc(it.qty) + ' x ' + esc(fmtPrice(it.harga)) + '</p>' +
        '</div>' +
        '<div class="summary-item-price">' + esc(fmtPrice(sub)) + '</div>' +
      '</div>';
    }).join('');
    $('summaryTotal').textContent = fmtPrice(cartTotal());
  }

  // ---------- Map ----------
  function initMap() {
    if (state.map) return;
    const el = $('map');
    if (!el || typeof L === 'undefined') return;
    const center = Array.isArray(cfg.defaultMapCenter) ? cfg.defaultMapCenter : [-6.2, 106.816666];
    const zoom = Number(cfg.defaultMapZoom) || 13;
    state.map = L.map(el).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.map);
    state.map.on('click', (e) => setLocation(e.latlng.lat, e.latlng.lng));
    if (state.lat == null || state.lng == null) {
      setLocation(center[0], center[1]);
    }
  }

  function setLocation(lat, lng) {
    state.lat = lat;
    state.lng = lng;
    $('custLat').value = String(lat);
    $('custLng').value = String(lng);
    const coords = $('locationCoords');
    coords.textContent = 'Lokasi dipilih: ' + lat.toFixed(6) + ', ' + lng.toFixed(6);
    coords.classList.add('set');
    if (!state.map) return;
    if (state.marker) {
      state.marker.setLatLng([lat, lng]);
    } else {
      state.marker = L.marker([lat, lng]).addTo(state.map);
    }
    state.map.panTo([lat, lng]);
  }

  function useMyLocation() {
    if (!navigator.geolocation) { toast('Browser tidak mendukung geolokasi.'); return; }
    const btn = $('btnMyLocation');
    btn.disabled = true;
    btn.textContent = 'Mengambil lokasi...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (state.map) state.map.setView([latitude, longitude], 16);
        setLocation(latitude, longitude);
        btn.disabled = false;
        btn.textContent = 'Gunakan lokasi saya';
      },
      () => {
        toast('Gagal mengambil lokasi. Pastikan izin lokasi aktif.');
        btn.disabled = false;
        btn.textContent = 'Gunakan lokasi saya';
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  // ---------- Checkout / Submit ----------
  function clearFormError() {
    const el = $('formError');
    el.textContent = '';
    el.classList.remove('show');
  }
  function showFormError(msg) {
    const el = $('formError');
    el.textContent = msg;
    el.classList.add('show');
  }

  function getFormData() {
    const name = $('custName').value.trim();
    const phone = $('custPhone').value.trim();
    const address = $('custAddress').value.trim();
    const note = $('custNote').value.trim();
    const honeypot = $('website').value.trim();
    const payment = (document.querySelector('input[name="payment"]:checked') || {}).value || '';
    const lat = $('custLat').value;
    const lng = $('custLng').value;
    return { name, phone, address, note, honeypot, payment, lat, lng };
  }

  function validate(f) {
    if (f.honeypot) return 'Spam terdeteksi.';
    if (!f.name) return 'Nama lengkap wajib diisi.';
    if (!f.phone) return 'Nomor HP/WhatsApp wajib diisi.';
    if (!isValidPhone(f.phone)) return 'Nomor HP tidak valid. Gunakan format 08xxxxxxxxxx.';
    if (!f.address) return 'Alamat lengkap wajib diisi.';
    if (!f.lat || !f.lng) return 'Pilih lokasi pengiriman pada peta.';
    if (!f.payment) return 'Pilih metode pembayaran.';
    if (state.cart.length === 0) return 'Keranjang masih kosong.';
    for (const item of state.cart) {
      const p = getProduct(item.id);
      if (!p || !p.aktif) return 'Produk "' + item.nama + '" sudah tidak tersedia.';
      if (item.qty > p.stok) return 'Stok "' + p.nama + '" tidak mencukupi (tersisa ' + p.stok + ').';
      if (item.qty <= 0) return 'Jumlah produk tidak valid.';
    }
    return '';
  }

  function buildOrderPayload(f, orderId) {
    const items = state.cart.map(it => {
      const harga = Number(it.harga) || 0;
      const qty = Number(it.qty) || 0;
      return {
        produk_id: it.id,
        nama_produk: it.nama,
        harga: harga,
        qty: qty,
        subtotal: harga * qty
      };
    });
    const total = items.reduce((s, it) => s + it.subtotal, 0);
    return {
      id_pesanan: orderId,
      timestamp: new Date().toISOString(),
      nama: f.name,
      no_hp: normalizePhone(f.phone),
      alamat: f.address,
      lat: Number(f.lat),
      lng: Number(f.lng),
      metode_bayar: f.payment,
      total: total,
      status: 'baru',
      catatan: f.note || '',
      items: items
    };
  }

  function buildWaMessage(payload) {
    const lines = [];
    lines.push('*Pesanan Baru - ' + (cfg.storeName || 'Prodashop') + '*');
    lines.push('ID: ' + payload.id_pesanan);
    lines.push('');
    lines.push('*Data Pemesan*');
    lines.push('Nama: ' + payload.nama);
    lines.push('No. HP: ' + payload.no_hp);
    lines.push('Alamat: ' + payload.alamat);
    lines.push('Lokasi: https://maps.google.com/?q=' + payload.lat + ',' + payload.lng);
    lines.push('');
    lines.push('*Pesanan*');
    payload.items.forEach((it, i) => {
      lines.push((i + 1) + '. ' + it.nama_produk + ' (' + it.qty + ' x ' + fmtPrice(it.harga) + ') = ' + fmtPrice(it.subtotal));
    });
    lines.push('');
    lines.push('*Total: ' + fmtPrice(payload.total) + '*');
    lines.push('Metode bayar: ' + payload.metode_bayar);
    if (payload.catatan) lines.push('Catatan: ' + payload.catatan);
    return lines.join('\n');
  }

  function buildWaUrl(message) {
    const phone = normalizePhone(cfg.adminWhatsApp || '');
    const text = encodeURIComponent(message);
    if (phone) return 'https://wa.me/' + phone + '?text=' + text;
    return 'https://wa.me/?text=' + text;
  }

  async function submitOrder(e) {
    e.preventDefault();
    clearFormError();
    if (state.submitting) return;

    const f = getFormData();
    const err = validate(f);
    if (err) { showFormError(err); return; }

    const endpoint = (cfg.orderEndpoint || '').trim();
    if (!endpoint) {
      showFormError('Endpoint pesanan belum dikonfigurasi. Isi "orderEndpoint" di config.js (URL Web App Apps Script).');
      return;
    }

    const orderId = uid();
    const payload = buildOrderPayload(f, orderId);
    const waMsg = buildWaMessage(payload);
    const waUrl = buildWaUrl(waMsg);

    const btn = $('btnSubmitOrder');
    state.submitting = true;
    btn.disabled = true;
    btn.querySelector('.btn-label').textContent = 'Mengirim pesanan...';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { /* non-json response */ }

      if (!res.ok) {
        throw new Error((data && data.message) || 'Gagal mengirim pesanan. Coba lagi.');
      }
      if (data && data.ok === false) {
        throw new Error(data.message || 'Pesanan ditolak oleh server.');
      }

      state.cart = [];
      saveCart();
      renderCartBadge();
      renderCart();
      $('checkoutForm').reset();
      resetLocation();
      closeCheckout();
      openSuccess(orderId, waUrl);
      window.open(waUrl, '_blank');
    } catch (error) {
      console.error(error);
      const msg = (error && error.message) ? error.message : 'Terjadi kesalahan saat mengirim pesanan.';
      showFormError(msg + ' Jika masalah berlanjut, hubungi admin via WhatsApp.');
    } finally {
      state.submitting = false;
      btn.disabled = false;
      btn.querySelector('.btn-label').textContent = 'Buat Pesanan & Buka WhatsApp';
    }
  }

  function resetLocation() {
    state.lat = null;
    state.lng = null;
    $('custLat').value = '';
    $('custLng').value = '';
    const coords = $('locationCoords');
    coords.textContent = 'Belum memilih lokasi';
    coords.classList.remove('set');
    if (state.marker && state.map) {
      state.map.removeLayer(state.marker);
      state.marker = null;
    }
  }

  // ---------- Events & Init ----------
  function bindEvents() {
    $('cartTrigger').addEventListener('click', () => { renderCart(); openCart(); });
    $('closeCart').addEventListener('click', closeCart);
    $('drawerOverlay').addEventListener('click', (e) => { if (e.target === $('drawerOverlay')) closeCart(); });

    $('btnCheckout').addEventListener('click', openCheckout);
    $('closeCheckout').addEventListener('click', closeCheckout);
    $('checkoutOverlay').addEventListener('click', (e) => { if (e.target === $('checkoutOverlay')) closeCheckout(); });

    $('closeSuccess').addEventListener('click', closeSuccess);
    $('successOverlay').addEventListener('click', (e) => { if (e.target === $('successOverlay')) closeSuccess(); });

    $('checkoutForm').addEventListener('submit', submitOrder);
    $('btnMyLocation').addEventListener('click', useMyLocation);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if ($('successOverlay').classList.contains('open')) closeSuccess();
        else if ($('checkoutOverlay').classList.contains('open')) closeCheckout();
        else if ($('drawerOverlay').classList.contains('open')) closeCart();
      }
    });
  }

  function applyBranding() {
    const name = cfg.storeName || 'Prodashop';
    $('storeName').textContent = name;
    $('footerStoreName').textContent = name;
    document.title = name + ' - Katalog Produk';
  }

  function init() {
    applyBranding();
    bindEvents();
    renderCartBadge();
    renderCart();
    loadProducts();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();