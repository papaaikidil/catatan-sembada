/* Catatan Sembada - pencatatan harian Sembada Karya Wangi.
 * Tampilan dan fitur sama dengan Catatan Sembada Kepuh: alat suling, karyawan, tarif, dan pengguna bisa
 * ditambah/dikurangi dari aplikasi, serta warna, ukuran, dan tata letak bisa diatur.
 * Semua catatan masuk ke Google Sheet "Sembada" lewat Apps Script (api.gs versi 7).
 * Isian disimpan dulu di HP (antrian), lalu dikirim begitu ada sinyal. */
(function () {
  'use strict';

  var KONF = window.SEMBADA_CONFIG || {};
  var API = KONF.API_URL || '';
  var VERSI = KONF.VERSI || '3.0.0';
  var DI_APK = /CatatanSembadaApp/.test(navigator.userAgent);
  var app = document.getElementById('app');
  function namaApp() { return (konfig && konfig.pengaturan && konfig.pengaturan.namaAplikasi) || ambil('namaApp', '') || 'Sembada Sukorejo'; }
  function logoSrc() { return ambil('logo', '') || 'logo.png'; }

  // ------------------------------------------------------------ penyimpanan di HP
  // Awalan "sembada7." (bukan "sembada.") supaya tidak tercampur dengan data aplikasi versi lama,
  // dan bukan "kepuh." karena Catatan Sembada Kepuh berada di alamat (origin) yang sama.
  var AWALAN = 'sembada7.';
  function simpan(k, v) {
    var isi;
    try { isi = JSON.stringify(v); localStorage.setItem(AWALAN + k, isi); } catch (e) {
      // Penyimpanan HP penuh: salinan riwayat (bisa dimuat ulang) dibuang dulu, catatan & antrian tetap tersimpan.
      if (isi === undefined || k.indexOf('terbaru.') === 0) return;
      try { buangAwalan('terbaru.'); localStorage.setItem(AWALAN + k, isi); } catch (e2) { /* abaikan */ }
    }
  }
  function ambil(k, d) {
    try { var v = localStorage.getItem(AWALAN + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  }
  function buang(k) { try { localStorage.removeItem(AWALAN + k); } catch (e) { /* abaikan */ } }
  function buangAwalan(a) {
    try {
      var hapus = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(AWALAN + a) === 0) hapus.push(k); }
      hapus.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* abaikan */ }
  }

  // Aplikasi versi 2 (masuk dengan PIN) menyimpan data berawalan "sembada.". Catatan yang belum terkirim
  // dipindahkan ke antrian baru (server versi 7 masih menerima formatnya), logo dipakai lagi, sisanya
  // (termasuk PIN lama) dihapus dari HP.
  (function pindahkanDataLama() {
    try {
      var lama = localStorage.getItem('sembada.antrian');
      if (lama !== null) {
        var daftarLama = JSON.parse(lama) || [];
        var kini = ambil('antrian', []);
        daftarLama.forEach(function (a) {
          if (!a || !a.tab || !a.nilai) return;
          if (kini.some(function (x) { return x.id === a.id; })) return;
          kini.push({id: a.id || String(Date.now()) + Math.random(), tab: a.tab, nilai: a.nilai, waktu: a.waktu || Date.now(), status: 'menunggu', lama: true});
        });
        simpan('antrian', kini);
      }
      var logo = localStorage.getItem('sembada.logo');
      if (logo !== null && ambil('logo', null) === null) {
        localStorage.setItem(AWALAN + 'logo', logo);
        var t = localStorage.getItem('sembada.logoTanda');
        if (t !== null) localStorage.setItem(AWALAN + 'logoTanda', t);
      }
      var hapus = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('sembada.') === 0) hapus.push(k); }
      hapus.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* abaikan */ }
  })();

  var sesi = ambil('sesi', null);          // {token, akses}
  var konfig = ambil('konfig', null);      // data induk, tampilan, judul kolom
  var antrian = ambil('antrian', []);      // isian yang belum terkirim
  var mengirim = false;
  // Layar yang sedang tampil boleh memasang fungsi untuk memuat ulang datanya di tempat setelah antrian terkirim.
  var segarkanLayar = null;
  var konfigJalanAwal = null;
  var promptPasang = null;
  var sedangDiubah = null;                 // catatan yang sedang diubah
  var posisiRiwayat = null;                // posisi gulir Riwayat saat "Ubah" diketuk: {k, y, id, atas}, dipulihkan saat kembali
  var jumlahRiwayat = {};
  var drafTampilan = null;                 // pratinjau di layar Tampilan (belum disimpan)
  var namaBaru = null, logoBaru = null;    // nama aplikasi & logo yang sedang diubah (null = tidak diubah, '' = logo bawaan)

  // Gambar logo diperkecil jadi 160x160 (dipotong persegi di tengah) supaya ringan disimpan di Google Sheet.
  function perkecilGambar(berkas, selesai) {
    var baca = new FileReader();
    baca.onerror = function () { selesai(null); };
    baca.onload = function () {
      var img = new Image();
      img.onerror = function () { selesai(null); };
      img.onload = function () {
        var ukuran = 160, sisi = Math.min(img.width, img.height);
        var kanvas = document.createElement('canvas');
        kanvas.width = ukuran; kanvas.height = ukuran;
        kanvas.getContext('2d').drawImage(img, (img.width - sisi) / 2, (img.height - sisi) / 2, sisi, sisi, 0, 0, ukuran, ukuran);
        var data = kanvas.toDataURL('image/png');
        if (data.length > 44000) data = kanvas.toDataURL('image/jpeg', 0.85);
        if (data.length > 44000) data = kanvas.toDataURL('image/jpeg', 0.6);
        selesai(data.length > 44000 ? null : data);
      };
      img.src = baca.result;
    };
    baca.readAsDataURL(berkas);
  }

  // ------------------------------------------------------------ alat bantu
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function salin(o) { return JSON.parse(JSON.stringify(o)); }
  // Saring Minyak dengan 0 sulingan = minyak yang dikumpulkan dari sisa saringan.
  function bukanSisaSaringan(n) { return n['Jumlah sulingan yang disaring'] !== 0; }
  // Laporan Suling: kalau hari itu tidak nyuling (0), jam, kondisi bahan & alat boleh kosong.
  function jalanSuling(n) { return n['Jumlah suling'] !== 0; }
  // Jam "07:30" -> menit sejak tengah malam (null kalau bukan jam).
  function menitJam(s) {
    var m = /^(\d{1,2})[:.](\d{2})$/.exec(String(s === undefined || s === null ? '' : s).trim());
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
  }
  // Lama nyuling dalam menit; lewat tengah malam tetap benar (22:00 -> 06:00 = 8 jam).
  function lamaSuling(mulai, selesai) {
    var a = menitJam(mulai), b = menitJam(selesai);
    return a === null || b === null ? null : (b - a + 1440) % 1440;
  }
  function teksLama(menit) {
    var j = Math.floor(menit / 60), m = menit % 60;
    return j ? j + ' jam' + (m ? ' ' + m + ' menit' : '') : m + ' menit';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hariIni() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // Tanggal boleh di masa depan (misal isi untuk besok), paling jauh MAKS_HARI_DEPAN hari (sama dengan API).
  var MAKS_HARI_DEPAN = 30;
  function batasTanggal() { var d = new Date(); d.setDate(d.getDate() + MAKS_HARI_DEPAN); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function selisihHari(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return 0;
    var h = new Date(); h = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    return Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - h) / 864e5);
  }
  function teksMasaDepan(iso) {
    var n = selisihHari(iso);
    if (n <= 0) return '';
    return 'Tanggal ' + tglIndo(iso) + ' adalah ' + (n === 1 ? 'besok' : n === 2 ? 'lusa' : n + ' hari lagi') + '. Catatan ini langsung ikut dihitung di stok dan rekap minggu itu.';
  }
  function tglIndo(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || '');
  }
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  function namaHari(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? HARI[new Date(+m[1], +m[2] - 1, +m[3]).getDay()] : ''; }
  function rp(n) {
    if (n === null || n === undefined || n === '' || isNaN(n)) return '–';
    return (n < 0 ? '-' : '') + 'Rp' + Math.round(Math.abs(n)).toLocaleString('id-ID');
  }
  function ang(n, d) {
    if (n === null || n === undefined || n === '' || isNaN(n)) return '–';
    return Number(n).toLocaleString('id-ID', {maximumFractionDigits: d === undefined ? 2 : d});
  }
  function idBaru() {
    var s = '';
    if (window.crypto && crypto.getRandomValues) {
      var a = new Uint8Array(8);
      crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
      return s;
    }
    return (Date.now().toString(36) + Math.random().toString(36).slice(2) + '0000000000').slice(0, 16);
  }
  function toast(pesan, lama) {
    var t = document.getElementById('toast');
    t.textContent = pesan; t.hidden = false;
    clearTimeout(toast._t); clearTimeout(toast._s);
    toast._mulai = Date.now();
    toast._t = setTimeout(function () { t.hidden = true; }, lama || 3200);
  }
  // Pesan susulan (mis. "Terkirim"): pesan yang sedang tampil dibiarkan terbaca dulu minimal 2,5 detik.
  function toastSusul(pesan) {
    var t = document.getElementById('toast');
    var sisa = (toast._mulai || 0) + 2500 - Date.now();
    if (t.hidden || sisa <= 0) { toast(pesan); return; }
    clearTimeout(toast._s);
    toast._s = setTimeout(function () { toast(pesan); }, sisa);
  }
  function q(akar, sel) { return (akar || document).querySelector(sel); }
  function qa(akar, sel) { return [].slice.call((akar || document).querySelectorAll(sel)); }
  function nilaiRadio(akar, nama) { var el = qa(akar, 'input[name="' + nama + '"]').filter(function (x) { return x.checked; })[0]; return el ? el.value : ''; }
  function nilaiCentang(akar, nama) { return qa(akar, 'input[name="' + nama + '"]').filter(function (x) { return x.checked; }).map(function (x) { return x.value; }); }
  function angkaBulat(s) { var t = String(s === undefined || s === null ? '' : s).replace(/[^\d]/g, ''); return t ? parseInt(t, 10) : NaN; }
  function angkaDesimal(s, ribuan) {
    var t = String(s || '').trim().replace(/\s/g, '');
    if (!t) return NaN;
    if (t.indexOf('.') >= 0 && t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');   // 1.075,5
    else if (ribuan && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');                    // 1.075 (berat)
    else t = t.replace(',', '.');
    return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }

  var JALUR = {
    daun: '<path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-10-1 12-5 16-9 17Z"/><path d="M4 21c3-6 7-9 11-11"/>',
    api: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/>',
    tetes: '<path d="M12 2.7s6 6.4 6 11.3a6 6 0 0 1-12 0c0-4.9 6-11.3 6-11.3Z"/>',
    orang: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
    keranjang: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><circle cx="10" cy="20.5" r="1"/><circle cx="17" cy="20.5" r="1"/>',
    dompet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3h-4a2 2 0 0 0 0 4h4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/>',
    rumah: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z"/>',
    grafik: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    jam: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    akun: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    kembali: '<path d="m15 18-6-6 6-6"/>',
    muat: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
    centang: '<path d="m5 12 5 5 9-10"/>',
    awan: '<path d="M17.5 19H8a5 5 0 1 1 1-9.9A6 6 0 0 1 20.6 11 4 4 0 0 1 17.5 19Z"/><path d="M12 12v4M12 18.5v.01"/>',
    atur: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    tambah: '<path d="M12 5v14M5 12h14"/>',
    naik: '<path d="m18 15-6-6-6 6"/>',
    turun: '<path d="m6 9 6 6 6-6"/>',
    pensil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    sampah: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    palet: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 0 0 0 20c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a6 6 0 0 0 6-6c0-4.9-4.5-8.6-10-8.6Z"/>',
    kunci: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    ketel: '<path d="M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3"/><path d="M7 15h10"/>',
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    daftar: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    kotak: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    kalender: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    mata: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    bagikan: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    bon: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    pesan: '<path d="M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12Z"/>',
    telepon: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
    surat: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    web: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"/>',
    peta: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    toko: '<path d="M3 9 4.5 4h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M9 20v-6h6v6"/>',
    cari: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    truk: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>'
  };
  function ikon(n, tebal) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (tebal || 2) +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (JALUR[n] || '') + '</svg>';
  }

  // ------------------------------------------------------------ API
  function panggil(aksi, data, batasMs) {
    if (!API) return Promise.reject(new Error('Aplikasi belum tersambung ke Google Sheet. Hubungi Mas Wildan.'));
    var isi = {aksi: aksi, token: sesi ? sesi.token : ''};
    Object.keys(data || {}).forEach(function (k) { isi[k] = data[k]; });
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, batasMs || 30000);
    return fetch(API, {method: 'POST', body: JSON.stringify(isi), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined})
      .then(function (res) {
        if (!res.ok) { var e = new Error('Server membalas ' + res.status + '.'); e.jaringan = true; throw e; }
        return res.json();
      })
      .catch(function (e) {
        if (e.jaringan || e.name === 'AbortError' || e instanceof TypeError) {
          var g = new Error('Tidak ada sinyal atau server sedang lambat.'); g.jaringan = true; throw g;
        }
        throw e;
      })
      .then(function (r) {
        if (r && r.kode === 'SESI' && aksi !== 'masuk') keluar('Sesi berakhir. Silakan masuk lagi.');
        else if (r && r.kode === 'GANTI' && sesi) {
          sesi.akses.wajibGanti = true; simpan('sesi', sesi);
          if (location.hash !== '#/sandi') location.hash = '#/sandi';
        }
        return r;
      })
      .finally(function () { clearTimeout(t); });
  }

  // ------------------------------------------------------------ akses & data induk
  // Produksi Suling tidak ditampilkan lagi: sulingan dan upah tim suling dicatat lewat Absensi (1x, 2x, 3x suling),
  // supaya tidak tercatat dua kali. Formulir dan catatan lamanya tetap dikenali API.
  // Laporan Suling (3.12) hanya catatan lapangan tim suling: tidak menambah sulingan/upah (tetap dari Absensi).
  var URUTAN_TAB = ['Ambil Bahan', 'Laporan Suling', 'Saring Minyak', 'Absensi', 'Penjualan', 'Kas'];
  function tabAktif(daftar) { return (daftar || []).filter(function (t) { return URUTAN_TAB.indexOf(t) >= 0; }); }
  function semuaTabAktif(daftar) { return URUTAN_TAB.every(function (t) { return (daftar || []).indexOf(t) >= 0; }); }
  var TAB_KELOMPOK = {'Produksi Suling': true, 'Absensi': true};

  function akses() { return (sesi && sesi.akses) || {}; }
  function admin() { return !!akses().admin; }
  // Angka upah hanya untuk pemilik (dan pengguna yang boleh mengatur, karena mereka bisa membuka Ringkasan & Tarif).
  function lihatUpah() { return !!(akses().pemilik || akses().admin); }
  function pemilik() { return !!akses().pemilik; }
  // Pemilik selalu boleh mengisi semua formulir aplikasi, juga formulir baru yang belum dikenal Apps Script lama.
  function boleh(tab) { return (akses().tab || []).indexOf(tab) >= 0 || (pemilik() && URUTAN_TAB.indexOf(tab) >= 0); }
  // Formulir yang belum dikenal Apps Script (api.gs belum diterapkan ulang): isian disimpan di HP sampai diperbarui.
  function apiLama(tab) { return pemilik() && (akses().tab || []).indexOf(tab) < 0; }
  // Uang usaha & uang pribadi (3.18): hanya pemilik, dan Apps Script sudah diperbarui (config mengirim fitur.dompet).
  function dukungDompet() { return pemilik() && !!(konfig && konfig.fitur && konfig.fitur.dompet); }
  var JENIS_KAS = ['Uang keluar/masuk', 'Pindah uang'];
  var ARAH_PINDAH = ['Uang usaha → uang pribadi', 'Uang pribadi → uang usaha'];
  var LABEL_DOMPET = ['Uang usaha', 'Uang pribadi'];
  function teksDompet(v) {
    return String(v || '').split(' → ').map(function (x) { return x === 'Usaha' || x === 'Pribadi' ? 'uang ' + x.toLowerCase() : x; }).join(' → ');
  }
  var PESAN_API_LAMA = 'Apps Script belum diperbarui. Perbarui dulu (Terapkan › Kelola deployment › Versi baru), lalu ketuk Kirim ulang.';

  function daftarInduk(tab, semua) {
    var d = (konfig && konfig.master && konfig.master[tab]) || [];
    return semua ? d : d.filter(function (m) { return m.aktif; });
  }
  function nilaiInduk(tab, h, semua) { return daftarInduk(tab, semua).map(function (m) { return m.nilai[h]; }); }
  function cariInduk(tab, h, v) { return daftarInduk(tab, true).filter(function (m) { return m.nilai[h] === v; })[0]; }
  function semuaTim(t) { return /^semua$/i.test(String(t || '')); }

  // Tim yang punya tarif jenis tertentu, misalnya Penyulingan -> ['Tim suling'].
  function timDenganJenis(jenis) {
    var out = [];
    daftarInduk('Tarif Upah', true).forEach(function (t) {
      var u = t.nilai['Untuk'];
      if (t.nilai['Jenis kerja'] === jenis && u && !semuaTim(u) && out.indexOf(u) < 0) out.push(u);
    });
    return out;
  }
  // Urutan tim: sesuai urutan karyawan, lalu tim lain dari Tarif Upah.
  function daftarTim() {
    var out = [];
    daftarInduk('Karyawan', true).forEach(function (k) { var t = k.nilai['Tim']; if (t && out.indexOf(t) < 0) out.push(t); });
    daftarInduk('Tarif Upah', true).forEach(function (t) { var u = t.nilai['Untuk']; if (u && !semuaTim(u) && out.indexOf(u) < 0) out.push(u); });
    return out;
  }
  function karyawanTim(tim) {
    return daftarInduk('Karyawan').filter(function (m) { return !tim || tim.indexOf(m.nilai['Tim']) >= 0; })
      .map(function (m) { return m.nilai['Nama']; });
  }
  function timKaryawan(nama) { var k = cariInduk('Karyawan', 'Nama', nama); return k ? k.nilai['Tim'] : ''; }
  // Anggota tim suling satu per satu: regu "Eko & Pak Gatot" dipecah menjadi Eko dan Pak Gatot.
  function anggotaSuling() {
    var ts = timDenganJenis('Penyulingan');
    var nama = ts.length ? karyawanTim(ts) : daftarInduk('Karyawan').filter(function (m) { return /suling/i.test(m.nilai['Tim'] || ''); })
      .map(function (m) { return m.nilai['Nama']; });
    var out = [];
    nama.forEach(function (n) {
      String(n || '').split(/\s*(?:&|,|\+|\bdan\b)\s*/i).forEach(function (x) { x = x.trim(); if (x && out.indexOf(x) < 0) out.push(x); });
    });
    return out;
  }
  function pilihanDaftar(d) {
    return daftarInduk('Pilihan').filter(function (m) { return m.nilai['Daftar'] === d; }).map(function (m) { return m.nilai['Pilihan']; });
  }
  function jenisTarif(t) { return t ? t.nilai['Jenis kerja'] || '' : ''; }
  function tingkatSuling(t) { return jenisTarif(t) === 'Penyulingan' && Number(t.nilai['Jumlah sulingan']) > 0; }
  // Tarif penyulingan tanpa jumlah sulingan dan tanpa upah (dulu "Nyuling (upah dari produksi)"), tidak dipakai lagi.
  function nyulingLama(t) { return jenisTarif(t) === 'Penyulingan' && !(Number(t.nilai['Jumlah sulingan']) > 0) && !(Number(t.nilai['Upah (Rp)']) > 0); }
  // Pilihan absensi untuk satu tim, termasuk borongan suling (1x, 2x, 3x): jumlah sulingan dan upahnya ikut tercatat.
  // "Kerja lain" tidak masuk di sini karena punya isian sendiri (upah khusus); di kisi ada pilihan "Kerja lain…" yang membukanya.
  function tarifUntuk(tim) {
    return daftarInduk('Tarif Upah').filter(function (t) {
      var u = t.nilai['Untuk'];
      return (semuaTim(u) || u === tim || !tim) && jenisTarif(t) !== 'Kerja lain' && !nyulingLama(t);
    });
  }
  var KERJA_LAIN = '__kerjaLain';
  function upahTarif(pilihan) { var t = cariInduk('Tarif Upah', 'Pilihan', pilihan); return t ? Number(t.nilai['Upah (Rp)']) || 0 : 0; }
  function tarifMasuk(pilihan) { var j = jenisTarif(cariInduk('Tarif Upah', 'Pilihan', pilihan)); return !!j && j !== 'Libur'; }
  // Tarif borongan suling untuk tim operator: [{n, upah}] urut dari 1x.
  function tingkatUntuk(operator) {
    var tim = timKaryawan(operator);
    return daftarInduk('Tarif Upah', true).filter(function (t) {
      return tingkatSuling(t) && (!tim || semuaTim(t.nilai['Untuk']) || t.nilai['Untuk'] === tim);
    }).map(function (t) { return {n: Number(t.nilai['Jumlah sulingan']), upah: Number(t.nilai['Upah (Rp)']) || 0}; })
      .sort(function (a, b) { return a.n - b.n; });
  }
  // Sama dengan upahProduksi_ di api.gs: tarif persis, atau tarif tertinggi + tarif 1x per sulingan tambahan.
  function upahSuling(operator, n) {
    n = Number(n) || 0;
    if (n <= 0) return 0;
    var t = tingkatUntuk(operator);
    if (!t.length) return 0;
    var persis = t.filter(function (x) { return x.n === n; })[0];
    if (persis) return persis.upah;
    var maks = t[t.length - 1];
    var satu = t.filter(function (x) { return x.n === 1; })[0];
    var per = satu ? satu.upah : Math.round(maks.upah / maks.n);
    return n > maks.n ? maks.upah + (n - maks.n) * per : n * per;
  }
  function operatorTetap(alat) {
    var tim = timDenganJenis('Penyulingan');
    var k = daftarInduk('Karyawan').filter(function (m) { return m.nilai['Alat'] === alat && (!tim.length || tim.indexOf(m.nilai['Tim']) >= 0); })[0];
    return k ? k.nilai['Nama'] : '';
  }

  function opsiBidang(b) {
    if (b.opsi) return b.opsi.slice();
    switch (b.sumber) {
      case 'pengumpul': var tp = timDenganJenis('Pengumpulan'); return tp.length ? karyawanTim(tp) : karyawanTim();
      case 'operator': var ts = timDenganJenis('Penyulingan'); return ts.length ? karyawanTim(ts) : karyawanTim();
      case 'karyawan': return karyawanTim();
      case 'anggotaSuling': return anggotaSuling();
      case 'karyawanSemua': return nilaiInduk('Karyawan', 'Nama', true);
      case 'alat': return nilaiInduk('Alat Suling', 'Nama alat');
      case 'alatSemua': return nilaiInduk('Alat Suling', 'Nama alat', true);
      case 'tarifSemua': return nilaiInduk('Tarif Upah', 'Pilihan', true);
      case 'produk': return nilaiInduk('Produk', 'Produk');
      case 'kategori': return nilaiInduk('Kategori Kas', 'Kategori');
    }
    if (b.daftar) return pilihanDaftar(b.daftar);
    return [];
  }

  // ------------------------------------------------------------ tampilan (warna, ukuran, tata letak)
  var PRESET = [
    {k: 'sembada', nama: 'Hijau Sembada', kepala: '#1B4331', aksen: '#2D7C5B'},
    {k: 'daun', nama: 'Hijau daun', kepala: '#2F5D1E', aksen: '#4C8B2B'},
    {k: 'laut', nama: 'Hijau laut', kepala: '#134E4A', aksen: '#0F766E'},
    {k: 'biru', nama: 'Biru', kepala: '#1D3E66', aksen: '#2F6497'},
    {k: 'ungu', nama: 'Ungu lavender', kepala: '#3F2E5C', aksen: '#6B4FA0'},
    {k: 'cokelat', nama: 'Cokelat kayu', kepala: '#4A3423', aksen: '#8A5A2B'},
    {k: 'bata', nama: 'Merah bata', kepala: '#6B2318', aksen: '#A63D2A'},
    {k: 'arang', nama: 'Abu arang', kepala: '#2B2F33', aksen: '#4B5563'}
  ];
  var TAMPILAN_BAWAAN = {
    warna: 'sembada', kepala: '#1B4331', aksen: '#2D7C5B', mode: 'otomatis', huruf: 'normal', sudut: 'bulat',
    kepadatan: 'lega', beranda: 2, logo: true, ringkas: true, ringkasAngka: ['penjualan', 'laba', 'labaBersih', 'minyak', 'totalUpah'],
    upahBeranda: true, stokBeranda: true, menu: [], namaMenu: {}, form: {}
  };
  var ANGKA = {
    penjualan: {l: 'Penjualan', f: function (m) { return rp(m.penjualan); }, b: 'penjualan'},
    laba: {l: 'Laba usaha', f: function (m) { return rp(m.laba); }, merah: function (m) { return m.laba < 0; }, b: 'laba'},
    labaBersih: {l: 'Laba bersih', f: function (m) { return typeof m.labaBersih === 'number' ? rp(m.labaBersih) : '–'; },
      merah: function (m) { return m.labaBersih < 0; }, b: 'labaBersih'},
    minyak: {l: 'Minyak dihasilkan', f: function (m) { return ang(m.minyak) + ' kg'; }, b: 'minyak'},
    minyakPerSulingan: {l: 'Minyak per sulingan', f: function (m) { return m.minyakPerSulingan === null ? '–' : ang(m.minyakPerSulingan, 3) + ' kg'; }},
    sulingan: {l: 'Sulingan', f: function (m) { return ang(m.sulingan, 0) + ' kali'; }, b: 'sulingan'},
    rendemen: {l: 'Rendemen', f: function (m) { return m.rendemen === null || m.rendemen === undefined ? '–' : ang(m.rendemen * 100, 2) + '%'; }, b: 'rendemen'},
    bahanKg: {l: 'Bahan masuk', f: function (m) { return ang(m.bahanKg, 0) + ' kg'; }},
    hargaBahan: {l: 'Harga bahan/kg', f: function (m) { return rp(m.hargaBahan); }},
    biayaPerKg: {l: 'Biaya per kg minyak', f: function (m) { return rp(m.biayaPerKg); }},
    totalUpah: {l: 'Total upah', f: function (m) { return rp(m.totalUpah); }},
    belumLunas: {l: 'Belum lunas', f: function (m) { return rp(m.belumLunas); }, merah: function (m) { return m.belumLunas > 0; }},
    hariKosong: {l: 'Hari alat kosong', f: function (m) { return ang(m.hariKosong, 0) + ' hari'; }, merah: function (m) { return m.hariKosong >= 2; }}
  };
  var URUT_ANGKA = ['penjualan', 'laba', 'labaBersih', 'minyak', 'minyakPerSulingan', 'sulingan', 'rendemen', 'bahanKg', 'hargaBahan', 'biayaPerKg', 'totalUpah', 'belumLunas', 'hariKosong'];

  function tampilanPusat() {
    var t = Object.assign(salin(TAMPILAN_BAWAAN), (konfig && konfig.tampilan) || {});
    ['menu', 'ringkasAngka'].forEach(function (k) { if (!Array.isArray(t[k])) t[k] = salin(TAMPILAN_BAWAAN[k]); });
    ['namaMenu', 'form'].forEach(function (k) { if (!t[k] || typeof t[k] !== 'object') t[k] = {}; });
    // Angka baru (3.17: Laba bersih) ikut tampil di Beranda sekali, sesudah Laba usaha, kecuali pemilik sudah pernah mengaturnya.
    var kenal = Array.isArray(t.kenalAngka) ? t.kenalAngka : [];
    if (kenal.indexOf('labaBersih') < 0 && t.ringkasAngka.indexOf('labaBersih') < 0) {
      var iLaba = t.ringkasAngka.indexOf('laba');
      t.ringkasAngka.splice(iLaba >= 0 ? iLaba + 1 : t.ringkasAngka.length, 0, 'labaBersih');
    }
    return t;
  }
  function tampilanHp() { return ambil('tampilanHp', {huruf: '', mode: ''}); }
  function tampilanAktif() {
    var t = drafTampilan ? Object.assign(salin(TAMPILAN_BAWAAN), drafTampilan) : tampilanPusat();
    var hp = tampilanHp();
    if (hp.huruf) t.huruf = hp.huruf;
    if (hp.mode) t.mode = hp.mode;
    return t;
  }

  function hexKeRgb(h) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbKeHex(c) { return '#' + c.map(function (x) { return ('0' + Math.round(Math.max(0, Math.min(255, x))).toString(16)).slice(-2); }).join(''); }
  function campur(a, b, t) {
    var x = hexKeRgb(a), y = hexKeRgb(b);
    if (!x || !y) return a;
    return rgbKeHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; }));
  }
  function terangnya(h) {
    var c = hexKeRgb(h) || [0, 0, 0];
    var l = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  function teksDi(h) { return terangnya(h) > 0.21 ? '#1C2420' : '#FFFFFF'; }

  var mediaGelap = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function terapkanTampilan() {
    var t = tampilanAktif();
    var r = document.documentElement;
    if (t.mode === 'terang') r.setAttribute('data-theme', 'light');
    else if (t.mode === 'gelap') r.setAttribute('data-theme', 'dark');
    else r.removeAttribute('data-theme');
    var gelap = t.mode === 'gelap' || (t.mode !== 'terang' && !!(mediaGelap && mediaGelap.matches));
    var kepala = hexKeRgb(t.kepala) ? t.kepala : TAMPILAN_BAWAAN.kepala;
    var aksen = hexKeRgb(t.aksen) ? t.aksen : TAMPILAN_BAWAAN.aksen;
    if (gelap) { kepala = campur(kepala, '#000000', 0.35); aksen = campur(aksen, '#FFFFFF', 0.3); }
    var s = r.style;
    s.setProperty('--kepala', kepala);
    s.setProperty('--di-kepala', teksDi(kepala));
    s.setProperty('--aksen', aksen);
    s.setProperty('--di-aksen', teksDi(aksen));
    s.setProperty('--aksen-muda', campur(aksen, gelap ? '#1A211D' : '#FFFFFF', gelap ? 0.78 : 0.86));
    r.setAttribute('data-huruf', t.huruf || 'normal');
    r.setAttribute('data-sudut', t.sudut || 'bulat');
    r.setAttribute('data-kepadatan', t.kepadatan || 'lega');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', kepala);
    try { if (window.SembadaAndroid && window.SembadaAndroid.warnaBilah) window.SembadaAndroid.warnaBilah(kepala); } catch (e) { /* abaikan */ }
  }
  if (mediaGelap && mediaGelap.addEventListener) mediaGelap.addEventListener('change', terapkanTampilan);

  function labelTab(tab, t) {
    t = t || tampilanAktif();
    var n = (t.namaMenu || {})[FORM[tab].kunci];
    return n && String(n).trim() ? String(n).trim() : tab;
  }
  function menuTerurut(t) {
    t = t || tampilanAktif();
    var urut = (t.menu || []).map(function (m) { return m.k; });
    var posisi = function (tab) { var i = urut.indexOf(FORM[tab].kunci); return i < 0 ? 100 + URUTAN_TAB.indexOf(tab) : i; };
    return URUTAN_TAB.slice().sort(function (a, b) { return posisi(a) - posisi(b); }).map(function (tab) {
      var m = (t.menu || []).filter(function (x) { return x.k === FORM[tab].kunci; })[0];
      return {tab: tab, k: FORM[tab].kunci, label: labelTab(tab, t), tampil: !m || m.tampil !== false};
    });
  }
  function kunciB(b) { return b.k || b.h; }
  function bidangUrut(tab, t) {
    t = t || tampilanAktif();
    var f = (t.form || {})[FORM[tab].kunci] || {};
    var urut = f.urutan || [], semb = f.sembunyi || [];
    var asli = FORM[tab].bidang.filter(function (b) { return !b.hanya || b.hanya(); });
    // Bidang yang belum ada di urutan tersimpan (bidang baru) ditaruh tepat sesudah bidang sebelumnya di formulir asli.
    var posisi = function (b) {
      var i = urut.indexOf(kunciB(b));
      if (i >= 0) return i;
      var j = asli.indexOf(b);
      if (!urut.length) return j;
      for (var p = j - 1; p >= 0; p--) { var x = urut.indexOf(kunciB(asli[p])); if (x >= 0) return x + (j - p) / 100; }
      return -1 + j / 100;
    };
    return asli.slice().sort(function (a, b) { return posisi(a) - posisi(b); }).map(function (b) {
      return {b: b, tampil: b.wajib !== false || semb.indexOf(kunciB(b)) < 0};
    });
  }
  function bidangTampil(tab) { return bidangUrut(tab).filter(function (x) { return x.tampil; }).map(function (x) { return x.b; }); }

  // ------------------------------------------------------------ definisi formulir
  // h = judul kolom di Google Sheet (harus sama persis). k = bidang khusus (kisi alat / orang).
  var FORM = {
    'Ambil Bahan': {
      kunci: 'ambil', ikon: 'daun', ket: 'Satu isian untuk satu trip.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'centang', h: 'Pengumpul', sumber: 'pengumpul', lainnya: true, bantuan: 'Pilih semua yang ikut trip ini.'},
        {j: 'centang', h: 'Daerah', daftar: 'Daerah', lainnya: true},
        {j: 'pilih', h: 'Kondisi bahan', daftar: 'Kondisi bahan'},
        {j: 'desimal', h: 'Berat bahan (kg)', ribuan: true, bantuan: 'Hasil timbang, contoh 1075.'},
        {j: 'rupiah', h: 'Uang dibawa (Rp)'},
        {j: 'rupiah', h: 'Uang sisa (Rp)', bantuan: 'Uang yang kembali setelah beli bahan.'},
        {j: 'rupiah', h: 'Biaya lain di jalan (Rp)', bawaan: '0', bantuan: 'Es, tali rafia, tambal ban. Isi 0 kalau tidak ada.'},
        {j: 'teks', h: 'Keterangan biaya lain', wajib: false},
        {j: 'paragraf', h: 'Keterangan', wajib: false, bantuan: 'Isi kalau ada yang tidak seperti biasa: harga bahan naik, bahan basah, ganti daerah, pikap bermasalah.'}
      ],
      pratinjau: function (n) {
        if (n['Uang dibawa (Rp)'] === undefined) return null;
        var beli = (n['Uang dibawa (Rp)'] || 0) - (n['Uang sisa (Rp)'] || 0) - (n['Biaya lain di jalan (Rp)'] || 0);
        var baris = ['Uang beli bahan: ' + rp(beli)];
        if (n['Berat bahan (kg)'] > 0) baris.push('Harga bahan per kg: ' + rp(beli / n['Berat bahan (kg)']));
        return baris;
      },
      cek: function (n) {
        var s = [];
        if (n['Uang sisa (Rp)'] > n['Uang dibawa (Rp)']) s.push(['Uang sisa (Rp)', 'Uang sisa lebih besar dari uang yang dibawa.']);
        if (n['Berat bahan (kg)'] === 0) s.push(['Berat bahan (kg)', 'Berat tidak boleh 0.']);
        return s;
      }
    },
    'Produksi Suling': {
      kunci: 'suling', ikon: 'api', ket: 'Sekali sehari untuk semua alat suling.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'gridAlat', k: '_alat', label: 'Alat suling', bantuan: 'Isi jumlah sulingan tiap alat. Alat yang tidak jalan pilih 0.'},
        {j: 'paragraf', h: 'Keterangan', wajib: false, bantuan: 'Isi kalau ada alat rusak, bahan habis, bahan basah, atau hujan.'}
      ],
      susun: susunProduksi,
      pratinjau: function (n, s) {
        if (!s || !s.baris.length) return null;
        var total = 0, upah = 0, jalan = 0;
        s.baris.forEach(function (r) { total += r['Jumlah sulingan']; upah += upahSuling(r['Operator'], r['Jumlah sulingan']); if (r['Jumlah sulingan'] > 0) jalan++; });
        var t = ['Total ' + total + ' sulingan dari ' + jalan + ' alat yang jalan'];
        if (lihatUpah()) t.push('Upah borongan hari ini: ' + rp(upah));
        return t;
      },
      baris: function (r) {
        return [r['Alat suling'], r['Jumlah sulingan'] + ' sulingan' + (r['Operator'] ? ' · ' + r['Operator'] : '') + (r['Kondisi alat'] ? ' · ' + r['Kondisi alat'] : '')];
      }
    },
    'Laporan Suling': {
      kunci: 'laporan', ikon: 'api', ket: 'Diisi tim suling setiap hari setelah nyuling.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal', bantuan: 'Hari terisi otomatis dari tanggal.'},
        {j: 'centang', h: 'Anggota tim', sumber: 'anggotaSuling', lainnya: true, awal: anggotaSuling,
          bantuan: 'Yang ikut nyuling hari ini. Hapus centang yang tidak masuk. Ada pengganti? Tulis di Lainnya.'},
        {j: 'pilih', h: 'Jumlah suling', opsi: ['0', '1', '2', '3'], lainnya: true, angka: true, satuan: 'x suling',
          bantuan: 'Berapa kali suling hari ini. 0 = alat tidak jalan.'},
        {j: 'pilih', h: 'Kondisi bahan', daftar: 'Kondisi bahan', wajib: jalanSuling},
        {j: 'jam', h: 'Mulai nyuling', wajib: jalanSuling},
        {j: 'jam', h: 'Selesai nyuling', wajib: jalanSuling, bantuan: 'Selesai lewat tengah malam? Tulis jamnya saja, lama nyuling dihitung otomatis.'},
        {j: 'centang', h: 'Kondisi alat', daftar: 'Kondisi alat', lainnya: true, wajib: jalanSuling},
        {j: 'paragraf', h: 'Keterangan', wajib: false,
          bantuan: 'Catatan lapangan yang perlu ditindaklanjuti: kayu bakar menipis, bahan kurang, alat perlu diperbaiki, hujan.'}
      ],
      pratinjau: function (n) {
        var t = [];
        if (n['Tanggal']) t.push('Hari: ' + namaHari(n['Tanggal']) + ', ' + tglIndo(n['Tanggal']));
        var lama = lamaSuling(n['Mulai nyuling'], n['Selesai nyuling']);
        if (lama) {
          var x = 'Lama nyuling: ' + teksLama(lama) + (menitJam(n['Selesai nyuling']) < menitJam(n['Mulai nyuling']) ? ' (selesai lewat tengah malam)' : '');
          if (n['Jumlah suling'] > 0) x += ', rata-rata ' + teksLama(Math.round(lama / n['Jumlah suling'])) + ' per sulingan';
          t.push(x);
        }
        return t.length ? t : null;
      },
      cek: function (n) {
        var s = [];
        if (n['Jumlah suling'] > 20) s.push(['Jumlah suling', 'Jumlah suling terlalu besar. Periksa lagi.']);
        if (n['Jumlah suling'] === 0 && !n['Keterangan']) s.push(['Keterangan', 'Tulis kenapa tidak nyuling, contoh: bahan habis atau ketel bocor.']);
        if (lamaSuling(n['Mulai nyuling'], n['Selesai nyuling']) === 0) s.push(['Selesai nyuling', 'Jam selesai sama dengan jam mulai.']);
        return s;
      }
    },
    'Saring Minyak': {
      kunci: 'saring', ikon: 'tetes', ket: 'Setiap kali menyaring minyak.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal saring'},
        {j: 'angka', h: 'Jumlah sulingan yang disaring', bantuan: 'Berapa kali suling sejak saringan terakhir. Isi 0 kalau ini minyak yang dikumpulkan dari sisa saringan (endapan, kain saring, wadah).'},
        {j: 'desimal', h: 'Minyak (kg)', bantuan: 'Contoh 3,28 atau 3.28.'},
        {j: 'desimal', h: 'Hidrosol diambil (liter)', wajib: false},
        // Minyak dari sisa saringan (0 sulingan): kondisi bahan & alat boleh kosong.
        {j: 'pilih', h: 'Kondisi bahan', daftar: 'Kondisi bahan', wajib: bukanSisaSaringan},
        {j: 'centang', h: 'Kondisi alat', daftar: 'Kondisi alat', lainnya: true, wajib: bukanSisaSaringan},
        {j: 'desimal', h: 'Stok minyak di gudang (kg)', wajib: false, bantuan: 'Timbang semua minyak yang ada setelah disaring.'},
        {j: 'paragraf', h: 'Keterangan', wajib: false, bantuan: 'Isi kalau minyak lebih sedikit, bahan terlalu kering atau basah, alat rusak, atau minyak dicampur. Untuk minyak dari sisa saringan, tulis asalnya.'}
      ],
      pratinjau: function (n) {
        if (n['Jumlah sulingan yang disaring'] === 0 && n['Minyak (kg)'] !== undefined) {
          return ['Minyak dari sisa saringan: ' + ang(n['Minyak (kg)'], 2) + ' kg menambah stok dan minyak dihasilkan minggu ini, tanpa menambah jumlah sulingan.'];
        }
        if (!(n['Jumlah sulingan yang disaring'] > 0) || n['Minyak (kg)'] === undefined) return null;
        return ['Minyak per sulingan: ' + ang(n['Minyak (kg)'] / n['Jumlah sulingan yang disaring'], 3) + ' kg'];
      },
      cek: function (n) {
        return n['Jumlah sulingan yang disaring'] === 0 && !n['Keterangan'] ? [['Keterangan', 'Tulis asal minyaknya, contoh: kumpulan sisa saringan minggu ini.']] : [];
      }
    },
    'Absensi': {
      kunci: 'absensi', ikon: 'orang', ket: 'Sekali sehari untuk semua karyawan.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'gridOrang', k: '_orang', label: 'Pekerjaan hari ini', bantuan: 'Tim suling: pilih 1x, 2x, atau 3x suling sesuai jumlah sulingan hari itu; upahnya dari Tarif Upah. Kerja lain = pekerjaan dengan upah khusus.'},
        {j: 'kerjaLain', k: '_kerjaLain', label: 'Kerja lain dengan upah khusus', wajib: false},
        {j: 'paragraf', h: 'Keterangan', wajib: false, bantuan: 'Isi kalau ada yang izin, sakit, pulang lebih awal, ketel tidak jalan, atau hujan.'}
      ],
      susun: susunAbsensi,
      pratinjau: function (n, s) {
        if (!s || !s.baris.length) return null;
        var total = 0, masuk = 0;
        s.baris.forEach(function (r) {
          if (r['Pekerjaan']) { total += upahTarif(r['Pekerjaan']); if (tarifMasuk(r['Pekerjaan'])) masuk++; }
          total += r['Upah kerja lain (Rp)'] || 0;
        });
        return lihatUpah() ? [masuk + ' orang/regu kerja', 'Perkiraan upah absensi & kerja lain: ' + rp(total)] : [masuk + ' orang/regu kerja'];
      },
      baris: function (r) {
        var t = [];
        if (r['Pekerjaan']) t.push(r['Pekerjaan']);
        if (r['Pekerjaan lain']) t.push(r['Pekerjaan lain'] + ' ' + rp(r['Upah kerja lain (Rp)']));
        return [r['Nama'], t.join(' · ')];
      }
    },
    'Penjualan': {
      kunci: 'jual', ikon: 'keranjang', ket: 'Satu isian untuk satu produk.',
      bidang: [
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'pilih', h: 'Pembeli', daftar: 'Pembeli', lainnya: true},
        {j: 'pilih', h: 'Produk', sumber: 'produk'},
        {j: 'desimal', h: 'Jumlah', bantuan: 'kg untuk minyak, liter untuk hidrosol.'},
        {j: 'rupiah', h: 'Harga satuan (Rp)', bantuan: 'Harga per kg atau per liter. Terisi otomatis dari harga biasa produk.'},
        {j: 'pilih', h: 'Status bayar', daftar: 'Status bayar'},
        {j: 'teks', h: 'Pengiriman', wajib: false},
        {j: 'paragraf', h: 'Keterangan', wajib: false, bantuan: 'Isi kalau harga beda dari biasanya, dibayar sebagian, atau ada potongan.'}
      ],
      pratinjau: function (n) {
        if (!(n['Jumlah'] > 0) || !(n['Harga satuan (Rp)'] > 0)) return null;
        var p = cariInduk('Produk', 'Produk', n['Produk']);
        return [ang(n['Jumlah']) + ' ' + (p ? p.nilai['Satuan'] : '') + ' × ' + rp(n['Harga satuan (Rp)']) + ' = ' + rp(n['Jumlah'] * n['Harga satuan (Rp)'])];
      },
      cek: function (n) {
        var s = [];
        if (n['Jumlah'] === 0) s.push(['Jumlah', 'Jumlah tidak boleh 0.']);
        if (n['Harga satuan (Rp)'] === 0) s.push(['Harga satuan (Rp)', 'Harga tidak boleh 0.']);
        return s;
      }
    },
    'Kas': {
      kunci: 'kas', ikon: 'dompet', ket: 'Uang keluar atau masuk di luar bahan, upah, dan penjualan.',
      // Pemilik (API 3.18+): jenis catatan "Pindah uang" dan pilihan uang usaha / uang pribadi.
      mode: {h: 'Jenis', bawaan: JENIS_KAS[0], preset: {pindah: JENIS_KAS[1]}},
      bidang: [
        {j: 'pilih', h: 'Jenis', label: 'Jenis catatan', opsi: JENIS_KAS, hanya: dukungDompet, kunciMode: true},
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'pilih', h: 'Pindahkan', opsi: ARAH_PINDAH, mode: [JENIS_KAS[1]], hanya: dukungDompet,
          bantuan: 'Contoh: gaji Mas setiap Sabtu = uang usaha → uang pribadi. Uangnya boleh tetap di tempat yang sama, ini catatan saja.'},
        {j: 'daftar', h: 'Kategori', sumber: 'kategori', mode: [JENIS_KAS[0]]},
        {j: 'rupiah', h: 'Jumlah (Rp)'},
        {j: 'pilih', h: 'Dompet', label: 'Pakai uang', opsi: LABEL_DOMPET, mode: [JENIS_KAS[0]], hanya: dukungDompet,
          bantuan: 'Uang siapa yang dipakai. Kategori pribadi otomatis uang pribadi; yang lain uang usaha.'},
        {j: 'teks', h: 'Keterangan', wajib: function (n) { return n['Jenis'] !== JENIS_KAS[1]; },
          bantuan: 'Untuk apa uangnya, contoh: kayu bakar 1 pikap, atau gaji mingguan.'}
      ],
      pratinjau: function (n) {
        if (n['Jenis'] === JENIS_KAS[1]) {
          if (!n['Pindahkan'] || !(n['Jumlah (Rp)'] > 0)) return null;
          return [n['Pindahkan'] + ': ' + rp(n['Jumlah (Rp)']), 'Tidak mengubah laba. Hanya memindahkan catatan uang.'];
        }
        if (!n['Kategori'] || !(n['Jumlah (Rp)'] > 0)) return null;
        var k = cariInduk('Kategori Kas', 'Kategori', n['Kategori']);
        var masuk = k && k.nilai['Arah'] === 'Masuk';
        return [(masuk ? 'Uang masuk ' : 'Uang keluar ') + rp(n['Jumlah (Rp)']) + (n['Dompet'] ? (masuk ? ' ke ' : ' dari ') + n['Dompet'].toLowerCase() : '')];
      },
      cek: function (n) { return n['Jumlah (Rp)'] === 0 ? [['Jumlah (Rp)', 'Jumlah tidak boleh 0.']] : []; },
      // Isian formulir → yang dikirim ke API. Pindah uang dikirim sebagai jenis 'pindah' (tab Pindah Uang).
      keKirim: function (n) {
        if (n['Jenis'] === JENIS_KAS[1]) {
          return {jenis: 'pindah', nilai: {'Tanggal': n['Tanggal'], 'Dari': n['Pindahkan'] === ARAH_PINDAH[1] ? 'Pribadi' : 'Usaha',
            'Jumlah (Rp)': n['Jumlah (Rp)'], 'Keterangan': n['Keterangan'] || ''}};
        }
        var x = {'Tanggal': n['Tanggal'], 'Kategori': n['Kategori'], 'Jumlah (Rp)': n['Jumlah (Rp)'], 'Keterangan': n['Keterangan'] || ''};
        if (n['Dompet']) x['Dompet'] = n['Dompet'] === LABEL_DOMPET[1] ? 'Pribadi' : 'Usaha';
        return {nilai: x};
      },
      // Catatan dari Riwayat → isian formulir (mode ubah).
      keFormulir: function (v) {
        var x = {};
        Object.keys(v).forEach(function (k) { x[k] = v[k]; });
        if (v['Jenis'] === JENIS_KAS[1]) { x['Pindahkan'] = v['Dari'] === 'Pribadi' ? ARAH_PINDAH[1] : ARAH_PINDAH[0]; delete x['Kategori']; delete x['Dompet']; }
        else { x['Jenis'] = JENIS_KAS[0]; if (v['Dompet']) x['Dompet'] = v['Dompet'] === 'Pribadi' ? LABEL_DOMPET[1] : LABEL_DOMPET[0]; }
        return x;
      }
    }
  };

  // Formulir ubah satu baris untuk catatan yang diisi bersama (per alat / per orang).
  var FORM_UBAH = {
    'Produksi Suling': [
      {j: 'tanggal', h: 'Tanggal'},
      {j: 'pilih', h: 'Alat suling', sumber: 'alatSemua'},
      {j: 'pilih', h: 'Operator', sumber: 'operator', wajib: false, kosong: 'Tanpa operator'},
      {j: 'angka', h: 'Jumlah sulingan'},
      {j: 'pilih', h: 'Kondisi alat', daftar: 'Kondisi alat', wajib: false, kosong: 'Tidak diisi'},
      {j: 'paragraf', h: 'Keterangan', wajib: false}
    ],
    'Absensi': [
      {j: 'tanggal', h: 'Tanggal'},
      {j: 'pilih', h: 'Nama', sumber: 'karyawanSemua'},
      {j: 'pilih', h: 'Pekerjaan', sumber: 'tarifSemua', bantuan: 'Upahnya dihitung ulang dari Tarif Upah, kecuali kerja lain.'},
      {j: 'teks', h: 'Pekerjaan lain', wajib: false, bantuan: 'Hanya untuk pekerjaan "Kerja lain".'},
      {j: 'pilih', h: 'Kerja lain untuk', daftar: 'Kerja lain untuk', wajib: false, kosong: 'Tidak diisi'},
      {j: 'rupiah', h: 'Upah (Rp)', label: 'Upah kerja lain (Rp)', wajib: false, bantuan: 'Hanya untuk kerja lain. Pekerjaan lain upahnya dari tarif.'},
      {j: 'paragraf', h: 'Keterangan', wajib: false}
    ]
  };

  function tabDariKunci(k) { return URUTAN_TAB.filter(function (t) { return FORM[t].kunci === k; })[0]; }

  // Menyusun baris Produksi Suling dari kisi alat.
  function susunProduksi(mentah) {
    var g = mentah['_alat'] || {};
    var baris = [], salah = [];
    Object.keys(g).forEach(function (nama) {
      var v = g[nama];
      if (v.n === '' || v.n === undefined) return;
      var n = angkaBulat(v.n);
      if (isNaN(n)) { salah.push(['_alat|' + nama, 'Tulis jumlah sulingan dengan angka.']); return; }
      if (n > 0 && !v.op) { salah.push(['_alat|' + nama, 'Pilih operatornya.']); return; }
      var r = {'Alat suling': nama, 'Jumlah sulingan': n};
      if (v.op) r['Operator'] = v.op;
      if (v.k) r['Kondisi alat'] = v.k;
      baris.push(r);
    });
    if (!baris.length && !salah.length) salah.push(['_alat', 'Isi minimal satu alat suling.']);
    return {baris: baris, salah: salah};
  }

  // Menyusun baris Absensi dari kisi orang dan kerja lain.
  function susunAbsensi(mentah) {
    var g = mentah['_orang'] || {}, kl = mentah['_kerjaLain'] || {};
    var per = {}, urut = [], salah = [];
    var orang = function (nama) { if (!per[nama]) { per[nama] = {'Nama': nama}; urut.push(nama); } return per[nama]; };
    Object.keys(g).forEach(function (nama) { if (g[nama] && g[nama] !== KERJA_LAIN) orang(nama)['Pekerjaan'] = g[nama]; });
    Object.keys(g).forEach(function (nama) {
      if (g[nama] === KERJA_LAIN && !(kl.ada === 'Ya' && (kl.siapa || []).indexOf(nama) >= 0)) {
        salah.push(['_orang|' + nama, 'Isi pekerjaan dan upah ' + nama + ' di bagian "Kerja lain" di bawah.']);
      }
    });
    if (kl.ada === 'Ya') {
      var kerja = String(kl.kerja || '').trim();
      if (!kerja) salah.push(['_kerjaLain', 'Tulis pekerjaannya.']);
      if (!kl.untuk && pilihanDaftar('Kerja lain untuk').length) salah.push(['_kerjaLain', 'Pilih kerja lain ini untuk apa.']);
      if (!(kl.siapa || []).length) salah.push(['_kerjaLain', 'Pilih siapa saja yang ikut.']);
      (kl.siapa || []).forEach(function (nama) {
        var u = angkaBulat((kl.upah || {})[nama]);
        if (isNaN(u) || u <= 0) { salah.push(['_kerjaLain', 'Isi upah kerja lain untuk ' + nama + '.']); return; }
        var r = orang(nama);
        r['Pekerjaan lain'] = kerja;
        r['Upah kerja lain (Rp)'] = u;
        if (kl.untuk) r['Kerja lain untuk'] = kl.untuk;
      });
    }
    var baris = urut.map(function (n) { return per[n]; });
    var ket = String(mentah['Keterangan'] || '').trim();
    if (!baris.length && !salah.length && !ket) salah.push(['_orang', 'Isi minimal satu orang (atau tulis keterangan saja).']);
    return {baris: baris, salah: salah};
  }

  // ------------------------------------------------------------ antrian kirim
  function simpanAntrian() { simpan('antrian', antrian); perbaruiLencana(); }

  // Perubahan dari lembar (hitung uang, bayar upah, atur stok, bon, kontak, ubah/hapus di Riwayat) juga lewat antrian (3.19):
  // layar langsung berubah memakai perkiraan di HP, pengiriman jalan di belakang (menunggu sinyal kalau perlu), lalu data
  // dari server menggantikan perkiraannya. item: {id, aksi, data, label, ringkas, kelompok, tab?}.
  function antriAksi(aksi, data, info) {
    info = info || {};
    var item = {id: idBaru(), aksi: aksi, data: data, label: info.label || 'Perubahan', ringkas: info.ringkas || '', kelompok: info.kelompok || aksi,
      waktu: Date.now(), status: 'menunggu'};
    if (info.tab) item.tab = info.tab;
    antrian.push(item);
    simpanAntrian(); perbaruiStatus(); ringkasanBasi();
    setTimeout(kirimAntrian, 0);
    return item;
  }
  // Masih ada perubahan kelompok ini yang belum terkirim (data dari server belum memuatnya).
  function tungguKelompok(k) { return antrian.some(function (a) { return a.aksi && a.kelompok === k; }); }
  function pesanTunggu(k) {
    var n = antrian.filter(function (a) { return a.aksi && a.kelompok === k; }).length;
    return n ? '<div class="pratinjau awas tunggu-kirim">' + n + ' perubahan belum terkirim. Angka di sini perkiraan sampai terkirim.</div>' : '';
  }
  function salinObj(o) { return JSON.parse(JSON.stringify(o)); }

  // Setelah aksi lembar terkirim: data terbaru dari server dipakai kalau tidak ada lagi perubahan kelompok itu yang menunggu.
  var PENERIMA = {
    uangHitung: function (r) { if (r.uang && !tungguKelompok('uang')) terimaUang(r.uang); },
    uangBayarUpah: function (r) { if (r.uang && !tungguKelompok('uang')) terimaUang(r.uang); },
    stokCatat: function (r) { terimaStok(r); },
    stokUbah: function (r) { terimaStok(r); },
    bonSimpan: function (r) { terimaBon(r); },
    bonBayar: function (r) { terimaBon(r); },
    bonBayarOrang: function (r) { terimaBon(r); },
    bonHapus: function (r) { terimaBon(r); },
    pembeliSimpan: function (r) {
      if (r.daftarBerubah) muatKonfig().catch(function () { /* daftar pilihan diperbarui saat aplikasi dibuka lagi */ });
      if (r.daftar && !tungguKelompok('pembeli')) simpan('pembeli', {daftar: r.daftar, totalSemua: r.totalSemua, jenis: r.jenis});
    },
    pembeliHapus: function (r) { if (r.daftar && !tungguKelompok('pembeli')) simpan('pembeli', {daftar: r.daftar, totalSemua: r.totalSemua, jenis: r.jenis}); },
    suplierSimpan: function (r) { if (r.daftar && !tungguKelompok('suplier')) simpan('suplier', {daftar: r.daftar}); },
    suplierHapus: function (r) { if (r.daftar && !tungguKelompok('suplier')) simpan('suplier', {daftar: r.daftar}); }
  };
  function terimaStok(r) {
    if (!r.stok || tungguKelompok('stok')) return;
    var rk = ambil('ringkasan', null);
    if (rk) { rk.stok = r.stok; simpan('ringkasan', rk); }
  }
  function terimaBon(r) {
    if (r.peringatan) toast(r.peringatan, 9000);
    if (!r.bon || tungguKelompok('bon')) return;
    simpan('bon', {bon: r.bon, jual: r.jual, cara: r.cara, kategoriKeluar: r.kategoriKeluar});
  }

  function kirimAntrian() {
    if (mengirim || !sesi || !antrian.length || akses().wajibGanti) return Promise.resolve();
    var siap = antrian.filter(function (a) { return a.status !== 'galat'; });
    if (!siap.length) return Promise.resolve();
    mengirim = true; perbaruiStatus();
    var terkirim = 0, putus = false, segar = null, tabBerubah = {};
    // Kiriman terakhir minta ringkasan & uang terbaru dihitung sekalian (API 3.19), jadi tidak perlu memuat lagi.
    var hangat = !!(konfig && konfig.fitur && konfig.fitur.banyak);
    var urut = siap.reduce(function (p, item, i) {
      return p.then(function (lanjut) {
        if (lanjut === false) return false;
        var aksi = 'simpan', data;
        if (item.aksi) { aksi = item.aksi; data = salinObj(item.data); data.idKirim = item.id; }
        else {
          data = {tab: item.tab, id: item.id, nilai: item.nilai};
          if (item.baris) data.baris = item.baris;
          if (item.jenis) data.jenis = item.jenis;
        }
        if (hangat && i === siap.length - 1) data.hangatkan = true;
        return panggil(aksi, data).then(function (r) {
          if (r && r.ok) {
            antrian = antrian.filter(function (a) { return a.id !== item.id; });
            terkirim++; simpanAntrian();
            if (item.tab) tabBerubah[item.tab] = 1;
            if (item.kelompok === 'bon') tabBerubah['Kas'] = 1;   // bon ikut tercatat di Kas
            if (r.segar) segar = r.segar;
            if (item.aksi && PENERIMA[item.aksi]) { try { PENERIMA[item.aksi](r, item); } catch (e) { /* data dimuat ulang nanti */ } }
            return true;
          }
          if (r && (r.kode === 'SESI' || r.kode === 'GANTI')) return false;
          item.status = 'galat'; item.galat = (r && r.galat) || 'Ditolak server.';
          if (/tidak dikenal/i.test(item.galat)) item.galat = PESAN_API_LAMA;
          simpanAntrian(); return true;
        }, function (e) {
          if (e.jaringan) { putus = true; return false; }
          item.status = 'galat'; item.galat = e.message; simpanAntrian(); return true;
        });
      });
    }, Promise.resolve(true));
    return urut.then(function () {
      mengirim = false;
      if (terkirim) {
        toastSusul(terkirim === 1 ? 'Terkirim ke Google Sheet.' : terkirim + ' catatan terkirim ke Google Sheet.');
        if (segar && !antrian.some(function (a) { return a.status !== 'galat'; })) terimaSegar(segar);
        else segarkanRingkasanBeranda();
        segarkanLayarNanti();
        // Riwayat tab yang berubah diperbarui di belakang (yang sedang dibuka memuat sendiri).
        var tabs = Object.keys(tabBerubah).filter(function (t) { return FORM[t] && location.hash !== '#/terbaru/' + FORM[t].kunci; });
        if (tabs.length) sinkronLatar({tabs: tabs});
      }
      perbaruiStatus();
      if (location.hash === '#/antrian') tampilkan();
      // Yang masuk antrian selama mengirim ikut dikirim.
      if (!putus && antrian.some(function (a) { return a.status !== 'galat' && siap.indexOf(a) < 0; })) return kirimAntrian();
    });
  }

  // Kotak masih menampilkan "belum terkirim" padahal datanya sudah dari server: digambar ulang.
  function adaTandaTunggu(el) { return !!el.querySelector('.label-tunggu'); }
  // Ringkasan & uang yang dikirim balik bersama kiriman terakhir: langsung dipakai di Beranda.
  function terimaSegar(sg) {
    if (sg.ringkasan && sg.ringkasan.ok) {
      var h = terimaRingkasan(sg.ringkasan);
      var k = document.getElementById('kotak-ringkas');
      if (k && (!h.sama || adaTandaTunggu(k))) k.innerHTML = htmlRingkasMini(h.r);
    }
    if (sg.uang) {
      var hu = terimaUang(sg.uang);
      var ku = document.getElementById('kotak-uang');
      if (ku && (!hu.sama || adaTandaTunggu(ku))) ku.innerHTML = htmlUang(hu.u);
    }
  }

  function perbaruiLencana() {
    var el = document.querySelector('.nav .lencana');
    var n = antrian.length;
    if (el) { el.textContent = n; el.hidden = !n; }
  }

  function htmlStatus() {
    var galat = antrian.filter(function (a) { return a.status === 'galat'; }).length;
    var tunggu = antrian.length - galat;
    if (galat) return '<button class="status galat" data-ke="#/antrian">' + ikon('awan') + galat + ' catatan gagal dikirim. Ketuk untuk melihat.</button>';
    if (tunggu) {
      var teks = mengirim ? 'Mengirim ' + tunggu + ' catatan…' : (navigator.onLine ? tunggu + ' catatan menunggu dikirim.' : 'Tanpa sinyal. ' + tunggu + ' catatan tersimpan di HP.');
      return '<button class="status tunggu" data-ke="#/antrian">' + ikon('awan') + esc(teks) + '</button>';
    }
    return '<div class="status aman">' + ikon('centang', 2.4) + 'Semua catatan sudah terkirim.</div>';
  }
  function perbaruiStatus() {
    var el = document.getElementById('kotak-status');
    if (el) el.innerHTML = htmlStatus();
    perbaruiLencana();
  }

  // ------------------------------------------------------------ kerangka layar
  function kerangka(judul, sub, isi, opsi) {
    opsi = opsi || {};
    var t = tampilanAktif();
    var kiri = opsi.kembali ? '<button class="tombol-ikon" data-ke="' + opsi.kembali + '" aria-label="Kembali">' + ikon('kembali', 2.2) + '</button>'
      : (t.logo !== false ? '<img class="logo-kecil" src="' + esc(logoSrc()) + '" alt="">' : '');
    var kanan = opsi.kanan || (opsi.muat ? '<button class="tombol-ikon" id="tombol-muat" aria-label="Muat ulang">' + ikon('muat') + '</button>' : '');
    // Lebar isi di layar lebar (tablet/landscape): 'penuh' untuk layar ringkasan & daftar, 'sedang' untuk pengaturan,
    // 'form' untuk formulir dua kolom. Di HP semuanya tetap satu kolom.
    var lebar = opsi.lebar || (opsi.tanpaNav ? 'sedang' : 'penuh');
    var html = '<header class="kepala">' + kiri + '<h1>' + esc(judul) + (sub ? '<span class="kecil">' + esc(sub) + '</span>' : '') + '</h1>' + kanan + '</header>' +
      '<main class="isi lebar-' + lebar + '">' + isi + '</main>';
    if (!opsi.tanpaNav) html += navBawah(opsi.aktif);
    app.className = opsi.tanpaNav ? '' : 'ada-nav';
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }

  function navBawah(aktif) {
    var item = [['#/', 'Beranda', 'rumah', 'beranda']];
    if (admin()) item.push(['#/ringkasan', 'Ringkasan', 'grafik', 'ringkasan']);
    item.push(['#/terbaru', 'Riwayat', 'jam', 'terbaru']);
    if (admin()) item.push(['#/kelola', 'Kelola', 'atur', 'kelola']);
    item.push(['#/akun', 'Akun', 'akun', 'akun']);
    // Logo di bagian atas navigasi samping (hanya tampil di layar lebar).
    var logo = tampilanAktif().logo !== false ? '<img class="logo-kecil nav-logo" src="' + esc(logoSrc()) + '" alt="">' : '';
    return '<nav class="nav" aria-label="Menu utama">' + logo + item.map(function (i) {
      var lencana = i[3] === 'beranda' ? '<span class="lencana"' + (antrian.length ? '' : ' hidden') + '>' + antrian.length + '</span>' : '';
      return '<a href="' + i[0] + '" class="' + (aktif === i[3] ? 'aktif' : '') + '">' + ikon(i[2]) + i[1] + lencana + '</a>';
    }).join('') + '</nav>';
  }

  // Layar dimuat ulang setelah antrian terkirim; kalau ada lembar terbuka, ditunda sampai lembarnya ditutup.
  var layarBasi = false;
  function segarkanLayarNanti() {
    if (!segarkanLayar) return;
    if (!document.querySelector('.tirai')) { layarBasi = false; segarkanLayar(); return; }
    if (!layarBasi) {
      layarBasi = true;
      var amati = new MutationObserver(function () {
        if (document.querySelector('.tirai')) return;
        amati.disconnect();
        if (layarBasi) { layarBasi = false; if (segarkanLayar) segarkanLayar(); }
      });
      amati.observe(document.body, {childList: true});
    }
  }

  function bukaLembar(html) {
    var div = document.createElement('div');
    div.className = 'tirai';
    div.innerHTML = '<div class="lembar" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(div);
    div.addEventListener('click', function (ev) { if (ev.target === div) div.remove(); });
    return div;
  }

  // ------------------------------------------------------------ layar: masuk & sandi
  function layarMasuk(pesan, namaDiketik) {
    var namaTerakhir = namaDiketik || ambil('penggunaTerakhir', '');
    app.className = '';
    app.innerHTML = '<div class="layar-masuk">' +
      '<img class="logo" src="' + esc(logoSrc()) + '" alt="Logo Sembada Karya Wangi">' +
      '<h1>' + esc(namaApp()) + '</h1>' +
      '<p>Masuk dengan nama pengguna dan sandi dari Mas Wildan. Belum pernah ganti sandi? Sandinya sama dengan PIN lama.</p>' +
      '<form id="form-masuk" class="tumpuk">' +
      '<input class="masukan" id="pengguna" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Nama pengguna" aria-label="Nama pengguna" value="' + esc(namaTerakhir) + '">' +
      '<div class="sandi-baris"><input class="masukan" id="sandi" name="password" type="password" autocomplete="current-password" placeholder="Sandi" aria-label="Sandi">' +
      '<button type="button" class="tombol kedua" id="lihat-sandi" aria-label="Tampilkan sandi">' + ikon('mata') + '</button></div>' +
      (pesan ? '<div class="galat-kartu">' + esc(pesan) + '</div>' : '') +
      '<button class="tombol utama penuh" type="submit">Masuk</button>' +
      '</form>' +
      (!API ? '<p style="margin-top:20px">Aplikasi belum tersambung ke Google Sheet.</p>' : '') +
      '</div>';
    var inPengguna = document.getElementById('pengguna'), inSandi = document.getElementById('sandi');
    (namaTerakhir ? inSandi : inPengguna).focus();
    document.getElementById('lihat-sandi').addEventListener('click', function () {
      inSandi.type = inSandi.type === 'password' ? 'text' : 'password';
    });
    document.getElementById('form-masuk').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var pengguna = inPengguna.value.trim().toLowerCase(), sandi = inSandi.value;
      if (!pengguna || !sandi) { toast('Isi nama pengguna dan sandi.'); return; }
      var tombol = ev.target.querySelector('button[type=submit]');
      tombol.disabled = true; tombol.textContent = 'Memeriksa…';
      panggil('masuk', {pengguna: pengguna, sandi: sandi}).then(function (r) {
        if (!r.ok) {
          // Server masih versi lama (masuk dengan PIN): api.gs versi 7 belum diterapkan.
          if (r.kode === 'PIN') { layarMasuk('Google Sheet belum memakai API versi 7. Mas Wildan perlu menempel api.gs versi 7 lalu Terapkan > Versi baru.', pengguna); return; }
          layarMasuk(r.galat || 'Nama pengguna atau sandi salah.', pengguna); return;
        }
        sesi = {token: r.token, akses: r.akses};
        simpan('sesi', sesi);
        simpan('penggunaTerakhir', pengguna);
        return muatKonfig().then(function () {
          location.hash = r.akses.wajibGanti ? '#/sandi' : '#/';
          tampilkan();
          kirimAntrian();
          setTimeout(function () { sinkronLatar({paksa: true}); }, 2500);
        });
      }).catch(function (e) { layarMasuk(e.message, pengguna); });
    });
  }

  function keluar(pesan, kabariServer) {
    if (kabariServer && sesi) panggil('keluar', {}).catch(function () { /* abaikan */ });
    sesi = null; buang('sesi'); buang('ringkasan'); buang('bon'); buang('uang'); buang('pembeli'); buang('suplier'); buangAwalan('terbaru.');
    sinkronWaktu = 0;
    drafTampilan = null;
    terapkanTampilan();
    layarMasuk(pesan);
  }

  function muatKonfig() {
    return panggil('config').then(terimaKonfig);
  }
  function terimaKonfig(r) {
    if (r && r.ok) {
      konfig = r; simpan('konfig', r);
      if (sesi) { sesi.akses = r.akses; simpan('sesi', sesi); }
      if (r.pengaturan && r.pengaturan.namaAplikasi) simpan('namaApp', r.pengaturan.namaAplikasi);
      terapkanTampilan();
      perbaruiLogo(r.logoTanda || '');
    }
    return r;
  }

  // Beberapa data sekaligus dalam satu permintaan (API 3.19: aksi "banyak"), supaya jeda Google hanya sekali:
  // saat aplikasi dibuka (config + ringkasan + uang) dan di Beranda (ringkasan + uang). Data yang baru saja dimuat
  // (kurang dari 1 menit) atau sedang dimuat tidak diminta lagi. Apps Script lama: dimuat satu per satu seperti dulu.
  function bisaBanyak() { return !!(konfig && konfig.fitur && konfig.fitur.banyak); }
  function muatSekaligus(opsi) {
    opsi = opsi || {};
    var mauK = !!opsi.konfig;
    var mauR = !!opsi.ringkasan && admin() && !ringkasanJalan && !(ambil('ringkasan', null) && Date.now() - ringkasanWaktu < 60000);
    var mauU = !!opsi.uang && dukungDompet() && !uangJalan && !(ambil('uang', null) && Date.now() - uangWaktu < 60000);
    if (!bisaBanyak() || (mauK ? 0 : 1) + (mauR ? 1 : 0) + (mauU ? 1 : 0) < 2) {
      var pk = mauK ? muatKonfig() : null;
      if (mauR) muatRingkasan().catch(function () {});
      if (mauU) muatUang().catch(function () {});
      return pk || Promise.resolve(null);
    }
    var minta = [];
    if (mauK) minta.push({aksi: 'config'});
    if (mauR) minta.push({aksi: 'ringkasan'});
    if (mauU) minta.push({aksi: 'uang'});
    var p = panggil('banyak', {minta: minta}).then(function (r) {
      if (!r || !r.ok || !Array.isArray(r.hasil)) throw new Error((r && r.galat) || 'Gagal memuat.');
      return r.hasil;
    });
    var ke = function (aksi) { return minta.map(function (m) { return m.aksi; }).indexOf(aksi); };
    if (mauR) {
      ringkasanJalan = p.then(function (h) { return terimaRingkasan(h[ke('ringkasan')]); });
      ringkasanJalan.then(function () { ringkasanJalan = null; }, function () { ringkasanJalan = null; });
    }
    if (mauU) {
      uangJalan = p.then(function (h) { return terimaUang(h[ke('uang')]); });
      uangJalan.then(function () { uangJalan = null; }, function () { uangJalan = null; });
    }
    return mauK ? p.then(function (h) { return terimaKonfig(h[ke('config')]); }) : p.then(function () { return null; });
  }

  // Logo diunggah pemilik dari aplikasi; disimpan di HP dan hanya diambil ulang kalau berubah.
  function perbaruiLogo(tanda) {
    if (tanda === ambil('logoTanda', '')) return Promise.resolve();
    if (!tanda) { buang('logo'); simpan('logoTanda', ''); gantiGambarLogo(); return Promise.resolve(); }
    return panggil('logo').then(function (r) {
      if (!r || !r.ok) return;
      if (r.logo) simpan('logo', r.logo); else buang('logo');
      simpan('logoTanda', r.tanda || '');
      gantiGambarLogo();
    }, function () { /* coba lagi lain kali */ });
  }
  function gantiGambarLogo() { qa(document, 'img.logo, img.logo-kecil').forEach(function (i) { i.src = logoSrc(); }); }

  function layarSandi() {
    var paksa = !!akses().wajibGanti;
    var bidang = [
      {j: 'sandi', h: 'Sandi lama', label: paksa ? 'Sandi sementara' : 'Sandi lama', tipe: 'password'},
      {j: 'sandi', h: 'Sandi baru', tipe: 'password', bantuan: 'Minimal 4 huruf atau angka. Simpan baik-baik.'},
      {j: 'sandi', h: 'Ulangi sandi baru', tipe: 'password'}
    ];
    var isi = (paksa ? '<div class="pratinjau awas">Akun ini masih memakai sandi sementara. Ganti dulu sebelum mulai mencatat.</div>' : '') +
      '<form id="formulir" novalidate>' + bidang.map(function (b, i) { return htmlBidang(b, i, {}, 'b'); }).join('') + '</form>' +
      (paksa ? '<button class="tombol kedua penuh" id="keluar-paksa" style="margin-top:8px">Keluar</button>' : '');
    kerangka('Ganti sandi', akses().nama || '', isi, {kembali: paksa ? '' : '#/akun', tanpaNav: true});
    app.insertAdjacentHTML('beforeend', '<div class="aksi-bawah"><button class="tombol utama" id="tombol-simpan" type="button">Simpan sandi baru</button></div>');
    var form = document.getElementById('formulir');
    var kp = document.getElementById('keluar-paksa');
    if (kp) kp.addEventListener('click', function () { keluar('', true); });
    document.getElementById('tombol-simpan').addEventListener('click', function () {
      var h = bacaIsian(bidang, false, 'b', form);
      var n = h.nilai, salah = h.salah;
      if (!salah.length && String(n['Sandi baru']).length < 4) salah.push(['Sandi baru', 'Minimal 4 huruf atau angka.']);
      if (!salah.length && n['Sandi baru'] !== n['Ulangi sandi baru']) salah.push(['Ulangi sandi baru', 'Tidak sama dengan sandi baru.']);
      tandaiSalah(salah, form);
      if (salah.length) return;
      var tombol = this;
      tombol.disabled = true; tombol.textContent = 'Menyimpan…';
      panggil('sandiUbah', {sandiLama: n['Sandi lama'], sandiBaru: n['Sandi baru']}).then(function (r) {
        tombol.disabled = false; tombol.textContent = 'Simpan sandi baru';
        if (!r.ok) { toast(r.galat || 'Gagal mengganti sandi.', 5000); return; }
        sesi.token = r.token; sesi.akses = r.akses; simpan('sesi', sesi);
        toast('Sandi sudah diganti.');
        location.hash = '#/';
        kirimAntrian();
      }, function (e) {
        tombol.disabled = false; tombol.textContent = 'Simpan sandi baru';
        toast(e.jaringan ? 'Perlu sinyal untuk mengganti sandi.' : e.message, 5000);
      });
    });
  }

  // ------------------------------------------------------------ layar: beranda
  function layarBeranda() {
    var t = tampilanAktif();
    var kolom = [1, 2, 3].indexOf(Number(t.beranda)) >= 0 ? Number(t.beranda) : 2;
    var menu = menuTerurut().filter(function (m) { return m.tampil && boleh(m.tab); });
    var tombol = menu.map(function (m) {
      var f = FORM[m.tab];
      return '<a class="tombol-catatan" href="#/isi/' + f.kunci + '"><span class="lingkar">' + ikon(f.ikon) + '</span>' +
        '<span class="teks-tombol"><b>' + esc(m.label) + '</b>' + (apiLama(m.tab) ? '<small class="teks-awas">Perlu perbarui Apps Script dulu.</small>' : '<small>' + esc(f.ket) + '</small>') + '</span></a>';
    }).join('');
    if (admin()) {
      var dPembeli = ambil('pembeli', null);
      var nPembeli = dPembeli && dPembeli.daftar ? dPembeli.daftar.length : 0;
      tombol += '<a class="tombol-catatan tombol-pembeli" href="#/pembeli"><span class="lingkar">' + ikon('toko') + '</span>' +
        '<span class="teks-tombol"><b>Data pembeli</b><small>' + (nPembeli ? nPembeli + ' pembeli · kontak & total beli' : 'Kontak pembeli dan total pembeliannya') + '</small></span></a>';
      var dSup = ambil('suplier', null);
      var nSup = dSup && dSup.daftar ? dSup.daftar.length : 0;
      tombol += '<a class="tombol-catatan tombol-suplier" href="#/suplier"><span class="lingkar">' + ikon('truk') + '</span>' +
        '<span class="teks-tombol"><b>Data supplier</b><small>' + (nSup ? nSup + ' supplier · kontak & barang' : 'Kontak supplier bahan, kayu bakar, dll.') + '</small></span></a>';
      var nBon = jumlahBonTerbuka();
      tombol += '<a class="tombol-catatan tombol-bon" href="#/bon"><span class="lingkar">' + ikon('bon') + '</span>' +
        '<span class="teks-tombol"><b>Catatan bon</b><small>' + (nBon ? nBon + ' belum lunas' : 'Kasbon karyawan, sudah dibayar atau belum') + '</small></span></a>';
    }
    var adaRingkas = admin() && t.ringkas !== false;
    var adaUang = dukungDompet() && t.uangBeranda !== false;
    // Di layar lebar: ringkasan minggu di kiri, stok & tombol catatan di kanan (lihat .tata-beranda di style.css).
    var isi = '<div class="tata-beranda' + (adaRingkas ? ' ada-ringkas' : '') + '"><div id="kotak-status">' + htmlStatus() + '</div>';
    if (adaUang) isi += '<div id="kotak-uang">' + htmlUang(ambil('uang', null)) + '</div>';
    if (adaRingkas) isi += '<div id="kotak-ringkas">' + htmlRingkasMini(ambil('ringkasan', null)) + '</div>';
    isi += '<section class="bagian-catat"><div class="judul-bagian">Isi catatan</div>' +
      (tombol ? '<div class="grid-catatan k' + kolom + '">' + tombol + '</div>' : '<div class="kosong">Akun ini belum diberi akses ke catatan mana pun.</div>') +
      '</section></div>';
    kerangka(namaApp(), 'Masuk sebagai ' + (akses().nama || ''), isi, {aktif: 'beranda'});
    muatSekaligus({ringkasan: adaRingkas, uang: adaUang});
    if (adaUang) {
      var gambarUang = function (galat) { var el = document.getElementById('kotak-uang'); if (el) el.innerHTML = htmlUang(ambil('uang', null), false, galat); };
      pasangAksiUang(document.getElementById('kotak-uang'), function () { gambarUang(); });
      muatUang().then(function (h) { if (!h.sama) gambarUang(); }, function (e) { if (!ambil('uang', null)) gambarUang(e.message); });
    }
    if (!admin() || t.ringkas === false) return;
    var kotak = document.getElementById('kotak-ringkas');
    kotak.addEventListener('change', function (ev) {
      if (ev.target.id !== 'pilih-minggu') return;
      simpan('mingguDipilih', ev.target.value);
      kotak.innerHTML = htmlRingkasMini(ambil('ringkasan', null));
    });
    muatRingkasan().then(function (h) {
      var el = document.getElementById('kotak-ringkas');
      if (el && h.r && (!h.sama || !el.innerHTML)) el.innerHTML = htmlRingkasMini(h.r);
    }, function () { /* tetap pakai data tersimpan */ });
  }

  // ---- pilihan minggu & bulan
  function pecah(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? {y: +m[1], m: +m[2], d: +m[3]} : null; }
  function labelMinggu(mg) {
    var a = pecah(mg.mulai), b = pecah(mg.sampai);
    if (!a || !b) return mg.mulai + ' – ' + mg.sampai;
    if (a.m === b.m && a.y === b.y) return a.d + '–' + b.d + ' ' + BULAN[b.m - 1] + ' ' + b.y;
    return a.d + ' ' + BULAN[a.m - 1] + (a.y !== b.y ? ' ' + a.y : '') + ' – ' + b.d + ' ' + BULAN[b.m - 1] + ' ' + b.y;
  }
  function labelBulan(bl) { var m = /^(\d{4})-(\d{2})$/.exec(bl.bulan || ''); return m ? BULAN_PANJANG[+m[2] - 1] + ' ' + m[1] : (bl.bulan || ''); }
  function indeksPilihan(daftar, kunci, cocok) {
    var simpanan = ambil(kunci, '');
    for (var i = 0; i < daftar.length; i++) if (cocok(daftar[i]) === simpanan) return i;
    return 0;
  }
  function selectMinggu(daftar, idx) {
    return '<select class="masukan pilih-periode" id="pilih-minggu" aria-label="Pilih minggu">' + daftar.map(function (m, i) {
      return '<option value="' + esc(m.mulai) + '"' + (i === idx ? ' selected' : '') + '>' + esc(labelMinggu(m)) + (i === 0 ? ' (minggu ini)' : '') + '</option>';
    }).join('') + '</select>';
  }
  function banding(a, b) {
    if (typeof a !== 'number' || typeof b !== 'number' || b === 0) return '';
    var x = (a - b) / Math.abs(b);
    return '<small class="banding ' + (x >= 0 ? 'naik' : 'turun') + '">' + (x >= 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(x) * 100) + '% dari minggu sebelumnya</small>';
  }
  function kotakAngka(label, nilai, merah, tambahan, ketuk) {
    var kelas = (merah ? 'minus ' : '') + (String(nilai).length > 9 ? 'panjang' : '');
    var atr = ketuk ? ' ketuk" role="button" tabindex="0" data-angka="' + esc(ketuk.kunci) + '" data-id="' + esc(ketuk.id) + '" data-jenis="' + esc(ketuk.jenis) +
      '" aria-label="Rincian ' + esc(label) : '';
    return '<div class="angka' + atr + '"><span>' + esc(label) + '</span><b class="' + kelas.trim() + '">' + esc(nilai) + '</b>' + (tambahan || '') + '</div>';
  }
  function kotakDari(kunci, m, sebelum) {
    var a = ANGKA[kunci];
    if (!a) return '';
    return kotakAngka(a.l, a.f(m), a.merah ? a.merah(m) : false, a.b && sebelum ? banding(m[a.b], sebelum[a.b]) : '', {kunci: kunci, id: m.mulai, jenis: 'minggu'});
  }
  function kotakBulan(kunci, b) {
    var a = ANGKA_BULAN[kunci];
    return kotakAngka(a.l, a.f(b), a.merah ? a.merah(b) : false, '', {kunci: kunci, id: b.bulan, jenis: 'bulan'});
  }

  // Kotak di kartu Bulan (urutan tampil). Angka dari Rekap Bulanan.
  var ANGKA_BULAN = {
    penjualan: {l: 'Penjualan', f: function (b) { return rp(b.penjualan); }, b: 'penjualan'},
    laba: {l: 'Laba usaha', f: function (b) { return rp(b.laba); }, merah: function (b) { return b.laba < 0; }, b: 'laba'},
    labaBersih: {l: 'Laba bersih', f: function (b) { return typeof b.labaBersih === 'number' ? rp(b.labaBersih) : '–'; },
      merah: function (b) { return b.labaBersih < 0; }, b: 'labaBersih'},
    minyak: {l: 'Minyak dihasilkan', f: function (b) { return ang(b.minyak) + ' kg'; }, b: 'minyak'},
    sulingan: {l: 'Sulingan', f: function (b) { return ang(b.sulingan, 0) + ' kali'; }, b: 'sulingan'},
    biayaProduksi: {l: 'Biaya produksi', f: function (b) { return rp(b.biayaProduksi); }, b: 'biayaProduksi'},
    totalUpah: {l: 'Total upah', f: function (b) { return rp(b.totalUpah); }, b: 'totalUpah'},
    cicilan: {l: 'Cicilan kendaraan', f: function (b) { return rp(b.cicilan); }, b: 'cicilan'},
    labaSetelahCicilan: {l: 'Laba setelah cicilan', f: function (b) { return rp(b.labaSetelahCicilan); }, merah: function (b) { return b.labaSetelahCicilan < 0; }, b: 'labaSetelahCicilan'},
    keluarga: {l: 'Keluarga & pribadi', f: function (b) { return rp(b.keluarga); }, b: 'keluarga'},
    proyekLain: {l: 'Proyek lain', f: function (b) { return rp(b.proyekLain); }, b: 'proyekLain'},
    pemasukanLain: {l: 'Pemasukan lain', f: function (b) { return rp(b.pemasukanLain); }, b: 'pemasukanLain'},
    belumDibayar: {l: 'Belum dibayar pembeli', f: function (b) { return rp(b.belumDibayar); }, merah: function (b) { return b.belumDibayar > 0; }},
    perubahanKas: {l: 'Perubahan kas', f: function (b) { return rp(b.perubahanKas); }, merah: function (b) { return b.perubahanKas < 0; }, b: 'perubahanKas'}
  };
  var URUT_BULAN = ['penjualan', 'laba', 'labaBersih', 'minyak', 'sulingan', 'biayaProduksi', 'totalUpah', 'cicilan', 'labaSetelahCicilan', 'keluarga', 'proyekLain',
    'pemasukanLain', 'belumDibayar', 'perubahanKas'];

  // ---- rincian saat kotak angka diketuk: cara hitung, komponen angka (bisa dibuka), dan catatan aslinya
  function bRinci(label, nilai, kecil, kelas) {
    return '<div class="baris-angka' + (kelas ? ' ' + kelas : '') + '"><span>' + esc(label) + (kecil ? '<small>' + esc(kecil) + '</small>' : '') + '</span><b>' + esc(nilai) + '</b></div>';
  }
  // Baris komponen yang bisa diketuk untuk melihat catatan di baliknya.
  function lipatRinci(label, nilai, isi, kecil, kelas) {
    if (!isi) return bRinci(label, nilai, kecil, kelas);
    return '<details class="lipat rinci-lipat"><summary><div class="baris-angka' + (kelas ? ' ' + kelas : '') + '"><span>' + esc(label) + '<i class="buka" aria-hidden="true">▾</i>' +
      (kecil ? '<small>' + esc(kecil) + '</small>' : '') + '</span><b>' + esc(nilai) + '</b></div></summary><div class="lipat-isi">' + isi + '</div></details>';
  }
  function blokRinci(judul, isi, catatan) {
    return '<div class="daftar-baris"><div class="daftar-judul">' + esc(judul) + '</div>' + isi + (catatan ? '<p class="catatan">' + esc(catatan) + '</p>' : '') + '</div>';
  }
  function kosongRinci(teks) { return '<p class="catatan">' + esc(teks) + '</p>'; }
  function hariPendek(iso) { return namaHari(iso).slice(0, 3) + ' ' + tglIndo(iso).slice(0, 5); }
  function kurang(n) { return '− ' + rp(n); }
  function plus(n) { return '+ ' + rp(n); }
  function gabung(bagian) { return bagian.filter(function (x) { return x !== '' && x !== null && x !== undefined; }).join(' · '); }
  function jumlahkan(daftar, k) { return daftar.reduce(function (t, x) { return t + (Number(x[k]) || 0); }, 0); }
  // Rata-rata n periode sebelum yang dipilih (hanya yang ada angkanya).
  function rataSebelum(c, k, n) {
    var x = c.dm.slice(c.im + 1, c.im + 1 + n).map(function (w) { return w[k]; }).filter(function (v) { return typeof v === 'number' && v > 0; });
    return x.length ? {nilai: x.reduce(function (t, v) { return t + v; }, 0) / x.length, n: x.length} : null;
  }
  function barisRata(c, k, label, f) {
    var r = rataSebelum(c, k, 4);
    return r ? bRinci('Rata-rata ' + r.n + ' ' + c.p + ' sebelumnya', f(r.nilai), label) : '';
  }
  function ketHari(m, tgl) {
    return (m.keterangan || []).filter(function (k) { return k.tgl === tgl && ['Absensi', 'Produksi suling', 'Laporan suling', 'Kondisi alat'].indexOf(k.bagian) >= 0; })
      .map(function (k) { return k.isi; }).join(' · ');
  }
  var LABEL_POS = {'Pengumpulan': 'upah pengumpul', 'Penyulingan': 'upah penyuling', 'Harian & lain': 'upah kerja harian & lain', 'Perawatan alat': 'operasional & perawatan'};
  function teksPekerjaan(x) {
    if (x.lain) return 'Kerja lain: ' + x.lain + (LABEL_POS[x.pos] ? ' (masuk ' + LABEL_POS[x.pos] + ')' : '');
    return x.pek + (x.sulingan > 0 && !/suling/i.test(x.pek) ? ' · ' + x.sulingan + ' sulingan' : '');
  }
  // Semua upah satu pos (Pengumpulan, Penyulingan, Harian & lain, Perawatan alat), per orang per hari.
  function upahPos(m, pos) {
    var out = [];
    (m.orang || []).forEach(function (o) { (o.rinci || []).forEach(function (x) { if (x.pos === pos && x.upah) out.push({o: o.nama, x: x}); }); });
    out.sort(function (a, b) { return a.x.tgl < b.x.tgl ? -1 : a.x.tgl > b.x.tgl ? 1 : 0; });
    return out.map(function (y) { return bRinci(hariPendek(y.x.tgl) + ' · ' + y.o, rp(y.x.upah), teksPekerjaan(y.x)); }).join('');
  }
  function adaRincianOrang(m) { return (m.orang || []).some(function (o) { return !!o.rinci; }); }
  function daftarSaring(c) {
    if (!c.rc.saring.length) return kosongRinci('Tidak ada catatan Saring Minyak di ' + c.ini + '.');
    return c.rc.saring.map(function (s) {
      return bRinci(hariPendek(s.tgl), ang(s.kg) + ' kg', gabung([s.sulingan > 0 ? ang(s.sulingan, 0) + ' sulingan' : 'sisa saringan', s.sulingan > 0 ? ang(s.kg / s.sulingan, 3) + ' kg/sulingan' : '', s.ket]));
    }).join('');
  }
  function daftarTrip(c, cara) {
    var trip = cara === 'jalan' ? c.rc.bahan.filter(function (b) { return b.jalan; }) : c.rc.bahan;
    if (!trip.length) return kosongRinci(cara === 'jalan' ? 'Tidak ada biaya di jalan.' : 'Tidak ada catatan Ambil Bahan di ' + c.ini + '.');
    return trip.map(function (b) {
      var perKg = b.kg > 0 ? rp(b.beli / b.kg) + '/kg' : '–';
      if (cara === 'jalan') return bRinci(hariPendek(b.tgl) + ' · ' + (b.ketJalan || 'biaya di jalan'), rp(b.jalan), b.daerah);
      if (cara === 'beli') return bRinci(hariPendek(b.tgl) + ' · ' + (b.daerah || '–'), rp(b.beli), gabung([ang(b.kg, 0) + ' kg', perKg]));
      if (cara === 'harga') return bRinci(hariPendek(b.tgl) + ' · ' + (b.daerah || '–'), perKg, gabung([ang(b.kg, 0) + ' kg', 'beli ' + rp(b.beli), b.jalan ? 'di jalan ' + rp(b.jalan) + (b.ketJalan ? ' (' + b.ketJalan + ')' : '') : '']));
      return bRinci(hariPendek(b.tgl) + ' · ' + (b.daerah || '–'), ang(b.kg, 0) + ' kg', gabung([b.oleh, b.kondisi, rp(b.beli) + ' (' + perKg + ')']));
    }).join('');
  }
  function daftarJual(daftar, kosong) {
    if (!daftar.length) return kosongRinci(kosong);
    return daftar.map(function (j) {
      return bRinci(hariPendek(j.tgl) + ' · ' + (j.pembeli || '(tanpa nama)'), rp(j.total),
        gabung([j.produk, ang(j.jumlah) + (j.satuan ? ' ' + j.satuan : '') + ' × ' + rp(j.harga), j.status || 'status belum diisi']));
    }).join('');
  }
  function daftarOps(c) {
    if (!c.rc.ops.length) return kosongRinci('Tidak ada biaya operasional di ' + c.ini + '.');
    return c.rc.ops.map(function (o) { return bRinci(hariPendek(o.tgl) + ' · ' + (o.apa || '–'), rp(o.rp), o.ket); }).join('');
  }
  function kasKelompok(c, kel) { return c.rc && c.rc.kas ? c.rc.kas.filter(function (k) { return k.kel === kel; }) : null; }
  function daftarKas(daftar, kosong) {
    if (!daftar) return '';
    if (!daftar.length) return kosongRinci(kosong);
    return daftar.map(function (k) { return bRinci(hariPendek(k.tgl) + ' · ' + (k.apa || '–'), (k.kel === 'Pembiayaan' ? (k.arah === 'Masuk' ? '+ ' : '− ') : '') + rp(k.rp), k.ket); }).join('');
  }
  // Jumlah per kategori, kalau isinya lebih dari satu kategori.
  function perKategori(daftar) {
    if (!daftar || !daftar.length) return '';
    var t = {}, urut = [];
    daftar.forEach(function (k) { var a = k.apa || '–'; if (!(a in t)) { t[a] = 0; urut.push(a); } t[a] += k.rp; });
    if (urut.length < 2) return '';
    urut.sort(function (a, b) { return t[b] - t[a]; });
    return blokRinci('Per kategori', urut.map(function (a) { return bRinci(a, rp(t[a])); }).join(''));
  }
  function daftarHari(m, c, isi, hanyaCatat) {
    if (!m.hari) return '';
    return m.hari.filter(function (h) { return h.tgl <= c.hariIni && (!hanyaCatat || h.catat); }).map(isi).join('') || kosongRinci(c.p === 'bulan' ? 'Belum ada catatan.' : 'Minggu ini belum dimulai.');
  }
  function htmlOrang(o, lipat, slipMinggu) {
    var ring = [o.peran, o.hariMasuk + ' hari kerja'];
    if (o.sulingan) ring.push(o.sulingan + ' sulingan');
    var isi = o.rinci ? (o.rinci.map(function (x) { return bRinci(hariPendek(x.tgl), rp(x.upah), teksPekerjaan(x)); }).join('') || kosongRinci('Tidak ada catatan.')) : '';
    if (!isi) {
      var r = [o.hariMasuk + ' hari kerja'];
      if (o.sulingan) r.push(o.sulingan + ' sulingan = ' + rp(o.upahSuling));
      if (o.upahAbsensi) r.push('absensi ' + rp(o.upahAbsensi));
      if (o.upahLain) r.push('kerja lain ' + rp(o.upahLain));
      isi = '<div>' + esc(r.join(' · ')) + '</div>';
    }
    if (slipMinggu) isi += '<button class="tautan tautan-slip" type="button" data-slip="' + esc(slipMinggu) + '" data-slip-nama="' + esc(o.nama) + '">' + ikon('printer') + 'Slip upah ' + esc(o.nama) + ' ›</button>';
    if (!lipat) return bRinci(o.nama, rp(o.total), gabung(ring));
    return lipatRinci(o.nama, rp(o.total), isi, gabung(ring));
  }
  // Komponen biaya produksi. Setiap baris bisa dibuka untuk melihat catatannya (kalau ada).
  function rincianBiaya(m, c) {
    var rc = c.rc, ada = adaRincianOrang(m);
    return lipatRinci('Beli bahan', kurang(m.beliBahan), rc ? daftarTrip(c, 'beli') : '') +
      lipatRinci('Biaya di jalan', kurang(m.biayaJalan), rc ? daftarTrip(c, 'jalan') : '') +
      lipatRinci('Upah pengumpul', kurang(m.upahPengumpul), ada ? upahPos(m, 'Pengumpulan') || kosongRinci('Tidak ada.') : '') +
      lipatRinci('Upah penyuling', kurang(m.upahPenyuling), ada ? upahPos(m, 'Penyulingan') || kosongRinci('Tidak ada.') : '') +
      lipatRinci('Operasional & perawatan', kurang(m.operasional), rc ? daftarOps(c) : '');
  }
  var CATATAN_KOREKSI = /koreksi|penyesuaian|(agar|supaya|biar)[^.]*stok/i;
  function awasKoreksiSaring(c) {
    var x = c.rc ? c.rc.saring.filter(function (s) { return CATATAN_KOREKSI.test(s.ket || ''); }) : [];
    return x.length ? 'Ada catatan Saring Minyak yang ditulis untuk membetulkan stok (' + hariPendek(x[0].tgl) + ', ' + ang(x[0].kg) +
      ' kg). Catatan itu ikut dihitung sebagai minyak hasil ' + c.ini + ', jadi angka minyak, rendemen, dan biaya per kg ikut berubah. ' +
      'Untuk membetulkan stok, pakai tombol "Atur stok" di kartu Stok minyak.' : '';
  }
  var AWAS_SULING = 'Kalau memang ada nyuling, pilih 1x, 2x, atau 3x suling untuk tim suling di Absensi supaya sulingan, upah, dan hari alat kosong benar.';

  // Setiap fungsi mengembalikan {cara, hitung, catatan, awas: [], daftar}.
  // c = {p: 'minggu'|'bulan', ini: 'minggu ini'/'bulan itu'…, rc: catatan asli (null kalau tidak ada), dm, im, hariIni}.
  var RINCI_ANGKA = {
    penjualan: function (m, c) {
      return {
        cara: 'Jumlah "Total (Rp)" semua catatan Penjualan yang tanggalnya di ' + c.ini + '.',
        hitung: bRinci('Penjualan', rp(m.penjualan)) + bRinci('Minyak terjual', ang(m.terjualKg) + ' kg') +
          (m.terjualKg > 0 ? bRinci('Harga rata-rata', rp(m.penjualan / m.terjualKg) + '/kg') : ''),
        daftar: c.rc ? blokRinci('Catatan penjualan · ' + c.rc.jual.length, daftarJual(c.rc.jual, 'Tidak ada penjualan di ' + c.ini + '.')) : ''
      };
    },
    laba: function (m, c) {
      var awas = [];
      if (!(m.penjualan > 0) && m.biayaProduksi > 0) awas.push('Belum ada penjualan di ' + c.ini + ', jadi laba minus sebesar biaya produksinya. Ini belum tentu rugi: hasilnya bisa masih berupa bahan atau minyak di stok. Untuk menilai untung-rugi, lihat laba per bulan atau bandingkan Biaya per kg minyak dengan harga jual.');
      return {
        cara: 'Laba usaha = Penjualan − Biaya produksi. Biaya produksi = beli bahan + biaya di jalan + upah pengumpul + upah penyuling + operasional & perawatan. Ketuk komponennya untuk melihat catatannya.',
        hitung: lipatRinci('Penjualan', rp(m.penjualan), c.rc ? daftarJual(c.rc.jual, 'Tidak ada penjualan.') : '') + rincianBiaya(m, c) + bRinci('Laba usaha', rp(m.laba), '', 'total'),
        catatan: m.upahHarian > 0 ? 'Upah kerja harian & lain (' + rp(m.upahHarian) + ') tidak dikurangkan di laba usaha, sama seperti di Rekap.' : '',
        awas: awas
      };
    },
    labaBersih: function (m, c) {
      if (typeof m.labaBersih !== 'number') return {cara: 'Laba bersih belum dihitung. ' + PESAN_API_LAMA.replace(', lalu ketuk Kirim ulang.', ', lalu muat ulang ringkasan.'), hitung: ''};
      var kas = function (kel) { return daftarKas(kasKelompok(c, kel), 'Tidak ada.'); };
      var harian = adaRincianOrang(m) ? upahPos(m, 'Harian & lain') : '';
      var awas = [];
      if (m.labaBersih < 0 && m.laba > 0) awas.push('Usaha untung ' + rp(m.laba) + ', tapi pengeluaran di luar usaha ' + c.ini + ' lebih besar dari untungnya.');
      if (m.pembiayaan) awas.push('Tidak dihitung: bon & pinjaman bersih ' + (m.pembiayaan < 0 ? '− ' : '+ ') + rp(Math.abs(m.pembiayaan)) +
        ' (uang bon kembali lagi, pinjaman harus dikembalikan, jadi bukan untung atau rugi).');
      if (c.p === 'minggu' && !(m.cicilan > 0)) awas.push('Cicilan kendaraan dibayar bulanan, jadi hanya mengurangi laba bersih di minggu saat dibayar. Untuk gambaran adil, lihat laba bersih per bulan.');
      var pendapatanLain = m.pemasukanLain > 0 ? lipatRinci('Pemasukan lain', plus(m.pemasukanLain), kas('Pemasukan lain')) : '';
      return {
        cara: 'Laba bersih = Laba usaha − semua pengeluaran lain ' + c.ini + ' yang bukan biaya produksi (pengembangan usaha, cicilan kendaraan, keluarga & pribadi, ' +
          'proyek lain, upah kerja harian, Kas yang belum dikategorikan) + pemasukan lain. ' + (c.im === 0 ? 'Dihitung dari catatan sampai sekarang; bisa berubah sampai minggunya selesai.' : ''),
        hitung: bRinci('Laba usaha', rp(m.laba)) +
          lipatRinci('Pengembangan usaha', kurang(m.pengembangan || 0), kas('Pengembangan usaha')) +
          lipatRinci('Cicilan kendaraan', kurang(m.cicilan || 0), kas('Cicilan kendaraan')) +
          lipatRinci('Keluarga & pribadi', kurang(m.keluarga || 0), kas('Keluarga & pribadi')) +
          lipatRinci('Proyek lain', kurang(m.proyekLain || 0), kas('Proyek lain')) +
          lipatRinci('Upah kerja harian & lain', kurang(m.upahHarian || 0), harian) +
          (m.lainKeluar > 0 ? lipatRinci('Kas belum dikategorikan', kurang(m.lainKeluar), kas('Belum dikategorikan'), 'kategorinya tidak ada di daftar') : '') +
          pendapatanLain +
          bRinci('Laba bersih', rp(m.labaBersih), '', 'total'),
        awas: awas
      };
    },
    minyak: function (m, c) {
      var awas = [awasKoreksiSaring(c)];
      if (c.p === 'minggu' && typeof m.sulingan === 'number' && typeof m.sulinganDisaring === 'number' && m.sulingan !== m.sulinganDisaring) {
        awas.push('Sulingan tercatat ' + ang(m.sulingan, 0) + ' kali, yang disaring ' + ang(m.sulinganDisaring, 0) + ' kali. ' +
          (m.sulingan === 0 ? AWAS_SULING : 'Beda 1–2 wajar karena saring sering di hari berikutnya. Kalau bedanya terus besar, ada catatan yang terlewat.'));
      }
      return {
        cara: 'Jumlah "Minyak (kg)" di catatan Saring Minyak yang tanggal saringnya di ' + c.ini + '.',
        hitung: bRinci('Sulingan disaring', ang(m.sulinganDisaring, 0) + ' kali') + bRinci('Minyak dihasilkan', ang(m.minyak) + ' kg', '', 'total') +
          (m.minyakPerSulingan ? bRinci('Minyak per sulingan', ang(m.minyakPerSulingan, 3) + ' kg') : ''),
        awas: awas,
        daftar: c.rc ? blokRinci('Catatan saring · ' + c.rc.saring.length, daftarSaring(c)) : ''
      };
    },
    minyakPerSulingan: function (m, c) {
      return {
        cara: 'Minyak dihasilkan ÷ jumlah sulingan yang disaring di ' + c.ini + '.',
        hitung: bRinci('Minyak dihasilkan', ang(m.minyak) + ' kg') + bRinci('Sulingan disaring', ang(m.sulinganDisaring, 0) + ' kali') +
          bRinci('Minyak per sulingan', m.minyakPerSulingan === null ? '–' : ang(m.minyakPerSulingan, 3) + ' kg', '', 'total') +
          barisRata(c, 'minyakPerSulingan', 'untuk pembanding', function (v) { return ang(v, 3) + ' kg'; }),
        awas: [awasKoreksiSaring(c)],
        daftar: c.rc ? blokRinci('Catatan saring · ' + c.rc.saring.length, daftarSaring(c)) : ''
      };
    },
    sulingan: function (m, c) {
      var awas = [];
      if (!(m.sulingan > 0) && m.sulinganDisaring > 0) awas.push('Ada ' + ang(m.sulinganDisaring, 0) + ' sulingan disaring tapi 0 sulingan tercatat. ' + AWAS_SULING);
      var alat = (m.alat || []).map(function (a) { return bRinci(a.nama, ang(a.sulingan, 0) + ' kali', a.operator); }).join('');
      return {
        cara: 'Jumlah sulingan tim suling di Absensi (1x, 2x, 3x suling), ditambah catatan Produksi Suling lama kalau ada.',
        hitung: alat + bRinci('Total', ang(m.sulingan, 0) + ' kali', '', 'total'),
        awas: awas,
        daftar: blokRinci(c.p === 'bulan' ? 'Hari yang ada catatan' : 'Hari per hari', daftarHari(m, c, function (h) {
          return bRinci(hariPendek(h.tgl), h.sulingan ? ang(h.sulingan, 0) + ' kali' : (h.catat ? '0' : '–'), h.catat ? ketHari(m, h.tgl) : 'Tidak ada catatan');
        }, c.p === 'bulan'))
      };
    },
    rendemen: function (m, c) {
      return {
        cara: 'Minyak dihasilkan ÷ bahan masuk di ' + c.ini + ' × 100%.',
        hitung: bRinci('Minyak dihasilkan', ang(m.minyak) + ' kg') + bRinci('Bahan masuk', ang(m.bahanKg, 0) + ' kg') +
          bRinci('Rendemen', ANGKA.rendemen.f(m), '', 'total') +
          barisRata(c, 'rendemen', 'untuk pembanding', function (v) { return ang(v * 100, 2) + '%'; }),
        catatan: 'Bahan yang masuk minggu ini tidak selalu disuling dan disaring di minggu yang sama, jadi rendemen per minggu bisa naik-turun. Angka per bulan lebih bisa dipegang.',
        awas: [awasKoreksiSaring(c)],
        daftar: c.rc ? blokRinci('Catatan saring · ' + c.rc.saring.length, daftarSaring(c)) : ''
      };
    },
    bahanKg: function (m, c) {
      return {
        cara: 'Jumlah "Berat bahan (kg)" dari semua trip di Ambil Bahan ' + c.ini + '.',
        hitung: bRinci('Trip', ang(m.trip, 0) + ' kali') + (m.trip > 0 ? bRinci('Rata-rata per trip', ang(m.bahanKg / m.trip, 0) + ' kg') : '') +
          bRinci('Bahan masuk', ang(m.bahanKg, 0) + ' kg', '', 'total'),
        daftar: c.rc ? blokRinci('Trip ambil bahan · ' + c.rc.bahan.length, daftarTrip(c)) : ''
      };
    },
    hargaBahan: function (m, c) {
      return {
        cara: 'Uang beli bahan ÷ berat bahan. Biaya di jalan (es, bensin tambahan, dan lain-lain) tidak termasuk.',
        hitung: bRinci('Uang beli bahan', rp(m.beliBahan)) + bRinci('Berat bahan', ang(m.bahanKg, 0) + ' kg') +
          bRinci('Harga bahan/kg', rp(m.hargaBahan), '', 'total') +
          (m.bahanKg > 0 ? bRinci('Kalau biaya di jalan ikut', rp(((m.beliBahan || 0) + (m.biayaJalan || 0)) / m.bahanKg) + '/kg', 'biaya di jalan ' + rp(m.biayaJalan)) : '') +
          barisRata(c, 'hargaBahan', 'untuk pembanding', rp),
        daftar: c.rc ? blokRinci('Harga per trip · ' + c.rc.bahan.length, daftarTrip(c, 'harga')) : ''
      };
    },
    biayaPerKg: function (m, c) {
      var jual = m.terjualKg > 0 && m.penjualan > 0 ? m.penjualan / m.terjualKg : null;
      return {
        cara: 'Biaya produksi ÷ minyak yang disaring di ' + c.ini + '. Ketuk komponennya untuk melihat catatannya.',
        hitung: rincianBiaya(m, c) + bRinci('Biaya produksi', rp(m.biayaProduksi), '', 'total') + bRinci('Minyak dihasilkan', '÷ ' + ang(m.minyak) + ' kg') +
          bRinci('Biaya per kg minyak', rp(m.biayaPerKg), '', 'total') +
          (jual ? bRinci('Harga jual rata-rata ' + c.ini, rp(jual) + '/kg', m.biayaPerKg ? 'selisih ' + rp(jual - m.biayaPerKg) + ' per kg' : '') : '') +
          barisRata(c, 'biayaPerKg', 'untuk pembanding', rp),
        catatan: 'Kalau minyaknya baru disaring minggu depan, angka ini melonjak minggu ini lalu turun minggu depan. Angka per bulan lebih bisa dipegang.',
        awas: [awasKoreksiSaring(c)]
      };
    },
    biayaProduksi: function (m, c) {
      return {
        cara: 'Beli bahan + biaya di jalan + upah pengumpul + upah penyuling + operasional & perawatan. Ketuk komponennya untuk melihat catatannya.',
        hitung: rincianBiaya(m, c) + bRinci('Biaya produksi', rp(m.biayaProduksi), '', 'total') +
          (m.minyak > 0 ? bRinci('Biaya per kg minyak', rp(m.biayaPerKg), ang(m.minyak) + ' kg minyak') : '') +
          (m.terjualKg > 0 && m.penjualan > 0 ? bRinci('Harga jual rata-rata', rp(m.penjualan / m.terjualKg) + '/kg') : ''),
        awas: [awasKoreksiSaring(c)]
      };
    },
    totalUpah: function (m, c) {
      var ada = adaRincianOrang(m);
      var orang = (m.orang || []).map(function (o) { return htmlOrang(o, true); }).join('');
      var rawat = ada ? upahPos(m, 'Perawatan alat') : '';
      return {
        cara: 'Upah pengumpul + upah penyuling + upah kerja harian & lain, semuanya dari Absensi. Upah perawatan alat masuk Operasional, bukan di sini.',
        hitung: lipatRinci('Upah pengumpul', rp(m.upahPengumpul), ada ? upahPos(m, 'Pengumpulan') || kosongRinci('Tidak ada.') : '') +
          lipatRinci('Upah penyuling', rp(m.upahPenyuling), ada ? upahPos(m, 'Penyulingan') || kosongRinci('Tidak ada.') : '') +
          lipatRinci('Upah kerja harian & lain', rp(m.upahHarian), ada ? upahPos(m, 'Harian & lain') || kosongRinci('Tidak ada.') : '') +
          bRinci('Total upah', rp(m.totalUpah), '', 'total') +
          (rawat ? lipatRinci('Upah perawatan alat', rp(jumlahkan((m.orang || []).reduce(function (t, o) {
            return t.concat((o.rinci || []).filter(function (x) { return x.pos === 'Perawatan alat'; }));
          }, []), 'upah')), rawat, 'masuk Operasional & perawatan') : ''),
        daftar: blokRinci('Per orang (untuk gajian)', orang || kosongRinci('Belum ada absensi di ' + c.ini + '.'),
          (ada ? 'Ketuk nama untuk upah per hari. ' : '') + 'Total per orang termasuk kerja lain dan upah perawatan alat. Bonus yang dicatat di Kas belum termasuk.')
      };
    },
    belumLunas: function (m, c) {
      var belum = c.rc ? c.rc.jual.filter(function (j) { return j.status && j.status !== 'Lunas'; }) : [];
      return {
        cara: 'Jumlah penjualan di ' + c.ini + ' yang status bayarnya bukan "Lunas".',
        hitung: bRinci('Belum lunas', rp(m.belumLunas), '', 'total'),
        awas: m.belumLunas > 0 ? ['Setelah dibayar, ubah status bayarnya jadi Lunas lewat Riwayat › Penjualan.'] : [],
        daftar: c.rc ? blokRinci('Penjualan belum lunas · ' + belum.length, daftarJual(belum, c.rc.jual.length ? 'Semua penjualan sudah lunas.' : 'Tidak ada penjualan di ' + c.ini + '.')) : ''
      };
    },
    belumDibayar: function (m, c) {
      var belum = c.rc ? c.rc.jual.filter(function (j) { return j.status === 'Belum dibayar'; }) : [];
      return {
        cara: 'Jumlah penjualan di ' + c.ini + ' yang status bayarnya "Belum dibayar". Angka ini mengurangi perubahan kas.',
        hitung: bRinci('Belum dibayar pembeli', rp(m.belumDibayar), '', 'total'),
        awas: m.belumDibayar > 0 ? ['Setelah dibayar, ubah status bayarnya jadi Lunas lewat Riwayat › Penjualan.'] : [],
        daftar: c.rc ? blokRinci('Penjualan belum dibayar · ' + belum.length, daftarJual(belum, c.rc.jual.length ? 'Semua penjualan sudah dibayar.' : 'Tidak ada penjualan di ' + c.ini + '.')) : ''
      };
    },
    hariKosong: function (m, c) {
      var alat = (m.alat || []).map(function (a) { return bRinci(a.nama, ang(a.hariKosong, 0) + ' hari kosong', ang(a.hariJalan, 0) + ' hari jalan'); }).join('');
      return {
        cara: 'Hari yang ada catatan Absensi, tapi tidak ada sulingan sama sekali. Hari tanpa catatan apa pun tidak dihitung.',
        hitung: alat + bRinci('Hari alat kosong', ang(m.hariKosong, 0) + ' hari', '', 'total'),
        daftar: blokRinci('Hari per hari', daftarHari(m, c, function (h) {
          var status = h.sulingan > 0 ? ang(h.sulingan, 0) + ' sulingan' : (h.catat ? 'Kosong' : 'Tidak ada catatan');
          return bRinci(hariPendek(h.tgl), status, h.catat ? ketHari(m, h.tgl) : '', h.catat && !(h.sulingan > 0) ? 'kosong' : '');
        }))
      };
    },
    cicilan: function (m, c) {
      var d = kasKelompok(c, 'Cicilan kendaraan');
      return {
        cara: 'Jumlah catatan Kas kelompok "Cicilan kendaraan" di ' + c.ini + '.',
        hitung: bRinci('Cicilan kendaraan', rp(m.cicilan), '', 'total'),
        daftar: d ? blokRinci('Catatan kas · ' + d.length, daftarKas(d, 'Tidak ada cicilan di ' + c.ini + '.')) : ''
      };
    },
    labaSetelahCicilan: function (m, c) {
      var pg = kasKelompok(c, 'Pengembangan usaha'), ci = kasKelompok(c, 'Cicilan kendaraan');
      return {
        cara: 'Laba usaha − pengembangan usaha − cicilan kendaraan.',
        hitung: bRinci('Laba usaha', rp(m.laba)) +
          lipatRinci('Pengembangan usaha', kurang(m.pengembangan), daftarKas(pg, 'Tidak ada.')) +
          lipatRinci('Cicilan kendaraan', kurang(m.cicilan), daftarKas(ci, 'Tidak ada.')) +
          bRinci('Laba setelah cicilan', rp(m.labaSetelahCicilan), '', 'total')
      };
    },
    keluarga: function (m, c) {
      var d = kasKelompok(c, 'Keluarga & pribadi');
      return {
        cara: 'Jumlah catatan Kas kelompok "Keluarga & pribadi" di ' + c.ini + '.',
        hitung: bRinci('Keluarga & pribadi', rp(m.keluarga), d ? d.length + ' catatan' : '', 'total') +
          (m.labaSetelahCicilan > 0 ? bRinci('Dibanding laba setelah cicilan', Math.round(m.keluarga / m.labaSetelahCicilan * 100) + '%') : ''),
        daftar: d ? perKategori(d) + blokRinci('Catatan kas · ' + d.length, daftarKas(d, 'Tidak ada.')) : ''
      };
    },
    proyekLain: function (m, c) {
      var d = kasKelompok(c, 'Proyek lain');
      var harian = adaRincianOrang(m) ? upahPos(m, 'Harian & lain') : '';
      return {
        cara: 'Jumlah catatan Kas kelompok "Proyek lain" (bahan dan pembayaran untuk proyek di luar penyulingan) di ' + c.ini + '. Upah tukang dan kenek dari Absensi dihitung terpisah di "Upah kerja harian & lain".',
        hitung: bRinci('Proyek lain (bahan & bayar)', rp(m.proyekLain)) +
          lipatRinci('Upah kerja harian & lain', rp(m.upahHarian), harian, 'dari Absensi, dihitung terpisah') +
          bRinci('Jumlah keduanya', rp((m.proyekLain || 0) + (m.upahHarian || 0)), '', 'total'),
        daftar: d ? perKategori(d) + blokRinci('Catatan kas · ' + d.length, daftarKas(d, 'Tidak ada.')) : ''
      };
    },
    pemasukanLain: function (m, c) {
      var d = kasKelompok(c, 'Pemasukan lain');
      return {
        cara: 'Jumlah catatan Kas kelompok "Pemasukan lain" di ' + c.ini + ' (uang masuk di luar penjualan dan pinjaman).',
        hitung: bRinci('Pemasukan lain', rp(m.pemasukanLain), '', 'total'),
        daftar: d ? blokRinci('Catatan kas · ' + d.length, daftarKas(d, 'Tidak ada pemasukan lain di ' + c.ini + '.')) : ''
      };
    },
    perubahanKas: function (m, c) {
      var kas = function (kel) { return daftarKas(kasKelompok(c, kel), 'Tidak ada.'); };
      var harian = adaRincianOrang(m) ? upahPos(m, 'Harian & lain') : '';
      var belum = c.rc ? daftarJual(c.rc.jual.filter(function (j) { return j.status === 'Belum dibayar'; }), 'Tidak ada.') : '';
      var awas = [];
      if (m.perubahanKas < 0 && m.labaSetelahCicilan > 0) {
        awas.push('Usaha masih untung ' + rp(m.labaSetelahCicilan) + ' setelah cicilan, tapi kas turun karena pengeluaran keluarga, proyek lain, dan upah harian lebih besar dari laba itu.');
      }
      if (m.pembiayaan > 0) awas.push('Ada uang pembiayaan (pinjaman) masuk bersih ' + rp(m.pembiayaan) + ' yang ikut menambah kas. Itu bukan hasil usaha. Tanpa itu, kas ' + c.ini + ' berubah ' + rp(m.perubahanKas - m.pembiayaan) + '.');
      return {
        cara: 'Perkiraan uang yang bertambah atau berkurang di ' + c.ini + ' menurut semua catatan. Bukan saldo kas. Ketuk komponennya untuk melihat catatannya.',
        hitung: bRinci('Laba usaha', rp(m.laba)) +
          lipatRinci('Pengembangan usaha', kurang(m.pengembangan), kas('Pengembangan usaha')) +
          lipatRinci('Cicilan kendaraan', kurang(m.cicilan), kas('Cicilan kendaraan')) +
          bRinci('Laba setelah cicilan', rp(m.labaSetelahCicilan), '', 'total') +
          lipatRinci('Keluarga & pribadi', kurang(m.keluarga), kas('Keluarga & pribadi')) +
          lipatRinci('Proyek lain', kurang(m.proyekLain), kas('Proyek lain')) +
          lipatRinci('Upah kerja harian & lain', kurang(m.upahHarian), harian) +
          lipatRinci('Pembiayaan bersih', (m.pembiayaan < 0 ? '− ' : '+ ') + rp(Math.abs(m.pembiayaan || 0)), kas('Pembiayaan'), 'pinjaman masuk − cicilan/pengembalian') +
          lipatRinci('Pemasukan lain', plus(m.pemasukanLain), kas('Pemasukan lain')) +
          lipatRinci('Penjualan belum dibayar', kurang(m.belumDibayar), belum) +
          bRinci('Perubahan kas', rp(m.perubahanKas), '', 'total'),
        awas: awas
      };
    }
  };

  function htmlRincianAngka(kunci, r, idx, jenis) {
    var bulan = jenis === 'bulan';
    var a = (bulan ? ANGKA_BULAN : ANGKA)[kunci], dm = bulan ? r.bulan : r.minggu, m = dm[idx], ms = dm[idx + 1];
    var label = bulan ? labelBulan(m) : labelMinggu(m);
    var c = {p: jenis, ini: (bulan ? 'bulan ' : 'minggu ') + (idx === 0 ? 'ini' : 'itu'), rc: m.rinci || null, dm: dm, im: idx, hariIni: r.hariIni || hariIni()};
    var R = RINCI_ANGKA[kunci](m, c);
    var awas = (R.awas || []).filter(function (x) { return x; });
    var catatanTerbaru = dm[0] && dm[0].rinci;
    var lama = !m.rinci ? (catatanTerbaru ? 'Daftar catatan asli hanya disiapkan untuk ' + (bulan ? '6 bulan' : '12 minggu') + ' terakhir.' :
      'Daftar catatan aslinya muncul setelah Apps Script diperbarui (Terapkan › Versi baru).') : '';
    var banding2 = !a.b || !ms ? '' : bulan ? '<small class="banding netral">' + esc(labelBulan(ms)) + ': ' + esc(a.f(ms)) + '</small>' : banding(m[a.b], ms[a.b]);
    return '<div class="rinci-kepala"><div><span class="label-kecil">' + esc(a.l) + ' · ' + esc(label) + (idx === 0 ? (bulan ? ' (bulan ini)' : ' (minggu ini)') : '') + '</span>' +
      '<b class="rinci-besar' + (a.merah && a.merah(m) ? ' minus' : '') + '">' + esc(a.f(m)) + '</b>' + banding2 + '</div>' +
      '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
      '<p class="rinci-cara">' + esc(R.cara) + '</p>' +
      '<div class="rinci-hitung">' + R.hitung + '</div>' +
      (R.catatan ? '<p class="catatan rinci-catatan">' + esc(R.catatan) + '</p>' : '') +
      awas.map(function (x) { return '<div class="pratinjau awas">' + esc(x) + '</div>'; }).join('') +
      (R.daftar || '') +
      (lama ? '<p class="catatan rinci-catatan">' + esc(lama) + '</p>' : '') +
      '<button class="tombol kedua penuh" data-aksi="tutup" style="margin-top:14px">Tutup</button>';
  }

  function bukaRincianAngka(kunci, id, jenis) {
    var r = ambil('ringkasan', null);
    var bulan = jenis === 'bulan';
    var dm = r ? (bulan ? r.bulan : r.minggu) : null;
    var idx = dm ? dm.map(function (m) { return bulan ? m.bulan : m.mulai; }).indexOf(id) : -1;
    if (idx < 0 || !RINCI_ANGKA[kunci] || !(bulan ? ANGKA_BULAN : ANGKA)[kunci]) { toast('Rincian belum tersedia. Muat ulang ringkasan.'); return; }
    if (!lihatUpah() && ['totalUpah', 'laba', 'labaBersih', 'biayaPerKg', 'biayaProduksi', 'perubahanKas', 'proyekLain'].indexOf(kunci) >= 0) return;
    var div = bukaLembar(htmlRincianAngka(kunci, r, idx, jenis));
    div.querySelector('.lembar').classList.add('lembar-rinci');
    div.addEventListener('click', function (ev) { if (ev.target.closest('[data-aksi="tutup"]')) div.remove(); });
  }

  function htmlUpah(m, berjalan) {
    var orang = m.orang || [];
    if (!orang.length) return '<div class="daftar-baris daftar-upah"><div class="daftar-judul">Upah per orang</div><p class="catatan">Belum ada absensi di minggu ini.</p></div>';
    var total = 0;
    var baris = orang.map(function (o) { total += o.total || 0; return htmlOrang(o, true, m.mulai); }).join('');
    return '<div class="daftar-baris daftar-upah"><div class="daftar-judul">Upah per orang (untuk gajian)' + (berjalan ? ' · sampai hari ini' : '') + '</div>' + baris +
      '<div class="baris-angka total"><span>Total</span><b>' + esc(rp(total)) + '</b></div>' +
      '<p class="catatan">Ketuk nama untuk upah per hari. Bonus yang dicatat di Kas belum termasuk.</p>' +
      '<button class="tombol kedua penuh tombol-slip" type="button" data-slip="' + esc(m.mulai) + '">' + ikon('printer') + 'Slip upah & cetak</button></div>';
  }

  // ------------------------------------------------------------ slip upah
  // Slip upah mingguan per orang dari data Absensi di Ringkasan. Bisa dicetak ke printer thermal Bluetooth (perintah ESC/POS):
  // langsung dari APK Sembada (jembatan window.SembadaPrinter), lewat aplikasi RawBT, atau dikirim lewat WhatsApp.
  // Tambahan (bonus) dan potongan (kasbon) hanya tertulis di slip, tidak disimpan ke Google Sheet.
  var PRINTER = window.SembadaPrinter || null;
  // Versi jembatan APK: 0 = bukan APK baru, 1 = APK 1.0.4 (cetak saja), 2 = bisa membuka WhatsApp / WA Bisnis yang dipilih.
  var VERSI_APK = PRINTER ? (typeof PRINTER.versi === 'function' ? Number(PRINTER.versi()) || 1 : 1) : 0;
  var DI_ANDROID = /Android/i.test(navigator.userAgent);
  var DI_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  window.__pesanApk = function (t) { toast(t, 5000); };
  // Tautan WhatsApp. paket: 'com.whatsapp' (WhatsApp biasa) atau 'com.whatsapp.w4b' (WA Bisnis); kosong = biarkan HP memilih.
  function tautanWa(no, teks, paket) {
    var q = 'send?' + (no ? 'phone=' + no + '&' : '') + 'text=' + encodeURIComponent(teks);
    if (!paket) return 'https://wa.me/' + (no || '') + '?text=' + encodeURIComponent(teks);
    return 'intent://' + q + '#Intent;scheme=whatsapp;package=' + paket + ';end';
  }
  // Pilihan WhatsApp biasa / WA Bisnis lewat nama paket: Android (Chrome atau APK terbaru).
  function bisaPilihWa() { return DI_ANDROID && (!DI_APK || VERSI_APK >= 2); }
  // iPhone juga bisa memilih: WhatsApp pribadi lewat tautan api.whatsapp.com, WA Bisnis lewat tautan whatsapp://.
  function adaPilihanWa() { return bisaPilihWa() || DI_IOS; }
  // jenis: 'pribadi' atau 'bisnis'. Langsung membuka percakapan dengan nomor itu (teks boleh kosong).
  function tautanWaApp(no, teks, jenis) {
    var bisnis = jenis === 'bisnis';
    if (bisaPilihWa()) return tautanWa(no, teks || '', bisnis ? 'com.whatsapp.w4b' : 'com.whatsapp');
    var q = 'send?' + (no ? 'phone=' + no + '&' : '') + 'text=' + encodeURIComponent(teks || '');
    if (DI_IOS) return bisnis ? 'whatsapp://' + q : 'https://api.whatsapp.com/' + q;
    return tautanWa(no, teks || '', '');
  }
  function htmlTautanWa(no, teks, jenis, label, kelas) {
    var url = tautanWaApp(no, teks, jenis);
    return '<a class="tombol ' + (kelas || 'kedua') + '" data-aksi="wa" data-wa-jenis="' + jenis + '" href="' + esc(url) + '"' +
      (/^https:/.test(url) ? ' target="_blank" rel="noopener"' : '') + '>' + ikon('pesan') + label + '</a>';
  }
  // Lembar pilihan WhatsApp pribadi / WA Bisnis. Di komputer langsung membuka wa.me.
  function pilihWa(no, teks, ke) {
    if (!adaPilihanWa()) { window.open(tautanWa(no, teks || '', ''), '_blank', 'noopener'); return; }
    var akhir = ambil('waTerakhir', 'pribadi');
    var div = bukaLembar('<div class="rinci-kepala"><div><h2>Chat WhatsApp</h2><p class="sub">' + esc(ke || '') + '</p></div>' +
      '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
      '<p class="catatan">Pilih aplikasi untuk memulai percakapan:</p>' +
      '<div class="pilih-wa">' + htmlTautanWa(no, teks, 'pribadi', 'WhatsApp pribadi', (akhir === 'pribadi' ? 'utama' : 'kedua') + ' penuh') +
      htmlTautanWa(no, teks, 'bisnis', 'WhatsApp Bisnis', (akhir === 'bisnis' ? 'utama' : 'kedua') + ' penuh') + '</div>' +
      (DI_IOS ? '<p class="catatan">Di iPhone yang memasang dua-duanya, iPhone sendiri yang ikut menentukan aplikasi yang terbuka. Kalau yang terbuka bukan yang dipilih, WhatsApp biasanya menawarkan "Buka di WhatsApp Business".</p>' : ''));
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-wa-jenis]');
      if (a) { simpan('waTerakhir', a.dataset.waJenis); setTimeout(function () { div.remove(); }, 400); return; }
      if (ev.target.closest('[data-aksi="tutup"]')) div.remove();
    });
    return div;
  }
  var APK_TERBARU = 'https://github.com/papaaikidil/catatan-sembada/releases/latest';
  function lebarSlip() { return ambil('slipKertas', '58') === '80' ? 48 : 32; }
  function asciiSaja(s) {
    s = String(s === null || s === undefined ? '' : s).replace(/[\u2013\u2014]/g, '-').replace(/[\u00b7\u2022]/g, '-').replace(/\u00d7/g, 'x')
      .replace(/[\u203a\u00bb]/g, '>').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/[^\x20-\x7E]/g, '?');
  }
  function ulang(c, n) { return n > 0 ? new Array(n + 1).join(c) : ''; }
  function kiriKanan(a, b, W) {
    a = asciiSaja(a); b = asciiSaja(b);
    var ruang = W - b.length - 1;
    if (ruang < 1) return b.slice(0, W);
    if (a.length > ruang) a = a.slice(0, ruang);
    return a + ulang(' ', W - a.length - b.length) + b;
  }
  function bungkusTeks(s, W, awal) {
    awal = awal || '';
    var kata = asciiSaja(s).split(/\s+/), out = [], baris = awal;
    kata.forEach(function (k) {
      if (!k) return;
      while (k.length > W - awal.length) { if (baris.trim()) { out.push(baris); baris = awal; } out.push(awal + k.slice(0, W - awal.length)); k = k.slice(W - awal.length); }
      if ((baris + (baris.trim() ? ' ' : '') + k).length > W) { out.push(baris); baris = awal + k; }
      else baris += (baris.trim() ? ' ' : '') + k;
    });
    if (baris.trim()) out.push(baris);
    return out;
  }
  function labelIsi(label, isi, W) { return bungkusTeks(isi, W, ulang(' ', 9)).map(function (b, i) { return i ? b : (label + ulang(' ', 7 - label.length) + ': ' + b.slice(9)); }); }
  function rpSlip(n) { return (n < 0 ? '-Rp' : 'Rp') + ang(Math.abs(Math.round(n || 0)), 0); }

  // Baris-baris satu slip: {t: teks, tengah, tebal, besar}. tambahan = {bonus, ketBonus, potong, ketPotong}.
  function barisSlip(m, o, berjalan, tambahan, W) {
    tambahan = tambahan || {};
    var L = [], dash = ulang('-', W);
    var dorong = function (t, gaya) { var x = {t: t}; if (gaya) Object.keys(gaya).forEach(function (k) { x[k] = gaya[k]; }); L.push(x); };
    bungkusTeks(namaApp().toUpperCase(), W).forEach(function (b) { dorong(b, {tengah: true, tebal: true}); });
    dorong('SLIP UPAH MINGGUAN', {tengah: true});
    dorong(dash);
    labelIsi('Nama', o.nama, W).forEach(function (b) { dorong(b, {tebal: true}); });
    if (o.peran) labelIsi('Tim', o.peran, W).forEach(function (b) { dorong(b); });
    labelIsi('Minggu', labelMinggu(m), W).forEach(function (b) { dorong(b); });
    if (berjalan) dorong('(minggu berjalan, sampai ' + tglIndo(hariIni()).slice(0, 5) + ')');
    dorong(dash);
    if (o.rinci && o.rinci.length) {
      o.rinci.forEach(function (x) {
        var hari = hariPendek(x.tgl), pek = asciiSaja(teksPekerjaan(x)), nilai = x.upah ? ang(x.upah, 0) : '-';
        var satu = hari + ' ' + pek;
        if (satu.length <= W - nilai.length - 1) { dorong(kiriKanan(satu, nilai, W)); return; }
        dorong(kiriKanan(hari, nilai, W));
        bungkusTeks(pek, W, '  ').forEach(function (b) { dorong(b); });
      });
    } else {
      dorong('Rincian per hari tidak tersedia');
      dorong('untuk minggu ini.');
      if (o.upahAbsensi) dorong(kiriKanan('Absensi', ang(o.upahAbsensi, 0), W));
      if (o.upahSuling) dorong(kiriKanan('Suling', ang(o.upahSuling, 0), W));
      if (o.upahLain) dorong(kiriKanan('Kerja lain', ang(o.upahLain, 0), W));
    }
    dorong(dash);
    dorong(kiriKanan('Hari kerja', o.hariMasuk + ' hari', W));
    if (o.sulingan) dorong(kiriKanan('Sulingan', ang(o.sulingan, 0) + ' kali', W));
    dorong(kiriKanan('Total upah', rpSlip(o.total), W));
    var bayar = o.total || 0;
    if (tambahan.bonus > 0) { dorong(kiriKanan('Tambahan' + (tambahan.ketBonus ? ': ' + tambahan.ketBonus : ''), '+' + rpSlip(tambahan.bonus), W)); bayar += tambahan.bonus; }
    if (tambahan.potong > 0) { dorong(kiriKanan('Potongan' + (tambahan.ketPotong ? ': ' + tambahan.ketPotong : ''), '-' + rpSlip(tambahan.potong), W)); bayar -= tambahan.potong; }
    dorong(ulang('=', W));
    dorong(kiriKanan('DIBAYAR', rpSlip(bayar), W), {tebal: true});
    dorong(dash);
    var d = new Date();
    dorong('Dicetak ' + tglIndo(hariIni()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()));
    dorong('');
    var kol = Math.floor(W / 2), ttd = '(' + ulang('.', kol - 4) + ')';
    dorong(' Penerima' + ulang(' ', kol - 9) + ' Pemberi');
    dorong(''); dorong('');
    dorong(ttd + ulang(' ', kol - ttd.length) + ttd);
    return L;
  }
  // Teks pratinjau (sama persis dengan hasil cetak, rata tengah diganti spasi).
  function teksSlip(L, W) {
    return L.map(function (l) {
      var t = asciiSaja(l.t);
      if (l.tengah && t.length < W) t = ulang(' ', Math.floor((W - t.length) / 2)) + t;
      return t;
    }).join('\n');
  }
  // Perintah ESC/POS untuk printer thermal. Beberapa slip dipisah garis potong.
  function bytesSlip(semua, W) {
    var b = [0x1B, 0x40, 0x1B, 0x74, 0x00];
    var tulis = function (s) { s = asciiSaja(s); for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i)); b.push(0x0A); };
    semua.forEach(function (L, i) {
      if (i) { b.push(0x1B, 0x61, 0, 0x1B, 0x45, 0, 0x1D, 0x21, 0); tulis(''); tulis(ulang('- ', W / 2) + ''); b.push(0x1B, 0x64, 3); }
      L.forEach(function (l) {
        b.push(0x1B, 0x61, l.tengah ? 1 : 0, 0x1B, 0x45, l.tebal ? 1 : 0, 0x1D, 0x21, l.besar ? 0x11 : 0);
        tulis(l.t);
      });
    });
    b.push(0x1B, 0x45, 0, 0x1D, 0x21, 0, 0x1B, 0x61, 0, 0x1B, 0x64, 4);
    return b;
  }
  // Slip sebagai gambar PNG selebar kepala cetak printer thermal: 58 mm = 384 titik, 80 mm = 576 titik.
  function kanvasSlip(semua, W) {
    var lebar = W >= 48 ? 576 : 384, tepi = 6;
    var c = document.createElement('canvas'), x = c.getContext('2d');
    var huruf = '"Courier New", Courier, Menlo, monospace';
    x.font = '100px ' + huruf;
    var per = x.measureText('0').width / 100;
    var ukuran = Math.floor((lebar - 2 * tepi) / (W * per) * 10) / 10;
    var tinggiBaris = Math.round(ukuran * 1.3);
    var baris = [];
    semua.forEach(function (L, i) {
      if (i) { baris.push({t: ''}); baris.push({t: ulang('- ', W / 2)}); baris.push({t: ''}); }
      L.forEach(function (l) { baris.push(l); });
    });
    c.width = lebar;
    c.height = tepi * 2 + baris.length * tinggiBaris + tinggiBaris;
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#000000'; x.textBaseline = 'top';
    baris.forEach(function (l, i) {
      var t = asciiSaja(l.t);
      x.font = (l.tebal ? 'bold ' : '') + ukuran + 'px ' + huruf;
      var kiri = tepi;
      if (l.tengah) kiri = Math.max(tepi, (lebar - x.measureText(t).width) / 2);
      x.fillText(t, kiri, tepi + i * tinggiBaris);
    });
    return c;
  }
  function bagikanGambarSlip(semua, W, nama) {
    var url = kanvasSlip(semua, W).toDataURL('image/png');
    var biner = atob(url.split(',')[1]), b = new Uint8Array(biner.length);
    for (var i = 0; i < biner.length; i++) b[i] = biner.charCodeAt(i);
    var berkas = null;
    try { berkas = new File([b], nama + '.png', {type: 'image/png'}); } catch (e) { berkas = null; }
    // Menu Bagikan harus dibuka langsung dari ketukan, jadi gambar dibuat tanpa menunggu.
    if (berkas && navigator.canShare && navigator.canShare({files: [berkas]})) {
      navigator.share({files: [berkas], title: 'Slip upah'}).catch(function (e) {
        if (e && e.name !== 'AbortError') toast('Tidak bisa membagikan gambar: ' + e.message, 6000);
      });
      return;
    }
    var a = document.createElement('a');
    a.href = url; a.download = nama + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    toast('Gambar slip diunduh. Buka lewat aplikasi printer thermal untuk mencetak.', 6000);
  }
  function base64Bytes(b) {
    var s = '';
    for (var i = 0; i < b.length; i += 4096) s += String.fromCharCode.apply(null, b.slice(i, i + 4096));
    return btoa(s);
  }
  function noWa(nama) {
    var k = daftarInduk('Karyawan', true).filter(function (x) { return x.nilai['Nama'] === nama; })[0];
    return nomorWa(k ? k.nilai['No HP'] : '');
  }
  // No HP untuk WhatsApp: 0812... / 812... / +62 812... menjadi 62812...
  function nomorWa(hp) {
    var no = String(hp || '').replace(/[^0-9]/g, '');
    if (/^0/.test(no)) no = '62' + no.slice(1);
    else if (/^8/.test(no)) no = '62' + no;
    return no.length >= 10 ? no : '';
  }
  function printerStatus() { try { return JSON.parse(PRINTER.status()); } catch (e) { return {ada: false}; } }
  function printerDaftar() { try { return JSON.parse(PRINTER.daftar()) || []; } catch (e) { return []; } }

  function bukaSlip(mulai, namaAwal) {
    var r = ambil('ringkasan', null);
    var daftar = r && r.minggu ? r.minggu : [];
    var idx = -1;
    daftar.forEach(function (x, i) { if (x.mulai === mulai) idx = i; });
    var m = daftar[idx];
    if (!m || !(m.orang || []).length) { toast('Belum ada upah di minggu ini.'); return; }
    var berjalan = idx === 0 && m.sampai >= hariIni();
    var pilih = namaAwal || '';            // '' = semua orang
    var tambah = {};
    var div = bukaLembar('<div class="lembar-slip"><div class="rinci-kepala"><div><h2>Slip upah</h2><p class="sub">' + esc(labelMinggu(m)) +
      (berjalan ? ' · minggu berjalan, upah sampai hari ini' : '') + '</p></div><button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
      '<div class="chips slip-orang"></div><div class="slip-tambahan"></div>' +
      '<pre class="slip-pratinjau" aria-label="Pratinjau slip"></pre>' +
      '<div class="slip-atur"><span class="label-kecil">Kertas</span><div class="chips">' + ['58', '80'].map(function (k) {
        return '<label class="chip"><input type="radio" name="slip-kertas" value="' + k + '"' + (ambil('slipKertas', '58') === k ? ' checked' : '') + '><span>' + k + ' mm</span></label>';
      }).join('') + '</div></div><div class="slip-printer"></div><div class="baris-tombol slip-tombol"></div><div class="slip-wa"></div></div>');
    var q1 = function (s) { return q(div, s); };

    var orangDipilih = function () { return pilih ? m.orang.filter(function (o) { return o.nama === pilih; }) : m.orang; };
    var semuaBaris = function () {
      var W = lebarSlip();
      return orangDipilih().map(function (o) { return barisSlip(m, o, berjalan, pilih ? tambah : null, W); });
    };
    var gambarOrang = function () {
      q1('.slip-orang').innerHTML = '<label class="chip"><input type="radio" name="slip-siapa" value=""' + (pilih ? '' : ' checked') + '><span>Semua (' + m.orang.length + ')</span></label>' +
        m.orang.map(function (o) {
          return '<label class="chip"><input type="radio" name="slip-siapa" value="' + esc(o.nama) + '"' + (pilih === o.nama ? ' checked' : '') + '><span>' + esc(o.nama) + '</span></label>';
        }).join('');
      q1('.slip-tambahan').innerHTML = pilih ? '<details class="lipat slip-bonus"' + (tambah.bonus || tambah.potong ? ' open' : '') + '><summary class="tautan">Tambahan (bonus) atau potongan (kasbon) ›</summary>' +
        '<p class="catatan">Hanya tertulis di slip, tidak disimpan. Potongan kasbon catat sebagai pembayaran di Catatan bon (cara: Potong upah).</p>' +
        (sisaKasbon(pilih) ? '<p class="catatan"><b>' + esc(pilih) + ' masih punya bon ' + esc(rp(sisaKasbon(pilih))) + '</b> yang belum lunas. <a href="#/bon">Buka Catatan bon ›</a></p>' : '') +
        '<div class="slip-isian"><input class="masukan" inputmode="numeric" data-tambah="bonus" placeholder="Tambahan Rp" value="' + esc(tambah.bonus || '') + '">' +
        '<input class="masukan" data-tambah="ketBonus" placeholder="Untuk apa, contoh: bonus" value="' + esc(tambah.ketBonus || '') + '">' +
        '<input class="masukan" inputmode="numeric" data-tambah="potong" placeholder="Potongan Rp" value="' + esc(tambah.potong || '') + '">' +
        '<input class="masukan" data-tambah="ketPotong" placeholder="Untuk apa, contoh: kasbon" value="' + esc(tambah.ketPotong || '') + '"></div></details>' : '';
    };
    var gambarPratinjau = function () {
      var W = lebarSlip();
      q1('.slip-pratinjau').textContent = semuaBaris().map(function (L) { return teksSlip(L, W); }).join('\n\n' + ulang('- ', W / 2) + '\n\n');
      q1('.slip-pratinjau').style.setProperty('--kolom', W);
    };
    var gambarPrinter = function () {
      var el = q1('.slip-printer'), tombol = '';
      var o1 = pilih ? orangDipilih()[0] : null, wa = o1 ? noWa(o1.nama) : '';
      var waHtml = '';
      if (o1) {
        var teksWa = '*Slip upah ' + asciiSaja(labelMinggu(m)) + '*\n```\n' + teksSlip(semuaBaris()[0], lebarSlip()) + '\n```';
        var keWa = function (paket, label) {
          return '<a class="tombol kedua" data-aksi="wa" data-paket="' + (paket || '') + '" target="_blank" rel="noopener" href="' + esc(tautanWa(wa, teksWa, paket)) + '">' + ikon('pesan') + label + '</a>';
        };
        waHtml = '<span class="label-kecil">Kirim slip ke ' + esc(o1.nama) + (wa ? '' : ' (No HP belum diisi di Kelola › Karyawan, pilih kontaknya di WhatsApp)') + '</span>' +
          (adaPilihanWa() ? '<div class="baris-tombol">' + htmlTautanWa(wa, teksWa, 'pribadi', 'WhatsApp') + htmlTautanWa(wa, teksWa, 'bisnis', 'WA Bisnis') + '</div>'
            : '<div class="baris-tombol">' + keWa('', 'Kirim lewat WhatsApp') + '</div>' +
              (DI_APK ? '<p class="catatan">Untuk memilih WhatsApp biasa atau WA Bisnis, pasang <a href="' + APK_TERBARU + '" target="_blank" rel="noopener">APK Sembada terbaru</a>.</p>' : ''));
      }
      q1('.slip-wa').innerHTML = waHtml;
      if (PRINTER) {
        var st = printerStatus();
        var pesan = '';
        if (!st.ada) pesan = 'HP ini tidak punya Bluetooth.';
        else if (!st.izin) pesan = '<button class="tombol kedua penuh" data-aksi="izin">Izinkan aplikasi memakai Bluetooth</button>';
        else if (!st.nyala) pesan = 'Bluetooth HP masih mati. Nyalakan dulu, lalu ketuk <button class="tautan" data-aksi="segar">Muat ulang printer</button>';
        var daftarP = st.ada && st.izin && st.nyala ? printerDaftar() : [];
        var terakhir = ambil('slipPrinter', '');
        if (!pesan && !daftarP.length) pesan = 'Belum ada printer yang dipasangkan. Buka Pengaturan › Bluetooth di HP, pasangkan (pair) printer thermal (PIN biasanya 0000 atau 1234), lalu ketuk <button class="tautan" data-aksi="segar">Muat ulang printer</button>';
        el.innerHTML = '<span class="label-kecil">Printer Bluetooth</span>' + (pesan ? '<p class="catatan">' + pesan + '</p>' :
          '<select class="masukan" id="slip-pilih-printer">' + daftarP.map(function (p) {
            return '<option value="' + esc(p.alamat) + '"' + (p.alamat === terakhir ? ' selected' : '') + '>' + esc(p.nama || p.alamat) + (p.printer ? '' : ' (bukan printer?)') + '</option>';
          }).join('') + '</select>');
        if (!pesan) tombol += '<button class="tombol utama" data-aksi="cetak">' + ikon('printer') + 'Cetak' + (pilih ? '' : ' semua') + '</button>';
      } else if (DI_ANDROID) {
        el.innerHTML = '<p class="catatan">' + (DI_APK ? 'Untuk cetak langsung ke printer Bluetooth, pasang <a href="' + APK_TERBARU + '" target="_blank" rel="noopener">APK Sembada terbaru</a>. ' : 'Cetak langsung hanya dari APK Sembada. ') +
          'Bisa juga lewat aplikasi <b>RawBT</b> (gratis di Play Store) yang sudah tersambung ke printer, atau bagikan gambar slip ke aplikasi printer.</p>';
        tombol += '<button class="tombol kedua" data-aksi="gambar">' + ikon('bagikan') + 'Gambar slip</button>' +
          '<button class="tombol utama" data-aksi="rawbt">' + ikon('printer') + 'Cetak lewat RawBT</button>';
      } else {
        // iPhone/iPad dan komputer tidak bisa mengirim perintah ke printer Bluetooth dari browser.
        // Slip dijadikan gambar selebar kertas, lalu dibuka lewat menu Bagikan di aplikasi printer thermal-nya.
        el.innerHTML = '<p class="catatan">' + (DI_IOS
          ? 'Di iPhone, slip dicetak lewat <b>aplikasi printer thermal</b> (aplikasi bawaan printer yang sudah tersambung Bluetooth). Ketuk <b>Bagikan gambar slip</b>, lalu pilih aplikasi printernya. Kalau tidak muncul di daftar, pilih <b>Simpan Gambar</b> lalu buka dari aplikasi printer.'
          : 'Dari komputer, unduh gambar slip lalu cetak dari aplikasi printer.') + '</p>';
        tombol += '<button class="tombol utama" data-aksi="gambar">' + ikon('bagikan') + (DI_IOS ? 'Bagikan gambar slip' : 'Unduh gambar slip') + '</button>';
      }
      q1('.slip-tombol').innerHTML = tombol;
    };
    var gambar = function () { gambarOrang(); gambarPratinjau(); gambarPrinter(); };
    gambar();

    div.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.name === 'slip-siapa') { pilih = t.value; tambah = {}; gambar(); }
      else if (t.name === 'slip-kertas') { simpan('slipKertas', t.value); gambarPratinjau(); gambarPrinter(); }
      else if (t.id === 'slip-pilih-printer') simpan('slipPrinter', t.value);
    });
    div.addEventListener('input', function (ev) {
      var k = ev.target.dataset && ev.target.dataset.tambah;
      if (!k) return;
      tambah[k] = /^ket/.test(k) ? ev.target.value.trim() : (angkaBulat(ev.target.value) || 0);
      gambarPratinjau(); gambarPrinter();
    });
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      var aksi = a.dataset.aksi;
      if (aksi === 'tutup') { div.remove(); return; }
      if (aksi === 'wa') return;   // tautan ke WhatsApp / WA Bisnis
      if (aksi === 'segar') { gambarPrinter(); return; }
      if (aksi === 'izin') {
        window.__izinBluetooth = function () { if (document.body.contains(div)) gambarPrinter(); };
        try { PRINTER.mintaIzin(); } catch (e) { toast('Tidak bisa meminta izin Bluetooth.'); }
        return;
      }
      var data = base64Bytes(bytesSlip(semuaBaris(), lebarSlip()));
      if (aksi === 'rawbt') { location.href = 'rawbt:base64,' + data; return; }
      if (aksi === 'gambar') { bagikanGambarSlip(semuaBaris(), lebarSlip(), 'slip-upah-' + (pilih ? pilih : 'semua').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + m.mulai); return; }
      if (aksi === 'cetak') {
        var pr = q1('#slip-pilih-printer');
        if (!pr || !pr.value) { toast('Pilih printernya dulu.'); return; }
        simpan('slipPrinter', pr.value);
        var id = 'c' + Date.now();
        a.disabled = true; a.textContent = 'Mencetak…';
        window.__hasilCetak = function (idHasil, ok, pesan) {
          if (idHasil !== id) return;
          a.disabled = false; a.innerHTML = ikon('printer') + 'Cetak' + (pilih ? '' : ' semua');
          toast(ok ? 'Slip sudah dikirim ke printer.' : (pesan || 'Gagal mencetak.'), ok ? 3000 : 7000);
        };
        try { PRINTER.cetak(pr.value, data, id); } catch (e) { window.__hasilCetak(id, false, 'Gagal mencetak: ' + e.message); }
      }
    });
    return div;
  }

  function htmlKeterangan(m) {
    if (!m.keterangan) return '';
    var isi = m.keterangan.length ? m.keterangan.map(function (k) {
      return '<div class="baris-ket"><div class="ket-atas"><b>' + esc(namaHari(k.tgl) + ', ' + tglIndo(k.tgl)) + '</b><span class="chip-bagian">' + esc(k.bagian) + '</span></div>' +
        '<p>' + esc(k.isi) + '</p></div>';
    }).join('') : '<p class="catatan">Tidak ada keterangan di minggu ini.</p>';
    return '<div class="daftar-baris" id="daftar-keterangan"><div class="daftar-judul">Keterangan & kejadian tidak biasa' +
      (m.keterangan.length ? ' · ' + m.keterangan.length : '') + '</div>' + isi + '</div>';
  }

  function htmlAlat(m) {
    var alat = m.alat || [];
    if (!alat.length) return '';
    return '<div class="daftar-baris daftar-alat"><div class="daftar-judul">Per alat suling</div>' + alat.map(function (a) {
      var rinci = [a.operator || (a.sulingan ? '' : 'belum ada catatan')].filter(function (x) { return x; });
      rinci.push(a.hariKosong ? a.hariKosong + ' hari kosong' : 'jalan terus');
      if (a.minyakPerSulingan) rinci.push(ang(a.minyakPerSulingan, 3) + ' kg/sulingan');
      return '<div class="baris-angka"><span>' + esc(a.nama) + '<small>' + esc(rinci.join(' · ')) + '</small></span><b>' + ang(a.sulingan, 0) + ' sulingan</b></div>';
    }).join('') + '</div>';
  }

  function htmlRingkasMini(r) {
    if (!r || !r.minggu || !r.minggu.length) return '';
    var t = tampilanAktif();
    var daftar = r.minggu;
    var idx = indeksPilihan(daftar, 'mingguDipilih', function (m) { return m.mulai; });
    var m = daftar[idx], sebelum = daftar[idx + 1];
    var perlu = (r.peringatan || []).filter(function (p) { return ['Aman', 'BACA', ''].indexOf(p.status) < 0; }).length;
    var angka = (t.ringkasAngka || []).filter(function (k) { return ANGKA[k]; });
    return (t.stokBeranda !== false ? htmlStokMini(r.stok) : '') + '<div class="kartu kartu-ringkas"><h2>Ringkasan minggu</h2>' + selectMinggu(daftar, idx) +
      '<p class="sub">' + (idx === 0 ? 'Data sampai ' + esc(tglIndo(r.dataSampai) || '–') : 'Minggu yang sudah lewat') + '</p>' +
      (angka.length ? '<div class="angka-grid">' + angka.map(function (k) { return kotakDari(k, m, sebelum); }).join('') + '</div>' : '') +
      (t.upahBeranda !== false ? htmlUpah(m, idx === 0) : '') +
      (perlu ? '<button class="status galat" style="margin:12px 0 0" data-ke="#/ringkasan">' + ikon('awan') + perlu + ' hal perlu ditangani</button>' : '') +
      '<button class="tautan" data-ke="#/ringkasan">Lihat ringkasan lengkap ›</button></div>';
  }

  // ---- stok minyak (dihitung dari catatan, terbaru setiap kali dimuat)
  function rincianStok(st) {
    var r = [];
    if (st.dasar) r.push('Ditimbang ' + tglIndo(st.dasar.tgl) + ': ' + ang(st.dasar.kg) + ' kg' + (st.dasar.sumber === 'Saring' ? ' (di Saring Minyak)' : ''));
    else r.push('Belum pernah ditimbang: dihitung dari semua catatan');
    r.push('+ disaring ' + ang(st.masuk) + ' kg' + (st.nMasuk ? ' (' + st.nMasuk + ' kali)' : ''));
    r.push('− terjual ' + ang(st.keluar) + ' kg' + (st.nKeluar ? ' (' + st.nKeluar + ' kali)' : ''));
    if (st.kurang) r.push('− dikurangi ' + ang(st.kurang) + ' kg (hilang, tumpah, dll.)');
    if (st.tambah) r.push('+ ditambah ' + ang(st.tambah) + ' kg');
    return r;
  }
  function peringatanStok(st) {
    if (st.kg < 0) return 'Stok menurut catatan minus. Ada saring yang belum dicatat, atau ada stok lama sebelum catatan dimulai. Timbang minyak di gudang, lalu Atur stok › Samakan dengan timbangan.';
    if (!st.dasar) return 'Belum pernah ditimbang. Timbang minyak di gudang sekali, supaya angka ini bisa dicocokkan.';
    return '';
  }
  function htmlStokMini(st) {
    if (!st) return '';
    var awas = peringatanStok(st);
    return '<div class="kartu kartu-stok"><div class="stok-atas"><div><span class="label-kecil">Stok minyak sekarang</span>' +
      '<b class="stok-angka' + (st.kg < 0 ? ' minus' : '') + '">' + esc(ang(st.kg)) + ' kg</b></div>' +
      '<button class="tautan" data-ke="#/ringkasan">Rincian ›</button></div>' +
      '<p class="sub">' + esc(rincianStok(st).join(' · ')) + '</p>' +
      (st.menunggu || tungguKelompok('stok') ? '<div class="label-tunggu">' + ikon('awan') + 'Perubahan stok belum terkirim: angka ini perkiraan.</div>' : '') +
      (awas ? '<div class="pratinjau awas">' + esc(awas) + '</div>' : '') + '</div>';
  }
  function htmlStok(st) {
    if (!st) return '';
    var awas = peringatanStok(st);
    var akhir = [];
    if (st.akhirMasuk) akhir.push('Saring terakhir ' + tglIndo(st.akhirMasuk.tgl) + ': ' + ang(st.akhirMasuk.kg) + ' kg');
    if (st.akhirKeluar) akhir.push('Jual terakhir ' + tglIndo(st.akhirKeluar.tgl) + ': ' + ang(st.akhirKeluar.kg) + ' kg' + (st.akhirKeluar.pembeli ? ' ke ' + st.akhirKeluar.pembeli : ''));
    // Hasil timbang bisa diketuk untuk diubah atau dihapus (butuh API yang mengirim nomor baris).
    var riwayat = (st.riwayat || []).map(function (x, i) {
      var atur = x.jenis === 'Kurangi' || x.jenis === 'Tambah';
      var sel = atur ? (x.alasan || (x.jenis === 'Kurangi' ? 'dikurangi' : 'ditambah')) :
        (x.selisih === null || x.selisih === undefined ? '' : (x.selisih > 0 ? '+' : '') + ang(x.selisih) + ' kg dari catatan');
      var bisa = !!x.baris && admin() && !x.menunggu && !tungguKelompok('stok');
      var jenisTeks = x.jenis === 'Kurangi' ? 'Dikurangi' : x.jenis === 'Tambah' ? 'Ditambah' : 'Ditimbang';
      return '<div class="baris-angka' + (bisa ? ' timbang-ketuk" data-timbang="' + i + '" role="button" tabindex="0" aria-label="Ubah ' + esc(jenisTeks.toLowerCase() + ' ' + tglIndo(x.tgl)) : '') + '">' +
        '<span>' + esc(tglIndo(x.tgl)) + ' · ' + esc(jenisTeks) + (bisa ? ' <i class="ubah-kecil">' + ikon('pensil') + '</i>' : '') +
        '<small>' + esc([x.oleh, x.ket, x.menunggu ? 'belum terkirim' : ''].filter(function (y) { return y; }).join(' · ')) + '</small></span>' +
        '<b' + (x.jenis === 'Kurangi' ? ' class="merah"' : '') + '>' + esc(atur ? (x.jenis === 'Kurangi' ? '−' : '+') + ang(x.jumlah) + ' kg' : ang(x.kg) + ' kg') +
        '<small class="' + (!atur && x.selisih < 0 ? 'merah' : '') + '">' + esc(sel) + '</small></b></div>';
    }).join('');
    return '<div class="kartu kartu-stok"><h2>Stok minyak</h2>' +
      '<div class="stok-atas"><b class="stok-angka' + (st.kg < 0 ? ' minus' : '') + '">' + esc(ang(st.kg)) + ' kg</b></div>' +
      '<div class="rincian-stok">' + rincianStok(st).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' +
      (st.menunggu || tungguKelompok('stok') ? '<div class="label-tunggu">' + ikon('awan') + 'Ada perubahan stok belum terkirim: angka ini perkiraan.</div>' : '') +
      (akhir.length ? '<p class="sub">' + esc(akhir.join(' · ')) + '</p>' : '') +
      (awas ? '<div class="pratinjau awas">' + esc(awas) + '</div>' : '') +
      '<button class="tombol utama penuh" id="catat-timbang" style="margin-top:12px">' + ikon('pensil') + 'Atur stok</button>' +
      '<p class="bantuan-stok">Kurangi (hilang, tumpah, sampel), tambah, atau samakan dengan hasil timbangan.</p>' +
      (riwayat ? '<div class="daftar-baris"><div class="daftar-judul">Timbang & atur stok terakhir' + (admin() && (st.riwayat || []).some(function (x) { return x.baris; }) ? ' · ketuk untuk mengubah' : '') + '</div>' + riwayat + '</div>' : '') + '</div>';
  }
  // Atur stok: kurangi (hilang, tumpah, sampel), tambah, atau samakan dengan hasil timbangan.
  // lama = satu baris dari stok.riwayat (diubah atau dihapus). st = stok sekarang (untuk pratinjau).
  var CARA_STOK = {Kurangi: 'Kurangi stok', Tambah: 'Tambah stok', Timbang: 'Samakan dengan timbangan'};
  var ALASAN_KURANG = ['Hilang', 'Tumpah / bocor', 'Sampel / contoh', 'Dipakai sendiri', 'Rusak'];
  var ALASAN_TAMBAH = ['Minyak lama ketemu', 'Koreksi catatan', 'Titipan / beli minyak'];
  function lembarTimbang(selesai, lama, st) {
    var bidang = [
      {j: 'pilih', h: 'Cara', opsi: [CARA_STOK.Kurangi, CARA_STOK.Tambah, CARA_STOK.Timbang]},
      {j: 'tanggal', h: 'Tanggal'},
      {j: 'desimal', h: 'Jumlah (kg)', mode: ['Kurangi', 'Tambah'], bantuan: 'Berapa kg yang dikurangi atau ditambahkan. Contoh 2,9.'},
      {j: 'desimal', h: 'Stok ditimbang (kg)', mode: ['Timbang'],
        bantuan: 'Timbang semua minyak di gudang. Stok di aplikasi jadi sama dengan angka ini; selisihnya dengan catatan tercatat. Contoh 12,5.'},
      {j: 'pilih', h: 'Alasan dikurangi', label: 'Alasan', opsi: ALASAN_KURANG, lainnya: true, mode: ['Kurangi']},
      {j: 'pilih', h: 'Alasan ditambah', label: 'Alasan', opsi: ALASAN_TAMBAH, lainnya: true, mode: ['Tambah']},
      {j: 'teks', h: 'Keterangan', wajib: false, bantuan: 'Contoh: jeriken bocor di gudang, atau termasuk 2 jeriken di rumah.'}
    ];
    var jenisLama = lama ? (lama.jenis || 'Timbang') : 'Kurangi';
    var draf = {'Cara': CARA_STOK[jenisLama]};
    if (lama) {
      draf['Tanggal'] = lama.tgl;
      draf['Keterangan'] = lama.ket || '';
      if (jenisLama === 'Timbang') draf['Stok ditimbang (kg)'] = String(lama.kg).replace('.', ',');
      else {
        draf['Jumlah (kg)'] = String(lama.jumlah).replace('.', ',');
        draf[jenisLama === 'Kurangi' ? 'Alasan dikurangi' : 'Alasan ditambah'] = lama.alasan || '';
      }
    }
    var labelSimpan = lama ? 'Simpan perubahan' : 'Simpan';
    var stokKini = st && typeof st.kg === 'number' ? st.kg : null;
    var div = bukaLembar((lama ? '<h2>Ubah ' + (jenisLama === 'Timbang' ? 'hasil timbang' : 'atur stok') + '</h2><p class="sub">Dicatat ' + esc(lama.oleh || '') + '. Stok dihitung ulang.</p>'
      : '<h2>Atur stok minyak</h2><p class="sub">' + (stokKini === null ? 'Kurangi, tambah, atau samakan dengan hasil timbangan.' : 'Stok sekarang menurut catatan: <b>' + esc(ang(stokKini)) + ' kg</b>') + '</p>') +
      '<form novalidate>' + bidang.map(function (b, i) { return htmlBidang(b, i, draf, 't'); }).join('') +
      '<div class="pratinjau" id="pratinjau-stok" hidden></div></form>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">' + labelSimpan + '</button></div>' +
      (lama ? '<div class="baris-tombol"><button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus catatan ini</button></div>' : ''));
    var form = q(div, 'form');
    var cara = function () {
      var v = nilaiRadio(form, 't0');
      return Object.keys(CARA_STOK).filter(function (k) { return CARA_STOK[k] === v; })[0] || 'Kurangi';
    };
    var segarkan = function () {
      var c = cara();
      bidang.forEach(function (b, i) {
        var el = q(form, '.bidang[data-h="' + b.h + '"]');
        if (el) el.hidden = !!b.mode && b.mode.indexOf(c) < 0;
      });
      var pr = q(form, '#pratinjau-stok');
      var skr = hariIni(), tgl = (q(form, '[name=t1]') || {}).value;
      var jml = angkaDesimal((q(form, c === 'Timbang' ? '[name=t3]' : '[name=t2]') || {}).value || '');
      // Pratinjau hanya untuk catatan baru hari ini (tanggal lain dihitung dari stok di tanggal itu).
      if (lama || stokKini === null || tgl !== skr || isNaN(jml)) { pr.hidden = true; return; }
      var jadi = c === 'Kurangi' ? stokKini - jml : c === 'Tambah' ? stokKini + jml : jml;
      jadi = Math.round(jadi * 100) / 100;
      pr.hidden = false;
      pr.className = 'pratinjau' + (jadi < 0 ? ' awas' : '');
      pr.innerHTML = 'Stok: <b>' + esc(ang(stokKini)) + ' kg → ' + esc(ang(jadi)) + ' kg</b>' +
        (c === 'Timbang' && jadi !== stokKini ? ' (' + (jadi > stokKini ? 'lebih ' : 'kurang ') + esc(ang(Math.abs(jadi - stokKini))) + ' kg dari catatan)' : '') +
        (jadi < 0 ? '<br>Stok tidak boleh minus.' : '');
    };
    pasangFormDinamis(form);
    form.addEventListener('change', segarkan);
    form.addEventListener('input', segarkan);
    segarkan();
    // Langsung tertutup dan stok di HP berubah (perkiraan); dikirim di belakang lewat antrian.
    var kirimStok = function (aksi, data, ubahLokal, pesan, ringkas) {
      var rk = ambil('ringkasan', null);
      if (rk && rk.stok) { try { ubahLokal(rk.stok); } catch (e) { /* perkiraan saja */ } rk.stok.menunggu = true; simpan('ringkasan', rk); }
      antriAksi(aksi, data, {label: data.hapus ? 'Hapus atur stok' : (lama ? 'Ubah atur stok' : 'Atur stok'), kelompok: 'stok', ringkas: ringkas});
      div.remove();
      toast(pesan + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 6000);
      selesai();
    };
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      if (a.dataset.aksi === 'batal') { div.remove(); return; }
      if (a.dataset.aksi === 'hapus') {
        var ringkas = jenisLama === 'Timbang' ? ang(lama.kg) + ' kg' : (jenisLama === 'Kurangi' ? '−' : '+') + ang(lama.jumlah) + ' kg';
        tanyaHapus(jenisLama === 'Timbang' ? 'Hasil timbang' : 'Atur stok', tglIndo(lama.tgl) + ' · ' + ringkas, function () {
          kirimStok('stokUbah', {hapus: true, baris: lama.baris, w: lama.w, tanggalLama: lama.tgl}, function (st) {
            st.riwayat = (st.riwayat || []).filter(function (x) { return !(x.baris === lama.baris && x.w === lama.w); });
          }, 'Dihapus. Stok dihitung ulang setelah terkirim.', tglIndo(lama.tgl) + ' · ' + ringkas);
        });
        return;
      }
      var c = cara();
      // Bidang yang tidak dipakai cara ini dilewati (k), urutan tetap supaya nama isian t0, t1, ... cocok.
      var h = bacaIsian(bidang.map(function (b) {
        if (!b.mode || b.mode.indexOf(c) >= 0) return b;
        var x = {}; Object.keys(b).forEach(function (k) { x[k] = b[k]; }); x.k = true; return x;
      }), false, 't', form);
      var jumlah = h.nilai['Jumlah (kg)'];
      if (c !== 'Timbang' && typeof jumlah === 'number' && !(jumlah > 0)) h.salah.push(['Jumlah (kg)', 'Tulis jumlah lebih dari 0.']);
      if (c === 'Kurangi' && !lama && stokKini !== null && h.nilai['Tanggal'] === hariIni() && jumlah > stokKini + 1e-9) {
        h.salah.push(['Jumlah (kg)', 'Stok menurut catatan hanya ' + ang(stokKini) + ' kg. Kalau gudang sudah kosong, pilih "Samakan dengan timbangan" dan tulis 0.']);
      }
      tandaiSalah(h.salah, form);
      if (h.salah.length) return;
      var data = {jenis: c, tanggal: h.nilai['Tanggal'], keterangan: h.nilai['Keterangan'] || ''};
      if (c === 'Timbang') data.kg = h.nilai['Stok ditimbang (kg)'];
      else { data.jumlah = jumlah; data.alasan = h.nilai[c === 'Kurangi' ? 'Alasan dikurangi' : 'Alasan ditambah'] || ''; }
      if (lama) { data.baris = lama.baris; data.w = lama.w; data.tanggalLama = lama.tgl; }
      // Stok baru bisa diperkirakan di HP hanya untuk catatan baru hari ini (tanggal lain dihitung server).
      var kini = !lama && stokKini !== null && data.tanggal === hariIni();
      var jadi = !kini ? null : Math.round((c === 'Kurangi' ? stokKini - jumlah : c === 'Tambah' ? stokKini + jumlah : data.kg) * 100) / 100;
      var entri = {tgl: data.tanggal, jenis: c, kg: c === 'Timbang' ? data.kg : jadi, jumlah: c === 'Timbang' ? null : jumlah, alasan: data.alasan || '',
        selisih: c === 'Timbang' && kini ? Math.round((data.kg - stokKini) * 100) / 100 : null, ket: data.keterangan, oleh: akses().nama || '', menunggu: true};
      var pesan;
      if (c === 'Timbang') {
        pesan = !kini ? 'Tersimpan.' : entri.selisih === 0 ? 'Tersimpan. Cocok dengan catatan.' :
          'Tersimpan. ' + (entri.selisih > 0 ? 'Lebih ' : 'Kurang ') + ang(Math.abs(entri.selisih)) + ' kg dari catatan (' + ang(stokKini) + ' kg).';
      } else {
        pesan = 'Stok ' + (c === 'Kurangi' ? 'dikurangi ' : 'ditambah ') + ang(jumlah) + ' kg.' + (kini ? ' Stok sekarang ' + ang(jadi) + ' kg.' : '');
      }
      kirimStok(lama ? 'stokUbah' : 'stokCatat', data, function (st) {
        if (kini) st.kg = jadi;
        var daftar = (st.riwayat || []).filter(function (x) { return !(lama && x.baris === lama.baris && x.w === lama.w); });
        st.riwayat = [entri].concat(daftar).slice(0, 8);
      }, pesan, tglIndo(data.tanggal) + ' · ' + (c === 'Timbang' ? 'ditimbang ' + ang(data.kg) + ' kg' : (c === 'Kurangi' ? '−' : '+') + ang(jumlah) + ' kg'));
    });
  }

  // ------------------------------------------------------------ uang usaha & uang pribadi (3.18, hanya pemilik)
  // Saldo dihitung di API: hitungan uang terakhir + semua uang masuk/keluar yang dicatat sesudahnya
  // (Kas sesuai pilihan uang usaha/pribadi, ambil bahan, penjualan yang sudah dibayar, bayar upah, pindah uang).
  var uangJalan = null, uangWaktu = 0;
  function muatUang(paksa) {
    if (!dukungDompet()) return Promise.reject(new Error('Uang usaha & pribadi hanya untuk pemilik.'));
    if (!paksa && uangJalan) return uangJalan;
    // Baru dimuat (kurang dari 1 menit) dan tidak ada perubahan sejak itu: tidak perlu bertanya ke Google lagi.
    var lama = ambil('uang', null);
    if (!paksa && lama && !lama.menunggu && Date.now() - uangWaktu < 60000) return Promise.resolve({u: lama, sama: true});
    var p = panggil('uang', paksa ? {segar: true} : {}).then(function (r) {
      if (!r || !r.ok) throw new Error(/tidak dikenal/i.test((r && r.galat) || '') ? PESAN_API_LAMA.replace(', lalu ketuk Kirim ulang.', '.') : ((r && r.galat) || 'Gagal memuat uang.'));
      return terimaUang(r.uang);
    });
    uangJalan = p;
    p.then(function () { uangJalan = null; }, function () { uangJalan = null; });
    return p;
  }
  // Data uang dari server. Kalau masih ada perubahan uang di antrian, perkiraan di HP dipertahankan.
  function terimaUang(u) {
    if (u && u.ok === false) throw new Error(u.galat || 'Gagal memuat uang.');
    if (u && u.uang && u.ok) u = u.uang;
    var lama = ambil('uang', null);
    if (tungguKelompok('uang') && lama) return {u: lama, sama: true};
    simpan('uang', u);
    uangWaktu = Date.now();
    return {u: u, sama: !!lama && JSON.stringify(lama) === JSON.stringify(u)};
  }
  function hariLalu(iso) { var n = -selisihHari(iso); return n <= 0 ? 'hari ini' : n === 1 ? 'kemarin' : n + ' hari lalu'; }

  function htmlUang(u, lengkap, galat) {
    var kepala = '<div class="uang-atas"><h2>Uang usaha & pribadi</h2>' + (lengkap ? '' : '<button class="tautan" data-ke="#/uang">Rincian ›</button>') + '</div>';
    if (!u) return '<div class="kartu kartu-uang">' + kepala + (galat ? '<div class="galat-kartu">' + esc(galat) + '</div>' : '<p class="sub">Memuat…</p>') + '</div>';
    if (!u.ada) {
      return '<div class="kartu kartu-uang">' + kepala +
        '<p class="sub">Hitung sekali uang yang ada sekarang: tunai + saldo rekening. Setelah itu saldonya berjalan sendiri dari catatan ' +
        '(Kas, ambil bahan, penjualan, bayar upah, dan pindah uang).</p>' +
        '<button class="tombol utama penuh" data-uang="hitung" style="margin-top:12px">' + ikon('dompet') + 'Hitung uang sekarang</button></div>';
    }
    var minusP = u.pribadi < 0, lama = -selisihHari(u.dasar.tgl);
    return '<div class="kartu kartu-uang">' + kepala +
      '<div class="angka-grid">' +
      '<div class="angka"><span>Uang usaha</span><b class="' + (u.usaha < 0 ? 'minus' : '') + '">' + esc(rp(u.usaha)) + '</b></div>' +
      '<div class="angka"><span>Uang pribadi</span><b class="' + (minusP ? 'minus' : '') + '">' + esc(rp(u.pribadi)) + '</b>' +
      (minusP ? '<small class="merah">kurang, terpakai dari uang usaha</small>' : '') + '</div></div>' +
      (u.bebas !== u.usaha ? '<div class="rincian-bebas">' +
        (u.upahUtang > 0 ? bRinci('Upah karyawan belum dibayar', '− ' + rp(u.upahUtang)) : '') +
        (minusP ? bRinci('Uang usaha terpakai untuk pribadi', '− ' + rp(-u.pribadi)) : '') +
        bRinci('Uang usaha bebas dipakai', rp(u.bebas), '', 'total') + '</div>' : '') +
      '<p class="sub">Dihitung ' + esc(tglIndo(u.dasar.tgl)) + ' (' + esc(hariLalu(u.dasar.tgl)) + '). Semua uang menurut catatan: ' + esc(rp(u.total)) + '.</p>' +
      (u.menunggu || tungguKelompok('uang') ? '<div class="label-tunggu">' + ikon('awan') + 'Ada perubahan belum terkirim: angka ini perkiraan.</div>' : '') +
      (lama >= 7 ? '<div class="pratinjau awas">Sudah ' + lama + ' hari belum dihitung. Hitung uang lagi supaya angkanya tetap cocok.</div>' : '') +
      '<div class="baris-tombol tombol-uang"><button class="tombol kedua" data-ke="#/isi/kas/pindah">Pindah uang</button>' +
      '<button class="tombol kedua" data-uang="hitung">Hitung uang</button>' +
      (u.upahUtang > 0 ? '<button class="tombol kedua" data-uang="bayar">Bayar upah</button>' : '') + '</div></div>';
  }

  var LABEL_JENIS_UANG = {jual: 'Penjualan dibayar', bahan: 'Ambil bahan', gajian: 'Bayar upah', kasMasuk: 'Kas masuk', kasKeluar: 'Kas keluar',
    pindahMasuk: 'Pindah masuk', pindahKeluar: 'Pindah keluar'};
  function htmlLayarUang(u, galat) {
    if (!u) return galat ? '<div class="galat-kartu">' + esc(galat) + '</div>' : '<div class="memuat">Memuat…</div>';
    var html = htmlUang(u, true);
    if (u.ada) {
      var R = function (d, j) { return (u.rinci[d] || {})[j] || {rp: 0, n: 0}; };
      var baris = function (label, x, tanda) { return x.n ? bRinci(label, tanda + ' ' + rp(x.rp), x.n + ' catatan') : ''; };
      var awal = 'Dihitung ' + tglIndo(u.dasar.tgl);
      var usaha = bRinci(awal, rp(u.dasar.usaha)) + baris('Penjualan dibayar', R('Usaha', 'jual'), '+') + baris('Ambil bahan', R('Usaha', 'bahan'), '−') +
        baris('Bayar upah', R('Usaha', 'gajian'), '−') + baris('Kas masuk', R('Usaha', 'kasMasuk'), '+') + baris('Kas keluar', R('Usaha', 'kasKeluar'), '−') +
        baris('Dari uang pribadi', R('Usaha', 'pindahMasuk'), '+') + baris('Ke uang pribadi', R('Usaha', 'pindahKeluar'), '−') +
        bRinci('Uang usaha sekarang', rp(u.usaha), '', 'total');
      var pribadi = bRinci(awal, rp(u.dasar.pribadi)) + baris('Kas masuk', R('Pribadi', 'kasMasuk'), '+') + baris('Kas keluar', R('Pribadi', 'kasKeluar'), '−') +
        baris('Dari uang usaha', R('Pribadi', 'pindahMasuk'), '+') + baris('Ke uang usaha', R('Pribadi', 'pindahKeluar'), '−') +
        bRinci('Uang pribadi sekarang', rp(u.pribadi), '', 'total');
      var upah = bRinci('Belum dibayar saat dihitung', rp(u.upah.awal)) + bRinci('Dikerjakan sesudahnya', '+ ' + rp(u.upah.dikerjakan)) +
        bRinci('Dibayar', '− ' + rp(u.upah.dibayar)) + bRinci('Belum dibayar sekarang', rp(u.upahUtang), '', 'total');
      html += '<section class="kartu kartu-uang"><h2>Dari mana angkanya</h2><p class="sub">Hitungan ' + esc(tglIndo(u.dasar.tgl)) + ' ditambah semua catatan sesudahnya.</p>' +
        '<div class="daftar-baris"><div class="daftar-judul">Uang usaha</div>' + usaha + '</div>' +
        '<div class="daftar-baris"><div class="daftar-judul">Uang pribadi</div>' + pribadi + '</div>' +
        '<div class="daftar-baris"><div class="daftar-judul">Upah karyawan</div>' + upah + '</div>' +
        (u.piutang && u.piutang.n ? '<p class="catatan">Penjualan belum dibayar pembeli: ' + esc(rp(u.piutang.rp)) + ' (' + u.piutang.n +
          ' catatan). Masuk uang usaha setelah ditandai lunas.</p>' : '') + '</section>';
      if (u.catatan && u.catatan.length) {
        html += '<section class="kartu kartu-uang"><h2>Catatan sesudah dihitung</h2><div class="daftar-baris">' + u.catatan.map(function (c) {
          return bRinci(tglIndo(c.tgl) + ' · ' + (c.apa || LABEL_JENIS_UANG[c.jenis] || ''), (c.rp > 0 ? '+' : '−') + ' ' + rp(Math.abs(c.rp)),
            [c.ket, 'uang ' + String(c.dompet).toLowerCase()].filter(function (x) { return x; }).join(' · '));
        }).join('') + '</div>' + (u.catatan.length >= 80 ? '<p class="catatan">Hanya 80 catatan terakhir yang ditampilkan.</p>' : '') + '</section>';
      }
    }
    var daftar = function (judul, isi, ket) { return isi ? '<section class="kartu kartu-uang"><h2>' + judul + '</h2><div class="daftar-baris">' + isi + '</div>' + (ket ? '<p class="catatan">' + ket + '</p>' : '') + '</section>' : ''; };
    var ketuk = function (atr, i, kiri, kecil, kanan, bawah, menunggu) {
      if (menunggu) {
        return '<div class="baris-angka menunggu"><span>' + esc(kiri) + '<small>' + esc(kecil ? kecil + ' · ' : '') + 'belum terkirim</small></span><b>' + esc(kanan) +
          (bawah ? '<small>' + esc(bawah) + '</small>' : '') + '</b></div>';
      }
      return '<div class="baris-angka timbang-ketuk" ' + atr + '="' + i + '" role="button" tabindex="0"><span>' + esc(kiri) + ' <i class="ubah-kecil">' + ikon('pensil') + '</i>' +
        '<small>' + esc(kecil) + '</small></span><b>' + esc(kanan) + (bawah ? '<small>' + esc(bawah) + '</small>' : '') + '</b></div>';
    };
    html += daftar('Hitung uang', (u.hitung || []).map(function (h, i) {
      var sel = h.selisih === null || h.selisih === undefined ? 'patokan awal' : h.selisih === 0 ? 'cocok dengan catatan' : (h.selisih > 0 ? 'lebih ' : 'kurang ') + rp(Math.abs(h.selisih));
      return ketuk('data-hitung', i, tglIndo(h.tgl) + ' · ' + (h.cara === 'Jadi satu' ? 'jadi satu' : 'terpisah'), [h.oleh, h.ket].filter(function (x) { return x; }).join(' · '),
        rp(h.usaha + h.pribadi), sel, h.menunggu);
    }).join(''), 'Ketuk untuk mengubah atau menghapus.');
    html += daftar('Pindah uang', (u.pindah || []).map(function (p, i) {
      return ketuk('data-pindah', i, tglIndo(p.tgl) + ' · ' + teksDompet(p.dari + ' → ' + p.ke), [p.oleh, p.ket].filter(function (x) { return x; }).join(' · '), rp(p.jumlah));
    }).join(''), 'Ketuk untuk mengubah. Hapus lewat Riwayat › Kas.');
    html += daftar('Bayar upah', (u.bayarUpah || []).map(function (b, i) {
      return ketuk('data-bayar', i, tglIndo(b.tgl), [b.oleh, b.ket].filter(function (x) { return x; }).join(' · '), rp(b.jumlah), '', b.menunggu);
    }).join(''), '');
    return html;
  }

  // Tombol & baris di kartu uang (Beranda dan layar Uang). selesai() menggambar ulang setelah ada perubahan.
  function pasangAksiUang(akar, selesai) {
    var buka = function (el) {
      var u = ambil('uang', null);
      var a = el.closest('[data-uang]');
      if (a) { if (a.dataset.uang === 'hitung') lembarHitungUang(null, u, selesai); else lembarBayarUpah(null, u, selesai); return true; }
      if (!u) return false;
      var h = el.closest('[data-hitung]');
      if (h) { lembarHitungUang(u.hitung[Number(h.dataset.hitung)], u, selesai); return true; }
      var b = el.closest('[data-bayar]');
      if (b) { lembarBayarUpah(u.bayarUpah[Number(b.dataset.bayar)], u, selesai); return true; }
      var p = el.closest('[data-pindah]');
      if (p) {
        var x = u.pindah[Number(p.dataset.pindah)];
        sedangDiubah = {tab: 'Kas', id: 'p:' + x.id, kembali: '#/uang',
          nilai: {'Tanggal': x.tgl, 'Jenis': 'Pindah uang', 'Dari': x.dari, 'Ke': x.ke, 'Jumlah (Rp)': x.jumlah, 'Keterangan': x.ket}};
        location.hash = '#/ubah/kas';
        return true;
      }
      return false;
    };
    akar.addEventListener('click', function (ev) { if (buka(ev.target)) ev.preventDefault(); });
    akar.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[role=button]') && buka(ev.target)) ev.preventDefault();
    });
  }

  function layarUang() {
    if (!dukungDompet()) { location.hash = '#/'; return; }
    kerangka('Uang', 'Uang usaha & uang pribadi', '<div id="isi-uang">' + htmlLayarUang(ambil('uang', null)) + '</div>', {kembali: '#/', aktif: 'beranda', muat: true, lebar: 'sedang'});
    var gambar = function (galat) { var el = document.getElementById('isi-uang'); if (el) el.innerHTML = htmlLayarUang(ambil('uang', null), galat); };
    pasangAksiUang(document.getElementById('isi-uang'), function () { gambar(); });
    var muat = function (paksa) {
      muatUang(paksa).then(function (h) { if (!h.sama || paksa) gambar(); }, function (e) {
        if (ambil('uang', null)) toast(e.message + ' Menampilkan data terakhir yang tersimpan.'); else gambar(e.message);
      });
    };
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Menghitung ulang…', 1500); muat(true); });
    // Setelah antrian terkirim: data uang terbaru biasanya sudah ikut datang, cukup digambar ulang.
    segarkanLayar = function () { if (Date.now() - uangWaktu < 5000) gambar(); else muat(false); };
    muat(false);
  }

  // Bidang yang tidak dipakai cara ini dilewati (k), urutan tetap supaya nama isian cocok.
  function bidangMode(bidang, mode) {
    return bidang.map(function (b) {
      if (!b.mode || b.mode.indexOf(mode) >= 0) return b;
      var x = {}; Object.keys(b).forEach(function (k) { x[k] = b[k]; }); x.k = true; return x;
    });
  }
  function tampilMode(form, bidang, mode) {
    bidang.forEach(function (b) { var el = q(form, '.bidang[data-h="' + b.h + '"]'); if (el) el.hidden = !!b.mode && b.mode.indexOf(mode) < 0; });
  }

  var CARA_HITUNG = {'Terpisah': 'Dihitung terpisah', 'Jadi satu': 'Masih jadi satu'};
  // Hitung uang: lama = satu baris dari uang.hitung (diubah/dihapus). u = keadaan uang sekarang (untuk isian awal & pratinjau).
  function lembarHitungUang(lama, u, selesai) {
    var bidang = [
      {j: 'pilih', h: 'Cara', label: 'Uang usaha dan uang pribadi', opsi: [CARA_HITUNG['Terpisah'], CARA_HITUNG['Jadi satu']],
        bantuan: 'Masih jadi satu: cukup hitung totalnya. Uang pribadi dianggap sama dengan catatan, sisanya uang usaha.'},
      {j: 'tanggal', h: 'Tanggal', baru: true},
      {j: 'rupiah', h: 'Uang usaha (Rp)', mode: ['Terpisah'], bantuan: 'Tunai + saldo rekening untuk usaha.'},
      {j: 'rupiah', h: 'Uang pribadi (Rp)', mode: ['Terpisah'], bantuan: 'Isi 0 kalau tidak ada.'},
      {j: 'rupiah', h: 'Total uang (Rp)', mode: ['Jadi satu'], bantuan: 'Semua tunai + saldo rekening, usaha dan pribadi.'},
      {j: 'rupiah', h: 'Upah belum dibayar (Rp)', label: 'Upah karyawan yang belum dibayar',
        bantuan: lama ? 'Upah yang belum dibayar saat itu.' : (u && u.ada ? 'Terisi dari catatan (upah dikerjakan − bayar upah). Ubah kalau berbeda. Isi 0 kalau sudah dibayar semua.'
          : 'Perkiraan dari absensi sejak Senin' + (u && u.seninIni ? ' ' + tglIndo(u.seninIni) : '') + '. Ubah kalau sebagian sudah dibayar. Isi 0 kalau sudah dibayar semua.')},
      {j: 'teks', h: 'Keterangan', wajib: false}
    ].filter(function (b) { return !(lama && b.baru); });
    var caraAwal = lama ? lama.cara : (u && u.dasar ? u.dasar.cara : 'Terpisah');
    var draf = {'Cara': CARA_HITUNG[caraAwal] || CARA_HITUNG['Terpisah']};
    if (lama) {
      if (lama.cara === 'Jadi satu') draf['Total uang (Rp)'] = String(lama.total !== null && lama.total !== undefined ? lama.total : lama.usaha + lama.pribadi);
      else { draf['Uang usaha (Rp)'] = String(lama.usaha); draf['Uang pribadi (Rp)'] = String(lama.pribadi); }
      draf['Upah belum dibayar (Rp)'] = String(lama.upah || 0);
      draf['Keterangan'] = lama.ket || '';
    } else {
      draf['Upah belum dibayar (Rp)'] = String(Math.max(0, u ? (u.ada ? u.upahUtang : u.upahMingguIni) || 0 : 0));
    }
    // Uang menurut catatan untuk pembanding (hitungan baru: keadaan sekarang; ubah: angka saat dihitung).
    var catatan = lama ? (lama.usahaCatatan === null || lama.usahaCatatan === undefined ? null : {usaha: lama.usahaCatatan, pribadi: lama.pribadiCatatan})
      : (u && u.ada ? {usaha: u.usaha, pribadi: u.pribadi} : null);
    var labelSimpan = lama ? 'Simpan perubahan' : 'Simpan';
    var div = bukaLembar('<h2>' + (lama ? 'Ubah hitungan uang' : 'Hitung uang') + '</h2>' +
      '<p class="sub">' + (lama ? 'Dihitung ' + esc(tglIndo(lama.tgl)) + (lama.oleh ? ' oleh ' + esc(lama.oleh) : '') + '.'
        : 'Hitung uang yang benar-benar ada: tunai + saldo rekening. Tabungan dan e-wallet tidak ikut.') + '</p>' +
      (lama ? '' : '<div class="pratinjau">Catat dulu pengeluaran yang belum dicatat, baru hitung. Hasil hitungan ini jadi patokan saldo berikutnya.</div>') +
      '<form novalidate>' + bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'h'); }).join('') +
      '<div class="pratinjau" id="pratinjau-uang" hidden></div></form>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">' + labelSimpan + '</button></div>' +
      (lama ? '<div class="baris-tombol"><button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus hitungan ini</button></div>' : ''));
    var form = q(div, 'form');
    var cara = function () { var v = nilaiRadio(form, 'h0'); return v === CARA_HITUNG['Jadi satu'] ? 'Jadi satu' : 'Terpisah'; };
    var baca = function (diam) { return bacaIsian(bidangMode(bidang, cara()), diam, 'h', form); };
    var segarkan = function () {
      var c = cara();
      tampilMode(form, bidang, c);
      bidang.forEach(function (b, i) {
        var pet = q(form, '#h' + i + '_pet');
        if (pet) { var v = angkaBulat((q(form, '[name=h' + i + ']') || {}).value); pet.textContent = v > 0 ? rp(v) : ''; }
      });
      var n = baca(true).nilai, pr = q(form, '#pratinjau-uang');
      var ada = c === 'Jadi satu' ? n['Total uang (Rp)'] !== undefined : n['Uang usaha (Rp)'] !== undefined && n['Uang pribadi (Rp)'] !== undefined;
      if (!catatan) { pr.hidden = !!lama; pr.innerHTML = 'Hitungan pertama: angka ini jadi patokan awal saldo.'; return; }
      var totalC = catatan.usaha + catatan.pribadi;
      var html = 'Menurut catatan: uang usaha <b>' + esc(rp(catatan.usaha)) + '</b>, uang pribadi <b>' + esc(rp(catatan.pribadi)) + '</b>';
      if (ada) {
        var total = c === 'Jadi satu' ? n['Total uang (Rp)'] : n['Uang usaha (Rp)'] + n['Uang pribadi (Rp)'];
        var sel = total - totalC;
        html += '<br>' + (sel === 0 ? 'Cocok dengan catatan.' : 'Uang yang ada <b>' + (sel > 0 ? 'lebih ' : 'kurang ') + esc(rp(Math.abs(sel))) + '</b> dari catatan.' +
          (sel < 0 ? ' Mungkin ada pengeluaran yang belum dicatat.' : ''));
      }
      pr.hidden = false;
      pr.className = 'pratinjau' + (ada && Math.abs((c === 'Jadi satu' ? n['Total uang (Rp)'] : n['Uang usaha (Rp)'] + n['Uang pribadi (Rp)']) - totalC) > 0 ? ' awas' : '');
      pr.innerHTML = html;
    };
    pasangFormDinamis(form, segarkan);
    segarkan();
    // Langsung tertutup dan angkanya berubah di HP; dikirim di belakang lewat antrian.
    var kirimUang = function (data, perkiraan, pesan, ringkas) {
      var uu = ambil('uang', null);
      if (uu) { try { perkiraan(uu); } catch (e) { uu.menunggu = true; } simpan('uang', uu); }
      antriAksi('uangHitung', data, {label: data.hapus ? 'Hapus hitung uang' : (lama ? 'Ubah hitung uang' : 'Hitung uang'), ringkas: ringkas, kelompok: 'uang'});
      div.remove(); toast(pesan + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 6000);
      if (selesai) selesai();
    };
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      if (a.dataset.aksi === 'batal') { div.remove(); return; }
      if (a.dataset.aksi === 'hapus') {
        tanyaHapus('Hitung uang', tglIndo(lama.tgl) + ' · ' + rp(lama.usaha + lama.pribadi), function () {
          kirimUang({id: lama.id, hapus: true}, function (uu) {
            uu.hitung = (uu.hitung || []).filter(function (x) { return x.id !== lama.id; });
            // Patokan saldo dihapus: saldo baru dihitung server dari hitungan sebelumnya.
            if (uu.dasar && uu.dasar.id === lama.id) uu.menunggu = true;
          }, 'Dihapus. Saldo dihitung ulang setelah terkirim.', tglIndo(lama.tgl) + ' · ' + rp(lama.usaha + lama.pribadi));
        });
        return;
      }
      var c = cara(), h = baca(false);
      if (h.nilai['Tanggal'] && h.nilai['Tanggal'] > hariIni()) h.salah.push(['Tanggal', 'Uang hanya bisa dihitung untuk hari ini atau tanggal yang sudah lewat.']);
      tandaiSalah(h.salah, form);
      if (h.salah.length) return;
      var data = {cara: c, upah: h.nilai['Upah belum dibayar (Rp)'], keterangan: h.nilai['Keterangan'] || ''};
      if (lama) data.id = lama.id; else data.tanggal = h.nilai['Tanggal'];
      if (c === 'Jadi satu') data.total = h.nilai['Total uang (Rp)'];
      else { data.usaha = h.nilai['Uang usaha (Rp)']; data.pribadi = h.nilai['Uang pribadi (Rp)']; }
      // Uang usaha & pribadi hasil hitungan ini (jadi satu: uang pribadi = catatan, sisanya usaha).
      var pribadiC = catatan ? catatan.pribadi : 0;
      var usahaB = c === 'Jadi satu' ? data.total - pribadiC : data.usaha, pribadiB = c === 'Jadi satu' ? pribadiC : data.pribadi;
      var sel = catatan ? usahaB + pribadiB - catatan.usaha - catatan.pribadi : null;
      var entri = {id: lama ? lama.id : 'baru', tgl: lama ? lama.tgl : data.tanggal, cara: c, usaha: usahaB, pribadi: pribadiB, total: c === 'Jadi satu' ? data.total : null,
        upah: data.upah, usahaCatatan: catatan ? catatan.usaha : null, pribadiCatatan: catatan ? catatan.pribadi : null, selisih: sel, ket: data.keterangan,
        oleh: lama ? lama.oleh : (akses().nama || ''), menunggu: true};
      kirimUang(data, function (uu) {
        if (!lama) {
          // Hitungan baru jadi patokan: saldo = angka yang dihitung, belum ada catatan sesudahnya.
          uu.ada = true; uu.dasar = entri; uu.usaha = usahaB; uu.pribadi = pribadiB; uu.upahUtang = data.upah;
          uu.rinci = {Usaha: {}, Pribadi: {}}; uu.catatan = []; uu.upah = {awal: data.upah, dikerjakan: 0, dibayar: 0};
          uu.hitung = [entri].concat(uu.hitung || []);
        } else {
          if (uu.dasar && uu.dasar.id === lama.id) {
            // Patokan diubah: semua catatan sesudahnya tetap, jadi saldo bergeser sebesar perubahan hitungannya.
            uu.usaha += usahaB - lama.usaha; uu.pribadi += pribadiB - lama.pribadi; uu.upahUtang += data.upah - (lama.upah || 0);
            uu.dasar = entri;
          }
          uu.hitung = (uu.hitung || []).map(function (x) { return x.id === lama.id ? entri : x; });
        }
        hitungBebasUang(uu);
      }, sel === null ? 'Tersimpan. Ini jadi patokan saldo.' : sel === 0 ? 'Tersimpan. Cocok dengan catatan.' :
        'Tersimpan. Uang yang ada ' + (sel > 0 ? 'lebih ' : 'kurang ') + rp(Math.abs(sel)) + ' dari catatan. Saldo sekarang mengikuti hitungan ini.',
        tglIndo(entri.tgl) + ' · usaha ' + rp(usahaB) + ' · pribadi ' + rp(pribadiB));
    });
  }
  // Perkiraan uang usaha/pribadi setelah satu catatan Kas baru (uang keluar/masuk atau pindah uang).
  function perkiraanUangKas(kirimF) {
    var uu = ambil('uang', null), n = kirimF.nilai, j = Number(n['Jumlah (Rp)']) || 0;
    if (!uu || !uu.ada || !uu.dasar || !(j > 0) || String(n['Tanggal'] || '') < uu.dasar.tgl) return false;
    if (kirimF.jenis === 'pindah') {
      var dari = n['Dari'] === 'Pribadi' ? 'pribadi' : 'usaha';
      uu[dari] -= j; uu[dari === 'usaha' ? 'pribadi' : 'usaha'] += j;
    } else {
      var k = cariInduk('Kategori Kas', 'Kategori', n['Kategori']);
      var masuk = !!k && k.nilai['Arah'] === 'Masuk';
      var d = n['Dompet'] === 'Pribadi' ? 'pribadi' : n['Dompet'] === 'Usaha' ? 'usaha' : (k && /pribadi/i.test(k.nilai['Kelompok'] || '') ? 'pribadi' : 'usaha');
      uu[d] += masuk ? j : -j;
    }
    hitungBebasUang(uu);
    simpan('uang', uu);
    return true;
  }
  function hitungBebasUang(u) {
    if (!u.ada) return;
    u.total = u.usaha + u.pribadi;
    u.bebas = u.usaha + Math.min(0, u.pribadi) - Math.max(0, u.upahUtang || 0);
  }

  // Bayar upah karyawan: mengurangi uang usaha dan upah yang belum dibayar.
  function lembarBayarUpah(lama, u, selesai) {
    var bidang = [
      {j: 'tanggal', h: 'Tanggal'},
      {j: 'rupiah', h: 'Jumlah (Rp)', label: 'Upah yang dibayar (Rp)', bantuan: 'Total upah semua karyawan yang dibayar hari itu.'},
      {j: 'teks', h: 'Keterangan', wajib: false, saran: ['Gajian mingguan']}
    ];
    var draf = lama ? {'Tanggal': lama.tgl, 'Jumlah (Rp)': String(lama.jumlah), 'Keterangan': lama.ket || ''}
      : {'Jumlah (Rp)': u && u.upahUtang > 0 ? String(u.upahUtang) : '', 'Keterangan': 'Gajian mingguan'};
    var labelSimpan = lama ? 'Simpan perubahan' : 'Simpan';
    var div = bukaLembar('<h2>' + (lama ? 'Ubah bayar upah' : 'Bayar upah') + '</h2>' +
      '<p class="sub">' + (lama ? 'Dicatat ' + esc(lama.oleh || '') + '.' : (u && u.ada ? 'Upah karyawan yang belum dibayar menurut catatan: <b>' + esc(rp(u.upahUtang)) + '</b>' : '')) + '</p>' +
      '<form novalidate>' + bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'g'); }).join('') + '</form>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">' + labelSimpan + '</button></div>' +
      (lama ? '<div class="baris-tombol"><button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus catatan ini</button></div>' : ''));
    var form = q(div, 'form');
    pasangFormDinamis(form, function () {
      var pet = q(form, '#g1_pet'), v = angkaBulat((q(form, '[name=g1]') || {}).value);
      if (pet) pet.textContent = v > 0 ? rp(v) : '';
    });
    // Langsung tertutup dan angkanya berubah di HP; dikirim di belakang lewat antrian.
    // Perkiraan: bayar upah sesudah hitungan terakhir mengurangi uang usaha dan upah yang belum dibayar.
    var kirimBayar = function (data, baru, pesan) {
      var uu = ambil('uang', null);
      if (uu) {
        var ikut = function (x) { return !!x && uu.ada && uu.dasar && x.tgl >= uu.dasar.tgl; };
        var beda = (ikut(baru) ? baru.jumlah : 0) - (ikut(lama) ? lama.jumlah : 0);
        if (uu.ada) { uu.usaha -= beda; uu.upahUtang = (uu.upahUtang || 0) - beda; hitungBebasUang(uu); }
        var daftar = (uu.bayarUpah || []).filter(function (x) { return !lama || x.id !== lama.id; });
        if (baru) daftar.unshift({id: lama ? lama.id : 'baru', tgl: baru.tgl, jumlah: baru.jumlah, ket: baru.ket, oleh: lama ? lama.oleh : (akses().nama || ''), menunggu: true});
        uu.bayarUpah = daftar;
        simpan('uang', uu);
      }
      antriAksi('uangBayarUpah', data, {label: data.hapus ? 'Hapus bayar upah' : (lama ? 'Ubah bayar upah' : 'Bayar upah'), kelompok: 'uang',
        ringkas: (baru ? tglIndo(baru.tgl) + ' · ' + rp(baru.jumlah) : tglIndo(lama.tgl) + ' · ' + rp(lama.jumlah))});
      div.remove(); toast(pesan + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 5000);
      if (selesai) selesai();
    };
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      if (a.dataset.aksi === 'batal') { div.remove(); return; }
      if (a.dataset.aksi === 'hapus') {
        tanyaHapus('Bayar upah', tglIndo(lama.tgl) + ' · ' + rp(lama.jumlah), function () {
          kirimBayar({id: lama.id, hapus: true}, null, 'Dihapus.');
        });
        return;
      }
      var h = bacaIsian(bidang, false, 'g', form);
      if (h.nilai['Jumlah (Rp)'] === 0) h.salah.push(['Jumlah (Rp)', 'Jumlah tidak boleh 0.']);
      tandaiSalah(h.salah, form);
      if (h.salah.length) return;
      var data = {tanggal: h.nilai['Tanggal'], jumlah: h.nilai['Jumlah (Rp)'], keterangan: h.nilai['Keterangan'] || ''};
      if (lama) data.id = lama.id;
      kirimBayar(data, {tgl: data.tanggal, jumlah: data.jumlah, ket: data.keterangan}, 'Tersimpan. Uang usaha berkurang ' + rp(data.jumlah) + '.');
    });
  }

  // Ringkasan dimuat sekali dan dipakai bersama: panggilan yang sedang berjalan tidak diulang, dan kalau baru dimuat
  // kurang dari 1 menit lalu cukup pakai yang tersimpan. paksa = hitung ulang di server (tombol muat ulang).
  // Hasil {r, sama}: sama = true kalau isinya tidak berubah, jadi layar tidak perlu digambar ulang.
  var ringkasanJalan = null, ringkasanWaktu = 0;
  function ringkasanBasi() { ringkasanWaktu = 0; uangWaktu = 0; }
  function segarkanRingkasanBeranda() {
    ringkasanBasi();
    if (document.getElementById('kotak-uang') && dukungDompet()) {
      muatUang().then(function (h) { var k = document.getElementById('kotak-uang'); if (k && (!h.sama || adaTandaTunggu(k))) k.innerHTML = htmlUang(h.u); }, function () {});
    }
    var el = document.getElementById('kotak-ringkas');
    if (!el || !admin()) return;
    muatRingkasan().then(function (h) { var k = document.getElementById('kotak-ringkas'); if (k && (!h.sama || adaTandaTunggu(k))) k.innerHTML = htmlRingkasMini(h.r); }, function () {});
  }
  function terimaRingkasan(r) {
    if (!r || !r.ok) throw new Error((r && r.galat) || 'Gagal memuat ringkasan.');
    delete r.dariCache;
    var sekarang = ambil('ringkasan', null);
    // Stok yang baru diatur dan belum terkirim tetap memakai perkiraan di HP.
    if (sekarang && sekarang.stok && tungguKelompok('stok')) r.stok = sekarang.stok;
    var sama = !!sekarang && JSON.stringify(sekarang) === JSON.stringify(r);
    simpan('ringkasan', r);
    ringkasanWaktu = Date.now();
    return {r: r, sama: sama};
  }
  function muatRingkasan(paksa) {
    var lama = ambil('ringkasan', null);
    if (!paksa && ringkasanJalan) return ringkasanJalan;
    if (!paksa && lama && Date.now() - ringkasanWaktu < 60000) return Promise.resolve({r: lama, sama: true});
    var p = panggil('ringkasan', paksa ? {segar: true} : {}).then(terimaRingkasan);
    ringkasanJalan = p;
    p.then(function () { ringkasanJalan = null; }, function () { ringkasanJalan = null; });
    return p;
  }

  // ------------------------------------------------------------ layar: ringkasan
  function layarRingkasan() {
    if (!admin()) { location.hash = '#/'; return; }
    var tersimpan = ambil('ringkasan', null);
    kerangka('Ringkasan', 'Dihitung dari Google Sheet', tersimpan ? htmlRingkasan(tersimpan) : '<div class="memuat">Memuat ringkasan…</div>', {aktif: 'ringkasan', muat: true});
    var isi = document.querySelector('.isi');
    isi.addEventListener('change', function (ev) {
      if (ev.target.id === 'pilih-minggu') simpan('mingguDipilih', ev.target.value);
      else if (ev.target.id === 'pilih-bulan') simpan('bulanDipilih', ev.target.value);
      else return;
      isi.innerHTML = htmlRingkasan(ambil('ringkasan', null));
    });
    var muat = function (paksa) {
      muatRingkasan(paksa).then(function (h) {
        if (location.hash !== '#/ringkasan') return;
        if (!h.sama || !tersimpan || paksa) isi.innerHTML = htmlRingkasan(h.r);
        if (paksa) toast('Ringkasan dihitung ulang dari Google Sheet.', 2000);
      }, function (e) {
        if (location.hash !== '#/ringkasan') return;
        if (!tersimpan) isi.innerHTML = '<div class="galat-kartu">' + esc(e.message) + '</div>';
        else toast(e.message);
      });
    };
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Menghitung ulang…', 4000); muat(true); });
    segarkanLayar = function () {
      var r = ambil('ringkasan', null), y = window.scrollY;
      if (r && Date.now() - ringkasanWaktu < 5000) { isi.innerHTML = htmlRingkasan(r); window.scrollTo(0, y); } else muat(false);
    };
    var bukaTimbang = function (ev) {
      var t = ev.target.closest('[data-timbang]');
      if (!t && !ev.target.closest('#catat-timbang')) return false;
      var rk = ambil('ringkasan', null);
      var lama = t && rk && rk.stok && rk.stok.riwayat ? rk.stok.riwayat[Number(t.dataset.timbang)] : null;
      if (t && !lama) return false;
      lembarTimbang(function () { ringkasanBasi(); isi.innerHTML = htmlRingkasan(ambil('ringkasan', null)); muat(); }, lama, rk && rk.stok);
      return true;
    };
    isi.addEventListener('click', bukaTimbang);
    isi.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[data-timbang]')) { ev.preventDefault(); bukaTimbang(ev); } });
    muat();
  }

  function htmlRingkasan(r) {
    if (!r || !r.minggu) return '';
    var p = (r.peringatan || []).map(function (x) {
      if (/^keterangan/i.test(x.hal) && r.minggu && r.minggu[0] && r.minggu[0].keterangan) {
        x = Object.assign({}, x, {saran: 'Daftarnya ada di kartu Minggu di atas, bagian "Keterangan & kejadian tidak biasa" (pilih minggu ini dan minggu lalu).'});
      }
      var kelas = x.status === 'Aman' ? 'aman' : (x.status === 'ISI' || x.status === 'BACA' ? 'baca' : 'perlu');
      return '<div class="peringatan"><span class="chip-status ' + kelas + '">' + esc(x.status || '–') + '</span><div><p>' + esc(x.hal) +
        (x.nilai ? ': <b>' + esc(x.nilai) + '</b>' : '') + '</p>' + (x.saran ? '<p class="saran">' + esc(x.saran) + '</p>' : '') + '</div></div>';
    }).join('');

    var dm = r.minggu;
    var im = indeksPilihan(dm, 'mingguDipilih', function (m) { return m.mulai; });
    var m = dm[im], ms = dm[im + 1];
    var minggu = m ? '<div class="kartu kartu-minggu"><h2>Minggu</h2>' + selectMinggu(dm, im) +
      (ms ? '<p class="sub">Panah membandingkan dengan minggu sebelumnya (' + esc(labelMinggu(ms)) + ').</p>' : '<p class="sub"></p>') +
      '<div class="angka-grid">' + URUT_ANGKA.map(function (k) { return kotakDari(k, m, ms); }).join('') + '</div>' +
      '<div class="rinci-minggu">' + htmlAlat(m) + htmlUpah(m, im === 0) + htmlKeterangan(m) + '</div></div>' : '';

    var db = r.bulan || [];
    var ib = indeksPilihan(db, 'bulanDipilih', function (x) { return x.bulan; });
    var b = db[ib];
    var bulan = b ? '<div class="kartu kartu-bulan"><h2>Bulan</h2><select class="masukan pilih-periode" id="pilih-bulan" aria-label="Pilih bulan">' +
      db.map(function (x, i) { return '<option value="' + esc(x.bulan) + '"' + (i === ib ? ' selected' : '') + '>' + esc(labelBulan(x)) + (i === 0 ? ' (bulan ini)' : '') + '</option>'; }).join('') +
      '</select><div class="angka-grid">' + URUT_BULAN.map(function (k) { return kotakBulan(k, b); }).join('') +
      '</div></div>' : '';

    // Urutan di HP: stok, minggu, bulan, peringatan (diatur lewat CSS order).
    // Di layar lebar: kolom kiri Minggu & Bulan, kolom kanan stok & peringatan.
    return '<div class="tata-ringkasan"><p class="sub catatan-data">Data sampai ' + esc(tglIndo(r.dataSampai) || '–') + '. Angka sama dengan Dashboard dan tab Rekap di Google Sheet' +
      (r.dihitung ? ', dihitung jam ' + esc(r.dihitung) + '. Ubahan langsung di Sheet: ketuk tombol muat ulang di kanan atas.' : '.') + '</p>' +
      '<div class="kol-kiri">' + minggu + bulan + '</div>' +
      '<div class="kol-kanan">' + htmlStok(r.stok) + '<section class="bagian-peringatan"><div class="judul-bagian">Peringatan (kondisi terbaru)</div><div class="kartu">' + (p || '<div class="kosong">Tidak ada peringatan.</div>') +
      '<button class="tautan" data-ke="#/batas" id="atur-batas">Atur batas peringatan ›</button></div></section></div></div>';
  }

  // ------------------------------------------------------------ bidang formulir
  function htmlBidang(b, i, draf, px) {
    px = px || 'b';
    if (b.j === 'gridAlat') return htmlGridAlat(b, i, draf, px);
    if (b.j === 'gridOrang') return htmlGridOrang(b, i, draf, px);
    if (b.j === 'kerjaLain') return htmlKerjaLain(b, i, draf, px);
    var id = px + i;
    var wajib = b.wajib !== false;
    var label = b.label || b.h;
    var kepala = '<span class="label">' + esc(label) + (wajib ? '' : ' <span class="opsional">(boleh kosong)</span>') + '</span>' +
      (b.bantuan ? '<div class="bantuan">' + esc(b.bantuan) + '</div>' : '');
    var d = draf[b.h];
    var isi = '';
    if (b.j === 'tanggal') {
      var awal = d !== undefined ? d : (wajib ? hariIni() : '');
      isi = '<input class="masukan" type="date" name="' + id + '" value="' + esc(awal) + '"' + (b.tanpaBatas ? '' : ' max="' + batasTanggal() + '"') + '>';
    } else if (b.j === 'pilih' || b.j === 'centang') {
      isi = htmlChips(b, id, d);
    } else if (b.j === 'daftar') {
      var opsi = opsiBidang(b);
      if (d && opsi.indexOf(d) < 0) opsi.push(d);
      isi = '<select class="masukan" name="' + id + '"><option value="">Pilih…</option>' + opsi.map(function (o) {
        return '<option' + (d === o ? ' selected' : '') + '>' + esc(o) + '</option>';
      }).join('') + '</select>';
    } else if (b.j === 'rupiah' || b.j === 'angka') {
      var v = d !== undefined ? d : (b.bawaan || '');
      isi = '<input class="masukan" type="text" inputmode="numeric" name="' + id + '" value="' + esc(v) + '" placeholder="' + (b.j === 'rupiah' ? 'contoh 250000' : '') + '">' +
        (b.j === 'rupiah' ? '<div class="petunjuk-angka" id="' + id + '_pet"></div>' : '');
    } else if (b.j === 'desimal') {
      isi = '<input class="masukan" type="text" inputmode="decimal" name="' + id + '" value="' + esc(d === undefined ? '' : d) + '">';
    } else if (b.j === 'jam') {
      isi = '<input class="masukan masukan-jam" type="time" name="' + id + '" value="' + esc(d || '') + '">';
    } else if (b.j === 'teks') {
      isi = '<input class="masukan" type="text" name="' + id + '" value="' + esc(d || '') + '" autocomplete="off"' + (b.saran ? ' list="' + id + '_saran"' : '') + '>' +
        (b.saran ? '<datalist id="' + id + '_saran">' + b.saran.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' : '');
    } else if (b.j === 'sandi') {
      isi = '<input class="masukan" type="' + (b.tipe || 'text') + '" name="' + id + '" value="' + esc(d || '') + '" autocomplete="new-password" autocapitalize="none" spellcheck="false">';
    } else if (b.j === 'paragraf') {
      isi = '<textarea class="masukan" name="' + id + '">' + esc(d || '') + '</textarea>';
    }
    return '<div class="bidang' + (b.j === 'paragraf' ? ' bidang-lebar' : '') + '" id="' + id + '" data-h="' + esc(b.h) + '">' + kepala + isi + '<div class="pesan-salah" hidden></div></div>';
  }

  function htmlChips(b, nama, d, opsiPaksa) {
    var tipe = b.j === 'centang' ? 'checkbox' : 'radio';
    var pilihan = (opsiPaksa || opsiBidang(b)).slice();
    var terpilih = Array.isArray(d) ? d : (d !== undefined && d !== null && d !== '' ? [String(d)] : []);
    var asing = terpilih.filter(function (v) { return pilihan.indexOf(v) < 0; });
    var lainTeks = '';
    if (b.lainnya) lainTeks = asing.join(', ');
    else asing.forEach(function (v) { pilihan.push(v); });   // nilai lama tetap terlihat
    var label = b.label || b.h || '';
    if (!pilihan.length && !b.lainnya) return '<div class="galat-kartu">Daftar pilihan kosong. Tambahkan di menu Kelola, lalu buka Akun > Perbarui data.</div>';
    var lainDipilih = !!lainTeks || (b.lainnya && !pilihan.length);
    var html = '<div class="chips">';
    if (b.kosong !== undefined) {
      html += '<label class="chip lewati"><input type="radio" name="' + nama + '" value=""' + (terpilih.length ? '' : ' checked') + '><span>' + esc(b.kosong) + '</span></label>';
    }
    html += pilihan.map(function (o) {
      return '<label class="chip"><input type="' + tipe + '" name="' + nama + '" value="' + esc(o) + '"' + (terpilih.indexOf(o) >= 0 ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
    }).join('');
    if (b.lainnya) {
      html += '<label class="chip"><input type="' + tipe + '" name="' + nama + '" value="__lain"' + (lainDipilih ? ' checked' : '') + '><span>Lainnya…</span></label>';
    }
    html += '</div>';
    if (b.lainnya) {
      html += '<input class="masukan lainnya-teks" id="' + nama + '_lt" placeholder="Tulis ' + esc(label.toLowerCase()) + ' lainnya" value="' + esc(lainTeks) + '"' + (lainDipilih ? '' : ' hidden') + '>';
    }
    return html;
  }

  // Kisi alat suling: satu kotak per alat aktif.
  function htmlGridAlat(b, i, draf, px) {
    var id = px + i;
    var alat = daftarInduk('Alat Suling');
    var d = draf[b.k] || {};
    var kepala = '<span class="label">' + esc(b.label) + '</span>' + (b.bantuan ? '<div class="bantuan">' + esc(b.bantuan) + '</div>' : '');
    if (!alat.length) {
      return '<div class="bidang bidang-lebar" id="' + id + '" data-h="' + esc(b.k) + '">' + kepala + '<div class="galat-kartu">Belum ada alat suling aktif. Tambahkan di Kelola > Alat suling.</div></div>';
    }
    var ops = opsiBidang({sumber: 'operator'});
    var kondisi = pilihanDaftar('Kondisi alat');
    var jumlah = ['0', '1', '2', '3'];
    var kotak = alat.map(function (a, j) {
      var nama = a.nilai['Nama alat'];
      var v = d[nama] || {};
      var nm = id + '_a' + j;
      var nVal = v.n === undefined || v.n === null ? '' : String(v.n);
      var nLain = nVal !== '' && jumlah.indexOf(nVal) < 0;
      var opVal = v.op !== undefined ? v.op : operatorTetap(nama);
      var kVal = v.k !== undefined ? v.k : (kondisi[0] || '');
      var tingkat = tingkatUntuk(opVal || operatorTetap(nama) || (ops[0] || ''));
      var infoUpah = !lihatUpah() ? '' : tingkat.length ? 'Upah ' + tingkat.map(function (t) { return t.n + 'x ' + rp(t.upah); }).join(' · ') : 'tarif borongan suling belum ada';
      var chipJumlah = '<div class="chips"><label class="chip lewati"><input type="radio" name="' + nm + '_n" value=""' + (nVal === '' ? ' checked' : '') + '><span>Tidak diisi</span></label>' +
        jumlah.map(function (x) {
          return '<label class="chip"><input type="radio" name="' + nm + '_n" value="' + x + '"' + (nVal === x ? ' checked' : '') + '><span>' + (x === '0' ? '0 · tidak jalan' : x) + '</span></label>';
        }).join('') +
        '<label class="chip"><input type="radio" name="' + nm + '_n" value="__lain"' + (nLain ? ' checked' : '') + '><span>Lainnya…</span></label></div>' +
        '<input class="masukan lainnya-teks" id="' + nm + '_n_lt" inputmode="numeric" placeholder="Jumlah sulingan" value="' + esc(nLain ? nVal : '') + '"' + (nLain ? '' : ' hidden') + '>';
      var opsiOp = ops.slice();
      if (opVal && opsiOp.indexOf(opVal) < 0) opsiOp.push(opVal);
      var chipOp = opsiOp.length ? '<div class="chips">' + opsiOp.map(function (o) {
        return '<label class="chip"><input type="radio" name="' + nm + '_op" value="' + esc(o) + '"' + (opVal === o ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
      }).join('') + '</div>' : '<div class="galat-kartu">Belum ada karyawan tim suling. Tambahkan di Kelola > Karyawan.</div>';
      var chipK = kondisi.length ? '<div class="chips">' + kondisi.map(function (o) {
        return '<label class="chip"><input type="radio" name="' + nm + '_k" value="' + esc(o) + '"' + (kVal === o ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
      }).join('') + '</div>' : '';
      return '<div class="kisi-alat" data-px="' + nm + '" data-h="' + esc(b.k + '|' + nama) + '">' +
        '<div class="kisi-judul"><b>' + esc(nama) + '</b><span class="kecil">' + esc(infoUpah) + '</span></div>' +
        '<div class="sub-label">Jumlah sulingan</div>' + chipJumlah +
        '<div class="kisi-rinci"' + (nVal === '' ? ' hidden' : '') + '>' +
        '<div class="sub-label">Operator</div>' + chipOp +
        (chipK ? '<div class="sub-label">Kondisi alat</div>' + chipK : '') + '</div>' +
        '<div class="pesan-salah" hidden></div></div>';
    }).join('');
    return '<div class="bidang bidang-lebar" id="' + id + '" data-h="' + esc(b.k) + '">' + kepala + kotak + '<div class="pesan-salah" hidden></div></div>';
  }

  function bacaGridAlat(b, i, px, akar) {
    var id = px + i, out = {};
    daftarInduk('Alat Suling').forEach(function (a, j) {
      var nm = id + '_a' + j;
      var n = nilaiRadio(akar, nm + '_n');
      if (n === '__lain') n = ((q(akar, '#' + nm + '_n_lt') || {}).value || '').trim();
      out[a.nilai['Nama alat']] = {n: n, op: nilaiRadio(akar, nm + '_op'), k: nilaiRadio(akar, nm + '_k')};
    });
    return out;
  }

  // Kisi absensi: semua karyawan aktif, dikelompokkan per peran.
  function htmlGridOrang(b, i, draf, px) {
    var id = px + i;
    var d = draf[b.k] || {};
    var orang = daftarInduk('Karyawan');
    var kepala = '<span class="label">' + esc(b.label) + '</span>' + (b.bantuan ? '<div class="bantuan">' + esc(b.bantuan) + '</div>' : '');
    if (!orang.length) {
      return '<div class="bidang bidang-lebar" id="' + id + '" data-h="' + esc(b.k) + '">' + kepala + '<div class="galat-kartu">Belum ada karyawan aktif. Tambahkan di Kelola > Karyawan.</div></div>';
    }
    var semuaTimKini = daftarTim();
    orang.forEach(function (o) { var t = o.nilai['Tim'] || ''; if (semuaTimKini.indexOf(t) < 0) semuaTimKini.push(t); });
    var html = semuaTimKini.map(function (peran) {
      var anggota = orang.map(function (o, j) { return {o: o, j: j}; }).filter(function (x) { return (x.o.nilai['Tim'] || '') === peran; });
      if (!anggota.length) return '';
      var tarif = tarifUntuk(peran);
      // Isi cepat: pekerjaan utama tim (pengumpulan / penyulingan), kalau tidak ada pilihan pertama yang dihitung masuk.
      var cepat = tarif.filter(function (t) { return ['Pengumpulan', 'Penyulingan'].indexOf(jenisTarif(t)) >= 0; })[0] ||
        tarif.filter(function (t) { return tarifMasuk(t.nilai['Pilihan']); })[0];
      if (anggota.length < 2) cepat = null;
      return '<div class="kelompok-orang"><div class="kelompok-judul"><span>' + esc(peran || 'Tanpa tim') + ' · ' + anggota.length + ' orang</span>' +
        (cepat ? '<button type="button" class="tombol-kecil" data-isi-semua="' + esc(peran) + '" data-nilai="' + esc(cepat.nilai['Pilihan']) + '">Semua yang kosong: ' + esc(cepat.nilai['Pilihan']) + '</button>' : '') + '</div>' +
        anggota.map(function (x) {
          var nama = x.o.nilai['Nama'];
          var nm = id + '_o' + x.j;
          var v = d[nama] || '';
          var opsi = tarif.map(function (t) { return t.nilai['Pilihan']; });
          if (v && v !== KERJA_LAIN && opsi.indexOf(v) < 0) opsi.push(v);
          return '<div class="baris-kisi" data-peran="' + esc(peran) + '" data-nama="' + esc(nama) + '" data-h="' + esc(b.k + '|' + nama) + '"><div class="nama">' + esc(nama) + '</div><div class="chips">' +
            '<label class="chip lewati"><input type="radio" name="' + nm + '" value=""' + (v ? '' : ' checked') + '><span>Tidak diisi</span></label>' +
            opsi.map(function (o) {
              return '<label class="chip"><input type="radio" name="' + nm + '" value="' + esc(o) + '"' + (v === o ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
            }).join('') +
            '<label class="chip"><input type="radio" name="' + nm + '" value="' + KERJA_LAIN + '"' + (v === KERJA_LAIN ? ' checked' : '') + '><span>Kerja lain…</span></label>' +
            '</div><div class="pesan-salah" hidden></div></div>';
        }).join('') + '</div>';
    }).join('');
    return '<div class="bidang bidang-lebar" id="' + id + '" data-h="' + esc(b.k) + '">' + kepala + html + '<div class="pesan-salah" hidden></div></div>';
  }

  function bacaGridOrang(b, i, px, akar) {
    var id = px + i, out = {};
    daftarInduk('Karyawan').forEach(function (o, j) { out[o.nilai['Nama']] = nilaiRadio(akar, id + '_o' + j); });
    return out;
  }

  function htmlKerjaLain(b, i, draf, px) {
    var id = px + i;
    var d = draf[b.k] || {};
    var orang = daftarInduk('Karyawan');
    var ada = d.ada === 'Ya';
    var siapa = d.siapa || [];
    var upah = d.upah || {};
    return '<div class="bidang bidang-lebar bidang-kerja-lain" id="' + id + '" data-px="' + id + '" data-h="' + esc(b.k) + '">' +
      '<span class="label">Ada kerja lain dengan upah khusus?</span><div class="bantuan">Pekerjaan di luar tarif biasa, misalnya tambal kolam atau angkut kayu.</div>' +
      '<div class="chips">' + ['Tidak', 'Ya'].map(function (x) {
        return '<label class="chip"><input type="radio" name="' + id + '_ada" value="' + x + '"' + ((ada ? 'Ya' : 'Tidak') === x ? ' checked' : '') + '><span>' + x + '</span></label>';
      }).join('') + '</div>' +
      '<div class="kerja-lain"' + (ada ? '' : ' hidden') + '>' +
      '<div class="sub-label">Pekerjaan</div><input class="masukan" type="text" name="' + id + '_kerja" value="' + esc(d.kerja || '') + '" placeholder="Contoh: tambal kolam" autocomplete="off">' +
      (pilihanDaftar('Kerja lain untuk').length ? '<div class="sub-label">Untuk</div><div class="chips">' + pilihanDaftar('Kerja lain untuk').map(function (o) {
        return '<label class="chip"><input type="radio" name="' + id + '_untuk" value="' + esc(o) + '"' + (d.untuk === o ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
      }).join('') + '</div>' : '') +
      '<div class="sub-label">Siapa saja</div><div class="chips">' + orang.map(function (o) {
        var n = o.nilai['Nama'];
        return '<label class="chip"><input type="checkbox" name="' + id + '_siapa" value="' + esc(n) + '"' + (siapa.indexOf(n) >= 0 ? ' checked' : '') + '><span>' + esc(n) + '</span></label>';
      }).join('') + '</div>' +
      '<div class="sub-label">Upah per orang</div>' + orang.map(function (o, j) {
        var n = o.nilai['Nama'];
        return '<div class="upah-orang" data-nama="' + esc(n) + '"' + (siapa.indexOf(n) >= 0 ? '' : ' hidden') + '><span>' + esc(n) + '</span>' +
          '<input class="masukan" type="text" inputmode="numeric" name="' + id + '_u' + j + '" value="' + esc(upah[n] || '') + '" placeholder="Rp"></div>';
      }).join('') +
      '</div><div class="pesan-salah" hidden></div></div>';
  }

  function bacaKerjaLain(b, i, px, akar) {
    var id = px + i;
    var upah = {};
    daftarInduk('Karyawan').forEach(function (o, j) {
      var el = q(akar, '[name="' + id + '_u' + j + '"]');
      if (el && el.value) upah[o.nilai['Nama']] = el.value;
    });
    return {ada: nilaiRadio(akar, id + '_ada') || 'Tidak', kerja: ((q(akar, '[name="' + id + '_kerja"]') || {}).value || ''),
      untuk: nilaiRadio(akar, id + '_untuk'), siapa: nilaiCentang(akar, id + '_siapa'), upah: upah};
  }

  // Nilai mentah (untuk draf), dikunci dengan judul kolom / kunci bidang khusus.
  function bacaMentah(bidang, px, akar) {
    var out = {};
    bidang.forEach(function (b, i) {
      var id = px + i;
      if (b.j === 'gridAlat') { out[b.k] = bacaGridAlat(b, i, px, akar); return; }
      if (b.j === 'gridOrang') { out[b.k] = bacaGridOrang(b, i, px, akar); return; }
      if (b.j === 'kerjaLain') { out[b.k] = bacaKerjaLain(b, i, px, akar); return; }
      if (b.j === 'pilih' || b.j === 'centang') {
        var dipilih = qa(akar, 'input[name="' + id + '"]').filter(function (x) { return x.checked; }).map(function (x) {
          return x.value === '__lain' ? (((q(akar, '#' + id + '_lt') || {}).value) || '').trim() : x.value;
        }).filter(function (v) { return v; });
        out[b.h] = b.j === 'centang' ? dipilih : (dipilih[0] || '');
      } else {
        var el = q(akar, '[name="' + id + '"]');
        if (el) out[b.h] = el.value;
      }
    });
    return out;
  }

  // Membaca isian menjadi nilai siap kirim. diam = true: tanpa pesan salah (untuk pratinjau).
  function bacaIsian(bidang, diam, px, akar) {
    var mentah = bacaMentah(bidang, px, akar);
    var nilai = {}, salah = [];
    bidang.forEach(function (b) {
      if (!b.h || b.k) return;
      var v = mentah[b.h];
      var wajib = typeof b.wajib === 'function' ? b.wajib(nilai) : b.wajib !== false;
      var kosong = v === undefined || v === '' || (Array.isArray(v) && !v.length);
      if (kosong) { if (wajib) salah.push([b.h, (b.j === 'pilih' || b.j === 'centang') ? 'Pilih salah satu.' : 'Wajib diisi.']); return; }
      if (b.j === 'rupiah' || b.j === 'angka') {
        var x = angkaBulat(v);
        if (isNaN(x)) { salah.push([b.h, 'Tulis angka saja.']); return; }
        nilai[b.h] = x;
      } else if (b.j === 'desimal') {
        var y = angkaDesimal(v, b.ribuan);
        if (isNaN(y)) { salah.push([b.h, 'Tulis angka, contoh 3,28.']); return; }
        nilai[b.h] = y;
      } else if (b.j === 'tanggal') {
        if (!b.tanpaBatas && v > batasTanggal()) { salah.push([b.h, 'Tanggal paling jauh ' + MAKS_HARI_DEPAN + ' hari dari hari ini.']); return; }
        nilai[b.h] = v;
      } else if (b.j === 'sandi') {
        nilai[b.h] = v;
      } else if (b.j === 'jam') {
        var mj = menitJam(v);
        if (mj === null) { salah.push([b.h, 'Tulis jam, contoh 07:30.']); return; }
        nilai[b.h] = pad(Math.floor(mj / 60)) + ':' + pad(mj % 60);
      } else if (b.angka) {
        var z = angkaBulat(v);
        if (isNaN(z)) { salah.push([b.h, 'Tulis angka saja.']); return; }
        nilai[b.h] = z;
      } else if (typeof v === 'string') {
        nilai[b.h] = v.trim();
      } else {
        nilai[b.h] = v;
      }
    });
    return {nilai: nilai, salah: diam ? [] : salah, mentah: mentah};
  }

  function tandaiSalah(salah, akar) {
    akar = akar || document;
    qa(akar, '[data-h]').forEach(function (el) {
      el.classList.remove('salah');
      var p = q(el, ':scope > .pesan-salah'); if (p) { p.hidden = true; p.textContent = ''; }
    });
    var pertama = null;
    salah.forEach(function (s) {
      var el = qa(akar, '[data-h]').filter(function (x) { return x.dataset.h === s[0]; })[0];
      if (!el) return;
      el.hidden = false;
      el.classList.add('salah');
      var p = q(el, ':scope > .pesan-salah');
      if (p && p.hidden) { p.hidden = false; p.textContent = s[1]; }
      if (!pertama) pertama = el;
    });
    if (pertama && pertama.scrollIntoView) pertama.scrollIntoView({behavior: 'smooth', block: 'center'});
  }

  // Menampilkan/menyembunyikan bagian formulir sesuai pilihan (Lainnya…, rincian alat, kerja lain).
  function segarkanTampilanForm(akar) {
    qa(akar, 'input[value="__lain"]').forEach(function (c) {
      var lt = q(akar, '#' + c.name + '_lt');
      if (lt) lt.hidden = !c.checked;
    });
    qa(akar, '.kisi-alat').forEach(function (kot) {
      var n = nilaiRadio(kot, kot.dataset.px + '_n');
      var rinci = q(kot, '.kisi-rinci');
      if (rinci) rinci.hidden = n === '';
    });
    qa(akar, '.bidang-kerja-lain').forEach(function (bd) {
      var px = bd.dataset.px;
      var kl = q(bd, '.kerja-lain');
      if (kl) kl.hidden = nilaiRadio(bd, px + '_ada') !== 'Ya';
      var siapa = nilaiCentang(bd, px + '_siapa');
      qa(bd, '.upah-orang').forEach(function (u) { u.hidden = siapa.indexOf(u.dataset.nama) < 0; });
    });
  }

  function bukaKerjaLainUntuk(akar, nama) {
    var bd = q(akar, '.bidang-kerja-lain');
    if (!bd || !nama) return;
    var px = bd.dataset.px;
    var ya = qa(bd, 'input[name="' + px + '_ada"]').filter(function (x) { return x.value === 'Ya'; })[0];
    if (ya) ya.checked = true;
    var c = qa(bd, 'input[name="' + px + '_siapa"]').filter(function (x) { return x.value === nama; })[0];
    if (c) c.checked = true;
    bd.classList.remove('salah');
    segarkanTampilanForm(akar);
    var kerja = q(bd, '[name="' + px + '_kerja"]');
    var upah = q(bd, '.upah-orang[data-nama="' + (window.CSS && CSS.escape ? CSS.escape(nama) : nama) + '"] input');
    var fokus = kerja && !kerja.value ? kerja : upah;
    if (fokus) { fokus.scrollIntoView({block: 'center', behavior: 'smooth'}); fokus.focus({preventScroll: true}); }
  }

  function pasangFormDinamis(akar, segarkan) {
    var hapusSalah = function (t) {
      var b = t.closest && t.closest('[data-h]');
      if (!b) return;
      b.classList.remove('salah');
      var p = q(b, ':scope > .pesan-salah'); if (p) { p.hidden = true; p.textContent = ''; }
    };
    akar.addEventListener('input', function (ev) { hapusSalah(ev.target); if (segarkan) segarkan(); });
    akar.addEventListener('change', function (ev) {
      var t = ev.target;
      hapusSalah(t);
      segarkanTampilanForm(akar);
      if (t.value === '__lain' && t.checked) { var lt = q(akar, '#' + t.name + '_lt'); if (lt) lt.focus(); }
      if (t.value === KERJA_LAIN && t.checked) bukaKerjaLainUntuk(akar, (t.closest('.baris-kisi') || {dataset: {}}).dataset.nama);
      if (segarkan) segarkan();
    });
    akar.addEventListener('click', function (ev) {
      var tb = ev.target.closest && ev.target.closest('[data-isi-semua]');
      if (!tb) return;
      var nilai = tb.dataset.nilai;
      var n = 0;
      qa(akar, '.baris-kisi').filter(function (r) { return r.dataset.peran === tb.dataset.isiSemua; }).forEach(function (r) {
        var radios = qa(r, 'input[type=radio]');
        var dipilih = radios.filter(function (x) { return x.checked; })[0];
        if (dipilih && dipilih.value) return;
        var target = radios.filter(function (x) { return x.value === nilai; })[0];
        if (target) { target.checked = true; n++; hapusSalah(target); }
      });
      toast(n ? n + ' orang diisi "' + nilai + '".' : 'Semua sudah terisi.', 2000);
      if (segarkan) segarkan();
    });
  }

  function tampilNilai(b, v) {
    if (Array.isArray(v)) return v.join(', ');
    if (b.satuan) return String(v) + b.satuan;
    if (b.j === 'rupiah') return rp(v);
    if (b.j === 'desimal' || b.j === 'angka') return ang(v, 3);
    if (b.j === 'tanggal') return tglIndo(v);
    return String(v);
  }

  function konfirmasi(tab, bidang, nilai, baris, lanjut, labelKirim, pratinjau) {
    var isi = bidang.filter(function (b) { return b.h && !b.k && nilai[b.h] !== undefined && nilai[b.h] !== ''; }).map(function (b) {
      return '<li><span>' + esc(b.label || b.h) + '</span><b>' + esc(tampilNilai(b, nilai[b.h])) + '</b></li>';
    }).join('');
    if (baris && FORM[tab].baris) {
      isi += baris.map(function (r) { var x = FORM[tab].baris(r); return '<li><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></li>'; }).join('');
    }
    var depan = teksMasaDepan(nilai['Tanggal'] || nilai['Tanggal saring'] || '');
    var div = bukaLembar('<h2>Periksa lagi</h2><p class="sub">' + esc(labelTab(tab)) + '</p>' +
      (depan ? '<div class="pratinjau awas">' + esc(depan) + '</div>' : '') +
      '<ul class="ringkas">' + isi + '</ul>' +
      (pratinjau ? '<div class="pratinjau">' + pratinjau.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' : '') +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="ubah">Ubah</button><button class="tombol utama" data-aksi="kirim">' + esc(labelKirim || 'Benar, simpan') + '</button></div>');
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (a && a.dataset.aksi === 'ubah') { div.remove(); return; }
      if (a && a.dataset.aksi === 'kirim') { div.remove(); lanjut(); }
    });
  }

  // ------------------------------------------------------------ layar: isi formulir
  // Formulir isi baru, atau ubah catatan lama (ubah = {tab, id, nilai}).
  function layarIsi(kunci, ubah, preset) {
    var tab = tabDariKunci(kunci);
    if (!tab || (!boleh(tab) && !(ubah && admin()))) { location.hash = '#/'; return; }
    if (ubah && ubah.tab !== tab) ubah = null;
    var kembali = ubah ? (ubah.kembali || '#/terbaru/' + kunci) : '#/';
    if (!konfig || !konfig.master) {
      kerangka(labelTab(tab), '', '<div class="galat-kartu">Daftar pilihan belum termuat. Sambungkan ke internet sekali, lalu buka lagi.</div>' +
        '<div style="margin-top:12px"><button class="tombol utama penuh" id="coba-muat">Muat daftar pilihan</button></div>', {kembali: kembali, tanpaNav: true});
      document.getElementById('coba-muat').addEventListener('click', function () {
        muatKonfig().then(function () { tampilkan(); }, function (e) { toast(e.message); });
      });
      return;
    }
    var F = FORM[tab];
    var bidang = ubah ? (FORM_UBAH[tab] || F.bidang).filter(function (b) { return !b.hanya || b.hanya(); }) : bidangTampil(tab);
    var nilaiLama = ubah ? (F.keFormulir ? F.keFormulir(ubah.nilai) : ubah.nilai) : null;
    // Mode formulir (Kas: catat uang keluar/masuk, atau pindah uang). Saat mengubah catatan, modenya tetap.
    var modeTetap = ubah && F.mode ? (nilaiLama[F.mode.h] || F.mode.bawaan) : null;
    if (modeTetap) bidang = bidang.filter(function (b) { return !b.kunciMode; });
    var draf = ubah ? mentahDariNilai(bidang, nilaiLama) : ambil('draf.' + kunci, {});
    if (!ubah) bidang.forEach(function (b) { if (b.awal && b.h && draf[b.h] === undefined) draf[b.h] = b.awal(); });
    if (!ubah && F.mode) {
      if (preset && F.mode.preset && F.mode.preset[preset]) draf[F.mode.h] = F.mode.preset[preset];
      if (!draf[F.mode.h]) draf[F.mode.h] = F.mode.bawaan;
    }
    var html = (ubah ? '<div class="pratinjau awas">Mengubah catatan yang sudah masuk Google Sheet. Perubahan dicatat di tab Log Aplikasi.</div>' : '') +
      (!ubah && apiLama(tab) ? '<div class="pratinjau awas">Formulir ini baru. ' + esc(PESAN_API_LAMA.replace(', lalu ketuk Kirim ulang.', '.')) +
        ' Isian yang disimpan sekarang aman di HP dan bisa dikirim ulang setelahnya.</div>' : '') +
      bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'b'); }).join('') +
      '<div class="pratinjau" id="pratinjau" hidden></div>';
    var tglLama = ubah ? (ubah.nilai['Tanggal'] || ubah.nilai['Tanggal saring'] || '') : '';
    kerangka(ubah ? 'Ubah ' + labelTab(tab) : labelTab(tab), ubah ? 'Catatan tanggal ' + tglIndo(tglLama) : FORM[tab].ket,
      '<form id="formulir" class="form-isi" novalidate>' + html + '</form>', {kembali: kembali, tanpaNav: true, lebar: 'form'});
    app.insertAdjacentHTML('beforeend', '<div class="aksi-bawah"><button class="tombol kedua" id="tombol-kosong" type="button">' + (ubah ? 'Batal' : 'Kosongkan') + '</button>' +
      '<button class="tombol utama" id="tombol-simpan" type="button">' + (ubah ? 'Simpan perubahan' : 'Simpan') + '</button></div>');

    var form = document.getElementById('formulir');
    var urutanB = bidang.map(kunciB);
    var modeSekarang = function () {
      if (!F.mode) return null;
      if (modeTetap) return modeTetap;
      var i = urutanB.indexOf(F.mode.h);
      return i < 0 ? F.mode.bawaan : (nilaiRadio(form, 'b' + i) || F.mode.bawaan);
    };
    var aktif = function (b) { var m = modeSekarang(); return !b.mode || !m || b.mode.indexOf(m) >= 0; };
    // Bidang yang tidak dipakai mode ini dilewati (k), urutan tetap supaya nama isian b0, b1, ... cocok.
    var bidangAktif = function () {
      return bidang.map(function (b) {
        if (aktif(b)) return b;
        var x = {}; Object.keys(b).forEach(function (k) { x[k] = b[k]; }); x.k = true; return x;
      });
    };
    var hitung = function (diam) {
      var h = bacaIsian(bidangAktif(), diam, 'b', form);
      if (F.mode) h.nilai[F.mode.h] = modeSekarang();
      var s = (!ubah && FORM[tab].susun) ? FORM[tab].susun(h.mentah) : null;
      return {h: h, s: s};
    };
    // Kas: uang usaha / uang pribadi ikut kategori (Keluarga & pribadi = uang pribadi) sampai dipilih sendiri.
    var iKat = urutanB.indexOf('Kategori'), iDompet = urutanB.indexOf('Dompet');
    var infoKategori = function (kat) { return kat ? cariInduk('Kategori Kas', 'Kategori', kat) : null; };
    // Kelompok yang namanya ada kata "pribadi" (Keluarga & pribadi, Pemasukan pribadi, ...) = uang pribadi.
    var dompetUntuk = function (kat) { var k = infoKategori(kat); return k && /pribadi/i.test(k.nilai['Kelompok'] || '') ? LABEL_DOMPET[1] : LABEL_DOMPET[0]; };
    var dompetDisentuh = !!ubah || (!!draf['Dompet'] && draf['Dompet'] !== dompetUntuk(draf['Kategori']));
    var aturDompet = function () {
      if (iDompet < 0) return;
      var kat = (form.querySelector('[name="b' + iKat + '"]') || {}).value || '';
      if (!dompetDisentuh) {
        var mau = dompetUntuk(kat);
        qa(form, 'input[name="b' + iDompet + '"]').forEach(function (x) { x.checked = x.value === mau; });
      }
      var k = infoKategori(kat), lab = q(form, '#b' + iDompet + ' > .label');
      if (lab) lab.textContent = k && k.nilai['Arah'] === 'Masuk' ? 'Masuk ke' : 'Pakai uang';
    };
    form.addEventListener('change', function (ev) {
      if (iDompet >= 0 && ev.target.name === 'b' + iDompet) dompetDisentuh = true;
      if (iKat >= 0 && ev.target.name === 'b' + iKat) aturDompet();
    }, true);
    var segarkan = function () {
      bidang.forEach(function (b, i) {
        var el = b.mode ? document.getElementById('b' + i) : null;
        if (el) el.hidden = !aktif(b);
      });
      var x = hitung(true);
      var p = FORM[tab].pratinjau ? FORM[tab].pratinjau(x.h.nilai, x.s) : null;
      var kotak = document.getElementById('pratinjau');
      kotak.hidden = !p; kotak.innerHTML = p ? p.map(function (t) { return '<div>' + esc(t) + '</div>'; }).join('') : '';
      bidang.forEach(function (b, i) {
        if (b.j !== 'rupiah') return;
        var pet = document.getElementById('b' + i + '_pet');
        if (pet) pet.textContent = x.h.nilai[b.h] > 0 ? rp(x.h.nilai[b.h]) : '';
      });
      if (!ubah) simpan('draf.' + kunci, x.h.mentah);
    };
    pasangFormDinamis(form, segarkan);
    // Harga satuan terisi otomatis dari harga biasa produk.
    form.addEventListener('change', function (ev) {
      if (tab !== 'Penjualan' || ev.target.type !== 'radio') return;
      var iP = bidang.map(kunciB).indexOf('Produk'), iH = bidang.map(kunciB).indexOf('Harga satuan (Rp)');
      if (iP < 0 || iH < 0 || ev.target.name !== 'b' + iP) return;
      var p = cariInduk('Produk', 'Produk', ev.target.value);
      var harga = form.querySelector('[name="b' + iH + '"]');
      if (p && p.nilai['Harga biasa (Rp)'] && harga && !harga.value) { harga.value = p.nilai['Harga biasa (Rp)']; segarkan(); }
    });
    segarkanTampilanForm(form);
    aturDompet();
    segarkan();

    document.getElementById('tombol-kosong').addEventListener('click', function () {
      if (ubah) { location.hash = kembali; return; }
      if (!confirm('Kosongkan semua isian di formulir ini?')) return;
      buang('draf.' + kunci); layarIsi(kunci);
    });
    document.getElementById('tombol-simpan').addEventListener('click', function () {
      var x = hitung(false);
      var nilai = x.h.nilai;
      var salah = x.h.salah.concat(x.s ? x.s.salah : []).concat(FORM[tab].cek && !x.s ? FORM[tab].cek(nilai) : []);
      tandaiSalah(salah, form);
      if (salah.length) { toast('Ada isian yang perlu diperbaiki.'); return; }
      var tombolSimpan = document.getElementById('tombol-simpan');
      var pratinjau = FORM[tab].pratinjau ? FORM[tab].pratinjau(nilai, x.s) : null;
      var bidangKonfirmasi = bidangAktif();
      var kirimF = F.keKirim ? F.keKirim(nilai) : {nilai: nilai};

      if (ubah) {
        // Kirim semua kolom formulir: yang kosong ikut dikosongkan di Sheet.
        var nilaiUbah = {};
        if (F.keKirim) nilaiUbah = kirimF.nilai;
        else bidang.forEach(function (b) { if (b.h && !b.k) nilaiUbah[b.h] = nilai[b.h] !== undefined ? nilai[b.h] : ''; });
        konfirmasi(tab, bidangKonfirmasi, nilai, null, function () {
          // Riwayat di HP langsung memakai isian baru; perubahannya dikirim di belakang lewat antrian.
          cacheRiwayat(kunci, function (cr, sd) {
            cr.data.forEach(function (d) { if (d.id === ubah.id) { gabungUbah(d.nilai, nilaiUbah); d.menunggu = true; } });
            // Uangnya diganti (usaha ↔ pribadi): catatan pindah ke daftar uang yang lain.
            if (sd) cr.data = cr.data.filter(function (d) { return /^p:/.test(d.id) || !d.nilai['Dompet'] || d.nilai['Dompet'] === sd; });
          });
          var tglU = nilaiUbah['Tanggal'] || ubah.nilai['Tanggal'] || '';
          antriAksi('ubah', {tab: tab, id: ubah.id, nilai: nilaiUbah}, {label: 'Ubah ' + labelTab(tab), kelompok: 'riwayat', tab: tab,
            ringkas: (tglU ? tglIndo(tglU) + ' · ' : '') + ringkasUbah(nilaiUbah)});
          sedangDiubah = null; ringkasanBasi();
          toast(navigator.onLine ? 'Perubahan tersimpan. Sedang dikirim ke Google Sheet…' : 'Perubahan tersimpan di HP. Dikirim saat ada sinyal.');
          location.hash = kembali;
        }, 'Benar, simpan perubahan', pratinjau);
        return;
      }

      var kirim = function () {
        konfirmasi(tab, bidangKonfirmasi, nilai, x.s ? x.s.baris : null, function () {
          var item = {id: idBaru(), tab: tab, nilai: kirimF.nilai, waktu: Date.now(), status: 'menunggu'};
          if (kirimF.jenis) item.jenis = kirimF.jenis;
          if (x.s) item.baris = x.s.baris;
          // Kas (pemilik): uang usaha/pribadi di HP langsung ikut berubah sampai data dari server datang.
          if (tab === 'Kas' && dukungDompet() && perkiraanUangKas(kirimF)) item.kelompok = 'uang';
          antrian.push(item);
          simpanAntrian();
          buang('draf.' + kunci);
          location.hash = '#/';
          toast(navigator.onLine ? 'Tersimpan. Sedang dikirim…' : 'Tersimpan di HP. Akan dikirim saat ada sinyal.');
          kirimAntrian();
        }, null, pratinjau);
      };
      if (x.s && cekDobelAntrian(tab, nilai, x.s.baris) === false) return;
      kirim();
    });
  }

  // Isian per alat / per orang untuk tanggal yang sama yang masih menunggu di HP.
  function cekDobelAntrian(tab, nilai, baris) {
    var kunciNama = tab === 'Absensi' ? 'Nama' : 'Alat suling';
    var nama = baris.map(function (r) { return r[kunciNama]; });
    var dobel = antrian.some(function (a) {
      return !a.aksi && a.tab === tab && a.nilai['Tanggal'] === nilai['Tanggal'] && (a.baris || []).some(function (r) { return nama.indexOf(r[kunciNama]) >= 0; });
    });
    if (!dobel) return true;
    return confirm(labelTab(tab) + ' tanggal ' + tglIndo(nilai['Tanggal']) + ' untuk ' + (tab === 'Absensi' ? 'orang' : 'alat') +
      ' yang sama sudah tersimpan di HP ini dan menunggu dikirim.\n\nTetap simpan?');
  }

  // Catatan baru yang masih di antrian, dalam bentuk catatan Riwayat (terbaru dulu). Angka yang dihitung Google
  // (harga per kg, total, minyak per sulingan) diperkirakan di HP; upah dari tarif menunggu terkirim.
  function catatanTunggu(tab, saringD) {
    var out = [];
    for (var ai = antrian.length - 1; ai >= 0; ai--) {
      var a = antrian[ai];
      if (a.aksi || a.tab !== tab) continue;
      var dasar = salinObj(a.nilai || {});
      Object.keys(dasar).forEach(function (h) { if (Array.isArray(dasar[h])) dasar[h] = dasar[h].join(', '); });   // seperti di Sheet
      if (!dasar['Diisi oleh']) dasar['Diisi oleh'] = akses().nama || '';
      if (tab === 'Kas' && a.jenis === 'pindah') {
        var ke = dasar['Dari'] === 'Pribadi' ? 'Usaha' : 'Pribadi';
        dasar['Jenis'] = 'Pindah uang'; dasar['Kategori'] = 'Pindah uang'; dasar['Ke'] = ke; dasar['Dompet'] = dasar['Dari'] + ' → ' + ke;
      } else if (tab === 'Kas' && dukungDompet() && !dasar['Dompet']) {
        var kk = cariInduk('Kategori Kas', 'Kategori', dasar['Kategori']);
        dasar['Dompet'] = kk && /pribadi/i.test(kk.nilai['Kelompok'] || '') ? 'Pribadi' : 'Usaha';
      }
      if (saringD && tab === 'Kas' && a.jenis !== 'pindah' && dasar['Dompet'] !== saringD) continue;
      var angka = function (v) { var x = Number(v); return isFinite(x) ? x : 0; };
      if (tab === 'Ambil Bahan' && dasar['Uang beli bahan (Rp)'] === undefined && dasar['Uang dibawa (Rp)'] !== undefined) {
        dasar['Uang beli bahan (Rp)'] = angka(dasar['Uang dibawa (Rp)']) - angka(dasar['Uang sisa (Rp)']) - angka(dasar['Biaya lain di jalan (Rp)']);
      }
      if (tab === 'Ambil Bahan' && dasar['Harga bahan per kg (Rp)'] === undefined && angka(dasar['Berat bahan (kg)']) > 0) {
        dasar['Harga bahan per kg (Rp)'] = Math.round(angka(dasar['Uang beli bahan (Rp)']) / angka(dasar['Berat bahan (kg)']));
      }
      if (tab === 'Penjualan' && dasar['Total (Rp)'] === undefined && angka(dasar['Harga satuan (Rp)']) && angka(dasar['Jumlah'])) {
        dasar['Total (Rp)'] = Math.round(angka(dasar['Harga satuan (Rp)']) * angka(dasar['Jumlah']));
      }
      if (tab === 'Saring Minyak' && dasar['Minyak per sulingan (kg)'] === undefined && angka(dasar['Jumlah sulingan yang disaring']) > 0) {
        dasar['Minyak per sulingan (kg)'] = Math.round(angka(dasar['Minyak (kg)']) / angka(dasar['Jumlah sulingan yang disaring']) * 1000) / 1000;
      }
      var baris = a.baris && a.baris.length ? a.baris : [null];
      baris.forEach(function (r, i) {
        var v = salinObj(dasar);
        if (r) Object.keys(r).forEach(function (h) { v[h] = r[h]; });
        if (v['Upah kerja lain (Rp)'] !== undefined) { v['Upah (Rp)'] = v['Upah kerja lain (Rp)']; if (!v['Pekerjaan']) v['Pekerjaan'] = 'Kerja lain'; }
        out.push({id: 'q:' + a.id + ':' + i, nilai: v, menunggu: true, baru: true});
      });
    }
    return out;
  }

  // ------------------------------------------------------------ simpanan di HP, diperbarui diam-diam
  // Riwayat semua catatan, catatan bon, data pembeli & supplier, ringkasan, dan uang disimpan di HP. Saat aplikasi
  // dibuka/kembali dibuka (paling sering 5 menit sekali) dan setelah antrian terkirim, semuanya diperbarui di belakang
  // lewat satu-dua panggilan "banyak". Layar mana pun langsung tampil dari HP, lalu menyusul data terbaru.
  var sinkronWaktu = 0, sinkronJalan = null;
  var SINKRON_JEDA = 5 * 60000;
  function tabRiwayat() { return menuTerurut().map(function (m) { return m.tab; }).filter(function (t) { return FORM[t] && (boleh(t) || admin()); }); }
  function riwayatTertunda(tab) { return antrian.some(function (a) { return a.aksi && a.tab === tab && a.status !== 'galat'; }); }
  function sinkronLatar(opsi) {
    opsi = opsi || {};
    if (!sesi || !konfig || !bisaBanyak() || akses().wajibGanti || navigator.onLine === false) return Promise.resolve(false);
    // Sedang memperbarui: permintaan tab tertentu (sesudah mengirim) dijalankan setelahnya supaya datanya sudah termasuk.
    if (sinkronJalan) return opsi.tabs ? sinkronJalan.then(function () { return sinkronLatar(opsi); }) : sinkronJalan;
    var penuh = !opsi.tabs;
    if (penuh && !opsi.paksa && Date.now() - sinkronWaktu < SINKRON_JEDA) return Promise.resolve(false);
    var minta = [];
    (opsi.tabs || tabRiwayat()).forEach(function (t) {
      if (!FORM[t] || !(boleh(t) || admin())) return;
      var k = FORM[t].kunci;
      minta.push({aksi: 'terbaru', tab: t, n: jumlahRiwayat[k] || (TAB_KELOMPOK[t] ? 60 : 15), simpanKe: k});
      var sd = t === 'Kas' && dukungDompet() ? ambil('riwayatDompet', '') : '';
      if (sd && SARING_DOMPET.indexOf(sd) > 0) minta.push({aksi: 'terbaru', tab: t, n: jumlahRiwayat[k + '.' + sd] || 15, dompet: sd, simpanKe: k + '.' + sd});
    });
    if (penuh && admin()) minta.push({aksi: 'bon'}, {aksi: 'pembeli'}, {aksi: 'suplier'});
    if (penuh && admin() && !ringkasanJalan && Date.now() - ringkasanWaktu > 60000) minta.push({aksi: 'ringkasan'});
    if (penuh && dukungDompet() && !uangJalan && Date.now() - uangWaktu > 60000) minta.push({aksi: 'uang'});
    if (!minta.length) return Promise.resolve(false);
    var potong = [];
    for (var i = 0; i < minta.length; i += 8) potong.push(minta.slice(i, i + 8));
    var jalan = potong.reduce(function (p, bagian) {
      return p.then(function () {
        var kirim = bagian.map(function (m) { var x = salinObj(m); delete x.simpanKe; return x; });
        return panggil('banyak', {minta: kirim}).then(function (r) {
          if (!r || !r.ok || !Array.isArray(r.hasil)) return;
          bagian.forEach(function (m, j) { try { simpanHasilSinkron(m, r.hasil[j]); } catch (e) { /* lewati */ } });
        });
      });
    }, Promise.resolve());
    sinkronJalan = jalan.then(function () { if (penuh) sinkronWaktu = Date.now(); return true; }, function () { return false; });
    sinkronJalan.then(function () { sinkronJalan = null; });
    return sinkronJalan;
  }
  // Hasil pembaruan disimpan, kecuali ada perubahan di HP yang belum terkirim (perkiraan di HP tetap dipakai).
  function simpanHasilSinkron(m, h) {
    if (!h || !h.ok) return;
    if (m.aksi === 'terbaru') { if (!riwayatTertunda(m.tab)) simpan('terbaru.' + m.simpanKe, h); }
    else if (m.aksi === 'bon') { if (!tungguKelompok('bon')) simpan('bon', {bon: h.bon, jual: h.jual, cara: h.cara, kategoriKeluar: h.kategoriKeluar}); }
    else if (m.aksi === 'pembeli') { if (!tungguKelompok('pembeli')) simpan('pembeli', {daftar: h.daftar, totalSemua: h.totalSemua, jenis: h.jenis}); }
    else if (m.aksi === 'suplier') { if (!tungguKelompok('suplier')) simpan('suplier', {daftar: h.daftar}); }
    else if (m.aksi === 'ringkasan') terimaSegar({ringkasan: h});
    else if (m.aksi === 'uang') terimaSegar({uang: h});
  }

  // Riwayat Kas pemilik bisa disaring per uang (semua / usaha / pribadi); tiap pilihan punya simpanan sendiri di HP.
  var SARING_DOMPET = ['', 'Usaha', 'Pribadi'];
  function cacheRiwayat(kunci, ubahFn) {
    SARING_DOMPET.forEach(function (sd) {
      var kr = 'terbaru.' + kunci + (sd ? '.' + sd : ''), cr = ambil(kr, null);
      if (cr && cr.data) { ubahFn(cr, sd); simpan(kr, cr); }
    });
  }

  // Isian yang diubah dipasang di catatan Riwayat yang tersimpan di HP (perkiraan sampai terkirim).
  function gabungUbah(v, n) {
    Object.keys(n).forEach(function (h) { v[h] = n[h]; });
    if (v['Jenis'] === 'Pindah uang' && n['Dari']) { v['Ke'] = n['Dari'] === 'Usaha' ? 'Pribadi' : 'Usaha'; v['Dompet'] = v['Dari'] + ' → ' + v['Ke']; }
  }
  function ringkasUbah(n) {
    return Object.keys(n).filter(function (h) { return !/^Tanggal/.test(h) && n[h] !== '' && n[h] !== undefined; }).slice(0, 3).map(function (h) {
      var v = n[h]; return Array.isArray(v) ? v.join(', ') : (/\(Rp\)$/.test(h) && typeof v === 'number' ? rp(v) : v);
    }).join(' · ');
  }

  // Nilai dari Sheet menjadi isian formulir (untuk mode ubah).
  function mentahDariNilai(bidang, nilai) {
    var out = {};
    bidang.forEach(function (b) {
      if (!b.h) return;
      var v = nilai[b.h];
      if (v === undefined || v === null || v === '') return;
      if (b.j === 'centang') out[b.h] = String(v).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
      else if (b.j === 'desimal') out[b.h] = String(v).replace('.', ',');
      else out[b.h] = String(v);
    });
    return out;
  }

  // ------------------------------------------------------------ layar: riwayat
  function formatNilai(h, v) {
    if (v === '' || v === null || v === undefined) return '';
    if (/\(Rp\)$/.test(h)) return rp(Number(v));
    if (/\(kg\)$/.test(h)) return ang(Number(v), 3) + ' kg';
    if (/\(liter\)$/.test(h)) return ang(Number(v)) + ' liter';
    if (/^Tanggal/.test(h) && /^\d{4}-\d{2}-\d{2}$/.test(v)) return tglIndo(v);
    if (typeof v === 'number') return ang(v, 3);
    return String(v);
  }

  function layarTerbaru(kunci) {
    var tabBoleh = menuTerurut().map(function (m) { return m.tab; }).filter(function (t) { return boleh(t) || admin(); });
    var tab = tabDariKunci(kunci);
    if (tabBoleh.indexOf(tab) < 0) tab = tabBoleh[0];
    if (!tab) { kerangka('Riwayat', '', '<div class="kosong">Tidak ada catatan.</div>', {aktif: 'terbaru'}); return; }
    var k = FORM[tab].kunci;
    var kelompok = !!TAB_KELOMPOK[tab];
    // Kas (pemilik): pilihan Semua / Uang usaha / Uang pribadi, diingat di HP.
    var pakaiDompet = tab === 'Kas' && dukungDompet();
    var saringD = pakaiDompet ? ambil('riwayatDompet', '') : '';
    if (SARING_DOMPET.indexOf(saringD) < 0) saringD = '';
    var kc = k + (saringD ? '.' + saringD : '');
    var n = jumlahRiwayat[kc] || (kelompok ? 60 : 15);
    var pilih = '<div class="pilih-tab">' + tabBoleh.map(function (t) {
      return '<button data-ke="#/terbaru/' + FORM[t].kunci + '" class="' + (t === tab ? 'aktif' : '') + '">' + esc(labelTab(t)) + '</button>';
    }).join('') + '</div>';
    if (pakaiDompet) {
      pilih += '<div class="chips saring-dompet" role="radiogroup" aria-label="Tampilkan uang">' +
        [['', 'Semua'], ['Usaha', 'Uang usaha'], ['Pribadi', 'Uang pribadi']].map(function (x) {
          return '<label class="chip"><input type="radio" name="saring-dompet" value="' + x[0] + '"' + (saringD === x[0] ? ' checked' : '') + '><span>' + esc(x[1]) + '</span></label>';
        }).join('') + '</div>' +
        (saringD ? '<p class="redup info-saring">Hanya catatan uang ' + (saringD === 'Usaha' ? 'usaha' : 'pribadi') +
          '. Pindah uang antara usaha dan pribadi tampil di keduanya.</p>' : '');
    }
    // Catatan baru yang masih di HP tampil paling atas (bertanda "belum terkirim"); ketuk untuk membuka daftar Belum terkirim.
    var htmlLokal = function () {
      var lokal = catatanTunggu(tab, saringD);
      return lokal.length ? htmlEntri(tab, {data: lokal, total: lokal.length}).replace(/data-idx="/g, 'data-tunggu="') : '';
    };
    var isiDaftar = function (r) {
      var atas = htmlLokal();
      if (!r || !r.data || !r.data.length) {
        if (atas) return atas;
        if (saringD) return '<div class="kosong">Belum ada catatan uang ' + (saringD === 'Usaha' ? 'usaha' : 'pribadi') + '.</div>';
        return htmlEntri(tab, {data: []});
      }
      return atas + htmlEntri(tab, r);
    };
    var htmlTunggu = function () {
      var baru = antrian.filter(function (a) { return a.tab === tab && !a.aksi; }).length;
      var ubahan = antrian.filter(function (a) { return a.tab === tab && a.aksi; }).length;
      var bag = [];
      if (baru) bag.push(baru + ' catatan ' + labelTab(tab));
      if (ubahan) bag.push(ubahan + ' perubahan');
      return bag.length ? '<div class="pratinjau awas" id="tunggu-riwayat">' + esc(bag.join(' dan ')) + ' masih di HP, belum masuk Sheet.</div>' : '';
    };
    var cache = ambil('terbaru.' + kc, null);
    var data = cache;
    kerangka('Riwayat', 'Catatan terakhir di Google Sheet', pilih + '<div id="kotak-tunggu">' + htmlTunggu() + '</div><div id="daftar-entri" class="kisi-entri">' +
      (cache ? isiDaftar(cache) : htmlLokal() + '<div class="memuat">Memuat…</div>') + '</div>', {aktif: 'terbaru', muat: true});
    var kotakSaring = document.querySelector('.saring-dompet');
    if (kotakSaring) kotakSaring.addEventListener('change', function (ev) {
      if (ev.target.name !== 'saring-dompet') return;
      simpan('riwayatDompet', ev.target.value);
      window.scrollTo(0, 0);
      layarTerbaru(kunci);
    });
    var pilihTab = document.querySelector('.pilih-tab .aktif');
    if (pilihTab && pilihTab.scrollIntoView) pilihTab.scrollIntoView({block: 'nearest', inline: 'center'});
    // Jangkar gulir: catatan yang sedang terlihat tetap di tempatnya walau di atasnya ada yang berubah
    // (pesan "belum terkirim" muncul/hilang, daftar diganti data dari server).
    var cariEntri = function (id) {
      var semua = document.querySelectorAll('#daftar-entri [data-id]');
      for (var i = 0; i < semua.length; i++) if (semua[i].getAttribute('data-id') === id) return semua[i];
      return null;
    };
    var jangkar = function () {
      var semua = document.querySelectorAll('#daftar-entri [data-id]');
      if (window.scrollY < 1) return null;   // di paling atas: biarkan di atas
      for (var i = 0; i < semua.length; i++) {
        var r = semua[i].getBoundingClientRect();
        if (r.bottom > 0) return {id: semua[i].getAttribute('data-id'), atas: r.top};
      }
      return null;
    };
    var pasangJangkar = function (j) {
      var el = j && cariEntri(j.id);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - j.atas);
      return !!el;
    };
    // Kembali dari "Ubah" (disimpan atau batal): kembali ke posisi catatan tadi, bukan ke paling atas.
    var yTujuan = null, jTujuan = null;
    if (posisiRiwayat && posisiRiwayat.k === kc) {
      window.scrollTo(0, posisiRiwayat.y);
      if (posisiRiwayat.id) { jTujuan = {id: posisiRiwayat.id, atas: posisiRiwayat.atas}; pasangJangkar(jTujuan); }
      if (!cache) yTujuan = posisiRiwayat.y;   // daftar belum ada: gulir setelah termuat
    }
    posisiRiwayat = null;
    // Ubah/hapus yang belum terkirim: daftar dari server belum memuatnya, jadi yang di HP dipakai dulu.
    var masihTunggu = function () { return antrian.some(function (a) { return a.aksi && a.tab === tab && a.status !== 'galat'; }); };
    var gantiTunggu = function () {
      var kt = document.getElementById('kotak-tunggu'), isi = htmlTunggu();
      if (!kt || kt.innerHTML === isi) return;
      var j = jTujuan || jangkar();
      kt.innerHTML = isi;
      pasangJangkar(j);
    };
    var muat = function () {
      gantiTunggu();
      panggil('terbaru', saringD ? {tab: tab, n: n, dompet: saringD} : {tab: tab, n: n}).then(function (r) {
        if (!r.ok) throw new Error(r.galat || 'Gagal memuat.');
        // Apps Script lama belum bisa menyaring: disaring di HP dari catatan yang terambil.
        if (saringD && !r.dompetSaring && r.data) {
          r.data = r.data.filter(function (d) { return /^p:/.test(d.id) || (d.nilai && d.nilai['Dompet'] === saringD); });
          r.total = r.data.length;
        }
        if (masihTunggu() && data && data.data && data.data.length >= n) return;
        data = r;
        simpan('terbaru.' + kc, r);
        var el = document.getElementById('daftar-entri');
        if (el && location.hash.indexOf('#/terbaru') === 0) {
          // Posisi gulir dipertahankan: daftar diganti di tempat, tidak loncat ke atas.
          var y = yTujuan !== null ? yTujuan : window.scrollY;
          var j = jTujuan || jangkar();
          yTujuan = null; jTujuan = null;
          el.innerHTML = isiDaftar(r);
          window.scrollTo(0, y);
          pasangJangkar(j);
          gantiTunggu();
        }
      }).catch(function (e) {
        var el = document.getElementById('daftar-entri');
        if (!el) return;
        var tLebih = el.querySelector('[data-lebih]');
        if (tLebih && tLebih.disabled) {
          n = jumlahRiwayat[kc] = Math.max(n - (kelompok ? 80 : 20), kelompok ? 60 : 15);
          tLebih.disabled = false;
          tLebih.textContent = 'Tampilkan lebih banyak';
          toast(e.jaringan ? 'Perlu sinyal untuk memuat catatan lainnya.' : e.message, 5000);
          return;
        }
        var pesan = /tidak dikenal/i.test(e.message) ? 'Apps Script belum diperbarui. Perbarui dulu (Terapkan › Versi baru), lalu buka lagi.' : e.message;
        if (cache) toast(pesan + ' Menampilkan data terakhir yang tersimpan.');
        else el.innerHTML = '<div class="galat-kartu">' + esc(pesan) + '</div>';
      });
    };
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Memuat ulang…', 1500); muat(); });
    var wadah = document.getElementById('daftar-entri');
    var ambilData = function (el) { return data && data.data ? data.data[Number(el.dataset.idx)] : null; };
    wadah.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-ke]')) return;
      var tLebih = ev.target.closest('[data-lebih]');
      if (tLebih) {
        // Muat lebih banyak di tempat: layar tidak dibangun ulang, jadi tidak kembali ke atas.
        if (tLebih.disabled) return;
        n = jumlahRiwayat[kc] = Math.min(n + (kelompok ? 80 : 20), 300);
        tLebih.disabled = true;
        tLebih.textContent = 'Memuat…';
        muat();
        return;
      }
      var tUbah = ev.target.closest('[data-ubah]'), tHapus = ev.target.closest('[data-hapus]');
      if (tUbah) {
        var du = ambilData(tUbah);
        if (!du) return;
        sedangDiubah = {tab: tab, id: du.id, nilai: du.nilai};
        var eu = cariEntri(du.id);
        posisiRiwayat = {k: kc, y: window.scrollY, id: du.id, atas: eu ? eu.getBoundingClientRect().top : 0};
        location.hash = '#/ubah/' + k;
        return;
      }
      if (tHapus) {
        var dh = ambilData(tHapus);
        if (!dh) return;
        var judul = tHapus.dataset.judul || '';
        tanyaHapus(labelTab(tab), judul, function () {
          // Langsung hilang dari daftar; penghapusan di Sheet dikirim di belakang lewat antrian.
          var y = window.scrollY, j = jangkar();
          if (j && j.id === dh.id) j = null;
          data.data = data.data.filter(function (x) { return x.id !== dh.id; });
          data.total = Math.max(0, (data.total || 1) - 1);
          simpan('terbaru.' + kc, data);
          // Juga hilang dari daftar pilihan uang yang lain (Semua / usaha / pribadi).
          cacheRiwayat(k, function (cr) { cr.data = cr.data.filter(function (x) { return x.id !== dh.id; }); });
          antriAksi('hapus', {tab: tab, id: dh.id}, {label: 'Hapus ' + labelTab(tab), ringkas: judul, kelompok: 'riwayat', tab: tab});
          ringkasanBasi();
          wadah.innerHTML = isiDaftar(data);
          window.scrollTo(0, y);
          if (!pasangJangkar(j)) window.scrollTo(0, y);
          gantiTunggu();
          toast(navigator.onLine ? 'Dihapus. Sedang dikirim ke Google Sheet…' : 'Dihapus di HP. Dikirim ke Google Sheet saat ada sinyal.');
        });
        return;
      }
      if (ev.target.closest('[data-tunggu]')) { location.hash = '#/antrian'; return; }
      var baris = ev.target.closest('[data-idx]');
      if (baris) { var d = ambilData(baris); if (d) tampilRincian(tab, data.kepala, d); }
    });
    segarkanLayar = muat;
    muat();
  }

  function tombolKelola(idx, judul) {
    if (!admin()) return '';
    return '<button class="tombol-ikon" data-ubah="1" data-idx="' + idx + '" aria-label="Ubah">' + ikon('pensil') + '</button>' +
      '<button class="tombol-ikon hapus" data-hapus="1" data-idx="' + idx + '" data-judul="' + esc(judul) + '" aria-label="Hapus">' + ikon('sampah') + '</button>';
  }

  function htmlEntri(tab, r) {
    if (!r.data || !r.data.length) return '<div class="kosong">Belum ada catatan.</div>';
    var html = TAB_KELOMPOK[tab] ? htmlEntriKelompok(tab, r) : r.data.map(function (d, idx) {
      var v = d.nilai;
      var g = function (h) { return v[h] === undefined || v[h] === null ? '' : v[h]; };
      var f = function (h) { return esc(formatNilai(h, g(h))); };
      var judul = '', baris = [], ket = g('Keterangan');
      if (tab === 'Ambil Bahan') {
        judul = tglIndo(g('Tanggal')) + ' · ' + g('Pengumpul');
        baris.push(f('Berat bahan (kg)') + ' · ' + f('Kondisi bahan'));
        baris.push('Beli bahan ' + f('Uang beli bahan (Rp)') + ' · ' + f('Harga bahan per kg (Rp)') + '/kg');
        baris.push('<span class="redup">' + f('Daerah') + '</span>');
      } else if (tab === 'Saring Minyak') {
        judul = tglIndo(g('Tanggal saring')) + ' · ' + formatNilai('Minyak (kg)', g('Minyak (kg)'));
        if (Number(g('Jumlah sulingan yang disaring')) === 0 && g('Jumlah sulingan yang disaring') !== '') {
          baris.push(f('Minyak (kg)') + ' dari sisa saringan');
        } else {
          baris.push(f('Minyak (kg)') + ' dari ' + f('Jumlah sulingan yang disaring') + ' sulingan (' + f('Minyak per sulingan (kg)') + '/sulingan)');
        }
        var kondisiSaring = [g('Kondisi bahan') !== '' ? 'Bahan: ' + f('Kondisi bahan') : '', g('Kondisi alat') !== '' ? 'Alat: ' + f('Kondisi alat') : '',
          g('Hidrosol diambil (liter)') !== '' ? 'hidrosol ' + f('Hidrosol diambil (liter)') : ''].filter(function (x) { return x; });
        if (kondisiSaring.length) baris.push(kondisiSaring.join(' · '));
      } else if (tab === 'Laporan Suling') {
        var nSul = g('Jumlah suling');
        judul = namaHari(g('Tanggal')) + ', ' + tglIndo(g('Tanggal')) + (nSul === '' ? '' : ' · ' + (Number(nSul) === 0 ? 'tidak nyuling' : nSul + 'x suling'));
        var lamaL = lamaSuling(g('Mulai nyuling'), g('Selesai nyuling'));
        if (g('Mulai nyuling') !== '' || g('Selesai nyuling') !== '') {
          baris.push('Jam ' + (f('Mulai nyuling') || '?') + '–' + (f('Selesai nyuling') || '?') + (lamaL ? ' · <b>' + teksLama(lamaL) + '</b>' : ''));
        }
        if (g('Anggota tim') !== '') baris.push(f('Anggota tim'));
        var kondL = [g('Kondisi bahan') !== '' ? 'Bahan: ' + f('Kondisi bahan') : '', g('Kondisi alat') !== '' ? 'Alat: ' + f('Kondisi alat') : '']
          .filter(function (x) { return x; });
        if (kondL.length) baris.push(kondL.join(' · '));
      } else if (tab === 'Penjualan') {
        judul = tglIndo(g('Tanggal')) + ' · ' + g('Pembeli');
        baris.push(f('Jumlah') + ' ' + f('Satuan') + ' ' + f('Produk'));
        baris.push(f('Harga satuan (Rp)') + ' × ' + f('Jumlah') + ' = <b>' + f('Total (Rp)') + '</b> · ' + f('Status bayar'));
      } else if (tab === 'Kas' && g('Jenis') === 'Pindah uang') {
        judul = tglIndo(g('Tanggal')) + ' · Pindah uang';
        var arahPindah = teksDompet(g('Dompet'));
        baris.push(esc(arahPindah.charAt(0).toUpperCase() + arahPindah.slice(1)) + ' <b>' + f('Jumlah (Rp)') + '</b>');
      } else if (tab === 'Kas') {
        judul = tglIndo(g('Tanggal')) + ' · ' + g('Kategori');
        var arahKas = g('Arah') || ((cariInduk('Kategori Kas', 'Kategori', g('Kategori')) || {nilai: {}}).nilai['Arah'] || '');
        baris.push((arahKas === 'Masuk' ? 'Masuk ' : 'Keluar ') + '<b>' + f('Jumlah (Rp)') + '</b>' +
          (g('Dompet') ? ' <span class="redup">· ' + (arahKas === 'Masuk' ? 'ke ' : 'dari ') + esc(teksDompet(g('Dompet'))) + '</span>' : ''));
        var dariBon = POLA_TANDA_BON.test(String(ket));
        if (ket) { baris.push(esc(tanpaTandaBon(ket))); ket = ''; }
        if (dariBon) {
          return '<div class="kartu entri bisa-ketuk" data-idx="' + idx + '" data-id="' + esc(d.id) + '" role="button" tabindex="0">' +
            '<h3><span>' + esc(judul) + '</span><small>Catatan bon ›</small></h3>' + baris.map(function (x) { return '<p>' + x + '</p>'; }).join('') +
            (admin() ? '<div class="aksi-entri"><button class="tombol kedua" data-ke="#/bon">' + ikon('bon') + 'Ubah lewat Catatan bon</button></div>' : '') + '</div>';
        }
      }
      return '<div class="kartu entri bisa-ketuk' + (d.menunggu ? ' menunggu' : '') + '" data-idx="' + idx + '" data-id="' + esc(d.id) + '" role="button" tabindex="0">' +
        '<h3><span>' + esc(judul) + '</span><small>' + esc(g('Diisi oleh') || String(g('Timestamp')).slice(0, 10)) + ' ›</small></h3>' +
        baris.map(function (x) { return '<p>' + x + '</p>'; }).join('') +
        (ket ? '<div class="ket">' + esc(ket) + '</div>' : '') +
        (d.menunggu ? '<div class="label-tunggu">' + ikon('awan') + (d.baru ? 'Belum terkirim' : 'Perubahan belum terkirim') + '</div>' :
          (admin() ? '<div class="aksi-entri"><button class="tombol kedua" data-ubah="1" data-idx="' + idx + '">Ubah</button>' +
          '<button class="tombol bahaya" data-hapus="1" data-idx="' + idx + '" data-judul="' + esc(judul) + '">Hapus</button></div>' : '')) +
        '</div>';
    }).join('');
    if (r.total > r.data.length && r.data.length < 300) html += '<button class="tombol kedua penuh" style="margin-top:12px" data-lebih="1">Tampilkan lebih banyak</button>';
    return html;
  }

  // Produksi Suling & Absensi: satu kartu per tanggal.
  function htmlEntriKelompok(tab, r) {
    var grup = [];
    r.data.forEach(function (d, idx) {
      var t = d.nilai['Tanggal'];
      var g = grup[grup.length - 1];
      if (!g || g.tgl !== t) { g = {tgl: t, item: []}; grup.push(g); }
      g.item.push({d: d, idx: idx});
    });
    // Dalam satu tanggal: urut sesuai daftar karyawan / alat di menu Kelola.
    var urutNama = tab === 'Produksi Suling' ? nilaiInduk('Alat Suling', 'Nama alat', true) : nilaiInduk('Karyawan', 'Nama', true);
    var posisi = function (x) { var k = tab === 'Produksi Suling' ? x.d.nilai['Alat suling'] : x.d.nilai['Nama']; var i = urutNama.indexOf(k); return i < 0 ? 999 : i; };
    grup.forEach(function (g) {
      g.item.sort(function (a, b) {
        return posisi(a) - posisi(b) || (a.d.nilai['Pekerjaan'] === 'Kerja lain' ? 1 : 0) - (b.d.nilai['Pekerjaan'] === 'Kerja lain' ? 1 : 0) || a.idx - b.idx;
      });
    });
    return grup.map(function (g) {
      var ket = [], total = 0, totalUpah = 0, oleh = [], namaUnik = [];
      var baris = g.item.map(function (x) {
        var v = x.d.nilai;
        if (v['Keterangan'] && ket.indexOf(v['Keterangan']) < 0) ket.push(v['Keterangan']);
        var siapa = String(v['Diisi oleh'] || '').replace(/ \(diubah .*\)$/, '');
        if (siapa && oleh.indexOf(siapa) < 0) oleh.push(siapa);
        var nama, rinci;
        if (tab === 'Produksi Suling') {
          nama = v['Alat suling'];
          total += Number(v['Jumlah sulingan']) || 0;
          totalUpah += Number(v['Upah (Rp)']) || 0;
          rinci = (Number(v['Jumlah sulingan']) || 0) + ' sulingan' + (v['Operator'] ? ' · ' + v['Operator'] : '') + (v['Kondisi alat'] ? ' · ' + v['Kondisi alat'] : '');
        } else {
          nama = v['Nama'] || 'Keterangan';
          var u = Number(v['Upah (Rp)']) || 0;
          totalUpah += u;
          var bag = [];
          if (v['Pekerjaan'] && !v['Pekerjaan lain']) bag.push(v['Pekerjaan']);
          if (v['Pekerjaan lain']) bag.push('Kerja lain: ' + v['Pekerjaan lain']);
          if (u && lihatUpah()) bag.push(rp(u));
          if (Number(v['Jumlah sulingan']) > 0) bag.push(v['Jumlah sulingan'] + ' sulingan');
          rinci = bag.join(' · ');
          if (v['Nama'] && namaUnik.indexOf(v['Nama']) < 0) namaUnik.push(v['Nama']);
        }
        return '<div class="baris-entri' + (x.d.menunggu ? ' menunggu' : '') + '" data-idx="' + x.idx + '" data-id="' + esc(x.d.id) + '"><div class="teks"><b>' + esc(nama) + '</b><span class="redup">' +
          esc(rinci) + (x.d.menunggu ? ' · belum terkirim' : '') + '</span></div>' +
          (x.d.menunggu ? '' : tombolKelola(x.idx, tglIndo(g.tgl) + ' · ' + nama)) + '</div>';
      }).join('');
      var ringkas = (tab === 'Produksi Suling' ? 'Total ' + total + ' sulingan' : namaUnik.length + ' orang/regu') + (lihatUpah() ? ' · upah ' + rp(totalUpah) : '');
      return '<div class="kartu entri"><h3><span>' + esc(namaHari(g.tgl) + ', ' + tglIndo(g.tgl)) + '</span><small>' + esc(oleh.join(', ')) + '</small></h3>' + baris +
        '<div class="ringkas-kartu">' + esc(ringkas) + '</div>' +
        (ket.length ? '<div class="ket">' + esc(ket.join(' | ')) + '</div>' : '') + '</div>';
    }).join('');
  }

  // Rincian satu catatan, hanya untuk dibaca.
  function tampilRincian(tab, kepala, d) {
    var LABEL = {'Waktu kirim': 'Waktu dikirim', 'Timestamp': 'Waktu dikirim', 'Dompet': 'Uang'};
    var isi = (kepala || Object.keys(d.nilai)).map(function (h) {
      if (!h || h === 'ID' || h === 'ID isian') return '';
      if (!lihatUpah() && (h === 'Upah (Rp)' || h === 'Pos upah')) return '';
      var v = formatNilai(h, d.nilai[h]);
      if (h === 'Keterangan') v = tanpaTandaBon(v);
      if (h === 'Dompet' && v) v = teksDompet(v);
      if (v === '') return '';
      return '<li><span>' + esc(LABEL[h] || h) + '</span><b>' + esc(v) + '</b></li>';
    }).join('');
    var tgl = d.nilai['Tanggal'] || d.nilai['Tanggal saring'] || '';
    var div = bukaLembar('<h2>Rincian ' + esc(labelTab(tab)) + '</h2><p class="sub">' + esc(tglIndo(tgl)) + ' · hanya untuk dibaca</p>' +
      '<ul class="rincian">' + isi + '</ul><div class="baris-tombol"><button class="tombol kedua" data-aksi="tutup">Tutup</button></div>');
    div.addEventListener('click', function (ev) { if (ev.target.closest('[data-aksi="tutup"]')) div.remove(); });
  }

  function tanyaHapus(judulTab, judul, lanjut) {
    var div = bukaLembar('<h2>Hapus catatan ini?</h2><p class="sub">' + esc(judulTab) + ' · ' + esc(judul) + '</p>' +
      '<p style="margin:0 0 16px;font-size:.875rem">Catatan akan hilang dari Google Sheet dan rekap ikut berubah. Isinya tetap tersimpan di tab Log Aplikasi kalau perlu dikembalikan.</p>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol bahaya" data-aksi="hapus">Ya, hapus</button></div>');
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (a && a.dataset.aksi === 'batal') { div.remove(); return; }
      if (a && a.dataset.aksi === 'hapus') { div.remove(); lanjut(); }
    });
  }

  // ------------------------------------------------------------ layar: antrian
  function layarAntrian() {
    var isi = antrian.length ? antrian.map(function (a) {
      if (a.aksi) {
        return '<div class="kartu entri"><h3><span>' + esc(a.label) + (a.data && a.data.tanggal ? ' · ' + esc(tglIndo(a.data.tanggal)) : '') + '</span><small>' +
          (a.status === 'galat' ? 'Gagal' : 'Menunggu') + '</small></h3>' + (a.ringkas ? '<p class="redup">' + esc(a.ringkas) + '</p>' : '') +
          (a.galat ? '<div class="galat-kartu" style="margin-top:8px">' + esc(a.galat) + '</div>' : '') +
          '<div class="aksi-entri"><button class="tombol kedua" data-ulang="' + esc(a.id) + '">Kirim ulang</button>' +
          '<button class="tombol bahaya" data-hapus-antrian="' + esc(a.id) + '">Hapus</button></div></div>';
      }
      var tgl = a.nilai['Tanggal'] || a.nilai['Tanggal saring'] || '';
      var info = a.baris ? a.baris.length + ' baris: ' + a.baris.slice(0, 3).map(function (r) { return r['Nama'] || r['Alat suling']; }).join(', ') + (a.baris.length > 3 ? ', …' : '')
        : Object.keys(a.nilai).filter(function (h) { return !/^Tanggal/.test(h); }).slice(0, 3).map(function (h) {
          var v = a.nilai[h]; return Array.isArray(v) ? v.join(', ') : v;
        }).join(' · ');
      return '<div class="kartu entri"><h3><span>' + esc(a.jenis === 'pindah' ? 'Pindah uang' : labelTab(a.tab)) + ' · ' + esc(tglIndo(tgl)) + '</span><small>' + (a.status === 'galat' ? 'Gagal' : 'Menunggu') + '</small></h3>' +
        '<p class="redup">' + esc(info) + '</p>' +
        (a.galat ? '<div class="galat-kartu" style="margin-top:8px">' + esc(a.galat) + '</div>' : '') +
        '<div class="aksi-entri"><button class="tombol kedua" data-ulang="' + esc(a.id) + '">Kirim ulang</button>' +
        '<button class="tombol bahaya" data-hapus-antrian="' + esc(a.id) + '">Hapus</button></div></div>';
    }).join('') : '<div class="kosong">Tidak ada catatan yang menunggu. Semua sudah masuk Google Sheet.</div>';
    kerangka('Belum terkirim', antrian.length + ' catatan', '<div class="kisi-entri">' + isi + '</div>', {kembali: '#/', aktif: 'beranda'});
    app.querySelector('.isi').addEventListener('click', function (ev) {
      var u = ev.target.closest('[data-ulang]'), h = ev.target.closest('[data-hapus-antrian]');
      if (u) {
        antrian.forEach(function (a) { if (a.id === u.dataset.ulang) { a.status = 'menunggu'; a.galat = ''; } });
        simpanAntrian(); toast('Mengirim…', 1500);
        kirimAntrian().then(layarAntrian);
      }
      if (h && confirm('Hapus catatan ini dari HP? Catatan yang dihapus tidak akan masuk Google Sheet.')) {
        var dibuang = antrian.filter(function (a) { return a.id === h.dataset.hapusAntrian; })[0];
        antrian = antrian.filter(function (a) { return a.id !== h.dataset.hapusAntrian; });
        simpanAntrian(); layarAntrian();
        // Perkiraan di HP dari perubahan yang dibuang: muat ulang dari server.
        if (dibuang && dibuang.aksi) { ringkasanBasi(); segarkanRingkasanBeranda(); }
      }
    });
  }

  // ------------------------------------------------------------ layar: catatan bon
  // Dua arah: "Orang ngebon" (orang utang ke kita: kasbon karyawan, pinjaman) dan "Kita ngebon" (kita utang ke toko/orang).
  // Pembayaran bisa dicicil; status Belum lunas / Dicicil / Lunas dihitung di API dari tab Bayar Bon.
  // Penjualan dengan status bayar belum lunas ikut tampil di "Orang ngebon" dan bisa langsung ditandai lunas.
  var LABEL_ARAH = {'Orang ngebon': 'Orang ngebon ke kita', 'Kita ngebon': 'Kita ngebon ke orang'};
  var KET_ARAH = {'Orang ngebon': 'Kasbon karyawan, pinjaman, atau yang belum bayar ke kita', 'Kita ngebon': 'Utang kita ke toko, pemasok, atau orang lain'};
  var POLA_TANDA_BON = /\s*\[(bayar )?bon:[^\]]+\]/;
  function tanpaTandaBon(t) { return String(t === null || t === undefined ? '' : t).replace(POLA_TANDA_BON, '').trim(); }
  // ------------------------------------------------------------ ambil nama & No HP dari kontak HP
  // APK (1.0.6+): window.SembadaKontak memakai pemilih kontak Android (tanpa izin membaca semua kontak).
  // Chrome Android: Contact Picker (navigator.contacts). iPhone: IsiOtomatis Kontak dari Safari (lewat autocomplete).
  var tungguKontak = {};
  window.__hasilKontak = function (id, o, pesan) { var f = tungguKontak[id]; delete tungguKontak[id]; if (f) f(o, pesan); };
  function caraKontak() {
    if (window.SembadaKontak && typeof window.SembadaKontak.pilih === 'function') return 'apk';
    if ('contacts' in navigator && 'ContactsManager' in window && navigator.contacts && typeof navigator.contacts.select === 'function') return 'web';
    if (DI_IOS) return 'ios';
    if (DI_APK) return 'apk-lama';
    return '';
  }
  function teksAlamatKontak(a) {
    if (!a) return '';
    if (typeof a === 'string') return a;
    return [(a.addressLine || []).join(', '), a.dependentLocality, a.city, a.region, a.postalCode].filter(function (x) { return x; }).join(', ');
  }
  // Hasil: {nama, hp: [..], email: [..], alamat: [..]}, null kalau dibatalkan.
  function ambilKontak() {
    var cara = caraKontak();
    if (cara === 'apk') {
      return new Promise(function (res, rej) {
        var id = 'k' + Date.now();
        tungguKontak[id] = function (o, pesan) {
          if (o) res({nama: o.nama || '', hp: o.hp ? [o.hp] : [], email: [], alamat: []});
          else if (pesan) rej(new Error(pesan));
          else res(null);
        };
        window.SembadaKontak.pilih(id);
      });
    }
    if (cara === 'web') {
      return Promise.resolve(navigator.contacts.getProperties ? navigator.contacts.getProperties() : ['name', 'tel']).catch(function () { return ['name', 'tel']; })
        .then(function (ada) {
          return navigator.contacts.select(['name', 'tel', 'email', 'address'].filter(function (x) { return ada.indexOf(x) >= 0; }), {multiple: false});
        }).then(function (h) {
          var c = h && h[0];
          if (!c) return null;
          return {nama: (c.name || [])[0] || '', hp: c.tel || [], email: c.email || [], alamat: (c.address || []).map(teksAlamatKontak).filter(function (x) { return x; })};
        });
    }
    return Promise.resolve(null);
  }
  function bersihHp(x) { return String(x || '').replace(/[^\d+()\-. ]/g, '').replace(/\s+/g, ' ').trim(); }
  // Tombol "Ambil dari kontak HP" di atas formulir. peta: nama isian {nama, kontak?, hp, email?, alamat?}.
  function pasangAmbilKontak(form, peta) {
    var cara = caraKontak();
    // Untuk IsiOtomatis browser (iPhone: "IsiOtomatis Kontak" › "Kontak Lain").
    var otomatis = {nama: 'name', hp: 'tel', email: 'email', alamat: 'street-address'};
    Object.keys(otomatis).forEach(function (k) { var el = peta[k] && q(form, '[name="' + peta[k] + '"]'); if (el) el.setAttribute('autocomplete', otomatis[k]); });
    if (peta.kontak && q(form, '[name="' + peta.kontak + '"]')) q(form, '[name="' + peta.kontak + '"]').setAttribute('autocomplete', 'off');
    if (!cara) return;
    form.insertAdjacentHTML('beforebegin', '<button type="button" class="tombol kedua penuh tombol-kontak">' + ikon('telepon') + 'Ambil dari kontak HP</button><div class="catatan-kontak" hidden></div>');
    var tombol = form.previousElementSibling.previousElementSibling, catatan = form.previousElementSibling;
    var isi = function (nama, v, timpa) {
      var el = nama && q(form, '[name="' + nama + '"]');
      if (!el || !v || el.readOnly) return false;
      if (!timpa && String(el.value || '').trim()) return false;
      el.value = v;
      el.dispatchEvent(new Event('input', {bubbles: true}));
      var b = el.closest('.bidang'); if (b) b.classList.remove('salah');
      return true;
    };
    var pakai = function (k, hp) {
      hp = bersihHp(hp);
      isi(peta.hp, hp, true);
      if (!isi(peta.nama, k.nama, false) && peta.kontak) isi(peta.kontak, k.nama, false);
      isi(peta.email, (k.email || [])[0], false);
      isi(peta.alamat, (k.alamat || [])[0], false);
      toast('Diisi dari kontak: ' + [k.nama, hp].filter(function (x) { return x; }).join(' · '), 3500);
    };
    tombol.addEventListener('click', function () {
      if (cara === 'ios') {
        catatan.hidden = false;
        catatan.innerHTML = 'Di iPhone: ketuk <b>IsiOtomatis Kontak</b> (AutoFill Contact) di atas papan ketik › <b>Kontak Lain</b> › pilih kontaknya. ' +
          'Kalau tombol itu tidak muncul, nyalakan di Pengaturan › Safari › IsiOtomatis › Gunakan Info Kontak.';
        var hpEl = q(form, '[name="' + peta.hp + '"]');
        if (hpEl) hpEl.focus();
        return;
      }
      if (cara === 'apk-lama') {
        catatan.hidden = false;
        catatan.innerHTML = 'Untuk mengambil dari kontak HP, pasang <a href="' + APK_TERBARU + '" target="_blank" rel="noopener">APK Sembada terbaru</a>.';
        return;
      }
      tombol.disabled = true;
      ambilKontak().then(function (k) {
        tombol.disabled = false;
        if (!k) return;
        var nomor = (k.hp || []).map(bersihHp).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
        if (!nomor.length) { toast('Kontak ini tidak punya nomor HP.', 4000); return; }
        if (nomor.length === 1) { pakai(k, nomor[0]); return; }
        var div = bukaLembar('<h2>Pilih nomor</h2><p class="sub">' + esc(k.nama) + ' punya ' + nomor.length + ' nomor.</p><div class="pilih-wa">' +
          nomor.map(function (n, i) { return '<button type="button" class="tombol ' + (i ? 'kedua' : 'utama') + ' penuh" data-nomor="' + i + '">' + ikon('telepon') + esc(n) + '</button>'; }).join('') +
          '</div><button type="button" class="tombol kedua penuh" data-aksi="batal">Batal</button>');
        div.addEventListener('click', function (ev) {
          var b = ev.target.closest('[data-nomor]');
          if (b) { pakai(k, nomor[+b.dataset.nomor]); div.remove(); return; }
          if (ev.target.closest('[data-aksi="batal"]')) div.remove();
        });
      }, function (e) {
        tombol.disabled = false;
        toast(e && e.message ? e.message : 'Kontak tidak bisa dibuka.', 5000);
      });
    });
  }

  // ------------------------------------------------------------ layar: data pembeli
  // Kontak pembeli (tab "Data Pembeli") + total pembelian dari tab Penjualan. Untuk pemilik dan yang boleh mengatur.
  function ringkasSatuan(sat) {
    return Object.keys(sat || {}).filter(function (k) { return sat[k]; }).map(function (k) { return ang(sat[k], 2) + ' ' + k; }).join(' · ');
  }
  function alamatWeb(w) { w = String(w || '').trim(); return !w ? '' : (/^https?:\/\//i.test(w) ? w : 'https://' + w); }

  function layarPembeli() {
    if (!admin()) { location.hash = '#/'; return; }
    var data = ambil('pembeli', null);
    var urut = ambil('pembeliUrut', 'total'), cari = '';
    kerangka('Data pembeli', 'Kontak dan total pembelian', '<div id="isi-pembeli">' + (data ? '' : '<div class="memuat">Memuat…</div>') + '</div>',
      {kembali: '#/', aktif: 'beranda', muat: true});
    var el = document.getElementById('isi-pembeli');
    var cocok = function (p) {
      if (!cari) return true;
      var t = [p.nama, p.kontak, p.hp, p.email, p.alamat, p.web, p.catatan].join(' ').toLowerCase();
      return cari.toLowerCase().split(/\s+/).every(function (k) { return !k || t.indexOf(k) >= 0 || (k.replace(/\D/g, '') && t.replace(/\D/g, '').indexOf(k.replace(/\D/g, '')) >= 0 && /^\d+$/.test(k)); });
    };
    var kartu = function (p) {
      var info = [];
      if (p.trx) info.push(p.trx + 'x beli', 'terakhir ' + hariPendek(p.terakhir));
      var sat = ringkasSatuan(p.satuan);
      if (sat) info.push(sat);
      var kontak = [p.hp, p.email].filter(function (x) { return x; });
      return '<div class="kartu entri kartu-pembeli bisa-ketuk" data-pembeli="' + esc(p.key) + '" role="button" tabindex="0">' +
        '<h3><span>' + esc(p.nama) + (p.jenis === 'Perusahaan' ? ' <small class="chip-status netral">PT/CV</small>' : '') + '</span><small>' + (p.total ? '<b>' + esc(rp(p.total)) + '</b>' : 'belum ada penjualan') + '</small></h3>' +
        (info.length ? '<p class="redup">' + esc(info.join(' · ')) + '</p>' : '') +
        (p.belumLunas > 0 ? '<p class="merah">Belum lunas ' + esc(rp(p.belumLunas)) + '</p>' : '') +
        (kontak.length ? '<p class="kontak-ringkas">' + (p.hp ? ikon('telepon') + '<span>' + esc(p.hp) + '</span>' +
          (nomorWa(p.hp) ? '<button type="button" class="tombol-wa-kecil" data-wa="' + esc(p.key) + '" aria-label="Chat WhatsApp ' + esc(p.nama) + '">' + ikon('pesan') + 'WhatsApp</button>' : '') : '') +
          (p.email ? ikon('surat') + '<span>' + esc(p.email) + '</span>' : '') + '</p>'
          : '<p class="redup kontak-kosong">' + (p.adaKontak ? 'Belum ada No HP / email' : 'Kontak belum diisi. Ketuk untuk melengkapi.') + '</p>') +
        (p.menunggu ? '<div class="label-tunggu">' + ikon('awan') + 'Belum terkirim</div>' : '') + '</div>';
    };
    // penuh = false: hanya daftar yang diganti (saat mengetik di kotak cari, supaya papan ketik tidak tertutup).
    var gambar = function (penuh) {
      if (!data) return;
      var daftar = (data.daftar || []).slice();
      var cmp = {
        total: function (a, b) { return b.total - a.total || (a.nama.toLowerCase() < b.nama.toLowerCase() ? -1 : 1); },
        terakhir: function (a, b) { return (b.terakhir || '') < (a.terakhir || '') ? -1 : (b.terakhir || '') > (a.terakhir || '') ? 1 : b.total - a.total; },
        nama: function (a, b) { return a.nama.toLowerCase() < b.nama.toLowerCase() ? -1 : 1; }
      }[urut] || null;
      if (cmp) daftar.sort(cmp);
      var tampil = daftar.filter(cocok);
      var nKontak = daftar.filter(function (p) { return p.hp || p.email; }).length;
      var htmlDaftar = tampil.map(kartu).join('') || '<div class="kosong">' + (cari ? 'Tidak ada pembeli yang cocok dengan "' + esc(cari) + '".' : 'Belum ada pembeli. Ketuk "Tambah pembeli".') + '</div>';
      var htmlRingkas = '<div class="angka"><span>Pembeli</span><b>' + daftar.length + '</b><small>' + nKontak + ' dengan No HP / email</small></div>' +
        '<div class="angka"><span>Total penjualan</span><b class="panjang">' + esc(rp(data.totalSemua || 0)) + '</b><small>semua catatan Penjualan</small></div>';
      if (!penuh && q(el, '#daftar-pembeli')) {
        q(el, '#daftar-pembeli').innerHTML = htmlDaftar;
        var rk = q(el, '.pembeli-ringkas'); if (rk && rk.innerHTML !== htmlRingkas) rk.innerHTML = htmlRingkas;
        return;
      }
      el.innerHTML = '<div class="angka-grid pembeli-ringkas">' + htmlRingkas + '</div>' +
        '<button class="tombol utama penuh" type="button" id="pembeli-tambah">' + ikon('tambah') + 'Tambah pembeli</button>' +
        '<div class="cari-pembeli">' + ikon('cari') + '<input class="masukan" type="search" id="pembeli-cari" placeholder="Cari nama, kota, No HP, atau email" autocomplete="off"></div>' +
        '<div class="chips pembeli-urut">' + [['total', 'Pembelian terbesar'], ['terakhir', 'Terakhir beli'], ['nama', 'Nama A–Z']].map(function (x) {
          return '<label class="chip"><input type="radio" name="pembeli-urut" value="' + x[0] + '"' + (urut === x[0] ? ' checked' : '') + '><span>' + esc(x[1]) + '</span></label>';
        }).join('') + '</div>' +
        '<div class="kisi-entri" id="daftar-pembeli">' + htmlDaftar + '</div>';
      var kotakCari = q(el, '#pembeli-cari');
      if (kotakCari) kotakCari.value = cari;
    };
    var terima = function (r, pesan) {
      if (!r || !r.ok) { toast((r && r.galat) || 'Gagal.', 6000); return false; }
      if (tungguKelompok('pembeli') && data) return true;   // perubahan di HP belum terkirim
      data = {daftar: r.daftar, totalSemua: r.totalSemua, jenis: r.jenis}; simpan('pembeli', data);
      if (r.daftarBerubah) muatKonfig().catch(function () { /* daftar pilihan diperbarui saat aplikasi dibuka lagi */ });
      if (pesan) toast(pesan, 3000);
      // Kotak cari tidak dibangun ulang (papan ketik tetap terbuka kalau sedang mengetik).
      if (location.hash === '#/pembeli') gambar(!q(el, '#daftar-pembeli'));
      return true;
    };
    var muat = function () {
      panggil('pembeli').then(function (r) {
        if (r && !r.ok && /tidak dikenal/i.test(r.galat || '')) r.galat = PESAN_API_LAMA.replace(', lalu ketuk Kirim ulang.', ', lalu buka lagi.');
        if (!r.ok && !data) { el.innerHTML = '<div class="galat-kartu">' + esc(r.galat || 'Gagal memuat.') + '</div>'; return; }
        terima(r);
      }, function (e) {
        if (!data) el.innerHTML = '<div class="galat-kartu">' + esc(e.jaringan ? 'Perlu sinyal untuk membuka data pembeli.' : e.message) + '</div>';
        else toast(e.jaringan ? 'Tanpa sinyal: menampilkan data pembeli terakhir.' : e.message);
      });
    };
    var gagal = function (e) { toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000); };
    var cariP = function (key) { return ((data && data.daftar) || []).filter(function (p) { return p.key === key; })[0]; };

    var BIDANG_PEMBELI = [
      {j: 'teks', h: 'Nama', label: 'Nama PT / orang', bantuan: 'Sama dengan nama pembeli di catatan Penjualan, supaya total pembeliannya terhitung.'},
      {j: 'pilih', h: 'Jenis', opsi: ['Perusahaan', 'Perorangan'], wajib: false, kosong: 'Tidak diisi'},
      {j: 'teks', h: 'Nama kontak', wajib: false, bantuan: 'Untuk perusahaan: orang yang dihubungi, contoh Bu Rina (pembelian).'},
      {j: 'teks', h: 'No HP', label: 'No HP / WhatsApp', wajib: false, tipe: 'tel'},
      {j: 'teks', h: 'Email', wajib: false, tipe: 'email'},
      {j: 'paragraf', h: 'Alamat', wajib: false},
      {j: 'teks', h: 'Website', wajib: false, tipe: 'url', bantuan: 'Contoh: www.perusahaan.com'},
      {j: 'paragraf', h: 'Catatan', wajib: false, bantuan: 'Contoh: minta kemasan jeriken 20 kg, bayar tempo 2 minggu.'}
    ];
    var formPembeli = function (lama, namaAwal) {
      var draf = lama ? {'Nama': lama.nama, 'Jenis': lama.jenis, 'Nama kontak': lama.kontak, 'No HP': lama.hp, 'Email': lama.email, 'Alamat': lama.alamat,
        'Website': lama.web, 'Catatan': lama.catatan} : {'Nama': namaAwal || ''};
      var kunciNama = lama && lama.trx > 0;
      var div = bukaLembar('<h2>' + (lama && lama.adaKontak ? 'Ubah data pembeli' : (lama ? 'Lengkapi kontak' : 'Tambah pembeli')) + '</h2>' +
        (kunciNama ? '<p class="sub">Nama dipakai di catatan Penjualan, jadi tidak diubah di sini.</p>' : '') +
        '<form novalidate>' + BIDANG_PEMBELI.map(function (b, i) { return htmlBidang(b, i, draf, 'p'); }).join('') + '</form>' +
        '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">Simpan</button></div>');
      var form = q(div, 'form');
      BIDANG_PEMBELI.forEach(function (b, i) {
        var inp = q(form, '[name="p' + i + '"]');
        if (inp && b.tipe) { inp.setAttribute('inputmode', b.tipe === 'tel' ? 'tel' : (b.tipe === 'email' ? 'email' : 'url')); inp.setAttribute('autocapitalize', 'none'); }
      });
      if (kunciNama) { var inNama = q(form, '[name="p0"]'); inNama.readOnly = true; inNama.classList.add('terkunci'); }
      pasangAmbilKontak(form, {nama: 'p0', kontak: 'p2', hp: 'p3', email: 'p4', alamat: 'p5'});
      pasangFormDinamis(form, function () {});
      segarkanTampilanForm(form);
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        if (a.dataset.aksi === 'batal') { div.remove(); return; }
        if (a.dataset.aksi !== 'simpan') return;
        var h = bacaIsian(BIDANG_PEMBELI, false, 'p', form);
        var n = h.nilai, salah = h.salah.slice();
        if (n['No HP'] && String(n['No HP']).replace(/\D/g, '').length < 8) salah.push(['No HP', 'Tulis No HP lengkap, contoh 0812 3456 7890.']);
        if (n['Email'] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n['Email'])) salah.push(['Email', 'Email belum benar, contoh nama@perusahaan.com.']);
        if (n['Website'] && (/\s/.test(n['Website']) || n['Website'].indexOf('.') < 0)) salah.push(['Website', 'Website belum benar, contoh www.perusahaan.com.']);
        if (n['Nama'] && /[,\[\]|*?~]/.test(n['Nama'])) salah.push(['Nama', 'Nama tidak boleh berisi koma, kurung siku, atau tanda | * ? ~.']);
        tandaiSalah(salah, form);
        if (salah.length) return;
        var nilai = {};
        BIDANG_PEMBELI.forEach(function (b) { nilai[b.h] = n[b.h] === undefined ? '' : n[b.h]; });
        var kunciBaru = String(nilai['Nama']).trim().toLowerCase();
        var kembar = ((data && data.daftar) || []).filter(function (p) { return p.key === kunciBaru && p.adaKontak && p !== lama; })[0];
        if (kembar) { tandaiSalah([['Nama', '"' + kembar.nama + '" sudah ada di data pembeli. Buka lalu ubah datanya.']], form); return; }
        // Langsung tersimpan di HP dan dikirim di belakang lewat antrian.
        var kirim = {id: lama && lama.adaKontak ? lama.id : '', nilai: nilai};
        if (!kirim.id) kirim.idBaru = idBaru();
        var p = lama || {key: kunciBaru, id: '', total: 0, trx: 0, satuan: {}, pertama: '', terakhir: '', belumLunas: 0, beli: [], diDaftar: false};
        p.id = kirim.id || kirim.idBaru; p.nama = nilai['Nama']; p.jenis = nilai['Jenis']; p.kontak = nilai['Nama kontak']; p.hp = nilai['No HP'];
        p.email = nilai['Email']; p.alamat = nilai['Alamat']; p.web = nilai['Website']; p.catatan = nilai['Catatan']; p.adaKontak = true; p.menunggu = true;
        if (!lama) { if (!data) data = {daftar: []}; data.daftar.push(p); }
        simpan('pembeli', data);
        antriAksi('pembeliSimpan', kirim, {label: lama && lama.adaKontak ? 'Ubah data pembeli' : 'Data pembeli', ringkas: nilai['Nama'], kelompok: 'pembeli'});
        toast('Data pembeli tersimpan.' + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 3000);
        div.remove();
        gambar();
        bukaPembeli(p.key);
      });
    };

    var bukaPembeli = function (key) {
      var p = cariP(key);
      if (!p) return;
      var wa = nomorWa(p.hp), tombol = [];
      if (p.hp) tombol.push('<a class="tombol kedua" href="tel:' + esc(String(p.hp).replace(/[^0-9+]/g, '')) + '">' + ikon('telepon') + 'Telepon</a>');
      if (p.email) tombol.push('<a class="tombol kedua" href="mailto:' + esc(p.email) + '">' + ikon('surat') + 'Email</a>');
      if (p.web) tombol.push('<a class="tombol kedua" target="_blank" rel="noopener" href="' + esc(alamatWeb(p.web)) + '">' + ikon('web') + 'Website</a>');
      if (p.alamat) tombol.push('<a class="tombol kedua" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=' + esc(encodeURIComponent(p.alamat)) + '">' + ikon('peta') + 'Peta</a>');
      var info = [['Nama kontak', p.kontak], ['No HP', p.hp], ['Email', p.email], ['Alamat', p.alamat], ['Website', p.web], ['Catatan', p.catatan]]
        .filter(function (x) { return x[1]; });
      var hargaAkhir = p.beli && p.beli.length ? p.beli[0] : null;
      var nTampil = 10;
      var htmlBeli = function () {
        return (p.beli || []).slice(0, nTampil).map(function (b) {
          return '<div class="baris-entri"><div class="teks"><b>' + esc(ang(b.jumlah, 2) + ' ' + (b.satuan || '') + ' ' + b.produk) + '</b>' +
            '<span class="redup">' + esc([hariPendek(b.tgl) + '/' + tglIndo(b.tgl).slice(6), rp(b.harga) + (b.satuan ? '/' + b.satuan : ''), b.kirim].filter(function (x) { return x; }).join(' · ')) + '</span></div>' +
            '<div class="kanan-beli"><b>' + esc(rp(b.total)) + '</b>' + (b.status && b.status !== 'Lunas' ? chipStatusBon('Belum lunas') : '') + '</div></div>';
        }).join('') + ((p.beli || []).length > nTampil ? '<button class="tombol kedua penuh" data-aksi="lebih" style="margin-top:8px">Tampilkan semua (' + p.beli.length + ')</button>' : '');
      };
      var div = bukaLembar('<div class="rinci-kepala"><div><h2>' + esc(p.nama) + '</h2><p class="sub">' +
          esc([p.jenis === 'Perusahaan' ? 'Perusahaan (PT/CV)' : p.jenis, p.kontak ? 'kontak: ' + p.kontak : ''].filter(function (x) { return x; }).join(' · ') || 'Pembeli') + '</p></div>' +
        '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
        (tombol.length ? '<div class="aksi-kontak">' + tombol.join('') + '</div>' : '<p class="catatan">Belum ada kontak. Ketuk "' + (p.adaKontak ? 'Ubah data' : 'Lengkapi kontak') + '" di bawah.</p>') +
        (info.length ? '<ul class="ringkas">' + info.map(function (x) {
          if (x[0] === 'No HP' && wa) {
            return '<li class="baris-hp"><span>No HP / WA</span><b>' + esc(x[1]) + '</b>' +
              '<button type="button" class="tombol utama tombol-wa" data-aksi="wa-pilih">' + ikon('pesan') + 'Chat WhatsApp</button></li>';
          }
          return '<li><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></li>';
        }).join('') + '</ul>' : '') +
        '<div class="daftar-judul" style="margin-top:14px">Pembelian</div>' +
        (p.trx ? '<div class="angka-grid pembeli-angka"><div class="angka"><span>Total pembelian</span><b class="panjang">' + esc(rp(p.total)) + '</b><small>' + p.trx + 'x beli</small></div>' +
          '<div class="angka"><span>Jumlah</span><b class="panjang">' + esc(ringkasSatuan(p.satuan) || '–') + '</b><small>sejak ' + esc(tglIndo(p.pertama)) + '</small></div>' +
          '<div class="angka"><span>Terakhir beli</span><b class="panjang">' + esc(tglIndo(p.terakhir)) + '</b><small>' + esc(hargaAkhir ? rp(hargaAkhir.harga) + (hargaAkhir.satuan ? '/' + hargaAkhir.satuan : '') : '') + '</small></div>' +
          '<div class="angka"><span>Belum lunas</span><b class="panjang' + (p.belumLunas > 0 ? ' minus' : '') + '">' + esc(rp(p.belumLunas)) + '</b></div></div>' +
          '<div class="daftar-beli">' + htmlBeli() + '</div>'
          : '<p class="catatan">Belum ada catatan penjualan dengan nama ini. Saat mencatat penjualan, pilih pembeli "' + esc(p.nama) + '".</p>') +
        '<div class="baris-tombol" style="margin-top:14px">' + (p.adaKontak ? '<button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus kontak</button>' : '') +
        '<button class="tombol utama" data-aksi="ubah">' + ikon('pensil') + (p.adaKontak ? 'Ubah data' : 'Lengkapi kontak') + '</button></div>');
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        var aksi = a.dataset.aksi;
        if (aksi === 'wa') return;
        if (aksi === 'wa-pilih') { pilihWa(wa, '', p.nama + ' · ' + p.hp); return; }
        if (aksi === 'tutup') { div.remove(); return; }
        if (aksi === 'lebih') { nTampil = 1e6; q(div, '.daftar-beli').innerHTML = htmlBeli(); return; }
        if (aksi === 'ubah') { div.remove(); formPembeli(p); return; }
        if (aksi === 'hapus') {
          if (!confirm('Hapus kontak ' + p.nama + '? Catatan penjualannya tidak ikut terhapus.')) return;
          // Pembeli yang pernah beli tetap ada di daftar (dari catatan Penjualan), hanya kontaknya yang dihapus.
          if (p.trx > 0) { ['jenis', 'kontak', 'hp', 'email', 'alamat', 'web', 'catatan'].forEach(function (k) { p[k] = ''; }); p.adaKontak = false; p.menunggu = true; }
          else data.daftar = data.daftar.filter(function (x) { return x !== p; });
          simpan('pembeli', data);
          antriAksi('pembeliHapus', {id: p.id}, {label: 'Hapus kontak pembeli', ringkas: p.nama, kelompok: 'pembeli'});
          toast('Kontak dihapus.', 3000);
          div.remove();
          gambar();
        }
      });
    };

    el.addEventListener('click', function (ev) {
      if (ev.target.closest('#pembeli-tambah')) { formPembeli(null, cari); return; }
      var tWa = ev.target.closest('[data-wa]');
      if (tWa) { var pw = cariP(tWa.dataset.wa); if (pw) pilihWa(nomorWa(pw.hp), '', pw.nama + ' · ' + pw.hp); return; }
      var k = ev.target.closest('[data-pembeli]');
      if (k) bukaPembeli(k.dataset.pembeli);
    });
    el.addEventListener('keydown', function (ev) {
      if (ev.target.closest('button, a, input')) return;
      var k = ev.target.closest('[data-pembeli]');
      if (k && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); bukaPembeli(k.dataset.pembeli); }
    });
    el.addEventListener('input', function (ev) {
      if (ev.target.id !== 'pembeli-cari') return;
      cari = ev.target.value.trim();
      gambar();
    });
    el.addEventListener('change', function (ev) {
      if (ev.target.name !== 'pembeli-urut') return;
      urut = ev.target.value; simpan('pembeliUrut', urut);
      gambar();
    });
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Memuat ulang…', 1500); muat(); });
    segarkanLayar = muat;
    gambar(true);
    muat();
  }

  // ------------------------------------------------------------ pencarian: semua kata harus ada (huruf besar/kecil sama saja)
  // Angka dicocokkan tanpa spasi/tanda hubung, jadi "08131111" menemukan "0813-1111-2222".
  function kataCari(cari) { return String(cari || '').toLowerCase().split(/\s+/).filter(function (k) { return k; }); }
  function cocokCari(teks, kata) {
    var t = String(teks || '').toLowerCase(), angka = t.replace(/\D/g, '');
    return kata.every(function (k) { return t.indexOf(k) >= 0 || (/^\d+$/.test(k) && angka.indexOf(k) >= 0); });
  }
  // Teks aman untuk HTML dengan kata yang dicari diberi <mark>.
  function sorot(teks, kata) {
    teks = String(teks === undefined || teks === null ? '' : teks);
    var ks = (kata || []).filter(function (k) { return !/^\d+$/.test(k) || teks.indexOf(k) >= 0; })
      .map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    if (!ks.length) return esc(teks);
    var re = new RegExp('(' + ks.join('|') + ')', 'gi');
    return teks.split(re).map(function (x, i) { return i % 2 ? '<mark>' + esc(x) + '</mark>' : esc(x); }).join('');
  }

  // ------------------------------------------------------------ layar: data supplier
  // Buku kontak supplier (tab "Data Supplier"): nama, supplier apa, No HP, alamat, catatan. Untuk pemilik dan yang boleh mengatur.
  var BARANG_SUPLIER = ['Bahan jeruk purut', 'Kayu bakar', 'Jeriken / kemasan', 'Alat & perbaikan', 'Angkutan'];
  function layarSuplier() {
    if (!admin()) { location.hash = '#/'; return; }
    var data = ambil('suplier', null);
    var cari = '', saring = '';
    kerangka('Data supplier', 'Kontak supplier & barangnya', '<div id="isi-suplier">' + (data ? '' : '<div class="memuat">Memuat…</div>') + '</div>',
      {kembali: '#/', aktif: 'beranda', muat: true});
    var el = document.getElementById('isi-suplier');
    var pecah = function (x) { return String(x || '').split(/\s*,\s*/).filter(function (y) { return y; }); };
    var semuaBarang = function () {
      var out = [];
      ((data && data.daftar) || []).forEach(function (p) { pecah(p.barang).forEach(function (b) { if (out.indexOf(b) < 0) out.push(b); }); });
      return out.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
    };
    var teksCari = function (p) { return [p.nama, p.barang, p.hp, p.alamat, p.catatan].join(' \n '); };
    var kartu = function (p, kata) {
      return '<div class="kartu entri kartu-pembeli kartu-suplier bisa-ketuk" data-suplier="' + esc(p.id) + '" role="button" tabindex="0">' +
        '<h3><span>' + sorot(p.nama, kata) + '</span></h3>' +
        '<p class="barang-suplier">' + pecah(p.barang).map(function (b) { return '<span class="chip-status netral">' + sorot(b, kata) + '</span>'; }).join('') + '</p>' +
        (p.hp ? '<p class="kontak-ringkas">' + ikon('telepon') + '<span>' + sorot(p.hp, kata) + '</span>' +
          (nomorWa(p.hp) ? '<button type="button" class="tombol-wa-kecil" data-wa="' + esc(p.id) + '" aria-label="Chat WhatsApp ' + esc(p.nama) + '">' + ikon('pesan') + 'WhatsApp</button>' : '') + '</p>'
          : '<p class="redup kontak-kosong">No HP belum diisi</p>') +
        (p.alamat ? '<p class="redup alamat-suplier">' + ikon('peta') + '<span>' + sorot(p.alamat, kata) + '</span></p>' : '') +
        (p.catatan ? '<p class="redup catatan-suplier">' + sorot(p.catatan, kata) + '</p>' : '') +
        (p.menunggu ? '<div class="label-tunggu">' + ikon('awan') + 'Belum terkirim</div>' : '') + '</div>';
    };
    var gambar = function (penuh) {
      if (!data) return;
      var daftar = (data.daftar || []).slice().sort(function (a, b) { return a.nama.toLowerCase() < b.nama.toLowerCase() ? -1 : 1; });
      var kata = kataCari(cari);
      var tampil = daftar.filter(function (p) { return (!saring || pecah(p.barang).indexOf(saring) >= 0) && cocokCari(teksCari(p), kata); });
      var info = daftar.length ? (tampil.length === daftar.length ? daftar.length + ' supplier' : 'Menampilkan ' + tampil.length + ' dari ' + daftar.length + ' supplier') : '';
      var htmlDaftar = '<p class="redup info-cari">' + esc(info) + '</p>' + (tampil.map(function (p) { return kartu(p, kata); }).join('') ||
        '<div class="kosong">' + (daftar.length ? 'Tidak ada supplier yang cocok' + (cari ? ' dengan "' + esc(cari) + '"' : '') + '.' : 'Belum ada supplier. Ketuk "Tambah supplier".') + '</div>');
      if (!penuh && q(el, '#daftar-suplier')) { q(el, '#daftar-suplier').innerHTML = htmlDaftar; return; }
      var barang = semuaBarang();
      if (saring && barang.indexOf(saring) < 0) saring = '';
      el.innerHTML = '<button class="tombol utama penuh" type="button" id="suplier-tambah">' + ikon('tambah') + 'Tambah supplier</button>' +
        '<div class="cari-pembeli">' + ikon('cari') + '<input class="masukan" type="search" id="suplier-cari" placeholder="Cari kata apa saja: nama, barang, No HP, alamat, catatan" autocomplete="off"></div>' +
        (barang.length > 1 ? '<div class="chips pembeli-urut">' + [''].concat(barang).map(function (b) {
          return '<label class="chip"><input type="radio" name="suplier-saring" value="' + esc(b) + '"' + (saring === b ? ' checked' : '') + '><span>' + esc(b || 'Semua') + '</span></label>';
        }).join('') + '</div>' : '') +
        '<div class="kisi-entri" id="daftar-suplier">' + htmlDaftar + '</div>';
      var kotak = q(el, '#suplier-cari');
      if (kotak) kotak.value = cari;
    };
    var terima = function (r, pesan) {
      if (!r || !r.ok) { toast((r && r.galat) || 'Gagal.', 6000); return false; }
      if (tungguKelompok('suplier') && data) return true;   // perubahan di HP belum terkirim
      data = {daftar: r.daftar}; simpan('suplier', data);
      if (pesan) toast(pesan, 3000);
      // Sedang mengetik di kotak cari: hanya daftar yang diganti, papan ketik tidak tertutup.
      if (location.hash === '#/suplier') gambar(!(document.activeElement && document.activeElement.id === 'suplier-cari'));
      return true;
    };
    var muat = function () {
      panggil('suplier').then(function (r) {
        if (r && !r.ok && /tidak dikenal/i.test(r.galat || '')) r.galat = PESAN_API_LAMA.replace(', lalu ketuk Kirim ulang.', ', lalu buka lagi.');
        if (!r.ok && !data) { el.innerHTML = '<div class="galat-kartu">' + esc(r.galat || 'Gagal memuat.') + '</div>'; return; }
        terima(r);
      }, function (e) {
        if (!data) el.innerHTML = '<div class="galat-kartu">' + esc(e.jaringan ? 'Perlu sinyal untuk membuka data supplier.' : e.message) + '</div>';
        else toast(e.jaringan ? 'Tanpa sinyal: menampilkan data supplier terakhir.' : e.message);
      });
    };
    var gagal = function (e) { toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000); };
    var cariS = function (id) { return ((data && data.daftar) || []).filter(function (p) { return p.id === id; })[0]; };

    var bidangSuplier = function () {
      var opsi = BARANG_SUPLIER.slice();
      semuaBarang().forEach(function (b) { if (opsi.indexOf(b) < 0) opsi.push(b); });
      return [
        {j: 'teks', h: 'Nama', label: 'Nama supplier'},
        {j: 'centang', h: 'Supplier apa', opsi: opsi, lainnya: true, bantuan: 'Boleh pilih lebih dari satu. Barang lain tulis di Lainnya.'},
        {j: 'teks', h: 'No HP', label: 'No HP / WhatsApp', wajib: false, tipe: 'tel'},
        {j: 'paragraf', h: 'Alamat', wajib: false},
        {j: 'paragraf', h: 'Catatan', wajib: false, bantuan: 'Contoh: harga Rp350rb per rit, kirim tiap Kamis, bisa tempo 1 minggu.'}
      ];
    };
    var formSuplier = function (lama, namaAwal) {
      var BIDANG = bidangSuplier();
      var draf = lama ? mentahDariNilai(BIDANG, {'Nama': lama.nama, 'Supplier apa': pecah(lama.barang), 'No HP': lama.hp, 'Alamat': lama.alamat, 'Catatan': lama.catatan})
        : {'Nama': namaAwal || ''};
      var div = bukaLembar('<h2>' + (lama ? 'Ubah data supplier' : 'Tambah supplier') + '</h2>' +
        '<form novalidate>' + BIDANG.map(function (b, i) { return htmlBidang(b, i, draf, 's'); }).join('') + '</form>' +
        '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">Simpan</button></div>');
      var form = q(div, 'form');
      var inHp = q(form, '[name="s2"]');
      if (inHp) inHp.setAttribute('inputmode', 'tel');
      pasangAmbilKontak(form, {nama: 's0', hp: 's2', alamat: 's3'});
      pasangFormDinamis(form, function () {});
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        if (a.dataset.aksi === 'batal') { div.remove(); return; }
        if (a.dataset.aksi !== 'simpan') return;
        var h = bacaIsian(BIDANG, false, 's', form);
        var n = h.nilai, salah = h.salah.slice();
        if (n['No HP'] && String(n['No HP']).replace(/\D/g, '').length < 8) salah.push(['No HP', 'Tulis No HP lengkap, contoh 0812 3456 7890.']);
        tandaiSalah(salah, form);
        if (salah.length) return;
        var nilai = {};
        BIDANG.forEach(function (b) { nilai[b.h] = n[b.h] === undefined ? '' : n[b.h]; });
        var namaK = String(nilai['Nama']).trim().toLowerCase();
        var kembar = ((data && data.daftar) || []).filter(function (p) { return p !== lama && String(p.nama).trim().toLowerCase() === namaK; })[0];
        if (kembar) { tandaiSalah([['Nama', '"' + kembar.nama + '" sudah ada di data supplier. Buka lalu ubah datanya.']], form); return; }
        // Langsung tersimpan di HP dan dikirim di belakang lewat antrian.
        var kirim = {id: lama ? lama.id : '', nilai: nilai};
        if (!lama) kirim.idBaru = idBaru();
        var barang = Array.isArray(nilai['Supplier apa']) ? nilai['Supplier apa'].join(', ') : String(nilai['Supplier apa'] || '');
        var p = lama || {id: kirim.idBaru};
        p.nama = nilai['Nama']; p.barang = barang; p.hp = nilai['No HP']; p.alamat = nilai['Alamat']; p.catatan = nilai['Catatan'];
        p.oleh = akses().nama || ''; p.diubah = ''; p.menunggu = true;
        if (!lama) { if (!data) data = {daftar: []}; data.daftar.unshift(p); }
        simpan('suplier', data);
        antriAksi('suplierSimpan', kirim, {label: lama ? 'Ubah data supplier' : 'Data supplier', ringkas: p.nama, kelompok: 'suplier'});
        toast('Data supplier tersimpan.' + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 3000);
        div.remove();
        gambar(true);
        bukaSuplier(p.id);
      });
    };

    var bukaSuplier = function (id) {
      var p = cariS(id);
      if (!p) return;
      var wa = nomorWa(p.hp), tombol = [];
      if (p.hp) tombol.push('<a class="tombol kedua" href="tel:' + esc(String(p.hp).replace(/[^0-9+]/g, '')) + '">' + ikon('telepon') + 'Telepon</a>');
      if (p.alamat) tombol.push('<a class="tombol kedua" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=' + esc(encodeURIComponent(p.alamat)) + '">' + ikon('peta') + 'Peta</a>');
      var info = [['Supplier apa', p.barang], ['No HP', p.hp], ['Alamat', p.alamat], ['Catatan', p.catatan]].filter(function (x) { return x[1]; });
      var div = bukaLembar('<div class="rinci-kepala"><div><h2>' + esc(p.nama) + '</h2><p class="sub">' + esc(p.barang) + '</p></div>' +
        '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
        (tombol.length ? '<div class="aksi-kontak">' + tombol.join('') + '</div>' : '') +
        '<ul class="ringkas">' + info.map(function (x) {
          if (x[0] === 'No HP' && wa) {
            return '<li class="baris-hp"><span>No HP / WA</span><b>' + esc(x[1]) + '</b>' +
              '<button type="button" class="tombol utama tombol-wa" data-aksi="wa-pilih">' + ikon('pesan') + 'Chat WhatsApp</button></li>';
          }
          return '<li><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></li>';
        }).join('') + '</ul>' +
        (p.diubah ? '<p class="catatan">Terakhir diubah ' + esc(p.diubah) + (p.oleh ? ' oleh ' + esc(p.oleh) : '') + '.</p>' : '') +
        '<div class="baris-tombol" style="margin-top:14px"><button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus</button>' +
        '<button class="tombol utama" data-aksi="ubah">' + ikon('pensil') + 'Ubah data</button></div>');
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        var aksi = a.dataset.aksi;
        if (aksi === 'wa') return;
        if (aksi === 'wa-pilih') { pilihWa(wa, '', p.nama + ' · ' + p.hp); return; }
        if (aksi === 'tutup') { div.remove(); return; }
        if (aksi === 'ubah') { div.remove(); formSuplier(p); return; }
        if (aksi === 'hapus') {
          tanyaHapus('Supplier', p.nama, function () {
            data.daftar = data.daftar.filter(function (x) { return x !== p; });
            simpan('suplier', data);
            antriAksi('suplierHapus', {id: p.id}, {label: 'Hapus supplier', ringkas: p.nama, kelompok: 'suplier'});
            toast('Supplier dihapus. Isinya tetap ada di tab Log Aplikasi.', 3000);
            div.remove();
            gambar(true);
          });
        }
      });
    };

    el.addEventListener('click', function (ev) {
      if (ev.target.closest('#suplier-tambah')) { formSuplier(null, cari); return; }
      var tWa = ev.target.closest('[data-wa]');
      if (tWa) { var pw = cariS(tWa.dataset.wa); if (pw) pilihWa(nomorWa(pw.hp), '', pw.nama + ' · ' + pw.hp); return; }
      var k = ev.target.closest('[data-suplier]');
      if (k) bukaSuplier(k.dataset.suplier);
    });
    el.addEventListener('keydown', function (ev) {
      if (ev.target.closest('button, a, input')) return;
      var k = ev.target.closest('[data-suplier]');
      if (k && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); bukaSuplier(k.dataset.suplier); }
    });
    el.addEventListener('input', function (ev) {
      if (ev.target.id !== 'suplier-cari') return;
      cari = ev.target.value.trim();
      gambar();
    });
    el.addEventListener('change', function (ev) {
      if (ev.target.name !== 'suplier-saring') return;
      saring = ev.target.value;
      gambar();
    });
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Memuat ulang…', 1500); muat(); });
    segarkanLayar = muat;
    gambar(true);
    muat();
  }

  function jumlahBonTerbuka() {
    var d = ambil('bon', null);
    if (!d || !d.bon) return 0;
    return d.bon.filter(function (b) { return b.sisa > 0; }).length + (d.jual || []).length;
  }
  function sisaKasbon(nama) {
    var d = ambil('bon', null);
    if (!d || !d.bon || !nama) return 0;
    return d.bon.filter(function (b) { return b.arah === 'Orang ngebon' && b.nama === nama && b.sisa > 0; }).reduce(function (t, b) { return t + b.sisa; }, 0);
  }
  function chipStatusBon(st) {
    var k = st === 'Lunas' ? 'aman' : (st === 'Dicicil' ? 'baca' : 'perlu');
    return '<span class="chip-status ' + k + '">' + esc(st) + '</span>';
  }

  function layarBon() {
    if (!admin()) { location.hash = '#/'; return; }
    var data = ambil('bon', null);
    var arah = ambil('bonArah', 'Orang ngebon'), saring = ambil('bonSaring', 'belum');
    if (!LABEL_ARAH[arah]) arah = 'Orang ngebon';
    kerangka('Catatan bon', 'Kasbon, utang, dan yang belum dibayar', '<div id="isi-bon">' + (data ? '' : '<div class="memuat">Memuat…</div>') + '</div>',
      {kembali: '#/', aktif: 'beranda', muat: true});
    var el = document.getElementById('isi-bon');

    var gambar = function () {
      if (!data) return;
      var bon = data.bon || [], jual = data.jual || [];
      var ringkas = function (a) {
        var terbuka = bon.filter(function (b) { return b.arah === a && b.sisa > 0; });
        var total = terbuka.reduce(function (t, b) { return t + b.sisa; }, 0);
        var orang = {};
        terbuka.forEach(function (b) { orang[b.nama] = 1; });
        var tJual = a === 'Orang ngebon' ? jual.reduce(function (t, j) { return t + j.jumlah; }, 0) : 0;
        var bagian = [];
        if (terbuka.length) bagian.push(terbuka.length + ' bon · ' + Object.keys(orang).length + ' orang');
        if (jual.length && a === 'Orang ngebon') bagian.push(jual.length + ' penjualan belum dibayar');
        var ket = bagian.length ? bagian.join(' · ') : 'Tidak ada yang belum lunas';
        return '<button type="button" class="angka bon-arah' + (arah === a ? ' aktif' : '') + '" data-arah="' + esc(a) + '"><span>' + esc(LABEL_ARAH[a]) + '</span>' +
          '<b class="' + (total + tJual > 0 ? (a === 'Kita ngebon' ? 'minus' : '') : '') + '">' + esc(rp(total + tJual)) + '</b><small>' + esc(ket) + '</small></button>';
      };
      var dipilih = bon.filter(function (b) { return b.arah === arah && (saring === 'semua' || (saring === 'lunas' ? b.sisa <= 0 : b.sisa > 0)); });
      var nBelum = bon.filter(function (b) { return b.arah === arah && b.sisa > 0; }).length, nLunas = bon.filter(function (b) { return b.arah === arah && b.sisa <= 0; }).length;
      // Kelompok per nama: yang belum lunas diurut dari sisa terbesar, yang lunas dari yang terbaru.
      var grup = {}, urut = [];
      dipilih.forEach(function (b) { if (!grup[b.nama]) { grup[b.nama] = []; urut.push(b.nama); } grup[b.nama].push(b); });
      var sisaNama = function (n) { return grup[n].reduce(function (t, b) { return t + b.sisa; }, 0); };
      var terakhir = function (n) { return grup[n].reduce(function (t, b) { return b.tgl > t ? b.tgl : t; }, ''); };
      urut.sort(function (p, q) { return saring === 'lunas' ? (terakhir(q) < terakhir(p) ? -1 : 1) : (sisaNama(q) - sisaNama(p) || (p < q ? -1 : 1)); });
      var hari = hariIni();
      var kartuNama = urut.map(function (n) {
        var daftar = grup[n].sort(function (p, q) { return p.tgl < q.tgl ? -1 : p.tgl > q.tgl ? 1 : 0; });
        var sisa = sisaNama(n), total = daftar.reduce(function (t, b) { return t + b.jumlah; }, 0);
        return '<div class="kartu entri bon-orang"><h3 class="bon-nama" data-orang="' + esc(n) + '" role="button" tabindex="0"><span>' + esc(n) + ' ›</span><small>' + (sisa > 0 ? 'sisa <b>' + esc(rp(sisa)) + '</b>' : 'lunas ' + esc(rp(total))) + '</small></h3>' +
          daftar.map(function (b) {
            var lewat = b.sisa > 0 && b.tempo && b.tempo < hari;
            var rinci = [hariPendek(b.tgl), rp(b.jumlah)];
            if (b.status === 'Dicicil') rinci.push('dibayar ' + rp(b.dibayar) + ', sisa ' + rp(b.sisa));
            if (b.status === 'Lunas' && b.tglLunas) rinci.push('lunas ' + tglIndo(b.tglLunas).slice(0, 5));
            if (b.sisa > 0 && b.tempo) rinci.push((lewat ? 'lewat jatuh tempo ' : 'jatuh tempo ') + tglIndo(b.tempo).slice(0, 5));
            if (b.menunggu) rinci.push('belum terkirim');
            return '<div class="baris-entri baris-bon" data-bon="' + esc(b.id) + '" role="button" tabindex="0"><div class="teks"><b>' + esc(b.untuk || 'Bon') + '</b>' +
              '<span class="' + (lewat ? 'merah' : 'redup') + '">' + esc(rinci.join(' · ')) + '</span></div>' + chipStatusBon(b.status) + '<span class="panah">›</span></div>';
          }).join('') +
          (sisa > 0 ? '<div class="aksi-entri"><button class="tombol kedua" data-bayar-orang="cicil" data-nama="' + esc(n) + '">Cicil</button>' +
            '<button class="tombol utama" data-bayar-orang="lunas" data-nama="' + esc(n) + '">Bayar lunas</button></div>' : '') + '</div>';
      }).join('');
      var kosong = '<div class="kosong">' + (saring === 'lunas' ? 'Belum ada bon yang lunas.' : (saring === 'belum' ? 'Tidak ada bon yang belum lunas.' : 'Belum ada bon.')) + '</div>';
      var htmlJual = arah === 'Orang ngebon' && saring !== 'lunas' && jual.length ? '<div class="judul-bagian">Penjualan belum dibayar</div><div class="kartu entri">' +
        jual.map(function (j) {
          return '<div class="baris-entri baris-bon"><div class="teks"><b>' + esc(j.nama) + ' · ' + esc(rp(j.jumlah)) + '</b><span class="redup">' +
            esc([hariPendek(j.tgl), j.untuk, j.status].filter(function (x) { return x; }).join(' · ')) + '</span></div>' +
            '<button class="tombol kedua tombol-lunas" type="button" data-jual-lunas="' + esc(j.id) + '">Tandai lunas</button></div>';
        }).join('') + '</div>' : '';
      el.innerHTML = pesanTunggu('bon') + '<div class="angka-grid bon-ringkas">' + ringkas('Orang ngebon') + ringkas('Kita ngebon') + '</div>' +
        '<button class="tombol utama penuh" type="button" id="bon-tambah">' + ikon('tambah') + 'Catat bon baru</button>' +
        '<div class="chips bon-saring">' + [['belum', 'Belum lunas (' + nBelum + ')'], ['lunas', 'Sudah lunas (' + nLunas + ')'], ['semua', 'Semua']].map(function (x) {
          return '<label class="chip"><input type="radio" name="bon-saring" value="' + x[0] + '"' + (saring === x[0] ? ' checked' : '') + '><span>' + esc(x[1]) + '</span></label>';
        }).join('') + '</div>' +
        '<div class="kisi-entri">' + (kartuNama || (htmlJual ? '' : kosong)) + '</div>' + htmlJual;
    };
    var terima = function (r, pesan) {
      if (!r || !r.ok) { toast((r && r.galat) || 'Gagal.', 6000); return false; }
      // Perubahan bon di HP yang belum terkirim tetap dipakai sampai terkirim.
      if (tungguKelompok('bon') && data) { if (location.hash === '#/bon') gambar(); return true; }
      data = {bon: r.bon, jual: r.jual, cara: r.cara, kategoriKeluar: r.kategoriKeluar}; simpan('bon', data);
      ringkasanBasi();
      buangAwalan('terbaru.');
      if (r.peringatan) toast((pesan ? pesan + ' ' : '') + r.peringatan, 9000);
      else if (pesan) toast(pesan, 3000);
      if (location.hash === '#/bon') gambar();
      return true;
    };
    var muat = function () {
      panggil('bon').then(function (r) { terima(r); }, function (e) {
        if (!data) el.innerHTML = '<div class="galat-kartu">' + esc(e.jaringan ? 'Perlu sinyal untuk membuka catatan bon.' : e.message) + '</div>';
        else toast(e.jaringan ? 'Tanpa sinyal: menampilkan catatan bon terakhir.' : e.message);
      });
    };
    var gagal = function (e) { toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000); };
    // Perubahan bon langsung tampil di HP (perkiraan, dihitung sama dengan API) dan dikirim di belakang lewat antrian.
    var hitungBon = function (b) {
      b.bayar.sort(function (p, q) { return p.tgl < q.tgl ? -1 : p.tgl > q.tgl ? 1 : 0; });
      b.dibayar = b.bayar.reduce(function (t, p) { return t + p.jumlah; }, 0);
      b.sisa = Math.max(0, b.jumlah - b.dibayar);
      b.status = b.sisa <= 0 ? 'Lunas' : (b.dibayar > 0 ? 'Dicicil' : 'Belum lunas');
      b.tglLunas = b.status === 'Lunas' && b.bayar.length ? b.bayar[b.bayar.length - 1].tgl : '';
      b.menunggu = true;
      return b;
    };
    var kirimBon = function (aksi, kirim, ubahLokal, pesan, label, ringkas, tab) {
      if (data) { try { ubahLokal(data); } catch (e) { /* perkiraan saja */ } simpan('bon', data); }
      antriAksi(aksi, kirim, {label: label, ringkas: ringkas, kelompok: 'bon', tab: tab});
      ringkasanBasi(); buangAwalan('terbaru.');
      toast(pesan + (navigator.onLine ? '' : ' Dikirim saat ada sinyal.'), 4000);
      if (location.hash === '#/bon') gambar();
    };
    var cariBon = function (id) { return ((data && data.bon) || []).filter(function (x) { return x.id === id; })[0]; };

    // ---- isian bon baru / ubah bon
    var formBon = function (lama, isiAwal) {
      var arahAwal = lama ? lama.arah : (isiAwal && isiAwal.arah) || arah;
      // Orang ngebon ke kita: pilih nama karyawan aktif (ikut Kelola › Karyawan). Kita ngebon: ketik nama toko/orang.
      var namaSaran = [];
      pilihanDaftar('Pembeli').concat((data && data.bon || []).filter(function (b) { return b.arah === 'Kita ngebon'; }).map(function (b) { return b.nama; }))
        .forEach(function (n) { if (n && namaSaran.indexOf(n) < 0) namaSaran.push(n); });
      var bNamaKaryawan = {j: 'pilih', h: 'Nama karyawan', sumber: 'karyawan', lainnya: true,
        bantuan: 'Daftar ini ikut Kelola › Karyawan. Untuk orang lain, pilih Lainnya…'};
      var bNamaLain = {j: 'teks', h: 'Nama', label: 'Nama toko atau orang', saran: namaSaran};
      var bidang = [
        {j: 'teks', h: 'Untuk', label: 'Untuk apa', wajib: false, bantuan: 'Contoh: kasbon, pinjam beli obat, semen 10 sak.'},
        {j: 'rupiah', h: 'Jumlah (Rp)'},
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'tanggal', h: 'Jatuh tempo', wajib: false, tanpaBatas: true, bantuan: 'Kapan harus dibayar. Boleh kosong.'},
        {j: 'paragraf', h: 'Keterangan', wajib: false}
      ];
      var katKeluar = (data && data.kategoriKeluar) || [];
      var katAwal = (lama && lama.kategoriKas) || (katKeluar.indexOf('Proyek bangunan') >= 0 ? 'Proyek bangunan' : (katKeluar.indexOf('Bayar hutang') >= 0 ? 'Bayar hutang' : katKeluar[0]));
      var kasAwal = lama ? (lama.masukKas ? 'Ya' : 'Tidak') : 'Ya';
      var draf = lama ? {'Nama karyawan': lama.nama, 'Nama': lama.nama, 'Untuk': lama.untuk, 'Jumlah (Rp)': String(lama.jumlah), 'Tanggal': lama.tgl, 'Jatuh tempo': lama.tempo, 'Keterangan': lama.ket}
        : (isiAwal ? {'Nama karyawan': isiAwal.nama, 'Nama': isiAwal.nama} : {});
      var div = bukaLembar('<h2>' + (lama ? 'Ubah bon' : 'Catat bon baru') + '</h2>' +
        '<div class="bidang"><span class="label">Siapa yang ngebon?</span><div class="chips bon-pilih-arah">' + ['Orang ngebon', 'Kita ngebon'].map(function (a) {
          return '<label class="chip"><input type="radio" name="n_arah" value="' + esc(a) + '"' + (arahAwal === a ? ' checked' : '') + '><span>' + esc(LABEL_ARAH[a]) + '</span></label>';
        }).join('') + '</div><div class="bantuan bon-ket-arah">' + esc(KET_ARAH[arahAwal]) + '</div></div>' +
        '<form novalidate>' + htmlBidang(bNamaKaryawan, 0, draf, 'k') + htmlBidang(bNamaLain, 0, draf, 't') +
        '<div class="bidang bon-bentuk"><span class="label">Bentuk bon</span><div class="chips">' + [['Uang', 'Pinjam uang'], ['Barang', 'Ambil barang dulu']].map(function (x) {
          return '<label class="chip"><input type="radio" name="n_bentuk" value="' + x[0] + '"' + (((lama && lama.bentuk) || 'Uang') === x[0] ? ' checked' : '') + '><span>' + x[1] + '</span></label>';
        }).join('') + '</div></div>' +
        bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'n'); }).join('') +
        '<div class="bidang bon-katkas"><span class="label">Saat dibayar, dicatat di Kas sebagai</span><select class="masukan" name="n_katkas">' +
          katKeluar.map(function (k) { return '<option' + (k === katAwal ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('') + '</select></div>' +
        '<div class="bidang bon-kas"><span class="label">Catat juga di Kas?</span><div class="chips">' + [['Ya', 'Ya, catat di Kas'], ['Tidak', 'Tidak, sudah pernah dicatat']].map(function (x) {
          return '<label class="chip"><input type="radio" name="n_kas" value="' + x[0] + '"' + (kasAwal === x[0] ? ' checked' : '') + '><span>' + x[1] + '</span></label>';
        }).join('') + '</div></div>' +
        '<div class="pratinjau bon-info-kas"></div></form>' +
        '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">' + (lama ? 'Simpan perubahan' : 'Simpan bon') + '</button></div>');
      var form = q(div, 'form');
      var arahForm = function () { return nilaiRadio(div, 'n_arah') || arahAwal; };
      var bentukForm = function () { return arahForm() === 'Kita ngebon' ? (nilaiRadio(div, 'n_bentuk') || 'Uang') : 'Uang'; };
      var tampilNama = function () {
        var k = arahForm() === 'Orang ngebon', barang = bentukForm() === 'Barang';
        q(div, '#k0').hidden = !k;
        q(div, '#t0').hidden = k;
        q(div, '.bon-bentuk').hidden = k;
        q(div, '.bon-katkas').hidden = !barang;
        q(div, '.bon-kas').hidden = barang;
        var kas = nilaiRadio(div, 'n_kas') !== 'Tidak', kat = (q(div, '[name="n_katkas"]') || {}).value || '';
        q(div, '.bon-info-kas').textContent = barang ? 'Belum ada uang keluar. Saat dibayar, tercatat di Kas sebagai ' + kat + '.'
          : k ? (kas ? 'Tercatat di Kas sebagai uang keluar (Bon pekerja). Pembayarannya nanti masuk Kas sebagai Pelunasan bon pekerja.'
            : 'Tidak dicatat di Kas sekarang (bon lama yang sudah pernah dicatat). Pembayarannya nanti tetap masuk Kas.')
          : (kas ? 'Tercatat di Kas sebagai uang masuk (Pinjaman masuk). Pembayarannya nanti keluar dari Kas sebagai Bayar hutang.'
            : 'Tidak dicatat di Kas sekarang. Pembayarannya nanti tetap tercatat di Kas.');
      };
      tampilNama();
      pasangFormDinamis(form, function () {
        bidang.forEach(function (b, i) {
          if (b.j !== 'rupiah') return;
          var h = bacaIsian(bidang, true, 'n', form), pet = document.getElementById('n' + i + '_pet');
          if (pet) pet.textContent = h.nilai[b.h] > 0 ? rp(h.nilai[b.h]) : '';
        });
      });
      div.addEventListener('change', function (ev) {
        if (ev.target.name === 'n_arah') q(div, '.bon-ket-arah').textContent = KET_ARAH[ev.target.value];
        if (['n_arah', 'n_bentuk', 'n_kas', 'n_katkas'].indexOf(ev.target.name) >= 0) tampilNama();
      });
      var idBaruBon = idBaru();
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        if (a.dataset.aksi === 'batal') { div.remove(); return; }
        var karyawan = arahForm() === 'Orang ngebon';
        var hNama = karyawan ? bacaIsian([bNamaKaryawan], false, 'k', form) : bacaIsian([bNamaLain], false, 't', form);
        var h = bacaIsian(bidang, false, 'n', form);
        var salah = hNama.salah.concat(h.salah);
        tandaiSalah(salah, form);
        if (salah.length) return;
        var n = h.nilai;
        var data2 = {arah: arahForm(), nama: karyawan ? hNama.nilai['Nama karyawan'] : hNama.nilai['Nama'], untuk: n['Untuk'] || '', jumlah: n['Jumlah (Rp)'], tanggal: n['Tanggal'],
          tempo: n['Jatuh tempo'] || '', keterangan: n['Keterangan'] || '', bentuk: bentukForm(),
          kategoriKas: bentukForm() === 'Barang' ? q(div, '[name="n_katkas"]').value : '', masukKas: nilaiRadio(div, 'n_kas') !== 'Tidak'};
        if (lama) data2.id = lama.id; else data2.idBaru = idBaruBon;
        div.remove();
        if (data2.arah !== arah) { arah = data2.arah; simpan('bonArah', arah); }
        var t = document.querySelector('.tirai'); if (t && lama) t.remove();
        var isiBon = {tgl: data2.tanggal, arah: data2.arah, nama: data2.nama, untuk: data2.untuk, jumlah: data2.jumlah, tempo: data2.tempo, ket: data2.keterangan,
          bentuk: data2.bentuk, kategoriKas: data2.kategoriKas};
        kirimBon('bonSimpan', data2, function (d) {
          if (lama) {
            var b = cariBon(lama.id);
            if (b) { Object.keys(isiBon).forEach(function (k) { b[k] = isiBon[k]; }); if (data2.masukKas) b.masukKas = true; hitungBon(b); }
          } else {
            isiBon.id = idBaruBon; isiBon.oleh = akses().nama || ''; isiBon.bayar = [];
            isiBon.masukKas = !!data2.masukKas && !(data2.arah === 'Kita ngebon' && data2.bentuk === 'Barang');
            d.bon.unshift(hitungBon(isiBon));
          }
        }, lama ? 'Bon sudah diubah.' : 'Bon tersimpan.', lama ? 'Ubah bon' : 'Bon baru', data2.nama + ' · ' + rp(data2.jumlah));
      });
    };

    // ---- catat pembayaran: cicil (isi jumlah) atau lunas (sisa semua)
    // sasaran: satu bon (b) atau semua bon yang belum lunas milik satu orang (nama + arah). Bayaran untuk orang dipakai
    // ke bon yang paling lama dulu (sama dengan API). tutup: lembar lain yang ikut ditutup sesudah tersimpan.
    var bonTerbuka = function (nama, arahO) {
      // Bon terbaru ada di atas tab Bon, jadi untuk tanggal yang sama urutan belakang = lebih lama (sama dengan API).
      return ((data && data.bon) || []).map(function (x, i) { return {x: x, i: i}; })
        .filter(function (y) { return y.x.nama === nama && y.x.arah === arahO && y.x.sisa > 0; })
        .sort(function (p, q) { return p.x.tgl < q.x.tgl ? -1 : p.x.tgl > q.x.tgl ? 1 : q.i - p.i; })
        .map(function (y) { return y.x; });
    };
    var formBayar = function (sasaran, mode, tutup) {
      var satu = !!sasaran.bon;
      var contoh = satu ? sasaran.bon : bonTerbuka(sasaran.nama, sasaran.arah)[0];
      if (!contoh) { toast('Tidak ada bon yang belum lunas.'); return; }
      var nama = contoh.nama, arahO = contoh.arah;
      var daftar = satu ? [sasaran.bon] : bonTerbuka(nama, arahO);
      var sisa = daftar.reduce(function (t, x) { return t + x.sisa; }, 0);
      var bidang = [
        {j: 'rupiah', h: 'Jumlah (Rp)', label: 'Jumlah dicicil (Rp)', wajib: function () { return modeSekarang() !== 'lunas'; }},
        {j: 'tanggal', h: 'Tanggal'},
        {j: 'pilih', h: 'Cara', opsi: ((data && data.cara) || ['Tunai', 'Transfer', 'Potong upah', 'Barang']).filter(function (c) { return arahO === 'Orang ngebon' || c !== 'Potong upah'; })},
        {j: 'teks', h: 'Keterangan', wajib: false}
      ];
      var katBayar = function (x) { return arahO === 'Orang ngebon' ? 'Pelunasan bon pekerja (uang masuk)' : (x.bentuk === 'Barang' && x.kategoriKas ? x.kategoriKas : 'Bayar hutang') + ' (uang keluar)'; };
      var div = bukaLembar('<h2>Bayar bon ' + esc(nama) + '</h2><p class="sub">' + (satu ? esc(contoh.untuk || 'Bon') + ' · ' : (daftar.length > 1 ? daftar.length + ' bon · ' : '')) +
        'sisa <b>' + esc(rp(sisa)) + '</b></p>' +
        '<div class="chips bayar-mode">' + [['cicil', 'Cicil'], ['lunas', 'Bayar lunas ' + rp(sisa)]].map(function (x) {
          return '<label class="chip"><input type="radio" name="bayar-mode" value="' + x[0] + '"' + (mode === x[0] ? ' checked' : '') + '><span>' + esc(x[1]) + '</span></label>';
        }).join('') + '</div>' +
        '<form novalidate>' + bidang.map(function (x, i) { return htmlBidang(x, i, {'Cara': 'Tunai'}, 'y'); }).join('') + '</form>' +
        '<div class="pratinjau" id="bayar-pratinjau"></div>' +
        '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">Simpan</button></div>');
      var form = q(div, 'form');
      var modeSekarang = function () { return nilaiRadio(div, 'bayar-mode') || 'cicil'; };
      var jumlahBayar = function (h) { return modeSekarang() === 'lunas' ? sisa : (h.nilai['Jumlah (Rp)'] || 0); };
      var segar = function () {
        var lunasMode = modeSekarang() === 'lunas';
        q(div, '#y0').hidden = lunasMode;
        q(div, '[data-aksi="simpan"]').textContent = lunasMode ? 'Simpan: lunas ' + rp(sisa) : 'Simpan cicilan';
        var h = bacaIsian(bidang, true, 'y', form), j = jumlahBayar(h);
        var pet = document.getElementById('y0_pet'); if (pet) pet.textContent = !lunasMode && j > 0 ? rp(j) : '';
        var cara = h.nilai['Cara'] || '';
        if (!(j > 0)) { q(div, '#bayar-pratinjau').textContent = ''; return; }
        if (j > sisa) { q(div, '#bayar-pratinjau').textContent = 'Lebih dari sisa bon (' + rp(sisa) + ').'; return; }
        // Pembagian ke bon terlama dulu.
        var tinggal = j, rinci = [];
        daftar.forEach(function (x) {
          if (tinggal <= 0) return;
          var bayar = Math.min(x.sisa, tinggal); tinggal -= bayar;
          rinci.push((daftar.length > 1 ? hariPendek(x.tgl) + ' ' + (x.untuk || 'bon') + ': ' : '') + rp(bayar) + (bayar >= x.sisa ? ' (lunas)' : ' (sisa ' + rp(x.sisa - bayar) + ')'));
        });
        q(div, '#bayar-pratinjau').innerHTML = '<div>' + esc(j === sisa ? 'Semua bon ' + nama + ' jadi LUNAS.' : 'Dicicil ' + rp(j) + '. Sisa sesudah ini ' + rp(sisa - j) + '.') + '</div>' +
          (daftar.length > 1 ? rinci.map(function (x) { return '<div>· ' + esc(x) + '</div>'; }).join('') : '') +
          '<div>' + esc(cara === 'Barang' ? 'Dibayar dengan barang: tidak dicatat di Kas.' : 'Tercatat di Kas sebagai ' + katBayar(daftar[0]) + '.') + '</div>';
      };
      pasangFormDinamis(form, segar);
      div.addEventListener('change', function (ev) {
        if (ev.target.name !== 'bayar-mode') return;
        segar();
        if (modeSekarang() === 'cicil') { var i = q(div, '[name="y0"]'); if (i) i.focus(); }
      });
      segar();
      if (mode === 'cicil') setTimeout(function () { var i = q(div, '[name="y0"]'); if (i) i.focus(); }, 50);
      var idBayar = idBaru();
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        if (a.dataset.aksi === 'batal') { div.remove(); return; }
        var lunasMode = modeSekarang() === 'lunas';
        var h = bacaIsian(bidang, false, 'y', form);
        var j = jumlahBayar(h);
        if (!lunasMode && !h.salah.length && j > sisa) h.salah.push(['Jumlah (Rp)', 'Lebih dari sisa bon (' + rp(sisa) + ').']);
        tandaiSalah(h.salah, form);
        if (h.salah.length) return;
        var kirim = {idBaru: idBayar, jumlah: j, tanggal: h.nilai['Tanggal'], cara: h.nilai['Cara'], keterangan: h.nilai['Keterangan'] || ''};
        var aksi = satu ? 'bonBayar' : 'bonBayarOrang';
        if (satu) kirim.idBon = sasaran.bon.id; else { kirim.nama = nama; kirim.arah = arahO; }
        div.remove();
        (tutup || []).forEach(function (x) { if (x) x.remove(); });
        var bayarBaru = function (id, x) { return {id: id, tgl: kirim.tanggal, jumlah: x, cara: kirim.cara || 'Tunai', ket: kirim.keterangan, oleh: akses().nama || ''}; };
        kirimBon(aksi, kirim, function () {
          if (satu) { var b = cariBon(sasaran.bon.id); if (b) { b.bayar.push(bayarBaru(idBayar, j)); hitungBon(b); } return; }
          // Sama dengan API: dibagi ke bon yang paling lama dulu.
          var tinggal = j;
          bonTerbuka(nama, arahO).forEach(function (b, i) {
            if (tinggal <= 0) return;
            var x = Math.min(b.sisa, tinggal);
            b.bayar.push(bayarBaru(idBayar + '-' + (i + 1), x)); tinggal -= x; hitungBon(b);
          });
        }, j >= sisa ? 'Bon ' + nama + ' sudah lunas.' : 'Cicilan ' + rp(j) + ' tersimpan. Sisa ' + rp(sisa - j) + '.', j >= sisa ? 'Bon lunas' : 'Cicil bon', nama + ' · ' + rp(j));
      });
    };

    // ---- catatan bon satu orang: semua bonnya, riwayat cicilan, tombol cicil / lunas
    var bukaOrang = function (nama, arahO) {
      var semuaBon = ((data && data.bon) || []).filter(function (x) { return x.nama === nama && x.arah === arahO; })
        .sort(function (p, q) { return p.tgl < q.tgl ? 1 : p.tgl > q.tgl ? -1 : 0; });
      var sisa = semuaBon.reduce(function (t, x) { return t + x.sisa; }, 0), total = semuaBon.reduce(function (t, x) { return t + x.jumlah; }, 0);
      var bayar = [];
      semuaBon.forEach(function (x) { x.bayar.forEach(function (p) { bayar.push({p: p, b: x}); }); });
      bayar.sort(function (a, c) { return a.p.tgl < c.p.tgl ? 1 : a.p.tgl > c.p.tgl ? -1 : 0; });
      var div = bukaLembar('<div class="rinci-kepala"><div><h2>' + esc(nama) + '</h2><p class="sub">' + esc(LABEL_ARAH[arahO] || arahO) + '</p></div>' +
        '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
        '<div class="angka-grid bon-orang-angka"><div class="angka"><span>Sisa bon</span><b class="' + (sisa > 0 ? 'minus' : '') + '">' + esc(rp(sisa)) + '</b></div>' +
        '<div class="angka"><span>Sudah dibayar</span><b>' + esc(rp(total - sisa)) + '</b></div></div>' +
        (sisa > 0 ? '<div class="baris-tombol bayar-orang"><button class="tombol kedua" data-aksi="cicil">Cicil</button><button class="tombol utama" data-aksi="lunas">' + ikon('centang') + 'Bayar lunas</button></div>' : '<p class="catatan">Semua bon sudah lunas.</p>') +
        '<div class="daftar-judul">Bon (' + semuaBon.length + ')</div>' + semuaBon.map(function (x) {
          return '<div class="baris-entri baris-bon" data-bon="' + esc(x.id) + '" role="button" tabindex="0"><div class="teks"><b>' + esc(x.untuk || 'Bon') + ' · ' + esc(rp(x.jumlah)) + '</b>' +
            '<span class="redup">' + esc([hariPendek(x.tgl), x.sisa > 0 && x.dibayar ? 'sisa ' + rp(x.sisa) : '', x.tempo && x.sisa > 0 ? 'jatuh tempo ' + tglIndo(x.tempo).slice(0, 5) : ''].filter(function (y) { return y; }).join(' · ')) + '</span></div>' +
            chipStatusBon(x.status) + '<span class="panah">›</span></div>';
        }).join('') +
        '<div class="daftar-judul" style="margin-top:14px">Riwayat bayar (' + bayar.length + ')</div>' + (bayar.length ? bayar.map(function (y) {
          return '<div class="baris-entri"><div class="teks"><b>' + esc(rp(y.p.jumlah)) + '</b><span class="redup">' +
            esc([hariPendek(y.p.tgl), y.p.cara, semuaBon.length > 1 ? 'untuk ' + (y.b.untuk || 'bon') : '', y.p.ket].filter(function (z) { return z; }).join(' · ')) + '</span></div></div>';
        }).join('') : '<p class="catatan">Belum ada pembayaran.</p>') +
        '<div class="baris-tombol" style="margin-top:14px"><button class="tombol kedua" data-aksi="tambah">' + ikon('tambah') + 'Bon baru untuk ' + esc(nama) + '</button></div>');
      div.addEventListener('click', function (ev) {
        var a = ev.target.closest('[data-aksi]'), t = ev.target.closest('[data-bon]');
        if (t) { bukaDetail(t.dataset.bon, div); return; }
        if (!a) return;
        if (a.dataset.aksi === 'tutup') div.remove();
        else if (a.dataset.aksi === 'cicil' || a.dataset.aksi === 'lunas') formBayar({nama: nama, arah: arahO}, a.dataset.aksi, [div]);
        else if (a.dataset.aksi === 'tambah') { div.remove(); formBon(null, {nama: nama, arah: arahO}); }
      });
    };

    // ---- rincian satu bon
    var bukaDetail = function (id, induk) {
      var b = (data.bon || []).filter(function (x) { return x.id === id; })[0];
      if (!b) return;
      var info = [['Tanggal', tglIndo(b.tgl)], ['Untuk', b.untuk], ['Jumlah', rp(b.jumlah)], ['Sudah dibayar', rp(b.dibayar)], ['Sisa', rp(b.sisa)],
        ['Jatuh tempo', b.tempo ? tglIndo(b.tempo) : ''], ['Keterangan', b.ket], ['Dicatat', b.oleh],
        ['Di Kas', b.arah === 'Kita ngebon' && b.bentuk === 'Barang' ? 'tercatat saat dibayar (' + (b.kategoriKas || 'Bayar hutang') + ')' : (b.masukKas ? 'sudah tercatat' : 'belum tercatat')]].filter(function (x) { return x[1]; });
      var bisaKeKas = !b.masukKas && !(b.arah === 'Kita ngebon' && b.bentuk === 'Barang');
      var div = bukaLembar('<div class="rinci-kepala"><div><h2>' + esc(b.nama) + '</h2><p class="sub">' + esc(LABEL_ARAH[b.arah] || b.arah) + ' · ' + chipStatusBon(b.status) + '</p></div>' +
        '<button class="tombol-tutup" data-aksi="tutup" aria-label="Tutup">×</button></div>' +
        '<ul class="ringkas">' + info.map(function (x) { return '<li><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></li>'; }).join('') + '</ul>' +
        (b.bayar.length ? '<div class="daftar-judul">Pembayaran</div>' + b.bayar.map(function (p) {
          return '<div class="baris-entri"><div class="teks"><b>' + esc(rp(p.jumlah)) + '</b><span class="redup">' + esc([hariPendek(p.tgl), p.cara, p.ket, p.oleh].filter(function (x) { return x; }).join(' · ')) + '</span></div>' +
            '<button class="tombol-ikon hapus" data-hapus-bayar="' + esc(p.id) + '" aria-label="Hapus pembayaran">' + ikon('sampah') + '</button></div>';
        }).join('') : '') +
        (b.sisa > 0 ? '<div class="baris-tombol" style="margin-top:14px"><button class="tombol kedua" data-aksi="cicil">Cicil</button><button class="tombol utama" data-aksi="lunas">' + ikon('centang') + 'Bayar lunas</button></div>' : '') +
        (bisaKeKas ? '<div class="baris-tombol" style="margin-top:10px"><button class="tombol kedua" data-aksi="kekas">' + ikon('dompet') + 'Catat juga di Kas</button></div>' : '') +
        '<div class="baris-tombol" style="margin-top:10px"><button class="tombol kedua" data-aksi="ubah">' + ikon('pensil') + 'Ubah</button><button class="tombol bahaya" data-aksi="hapus">' + ikon('sampah') + 'Hapus</button></div>');
      div.addEventListener('click', function (ev) {
        var hb = ev.target.closest('[data-hapus-bayar]');
        if (hb) {
          var p = b.bayar.filter(function (x) { return x.id === hb.dataset.hapusBayar; })[0];
          tanyaHapus('Pembayaran bon', b.nama + ' · ' + rp(p.jumlah) + ' · ' + tglIndo(p.tgl), function () {
            div.remove(); if (induk) induk.remove();
            kirimBon('bonHapus', {jenis: 'bayar', id: p.id}, function () {
              var x = cariBon(b.id); if (x) { x.bayar = x.bayar.filter(function (y) { return y.id !== p.id; }); hitungBon(x); }
            }, 'Pembayaran dihapus.', 'Hapus bayar bon', b.nama + ' · ' + rp(p.jumlah));
          });
          return;
        }
        var a = ev.target.closest('[data-aksi]');
        if (!a) return;
        if (a.dataset.aksi === 'tutup') div.remove();
        else if (a.dataset.aksi === 'cicil' || a.dataset.aksi === 'lunas') formBayar({bon: b}, a.dataset.aksi, [div, induk]);
        else if (a.dataset.aksi === 'kekas') {
          konfirmasiSederhana('Catat di Kas?', 'Bon ' + b.nama + ' ' + rp(b.jumlah) + ' tanggal ' + tglIndo(b.tgl) + ' dicatat di Kas sebagai ' +
            (b.arah === 'Orang ngebon' ? 'uang keluar (Bon pekerja).' : 'uang masuk (Pinjaman masuk).') + ' Jangan lakukan ini kalau bon ini sudah pernah Mas catat sendiri di Kas.', 'Ya, catat di Kas', function () {
            div.remove();
            kirimBon('bonSimpan', {id: b.id, arah: b.arah, nama: b.nama, untuk: b.untuk, jumlah: b.jumlah, tanggal: b.tgl, tempo: b.tempo || '', keterangan: b.ket || '',
              bentuk: b.bentuk, kategoriKas: b.kategoriKas || '', masukKas: true}, function () {
              var x = cariBon(b.id); if (x) { x.masukKas = true; x.menunggu = true; }
            }, 'Bon sudah tercatat di Kas.', 'Bon ke Kas', b.nama + ' · ' + rp(b.jumlah));
          });
        }
        else if (a.dataset.aksi === 'ubah') formBon(b);
        else if (a.dataset.aksi === 'hapus') {
          tanyaHapus('Bon', b.nama + ' · ' + (b.untuk || '') + ' · ' + rp(b.jumlah) + (b.bayar.length ? ' (beserta ' + b.bayar.length + ' pembayarannya)' : ''), function () {
            div.remove(); if (induk) induk.remove();
            kirimBon('bonHapus', {jenis: 'bon', id: b.id}, function (d) { d.bon = d.bon.filter(function (x) { return x.id !== b.id; }); },
              'Bon dihapus.', 'Hapus bon', b.nama + ' · ' + rp(b.jumlah));
          });
        }
      });
    };

    el.addEventListener('click', function (ev) {
      var t;
      if ((t = ev.target.closest('[data-arah]'))) { arah = t.dataset.arah; simpan('bonArah', arah); gambar(); return; }
      if (ev.target.closest('#bon-tambah')) { formBon(null); return; }
      if ((t = ev.target.closest('[data-jual-lunas]'))) {
        var j = (data.jual || []).filter(function (x) { return x.id === t.dataset.jualLunas; })[0];
        if (!j) return;
        konfirmasiSederhana('Tandai lunas?', j.nama + ' · ' + rp(j.jumlah) + ' · penjualan ' + tglIndo(j.tgl) + '. Status bayar di tab Penjualan diubah menjadi Lunas.', 'Ya, sudah lunas', function () {
          kirimBon('ubah', {tab: 'Penjualan', id: j.id, nilai: {'Status bayar': 'Lunas'}}, function (d) {
            d.jual = (d.jual || []).filter(function (x) { return x.id !== j.id; });
          }, 'Penjualan ' + j.nama + ' ditandai lunas.', 'Penjualan lunas', j.nama + ' · ' + rp(j.jumlah), 'Penjualan');
        });
        return;
      }
      if ((t = ev.target.closest('[data-bayar-orang]'))) { formBayar({nama: t.dataset.nama, arah: arah}, t.dataset.bayarOrang); return; }
      if ((t = ev.target.closest('[data-orang]'))) { bukaOrang(t.dataset.orang, arah); return; }
      if ((t = ev.target.closest('[data-bon]'))) bukaDetail(t.dataset.bon);
    });
    el.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      if (ev.target.matches('[data-bon]')) { ev.preventDefault(); bukaDetail(ev.target.dataset.bon); }
      else if (ev.target.matches('[data-orang]')) { ev.preventDefault(); bukaOrang(ev.target.dataset.orang, arah); }
    });
    el.addEventListener('change', function (ev) { if (ev.target.name === 'bon-saring') { saring = ev.target.value; simpan('bonSaring', saring); gambar(); } });
    document.getElementById('tombol-muat').addEventListener('click', function () { toast('Memuat ulang…', 1500); muat(); });
    segarkanLayar = muat;
    gambar();
    muat();
  }

  function konfirmasiSederhana(judul, teks, label, lanjut) {
    var div = bukaLembar('<h2>' + esc(judul) + '</h2><p style="margin:0 0 16px;font-size:.9375rem">' + esc(teks) + '</p>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="ya">' + esc(label) + '</button></div>');
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      div.remove();
      if (a.dataset.aksi === 'ya') lanjut();
    });
  }

  // ------------------------------------------------------------ layar: akun
  function layarAkun() {
    var a = akses();
    var isi = '<div class="tata-akun"><div class="kartu">' +
      '<div class="info-baris"><span>Nama</span><b>' + esc(a.nama) + '</b></div>' +
      '<div class="info-baris"><span>Nama pengguna</span><b>' + esc(a.pengguna) + '</b></div>' +
      '<div class="info-baris"><span>Peran</span><b>' + esc(a.peran) + (a.admin && !a.pemilik ? ' (boleh mengatur)' : '') + '</b></div>' +
      '<div class="info-baris"><span>Boleh mengisi</span><b>' + esc(semuaTabAktif(a.tab) ? 'Semua catatan' : tabAktif(a.tab).map(function (t) { return labelTab(t); }).join(', ') || '–') + '</b></div>' +
      '<div class="info-baris"><span>Belum terkirim</span><b>' + antrian.length + ' catatan</b></div>' +
      '<div class="info-baris"><span>Versi aplikasi</span><b>' + esc(VERSI) + (DI_APK ? ' (APK)' : '') + (konfig && konfig.versiApi ? ' · API ' + konfig.versiApi : '') + '</b></div>' +
      '</div><div class="tumpuk tombol-akun">' +
      '<button class="tombol kedua penuh" data-ke="#/sandi">' + ikon('kunci') + 'Ganti sandi</button>' +
      '<button class="tombol kedua penuh" data-ke="#/tampilan">' + ikon('palet') + (a.pemilik ? 'Tampilan & tata letak' : 'Ukuran huruf & mode gelap') + '</button>' +
      '<button class="tombol kedua penuh" id="perbarui">' + ikon('muat') + 'Perbarui data (nama, alat, pilihan)</button>' +
      (promptPasang && !DI_APK ? '<button class="tombol utama penuh" id="pasang">Pasang aplikasi di HP ini</button>' : '') +
      '<button class="tombol bahaya penuh" id="keluar">Keluar</button></div></div>';
    kerangka('Akun', '', isi, {aktif: 'akun', lebar: 'sedang'});
    document.getElementById('perbarui').addEventListener('click', function (ev) {
      var t = ev.currentTarget;
      t.disabled = true; t.lastChild.textContent = 'Memuat…';
      muatKonfig().then(function (r) { toast(r && r.ok ? 'Data sudah diperbarui.' : (r && r.galat) || 'Gagal.'); layarAkun(); },
        function (e) { toast(e.message); layarAkun(); });
    });
    var ps = document.getElementById('pasang');
    if (ps) ps.addEventListener('click', function () { promptPasang.prompt(); promptPasang = null; });
    document.getElementById('keluar').addEventListener('click', function () {
      if (antrian.length && !confirm('Masih ada ' + antrian.length + ' catatan belum terkirim. Tetap keluar? Catatan tetap tersimpan di HP dan terkirim setelah masuk lagi.')) return;
      keluar('', true);
    });
  }

  // ------------------------------------------------------------ layar: kelola (data induk)
  var MENU_KELOLA = [
    {tab: 'Alat Suling', ikon: 'ketel', ket: function () { return daftarInduk('Alat Suling').length + ' alat aktif'; }},
    {tab: 'Karyawan', ikon: 'orang', ket: function () { return daftarInduk('Karyawan').length + ' orang aktif'; }},
    {tab: 'Tarif Upah', ikon: 'tag', ket: function () { return 'Pilihan absensi, upahnya, dan tarif borongan suling'; }},
    {tab: 'Pilihan', ikon: 'daftar', ket: function () { return 'Daerah, kondisi bahan & alat, pembeli, status bayar, kerja lain'; }},
    {tab: 'Produk', ikon: 'kotak', ket: function () { return 'Produk yang dijual dan harga biasanya'; }},
    {tab: 'Kategori Kas', ikon: 'dompet', ket: function () { return 'Jenis uang keluar dan masuk'; }}
  ];
  function skema(tab) { return konfig && konfig.skema ? konfig.skema[tab] : null; }
  function tabMaster(kunci) { var s = konfig && konfig.skema; if (!s) return ''; return Object.keys(s).filter(function (t) { return s[t].kunci === kunci; })[0] || ''; }

  function layarKelola() {
    if (!admin()) { location.hash = '#/'; return; }
    if (!konfig || !konfig.skema) {
      kerangka('Kelola', '', '<div class="memuat">Memuat…</div>', {aktif: 'kelola'});
      muatKonfig().then(function () { if (location.hash === '#/kelola') layarKelola(); }, function (e) { toast(e.message); });
      return;
    }
    var tanpaTarif = timDenganJenis('Penyulingan').length && !daftarInduk('Tarif Upah').some(tingkatSuling);
    var kartu = function (href, judul, ik, ket, lencana) {
      return '<a class="kartu menu-kelola" href="' + href + '"><div class="baris"><span class="lingkar">' + ikon(ik) + '</span><span><b>' + esc(judul) +
        (lencana || '') + '</b><small>' + esc(ket) + '</small></span><span class="panah">›</span></div></a>';
    };
    var isi = '<div class="judul-bagian" style="margin-top:4px">Data yang dipakai di formulir</div><div class="kisi-menu">' +
      MENU_KELOLA.map(function (m) {
        var sk = skema(m.tab);
        var lencana = m.tab === 'Tarif Upah' && tanpaTarif ? '<span class="lencana-kecil merah">tarif suling belum ada</span>' : '';
        return kartu('#/kelola/' + sk.kunci, sk.judul, m.ikon, m.ket(), lencana);
      }).join('') + '</div>';
    isi += '<div class="judul-bagian">Ringkasan</div><div class="kisi-menu">' +
      kartu('#/batas', 'Batas peringatan', 'awan', 'Kapan peringatan di Ringkasan muncul: harga bahan, rendemen, laba, jatah keluarga, dan lainnya') + '</div>';
    if (pemilik()) {
      isi += '<div class="judul-bagian">Aplikasi</div><div class="kisi-menu">' +
        kartu('#/pengguna', 'Pengguna & sandi', 'kunci', 'Tambah orang lain dengan nama pengguna dan sandi sendiri') +
        kartu('#/tampilan', 'Tampilan & tata letak', 'palet', 'Nama, logo, warna, ukuran huruf, urutan menu dan isian formulir') + '</div>' +
        '<p class="redup" style="font-size:.8125rem;margin-top:12px">Rekap dan gajian dihitung per minggu Senin sampai Minggu, sama dengan Dashboard di Google Sheet.</p>';
    }
    kerangka('Kelola', 'Alat, karyawan, tarif, dan pengaturan', isi, {aktif: 'kelola', muat: true});
    document.getElementById('tombol-muat').addEventListener('click', function () {
      toast('Memuat ulang…', 1500);
      muatKonfig().then(function () { if (location.hash === '#/kelola') layarKelola(); }, function (e) { toast(e.message); });
    });
  }

  function ketInduk(tab, m) {
    var v = m.nilai;
    switch (tab) {
      case 'Alat Suling':
        var op = daftarInduk('Karyawan').filter(function (k) { return k.nilai['Alat'] === v['Nama alat']; }).map(function (k) { return k.nilai['Nama']; });
        return [op.length ? 'Operator: ' + op.join(', ') : 'Belum ada operator tetap', v['Catatan'], m.aktif ? '' : 'tidak aktif'].filter(function (x) { return x; }).join(' · ');
      case 'Karyawan':
        return [v['Tim'], v['Alat'], v['No HP'], m.aktif ? '' : (v['Tanggal keluar'] ? 'keluar ' + tglIndo(v['Tanggal keluar']) : 'tidak aktif')].filter(function (x) { return x; }).join(' · ');
      case 'Tarif Upah':
        return [v['Untuk'], jenisTarif(m) === 'Kerja lain' ? 'upah diisi saat absensi' : rp(v['Upah (Rp)']), v['Jenis kerja'],
          Number(v['Jumlah sulingan']) > 0 ? v['Jumlah sulingan'] + ' sulingan' : '', m.aktif ? '' : 'tidak aktif'].filter(function (x) { return x; }).join(' · ');
      case 'Produk': return [v['Satuan'], v['Harga biasa (Rp)'] !== '' && v['Harga biasa (Rp)'] !== undefined ? rp(v['Harga biasa (Rp)']) + '/' + v['Satuan'] : '',
        v['Dihitung sebagai minyak'] === 'Ya' ? 'dihitung minyak terjual' : ''].filter(function (x) { return x; }).join(' · ');
      case 'Kategori Kas': return [v['Arah'], v['Kelompok']].filter(function (x) { return x; }).join(' · ');
    }
    return '';
  }

  function layarMaster(kunci) {
    var tab = tabMaster(kunci);
    if (!admin() || !tab) { location.hash = '#/kelola'; return; }
    var sk = skema(tab);
    var semua = daftarInduk(tab, true);
    var kel = sk.kelompok;
    var opsiKel = kel ? sk.kolom.filter(function (c) { return c.h === kel; })[0].opsi : null;
    var kelAktif = kel ? ambil('kelompok.' + kunci, opsiKel[0]) : '';
    if (kel && opsiKel.indexOf(kelAktif) < 0) kelAktif = opsiKel[0];
    var dalam = semua.filter(function (m) { return !kel || m.nilai[kel] === kelAktif; });
    var aktif = dalam.filter(function (m) { return m.aktif; }), mati = dalam.filter(function (m) { return !m.aktif; });
    var item = function (m, i, bisaUrut) {
      return '<div class="item-induk" data-id="' + esc(m.id) + '">' +
        (bisaUrut ? '<div class="tombol-urut"><button data-naik="' + i + '" aria-label="Naikkan"' + (i === 0 ? ' disabled' : '') + '>' + ikon('naik', 2.4) + '</button>' +
          '<button data-turun="' + i + '" aria-label="Turunkan"' + (i === aktif.length - 1 ? ' disabled' : '') + '>' + ikon('turun', 2.4) + '</button></div>' : '') +
        '<div class="teks" data-edit="' + esc(m.id) + '"><b>' + esc(m.nilai[sk.utama]) + '</b>' + (ketInduk(tab, m) ? '<small>' + esc(ketInduk(tab, m)) + '</small>' : '') + '</div>' +
        '<button class="tombol-ikon" style="background:var(--latar);color:var(--teks-2)" data-edit="' + esc(m.id) + '" aria-label="Ubah">' + ikon('pensil') + '</button></div>';
    };
    var bantuan = {
      'Alat Suling': 'Sulingan dari absensi tim suling dicatat ke alat yang dipegangnya (kolom Alat di Karyawan), atau ke satu-satunya alat aktif. Alat yang tidak dipakai lagi cukup dinonaktifkan; catatan lamanya tetap ada.',
      'Karyawan': 'Karyawan aktif muncul di absensi, pilihan pengumpul, dan pilihan operator. Yang keluar cukup ditandai keluar; catatan lamanya tetap ada. Kolom upah per orang di Rekap ikut daftar ini.',
      'Tarif Upah': 'Upah dikunci saat dicatat: mengubah tarif tidak mengubah catatan lama. Tarif Penyulingan dengan jumlah sulingan (1x, 2x, 3x) muncul di absensi tim suling; jumlah sulingan dan upahnya ikut tercatat.',
      'Pilihan': 'Pilihan yang muncul di formulir. Panah mengatur urutan tampilnya. Menghapus pilihan tidak mengubah catatan lama.',
      'Produk': 'Produk yang muncul di formulir Penjualan. Satuan dan "dihitung sebagai minyak" dipakai di Rekap.',
      'Kategori Kas': 'Kategori yang muncul di formulir Kas. Kelompoknya menentukan kolom di Rekap Bulanan.'
    }[tab] || '';
    var isi = (kel ? '<div class="pilih-tab">' + opsiKel.map(function (o) {
      return '<button data-kel="' + esc(o) + '" class="' + (o === kelAktif ? 'aktif' : '') + '">' + esc(o) + '</button>';
    }).join('') + '</div>' : '') +
      '<p class="sub" style="margin:0 0 12px;color:var(--teks-2);font-size:.8125rem">' + esc(bantuan) + '</p>' +
      '<div class="kartu">' + (aktif.length ? aktif.map(function (m, i) { return item(m, i, true); }).join('') : '<div class="kosong">Belum ada. Ketuk + untuk menambah.</div>') + '</div>' +
      '<button class="tombol utama penuh" style="margin-top:12px" id="tambah-induk">' + ikon('tambah', 2.4) + 'Tambah ' + esc((kel ? kelAktif : sk.judul).toLowerCase()) + '</button>' +
      (mati.length ? '<div class="judul-bagian">Tidak aktif (' + mati.length + ')</div><div class="kartu">' + mati.map(function (m, i) { return item(m, i, false); }).join('') + '</div>' : '');
    kerangka(sk.judul, aktif.length + ' aktif', isi, {kembali: '#/kelola', tanpaNav: true,
      kanan: '<button class="tombol-ikon" id="tambah-atas" aria-label="Tambah">' + ikon('tambah', 2.4) + '</button>'});
    var buka = function (m) { lembarInduk(tab, m, kelAktif, function () { if (location.hash === '#/kelola/' + kunci) layarMaster(kunci); }); };
    document.getElementById('tambah-induk').addEventListener('click', function () { buka(null); });
    document.getElementById('tambah-atas').addEventListener('click', function () { buka(null); });
    app.querySelector('.isi').addEventListener('click', function (ev) {
      var k = ev.target.closest('[data-kel]');
      if (k) { simpan('kelompok.' + kunci, k.dataset.kel); layarMaster(kunci); return; }
      var e = ev.target.closest('[data-edit]');
      if (e) { buka(semua.filter(function (m) { return m.id === e.dataset.edit; })[0]); return; }
      var naik = ev.target.closest('[data-naik]'), turun = ev.target.closest('[data-turun]');
      if (!naik && !turun) return;
      var i = Number((naik || turun).dataset[naik ? 'naik' : 'turun']);
      var j = naik ? i - 1 : i + 1;
      if (j < 0 || j >= aktif.length) return;
      var ids = aktif.map(function (m) { return m.id; });
      var tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
      // Ubah urutan di HP dulu supaya terasa cepat, lalu simpan ke Sheet.
      var daftar = konfig.master[tab];
      var dipindah = ids.map(function (id) { return daftar.filter(function (m) { return m.id === id; })[0]; });
      konfig.master[tab] = dipindah.concat(daftar.filter(function (m) { return ids.indexOf(m.id) < 0; }));
      simpan('konfig', konfig);
      layarMaster(kunci);
      panggil('masterUrut', {tab: tab, ids: ids}).then(function (r) {
        if (!r.ok) { toast(r.galat || 'Gagal menyimpan urutan.'); muatKonfig().then(function () { if (location.hash === '#/kelola/' + kunci) layarMaster(kunci); }); }
      }, function (er) { toast(er.jaringan ? 'Urutan belum tersimpan: perlu sinyal.' : er.message); });
    });
  }

  function lembarInduk(tab, m, kelAwal, selesai) {
    var sk = skema(tab);
    var bidang = sk.kolom.map(function (c) {
      var b = {h: c.h, j: c.j, wajib: !!c.wajib, bantuan: c.bantuan};
      if (c.opsi) { b.opsi = c.opsi; b.j = 'pilih'; }
      if (c.lainnya) b.lainnya = true;
      if (c.j === 'alat') { b.j = 'pilih'; b.sumber = 'alatSemua'; b.kosong = 'Tidak ada'; b.wajib = false; }
      return b;
    });
    var draf = {};
    if (m) {
      sk.kolom.forEach(function (c) {
        var v = m.nilai[c.h];
        if (v === '' || v === null || v === undefined) return;
        draf[c.h] = c.j === 'desimal' ? String(v).replace('.', ',') : String(v);
      });
    } else if (sk.kelompok && kelAwal) {
      draf[sk.kelompok] = kelAwal;
    }
    var gantiNama = m && (tab === 'Karyawan' || tab === 'Alat Suling' || tab === 'Tarif Upah' || tab === 'Produk' || tab === 'Kategori Kas');
    var tombolStatus = '';
    if (m && sk.hapus) {
      tombolStatus = '<div class="baris-tombol"><button class="tombol bahaya" data-aksi="mati">Hapus dari daftar</button></div>';
    } else if (m) {
      tombolStatus = '<div class="baris-tombol">' + (m.aktif
        ? '<button class="tombol bahaya" data-aksi="mati">' + (tab === 'Karyawan' ? 'Tandai sudah keluar' : 'Nonaktifkan') + '</button>'
        : '<button class="tombol kedua" data-aksi="hidup">Aktifkan lagi</button>') + '</div>';
    }
    var div = bukaLembar('<h2>' + (m ? 'Ubah ' : 'Tambah ') + esc(sk.judul.toLowerCase()) + '</h2>' +
      (gantiNama ? '<p class="sub">Kalau nama diganti, catatan lama ikut diganti supaya rekap tetap utuh.</p>' : '<p class="sub"></p>') +
      '<form novalidate class="form-induk">' + bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'm'); }).join('') + '</form>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">Simpan</button></div>' + tombolStatus);
    var form = q(div, 'form');
    pasangFormDinamis(form);
    segarkanTampilanForm(form);
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      if (a.dataset.aksi === 'batal') { div.remove(); return; }
      if (a.dataset.aksi === 'simpan') {
        var h = bacaIsian(bidang, false, 'm', form);
        tandaiSalah(h.salah, form);
        if (h.salah.length) return;
        a.disabled = true; a.textContent = 'Menyimpan…';
        panggil('masterSimpan', {tab: tab, id: m ? m.id : '', nilai: h.nilai}).then(function (r) {
          a.disabled = false; a.textContent = 'Simpan';
          if (!r.ok) { toast(r.galat || 'Gagal menyimpan.', 5000); return; }
          div.remove();
          toast(r.catatanDiganti ? 'Tersimpan. ' + r.catatanDiganti + ' catatan lama ikut diganti.' : 'Tersimpan.');
          if (r.catatanDiganti) { ringkasanBasi(); buangAwalan('terbaru.'); }
          muatKonfig().then(selesai, function () { selesai(); });
        }, function (e) {
          a.disabled = false; a.textContent = 'Simpan';
          toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000);
        });
      }
      if (a.dataset.aksi === 'mati' || a.dataset.aksi === 'hidup') {
        var hidup = a.dataset.aksi === 'hidup';
        var nama = m.nilai[sk.utama];
        if (!hidup && !confirm(tab === 'Karyawan' ? 'Tandai ' + nama + ' sudah keluar hari ini? Namanya tidak muncul lagi di formulir. Catatan lamanya tetap ada.'
          : sk.hapus ? 'Hapus "' + nama + '" dari daftar? Tidak muncul lagi di formulir. Catatan lama yang memakainya tetap ada.'
          : 'Nonaktifkan ' + nama + '? Tidak muncul lagi di formulir. Catatan lamanya tetap ada.')) return;
        a.disabled = true;
        panggil('masterAktif', {tab: tab, id: m.id, aktif: hidup, tanggalKeluar: hariIni()}).then(function (r) {
          if (!r.ok) { a.disabled = false; toast(r.galat || 'Gagal.'); return; }
          div.remove();
          toast(hidup ? nama + ' aktif lagi.' : (r.dihapus ? nama + ' dihapus dari daftar.' : nama + ' dinonaktifkan.'));
          muatKonfig().then(selesai, function () { selesai(); });
        }, function (e) { a.disabled = false; toast(e.jaringan ? 'Perlu sinyal.' : e.message); });
      }
    });
  }

  // ------------------------------------------------------------ layar: pengguna (pemilik)
  var PERAN_PENGGUNA = ['Pemilik', 'Pencatat', 'Mandor', 'Lainnya'];

  function layarPengguna() {
    if (!pemilik()) { location.hash = '#/kelola'; return; }
    kerangka('Pengguna & sandi', 'Siapa saja yang bisa masuk', '<div id="daftar-pengguna"><div class="memuat">Memuat…</div></div>', {kembali: '#/kelola', tanpaNav: true,
      kanan: '<button class="tombol-ikon" id="tambah-pengguna" aria-label="Tambah pengguna">' + ikon('tambah', 2.4) + '</button>'});
    var daftar = [];
    var tulis = function () {
      var el = document.getElementById('daftar-pengguna');
      if (!el) return;
      el.innerHTML = '<div class="kartu">' + daftar.map(function (p, i) {
        var hak = p.boleh === 'Semua' ? 'semua catatan' : (tabAktif(p.boleh).length ? tabAktif(p.boleh).map(function (t) { return labelTab(t); }).join(', ') : 'belum ada catatan');
        return '<div class="item-induk"><div class="teks" data-i="' + i + '"><b>' + esc(p.nama) + (p.saya ? ' (Anda)' : '') +
          (p.aktif ? '' : '<span class="lencana-kecil merah">nonaktif</span>') + (p.mengatur && p.peran !== 'Pemilik' ? '<span class="lencana-kecil hijau">mengatur</span>' : '') + '</b>' +
          '<small>' + esc(p.pengguna + ' · ' + p.peran + ' · ' + hak) + '</small>' +
          '<small>' + esc(p.terakhir ? 'Terakhir masuk ' + p.terakhir : 'Belum pernah masuk') + '</small></div>' +
          '<button class="tombol-ikon" style="background:var(--latar);color:var(--teks-2)" data-i="' + i + '" aria-label="Ubah">' + ikon('pensil') + '</button></div>';
      }).join('') + '</div>' +
        '<button class="tombol utama penuh" style="margin-top:12px" id="tambah-bawah">' + ikon('tambah', 2.4) + 'Tambah pengguna</button>' +
        '<p class="redup" style="font-size:.8125rem;margin-top:12px">Setiap orang masuk dengan nama pengguna dan sandinya sendiri. Nama mereka tercatat di Log Aplikasi dan di kolom "Diisi oleh". Kalau sandi diganti atau akun dinonaktifkan, HP yang sedang masuk dengan akun itu langsung keluar.</p>';
      document.getElementById('tambah-bawah').addEventListener('click', function () { lembarPengguna(null, muat); });
    };
    var muat = function () {
      panggil('penggunaDaftar').then(function (r) {
        if (!r.ok) throw new Error(r.galat || 'Gagal memuat pengguna.');
        daftar = r.daftar;
        tulis();
      }).catch(function (e) {
        var el = document.getElementById('daftar-pengguna');
        if (el) el.innerHTML = '<div class="galat-kartu">' + esc(e.message) + '</div>';
      });
    };
    document.getElementById('tambah-pengguna').addEventListener('click', function () { lembarPengguna(null, muat); });
    document.getElementById('daftar-pengguna').addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-i]');
      if (el) lembarPengguna(daftar[Number(el.dataset.i)], muat);
    });
    muat();
  }

  function lembarPengguna(p, selesai) {
    var bidang = [{j: 'teks', h: 'Nama', bantuan: 'Nama yang tercatat di kolom "Diisi oleh".'}];
    bidang.push({j: 'teks', h: 'Nama pengguna', bantuan: p ? 'Dipakai saat masuk. Kalau diganti, HP yang sedang masuk dengan nama lama diminta masuk lagi.'
      : 'Dipakai saat masuk. Huruf kecil tanpa spasi, contoh: sri atau mandor'});
    bidang = bidang.concat([
      {j: 'pilih', h: 'Peran', opsi: PERAN_PENGGUNA, bantuan: 'Pemilik boleh semuanya, termasuk mengatur pengguna dan tampilan.'},
      {j: 'centang', h: 'Boleh mengisi', opsi: URUTAN_TAB, wajib: false, bantuan: 'Catatan yang boleh diisi orang ini.'},
      {j: 'pilih', h: 'Boleh mengatur', opsi: ['Ya', 'Tidak'], bantuan: 'Ya = boleh melihat ringkasan, mengubah atau menghapus catatan, dan mengatur alat, karyawan, tarif.'},
      {j: 'pilih', h: 'Aktif', opsi: ['Ya', 'Tidak']},
      {j: 'sandi', h: 'Sandi', label: p ? 'Sandi baru' : 'Sandi', wajib: !p,
        bantuan: p ? 'Isi hanya kalau mau mengganti sandinya. Minimal 4 huruf atau angka.' : 'Minimal 4 huruf atau angka. Berikan ke orangnya.'},
      {j: 'pilih', h: 'Minta ganti sandi saat masuk', opsi: ['Ya', 'Tidak']}
    ]);
    var draf = p ? {'Nama': p.nama, 'Nama pengguna': p.pengguna, 'Peran': p.peran, 'Boleh mengisi': p.boleh === 'Semua' ? URUTAN_TAB.slice() : tabAktif(p.boleh),
      'Boleh mengatur': p.mengatur ? 'Ya' : 'Tidak', 'Aktif': p.aktif ? 'Ya' : 'Tidak', 'Minta ganti sandi saat masuk': 'Tidak'}
      : {'Peran': 'Pencatat', 'Boleh mengisi': URUTAN_TAB.slice(), 'Boleh mengatur': 'Tidak', 'Aktif': 'Ya', 'Minta ganti sandi saat masuk': 'Tidak'};
    var div = bukaLembar('<h2>' + (p ? 'Ubah ' + esc(p.nama) : 'Tambah pengguna') + '</h2><p class="sub">' + (p ? 'Nama pengguna: ' + esc(p.pengguna) : 'Untuk pencatat, mandor, atau keluarga') + '</p>' +
      '<form novalidate>' + bidang.map(function (b, i) { return htmlBidang(b, i, draf, 'u'); }).join('') + '</form>' +
      '<div class="baris-tombol"><button class="tombol kedua" data-aksi="batal">Batal</button><button class="tombol utama" data-aksi="simpan">Simpan</button></div>');
    var form = q(div, 'form');
    pasangFormDinamis(form);
    div.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-aksi]');
      if (!a) return;
      if (a.dataset.aksi === 'batal') { div.remove(); return; }
      var h = bacaIsian(bidang, false, 'u', form);
      var n = h.nilai, salah = h.salah;
      if (n['Nama pengguna'] && !/^[a-z0-9._-]{3,30}$/.test(n['Nama pengguna'].toLowerCase())) salah.push(['Nama pengguna', '3–30 huruf kecil, angka, titik, atau garis bawah. Tanpa spasi.']);
      if (n['Sandi'] && n['Sandi'].length < 4) salah.push(['Sandi', 'Minimal 4 huruf atau angka.']);
      tandaiSalah(salah, form);
      if (salah.length) return;
      var bolehIsi = n['Boleh mengisi'] || [];
      var data = {baru: !p, pengguna: p ? p.pengguna : n['Nama pengguna'].toLowerCase(), penggunaBaru: n['Nama pengguna'].toLowerCase(), nama: n['Nama'], peran: n['Peran'],
        boleh: bolehIsi.length === URUTAN_TAB.length ? 'Semua' : bolehIsi, mengatur: n['Boleh mengatur'] === 'Ya', aktif: n['Aktif'] === 'Ya',
        wajibGanti: n['Minta ganti sandi saat masuk'] === 'Ya'};
      if (n['Sandi']) data.sandiBaru = n['Sandi'];
      a.disabled = true; a.textContent = 'Menyimpan…';
      panggil('penggunaSimpan', data).then(function (r) {
        a.disabled = false; a.textContent = 'Simpan';
        if (!r.ok) { toast(r.galat || 'Gagal menyimpan.', 5000); return; }
        div.remove();
        var ganti = p && r.pengguna && r.pengguna !== p.pengguna;
        toast(!p ? 'Pengguna ditambahkan. Berikan nama pengguna dan sandinya ke orangnya.'
          : ganti ? 'Nama pengguna sekarang "' + r.pengguna + '". Pakai nama ini saat masuk.' : 'Pengguna diperbarui.', 5000);
        if (p && p.saya) {
          if (r.token) { sesi.token = r.token; sesi.akses = r.akses; simpan('sesi', sesi); }
          if (ganti) simpan('penggunaTerakhir', r.pengguna);
          muatKonfig();
        }
        selesai();
      }, function (e) {
        a.disabled = false; a.textContent = 'Simpan';
        toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000);
      });
    });
  }

  // ------------------------------------------------------------ layar: tampilan & tata letak
  function pilihanChip(nama, opsi, nilai, judul, bantuan) {
    return '<div class="bidang"><span class="label">' + esc(judul) + '</span>' + (bantuan ? '<div class="bantuan">' + esc(bantuan) + '</div>' : '') +
      '<div class="chips">' + opsi.map(function (o) {
        return '<label class="chip"><input type="radio" name="' + nama + '" value="' + esc(o[0]) + '"' + (String(nilai) === String(o[0]) ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>';
      }).join('') + '</div></div>';
  }

  function layarTampilan(pertahankanGulir) {
    var pusat = pemilik();
    if (pusat && !drafTampilan) drafTampilan = tampilanPusat();
    terapkanTampilan();
    var t = pusat ? drafTampilan : tampilanPusat();
    var hp = tampilanHp();
    var formAktif = ambil('formTampilan', 'ambil');
    if (!tabDariKunci(formAktif)) formAktif = 'ambil';
    var html = '<div class="kartu"><h2>Hanya di HP ini</h2><p class="sub">Untuk kenyamanan membaca di HP ini saja.</p>' +
      pilihanChip('hp-huruf', [['', 'Ikuti pusat'], ['kecil', 'Kecil'], ['normal', 'Normal'], ['besar', 'Besar'], ['sangat-besar', 'Sangat besar']], hp.huruf, 'Ukuran huruf') +
      pilihanChip('hp-mode', [['', 'Ikuti pusat'], ['terang', 'Terang'], ['gelap', 'Gelap'], ['otomatis', 'Ikuti HP']], hp.mode, 'Mode warna') + '</div>';
    if (pusat) {
      var presetAktif = PRESET.filter(function (p) { return p.k === t.warna; })[0];
      var logoPratinjau = logoBaru !== null ? (logoBaru || 'logo.png') : logoSrc();
      html += '<div class="judul-bagian">Untuk semua pengguna</div>' +
        '<div class="kartu" id="kartu-identitas"><h2>Nama & logo</h2><p class="sub">Tampil di kepala aplikasi dan layar masuk.</p>' +
        '<div class="bidang"><span class="label">Nama aplikasi</span><input class="masukan" id="nama-aplikasi" maxlength="40" value="' + esc(namaBaru !== null ? namaBaru : namaApp()) + '"></div>' +
        '<div class="bidang"><span class="label">Logo</span><div class="baris-logo"><img class="logo-pratinjau" src="' + esc(logoPratinjau) + '" alt="Logo">' +
        '<label class="tombol kedua">Pilih gambar<input type="file" id="berkas-logo" accept="image/*" hidden></label>' +
        '<button type="button" class="tombol kedua" id="logo-bawaan">Logo bawaan</button></div>' +
        '<div class="bantuan">Gambar persegi lebih rapi. Otomatis diperkecil supaya ringan.</div></div>' +
        '<button type="button" class="tombol utama penuh" id="simpan-identitas"' + (namaBaru !== null || logoBaru !== null ? '' : ' disabled') + '>Simpan nama & logo</button></div>' +
        '<div class="kartu"><h2>Warna</h2><p class="sub">Warna kepala dan tombol. Langsung terlihat sebagai contoh.</p>' +
        '<div class="contoh-tampilan"><div class="ck">' + esc(namaApp()) + '</div><div class="ci"><span class="tombol utama" style="min-height:2.5rem;padding:.375rem .875rem">Simpan</span>' +
        '<label class="chip"><input type="radio" checked disabled><span>Terpilih</span></label><label class="chip"><input type="radio" disabled><span>Pilihan</span></label></div></div>' +
        '<div class="swatch-grid" style="margin-top:12px">' + PRESET.map(function (p) {
          return '<button type="button" class="swatch' + (presetAktif && presetAktif.k === p.k ? ' aktif' : '') + '" data-preset="' + p.k + '"><span class="warna"><i style="background:' + p.kepala + '"></i><i style="background:' + p.aksen + '"></i></span>' + esc(p.nama) + '</button>';
        }).join('') + '</div>' +
        '<div class="warna-sendiri"><label>Warna kepala<input type="color" id="warna-kepala" value="' + esc(t.kepala) + '"></label>' +
        '<label>Warna tombol<input type="color" id="warna-aksen" value="' + esc(t.aksen) + '"></label></div></div>' +

        '<div class="kartu"><h2>Bentuk & ukuran</h2><p class="sub">Bawaan untuk semua HP.</p>' +
        pilihanChip('t-mode', [['otomatis', 'Ikuti HP'], ['terang', 'Terang'], ['gelap', 'Gelap']], t.mode, 'Mode warna') +
        pilihanChip('t-huruf', [['kecil', 'Kecil'], ['normal', 'Normal'], ['besar', 'Besar'], ['sangat-besar', 'Sangat besar']], t.huruf, 'Ukuran huruf') +
        pilihanChip('t-sudut', [['bulat', 'Bulat'], ['sedang', 'Sedikit bulat'], ['kotak', 'Kotak']], t.sudut, 'Sudut kotak dan tombol') +
        pilihanChip('t-kepadatan', [['lega', 'Lega'], ['rapat', 'Rapat']], t.kepadatan, 'Jarak antar isian', 'Rapat = lebih banyak isian terlihat dalam satu layar.') +
        pilihanChip('t-logo', [['ya', 'Tampil'], ['tidak', 'Sembunyi']], t.logo === false ? 'tidak' : 'ya', 'Logo di kepala') + '</div>' +

        '<div class="kartu"><h2>Beranda</h2><p class="sub">Susunan halaman pertama.</p>' +
        pilihanChip('t-beranda', [['1', 'Daftar'], ['2', 'Kotak 2 kolom'], ['3', 'Kotak 3 kolom']], t.beranda, 'Tata letak menu catatan') +
        pilihanChip('t-ringkas', [['ya', 'Tampil'], ['tidak', 'Sembunyi']], t.ringkas === false ? 'tidak' : 'ya', 'Ringkasan minggu di beranda', 'Hanya terlihat oleh pengguna yang boleh mengatur.') +
        '<div class="bidang"><span class="label">Angka di ringkasan beranda</span><div class="chips">' + URUT_ANGKA.map(function (k) {
          return '<label class="chip"><input type="checkbox" name="t-angka" value="' + k + '"' + ((t.ringkasAngka || []).indexOf(k) >= 0 ? ' checked' : '') + '><span>' + esc(ANGKA[k].l) + '</span></label>';
        }).join('') + '</div></div>' +
        pilihanChip('t-upah', [['ya', 'Tampil'], ['tidak', 'Sembunyi']], t.upahBeranda === false ? 'tidak' : 'ya', 'Upah per orang di beranda') +
        pilihanChip('t-stok', [['ya', 'Tampil'], ['tidak', 'Sembunyi']], t.stokBeranda === false ? 'tidak' : 'ya', 'Stok minyak di beranda') + '</div>' +

        '<div class="kartu"><h2>Menu catatan</h2><p class="sub">Urutan, nama, dan menu yang tampil di beranda. Menu yang disembunyikan tidak muncul untuk semua pengguna.</p>' +
        menuTerurut(t).map(function (m, i, arr) {
          return '<div class="baris-atur"><div class="tombol-urut"><button data-menu-naik="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Naikkan">' + ikon('naik', 2.4) + '</button>' +
            '<button data-menu-turun="' + i + '"' + (i === arr.length - 1 ? ' disabled' : '') + ' aria-label="Turunkan">' + ikon('turun', 2.4) + '</button></div>' +
            '<div class="nama"><input class="masukan nama-menu" data-k="' + m.k + '" value="' + esc(m.label) + '" aria-label="Nama menu ' + esc(m.tab) + '">' +
            (m.label !== m.tab ? '<small>Nama asli: ' + esc(m.tab) + '</small>' : '') + '</div>' +
            '<button type="button" class="saklar' + (m.tampil ? ' nyala' : '') + '" data-menu-saklar="' + m.k + '">' + (m.tampil ? 'Tampil' : 'Sembunyi') + '</button></div>';
        }).join('') + '</div>' +

        '<div class="kartu"><h2>Tata letak formulir</h2><p class="sub">Urutan isian dan isian yang boleh disembunyikan. Isian wajib selalu tampil.</p>' +
        '<div class="pilih-tab">' + URUTAN_TAB.map(function (tab) {
          return '<button type="button" data-form="' + FORM[tab].kunci + '" class="' + (FORM[tab].kunci === formAktif ? 'aktif' : '') + '">' + esc(labelTab(tab, t)) + '</button>';
        }).join('') + '</div>' +
        bidangUrut(tabDariKunci(formAktif), t).map(function (x, i, arr) {
          var b = x.b, wajib = b.wajib !== false;
          return '<div class="baris-atur"><div class="tombol-urut"><button data-bidang-naik="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Naikkan">' + ikon('naik', 2.4) + '</button>' +
            '<button data-bidang-turun="' + i + '"' + (i === arr.length - 1 ? ' disabled' : '') + ' aria-label="Turunkan">' + ikon('turun', 2.4) + '</button></div>' +
            '<div class="nama">' + esc(b.label || b.h) + (wajib ? '<small>wajib diisi</small>' : '') + '</div>' +
            '<button type="button" class="saklar' + (x.tampil ? ' nyala' : '') + '" data-bidang-saklar="' + esc(kunciB(b)) + '"' + (wajib ? ' disabled' : '') + '>' + (x.tampil ? 'Tampil' : 'Sembunyi') + '</button></div>';
        }).join('') + '</div>';
    } else {
      html += '<p class="redup" style="font-size:.8125rem;margin-top:12px">Warna dan tata letak untuk semua pengguna diatur oleh pemilik.</p>';
    }
    var y = pertahankanGulir ? window.scrollY : 0;
    kerangka('Tampilan', pusat ? 'Warna, ukuran, dan tata letak' : 'Ukuran huruf dan mode warna', html, {kembali: pusat ? '#/kelola' : '#/akun', tanpaNav: true});
    window.scrollTo(0, y);
    var berubah = pusat && JSON.stringify(drafTampilan) !== JSON.stringify(tampilanPusat());
    if (pusat) {
      app.insertAdjacentHTML('beforeend', '<div class="aksi-bawah"><button class="tombol kedua" id="tampilan-bawaan" type="button">Kembalikan bawaan</button>' +
        '<button class="tombol utama" id="tampilan-simpan" type="button"' + (berubah ? '' : ' disabled') + '>' + (berubah ? 'Simpan untuk semua' : 'Tersimpan') + '</button></div>');
    }
    var isi = app.querySelector('.isi');
    var ulang = function () { terapkanTampilan(); layarTampilan(true); };
    var t2 = drafTampilan;
    isi.addEventListener('change', function (ev) {
      var el = ev.target, nama = el.name;
      if (nama === 'hp-huruf' || nama === 'hp-mode') {
        var h = tampilanHp(); h[nama === 'hp-huruf' ? 'huruf' : 'mode'] = el.value; simpan('tampilanHp', h); ulang(); return;
      }
      if (!pusat) return;
      if (nama === 't-mode') t2.mode = el.value;
      else if (nama === 't-huruf') t2.huruf = el.value;
      else if (nama === 't-sudut') t2.sudut = el.value;
      else if (nama === 't-kepadatan') t2.kepadatan = el.value;
      else if (nama === 't-logo') t2.logo = el.value === 'ya';
      else if (nama === 't-beranda') t2.beranda = Number(el.value);
      else if (nama === 't-ringkas') t2.ringkas = el.value === 'ya';
      else if (nama === 't-upah') t2.upahBeranda = el.value === 'ya';
      else if (nama === 't-stok') t2.stokBeranda = el.value === 'ya';
      else if (nama === 't-angka') { t2.ringkasAngka = nilaiCentang(isi, 't-angka'); t2.kenalAngka = Object.keys(ANGKA); }
      else if (el.classList.contains('nama-menu')) {
        t2.namaMenu = t2.namaMenu || {};
        var v = el.value.trim();
        if (!v || v === tabDariKunci(el.dataset.k)) delete t2.namaMenu[el.dataset.k]; else t2.namaMenu[el.dataset.k] = v.slice(0, 40);
      } else if (el.id === 'warna-kepala' || el.id === 'warna-aksen') {
        t2[el.id === 'warna-kepala' ? 'kepala' : 'aksen'] = el.value; t2.warna = 'sendiri';
      } else return;
      ulang();
    });
    isi.addEventListener('input', function (ev) {
      if (!pusat || (ev.target.id !== 'warna-kepala' && ev.target.id !== 'warna-aksen')) return;
      t2[ev.target.id === 'warna-kepala' ? 'kepala' : 'aksen'] = ev.target.value; t2.warna = 'sendiri';
      terapkanTampilan();
    });
    isi.addEventListener('click', function (ev) {
      if (!pusat) return;
      var el;
      if ((el = ev.target.closest('[data-preset]'))) {
        var p = PRESET.filter(function (x) { return x.k === el.dataset.preset; })[0];
        t2.warna = p.k; t2.kepala = p.kepala; t2.aksen = p.aksen; ulang(); return;
      }
      var menu = menuTerurut(t2);
      if ((el = ev.target.closest('[data-menu-naik],[data-menu-turun]'))) {
        var i = Number(el.dataset.menuNaik !== undefined ? el.dataset.menuNaik : el.dataset.menuTurun);
        var j = el.dataset.menuNaik !== undefined ? i - 1 : i + 1;
        var tmp = menu[i]; menu[i] = menu[j]; menu[j] = tmp;
        t2.menu = menu.map(function (m) { return {k: m.k, tampil: m.tampil}; }); ulang(); return;
      }
      if ((el = ev.target.closest('[data-menu-saklar]'))) {
        t2.menu = menu.map(function (m) { return {k: m.k, tampil: m.k === el.dataset.menuSaklar ? !m.tampil : m.tampil}; }); ulang(); return;
      }
      if ((el = ev.target.closest('[data-form]'))) { simpan('formTampilan', el.dataset.form); ulang(); return; }
      var tab = tabDariKunci(formAktif);
      var urut = bidangUrut(tab, t2);
      var f = (t2.form = t2.form || {})[formAktif] = t2.form[formAktif] || {urutan: [], sembunyi: []};
      if ((el = ev.target.closest('[data-bidang-naik],[data-bidang-turun]'))) {
        var a = Number(el.dataset.bidangNaik !== undefined ? el.dataset.bidangNaik : el.dataset.bidangTurun);
        var c = el.dataset.bidangNaik !== undefined ? a - 1 : a + 1;
        var s = urut[a]; urut[a] = urut[c]; urut[c] = s;
        f.urutan = urut.map(function (x) { return kunciB(x.b); }); ulang(); return;
      }
      if ((el = ev.target.closest('[data-bidang-saklar]'))) {
        var kb = el.dataset.bidangSaklar;
        f.sembunyi = f.sembunyi || [];
        var ix = f.sembunyi.indexOf(kb);
        if (ix >= 0) f.sembunyi.splice(ix, 1); else f.sembunyi.push(kb);
        ulang();
      }
    });
    if (!pusat) return;
    // Nama & logo disimpan terpisah dari warna/tata letak.
    var tombolIdentitas = document.getElementById('simpan-identitas');
    document.getElementById('nama-aplikasi').addEventListener('input', function (ev) {
      namaBaru = ev.target.value; tombolIdentitas.disabled = false;
    });
    document.getElementById('logo-bawaan').addEventListener('click', function () { logoBaru = ''; ulang(); });
    document.getElementById('berkas-logo').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      perkecilGambar(f, function (data) {
        if (!data) { toast('Gambar tidak bisa dibaca. Coba gambar lain (PNG atau JPG).'); return; }
        logoBaru = data; ulang();
      });
    });
    tombolIdentitas.addEventListener('click', function () {
      var nama = String(namaBaru !== null ? namaBaru : namaApp()).trim();
      if (!nama) { toast('Nama aplikasi tidak boleh kosong.'); return; }
      var data = {namaAplikasi: nama};
      if (logoBaru !== null) data.logo = logoBaru;
      tombolIdentitas.disabled = true; tombolIdentitas.textContent = 'Menyimpan…';
      panggil('tampilanSimpan', data).then(function (r) {
        if (!r.ok) { tombolIdentitas.disabled = false; tombolIdentitas.textContent = 'Simpan nama & logo'; toast(r.galat || 'Gagal menyimpan.'); return; }
        if (konfig && konfig.pengaturan) konfig.pengaturan.namaAplikasi = nama;
        simpan('namaApp', nama); simpan('konfig', konfig);
        if (logoBaru !== null) {
          if (logoBaru) simpan('logo', logoBaru); else buang('logo');
          simpan('logoTanda', r.logoTanda || '');
        }
        namaBaru = null; logoBaru = null;
        toast('Nama & logo disimpan. HP lain ikut berubah saat aplikasinya dibuka.', 4000);
        if (location.hash === '#/tampilan') ulang();
      }, function (e) {
        tombolIdentitas.disabled = false; tombolIdentitas.textContent = 'Simpan nama & logo';
        toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message);
      });
    });
    document.getElementById('tampilan-bawaan').addEventListener('click', function () {
      if (!confirm('Kembalikan warna, ukuran, urutan menu, dan tata letak formulir ke bawaan? Belum tersimpan sampai menekan Simpan.')) return;
      drafTampilan = salin(TAMPILAN_BAWAAN); ulang();
    });
    document.getElementById('tampilan-simpan').addEventListener('click', function () {
      var tombol = this;
      tombol.disabled = true; tombol.textContent = 'Menyimpan…';
      var data = salin(drafTampilan);
      panggil('tampilanSimpan', {tampilan: data}).then(function (r) {
        if (!r.ok) { tombol.disabled = false; tombol.textContent = 'Simpan untuk semua'; toast(r.galat || 'Gagal menyimpan.'); return; }
        konfig.tampilan = data; simpan('konfig', konfig);
        toast('Tampilan disimpan. HP lain ikut berubah saat aplikasinya dibuka.', 4000);
        if (location.hash === '#/tampilan') ulang();
      }, function (e) {
        tombol.disabled = false; tombol.textContent = 'Simpan untuk semua';
        toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message);
      });
    });
  }

  // ------------------------------------------------------------ layar: batas peringatan
  // Angkanya disimpan di Google Sheet (tab Pengaturan dan Dashboard), jadi Dashboard dan aplikasi selalu sama.
  var BATAS_UI = [
    {judul: 'Produksi', isi: [
      {k: 'hargaBahan', l: 'Harga bahan naik lebih dari (%)', bantuan: 'Harga bahan per kg minggu ini dibanding rata-rata 4 minggu sebelumnya.'},
      {k: 'rendemen', l: 'Rendemen turun lebih dari (%)', bantuan: 'Rendemen 4 minggu terakhir dibanding 4 minggu sebelumnya.'},
      {k: 'ketelKosong', l: 'Hari ketel kosong dalam seminggu', bantuan: 'Peringatan muncul kalau hari kosong di minggu berjalan sudah sebanyak ini.'}
    ]},
    {judul: 'Keuangan', isi: [
      {k: 'periodeLaba', l: 'Laba usaha dihitung untuk', pilih: [1, 2, 3, 4],
        bantuan: 'Disarankan 4 minggu: penjualan tidak datang tiap minggu, jadi laba 1 minggu sering minus padahal usaha tidak rugi.'},
      {k: 'laba', l: 'Peringatan kalau laba di bawah (Rp)', bantuan: '0 = peringatan muncul saat rugi.'},
      {k: 'jatahKeluarga', l: 'Jatah keluarga & pribadi per bulan (Rp)', bantuan: 'Mulai 80% dari jatah sudah ada catatan. Dikosongkan = peringatan ini mati.'},
      {k: 'belumDibayar', l: 'Penjualan belum dibayar lebih dari (Rp)', bantuan: '0 = setiap penjualan yang belum dibayar diingatkan untuk ditagih.'},
      {k: 'kasTanpaKategori', l: 'Catatan kas tanpa kategori lebih dari', bantuan: '0 = setiap catatan kas tanpa kategori diingatkan.'}
    ]},
    {judul: 'Pembeli', isi: [
      {k: 'pangsa', l: 'Satu pembeli lebih dari (%) penjualan', bantuan: 'Mengingatkan risiko bergantung pada satu pembeli. Jangan dinaikkan hanya supaya peringatannya hilang.'},
      {k: 'periodePangsa', l: 'Dihitung dari penjualan berapa hari terakhir'}
    ]},
    {judul: 'Catatan', isi: [
      {k: 'keterangan', l: 'Keterangan tidak biasa (14 hari) lebih dari', bantuan: '0 = selalu diingatkan untuk dibaca kalau ada keterangan.'}
    ]}
  ];
  function nilaiBatasKeDraf(b) {
    if (b.nilai === null || b.nilai === undefined) return '';
    if (b.k === 'periodeLaba') return b.nilai + ' minggu';
    if (b.jenis === 'persen') return String(b.nilai).replace('.', ',');
    return String(b.nilai);
  }
  function bidangBatas(u, b) {
    var x = {h: u.k, label: u.l, bantuan: u.bantuan, wajib: !b.bolehKosong};
    if (u.pilih) { x.j = 'pilih'; x.opsi = u.pilih.map(function (n) { return n + ' minggu'; }); }
    else x.j = b.jenis === 'rupiah' ? 'rupiah' : (b.jenis === 'persen' ? 'desimal' : 'angka');
    return x;
  }
  function htmlStatusBatas(s) {
    if (!s || !s.hal) return '';
    var kelas = s.status === 'Aman' ? 'aman' : (s.status === 'ISI' || s.status === 'BACA' ? 'baca' : (s.status ? 'perlu' : 'netral'));
    return '<div class="status-batas"><span class="chip-status ' + kelas + '">' + esc(s.status || '–') + '</span><span>' + esc(s.hal) +
      (s.nilai ? ': <b>' + esc(s.nilai) + '</b>' : '') + '</span></div>';
  }

  function layarBatas() {
    if (!admin()) { location.hash = '#/'; return; }
    kerangka('Batas peringatan', 'Kapan peringatan di Ringkasan muncul', '<div id="isi-batas"><div class="memuat">Memuat…</div></div>', {kembali: '#/kelola', tanpaNav: true, lebar: 'form'});
    var data = null, bidang = [];
    var tulis = function () {
      var el = document.getElementById('isi-batas');
      if (!el) return;
      var per = {};
      data.forEach(function (b) { per[b.k] = b; });
      var draf = {}, sudahStatus = {};
      bidang = [];
      var html = BATAS_UI.map(function (g) {
        return '<div class="kartu"><h2>' + esc(g.judul) + '</h2>' + g.isi.map(function (u) {
          var b = per[u.k];
          if (!b) return '';
          var st = sudahStatus[b.sekarang.hal] ? '' : htmlStatusBatas(b.sekarang);
          sudahStatus[b.sekarang.hal] = true;
          if (b.rusak) return st + '<div class="bidang"><span class="label">' + esc(u.l) + '</span><div class="galat-kartu">' + esc(b.rusak) + '</div></div>';
          var x = bidangBatas(u, b);
          bidang.push(x);
          draf[u.k] = nilaiBatasKeDraf(b);
          return st + htmlBidang(x, bidang.length - 1, draf, 'p');
        }).join('') + '</div>';
      }).join('');
      el.innerHTML = '<form novalidate id="form-batas">' + html + '</form>' +
        '<button class="tombol utama penuh" id="simpan-batas" style="margin-top:4px">Simpan batas</button>' +
        '<p class="redup" style="font-size:.8125rem;margin-top:12px">Batas ini disimpan di Google Sheet (tab Pengaturan dan Dashboard), jadi Dashboard dan aplikasi selalu memakai angka yang sama.</p>';
      var form = document.getElementById('form-batas');
      pasangFormDinamis(form);
      document.getElementById('simpan-batas').addEventListener('click', function () { simpanBatas(form); });
    };
    var simpanBatas = function (form) {
      var h = bacaIsian(bidang, false, 'p', form);
      var salah = h.salah.slice();
      var kirim = {}, ada = false;
      bidang.forEach(function (b) {
        var lama = data.filter(function (x) { return x.k === b.h; })[0];
        var v = h.nilai[b.h];
        if (b.h === 'periodeLaba' && v) v = parseInt(v, 10);
        if (v === undefined) v = '';
        if (v !== '' && (v < lama.min || v > lama.maks)) {
          salah.push([b.h, 'Isi angka ' + lama.min + ' sampai ' + (lama.maks >= 1e9 ? 'berapa saja' : lama.maks) + '.']);
          return;
        }
        var awal = lama.nilai === null || lama.nilai === undefined ? '' : lama.nilai;
        if (v !== awal) { kirim[b.h] = v; ada = true; }
      });
      tandaiSalah(salah, form);
      if (salah.length) return;
      if (!ada) { toast('Tidak ada yang berubah.'); return; }
      var tombol = document.getElementById('simpan-batas');
      tombol.disabled = true; tombol.textContent = 'Menyimpan…';
      panggil('batasSimpan', {nilai: kirim}).then(function (r) {
        tombol.disabled = false; tombol.textContent = 'Simpan batas';
        if (!r.ok) {
          tandaiSalah(Object.keys(r.salah || {}).map(function (k) { return [k, r.salah[k]]; }), form);
          toast(r.galat || 'Gagal menyimpan.', 5000);
          return;
        }
        data = r.batas;
        ringkasanBasi();
        tulis();
        toast('Batas tersimpan. Peringatan di Ringkasan sudah memakai batas baru.', 4000);
      }, function (e) {
        tombol.disabled = false; tombol.textContent = 'Simpan batas';
        toast(e.jaringan ? 'Perlu sinyal untuk menyimpan.' : e.message, 5000);
      });
    };
    panggil('batas').then(function (r) {
      if (location.hash !== '#/batas') return;
      if (!r.ok) throw new Error(r.galat || 'Gagal memuat batas.');
      data = r.batas;
      tulis();
    }).catch(function (e) {
      var el = document.getElementById('isi-batas');
      if (el) el.innerHTML = '<div class="galat-kartu">' + esc(e.jaringan ? 'Perlu sinyal untuk memuat batas peringatan.' : (/tidak dikenal/i.test(e.message) ?
        'Apps Script belum diperbarui. Perbarui dulu (Terapkan › Versi baru), lalu buka lagi.' : e.message)) + '</div>';
    });
  }

  // ------------------------------------------------------------ router
  function tampilkan() {
    var tirai = document.querySelector('.tirai'); if (tirai) tirai.remove();
    segarkanLayar = null; layarBasi = false;
    var h = location.hash || '#/';
    var bagian = h.replace(/^#\/?/, '').split('/');
    if (bagian[0] !== 'tampilan') { drafTampilan = null; namaBaru = null; logoBaru = null; }
    if (bagian[0] !== 'ubah' && bagian[0] !== 'terbaru') posisiRiwayat = null;
    terapkanTampilan();
    if (!sesi) { layarMasuk(); return; }
    if (akses().wajibGanti && bagian[0] !== 'sandi') { location.hash = '#/sandi'; return; }
    switch (bagian[0]) {
      case 'isi': layarIsi(bagian[1], null, bagian[2]); break;
      case 'uang': layarUang(); break;
      case 'ubah':
        if (sedangDiubah && admin()) layarIsi(bagian[1], sedangDiubah); else location.hash = '#/terbaru/' + (bagian[1] || '');
        break;
      case 'terbaru': layarTerbaru(bagian[1]); break;
      case 'ringkasan': layarRingkasan(); break;
      case 'antrian': layarAntrian(); break;
      case 'akun': layarAkun(); break;
      case 'sandi': layarSandi(); break;
      case 'kelola': if (bagian[1]) layarMaster(bagian[1]); else layarKelola(); break;
      case 'pengguna': layarPengguna(); break;
      case 'tampilan': layarTampilan(); break;
      case 'batas': layarBatas(); break;
      case 'bon': layarBon(); break;
      case 'pembeli': layarPembeli(); break;
      case 'suplier': layarSuplier(); break;
      default: layarBeranda();
    }
  }

  document.addEventListener('click', function (ev) {
    var angka = ev.target.closest('[data-angka]');
    if (angka) { bukaRincianAngka(angka.dataset.angka, angka.dataset.id, angka.dataset.jenis); return; }
    var slip = ev.target.closest('[data-slip]');
    if (slip) { ev.preventDefault(); bukaSlip(slip.dataset.slip, slip.dataset.slipNama || ''); return; }
    var el = ev.target.closest('[data-ke]');
    if (el) { ev.preventDefault(); location.hash = el.dataset.ke; }
  });
  document.addEventListener('keydown', function (ev) {
    var angka = (ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('[data-angka]');
    if (angka) { ev.preventDefault(); bukaRincianAngka(angka.dataset.angka, angka.dataset.id, angka.dataset.jenis); }
  });
  window.addEventListener('hashchange', tampilkan);
  window.addEventListener('online', function () { perbaruiStatus(); kirimAntrian().then(function () { sinkronLatar(); }); });
  window.addEventListener('offline', perbaruiStatus);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) kirimAntrian().then(function () { sinkronLatar(); }); });
  setInterval(function () { if (antrian.length) kirimAntrian(); }, 30000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); promptPasang = e; });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* tetap jalan tanpa offline */ });
    // Aplikasi dibuka dari salinan di HP; kalau di belakang ternyata ada versi baru, tawarkan untuk langsung dipakai.
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (!ev.data || ev.data.jenis !== 'versiBaru' || document.getElementById('versi-baru')) return;
      var bar = document.createElement('div');
      bar.id = 'versi-baru';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<span>Versi baru aplikasi sudah siap.</span><button type="button" class="tombol utama">Pakai sekarang</button>' +
        '<button type="button" class="tombol-tutup" aria-label="Nanti saja">×</button>';
      bar.addEventListener('click', function (e) {
        if (e.target.closest('.tombol-tutup')) { bar.remove(); return; }
        if (e.target.closest('.tombol')) location.reload();
      });
      document.body.appendChild(bar);
    });
  }

  if (sesi && bisaBanyak() && !akses().wajibGanti) {
    // Satu permintaan untuk config, ringkasan, dan uang (Beranda di bawah memakai permintaan yang sama).
    konfigJalanAwal = muatSekaligus({konfig: true, ringkasan: true, uang: true});
  }
  tampilkan();
  if (sesi) {
    (konfigJalanAwal || muatKonfig()).then(function () {
      var h = location.hash;
      if (!h || h === '#/' || (h.indexOf('#/isi/') === 0 && !document.getElementById('formulir'))) tampilkan();
      // Sesudah Beranda termuat: semua riwayat dll. diperbarui di belakang.
      setTimeout(function () { kirimAntrian().then(function () { sinkronLatar(); }); }, 1500);
    }, function () { /* pakai data tersimpan */ });
    kirimAntrian();
  }

  // Untuk pengujian otomatis.
  window.__sembada = {kanvasSlip: kanvasSlip, barisSlip: barisSlip, teksSlip: teksSlip, bytesSlip: bytesSlip, asciiSaja: asciiSaja, upahSuling: upahSuling, susunProduksi: susunProduksi, susunAbsensi: susunAbsensi, angkaDesimal: angkaDesimal, campur: campur, teksDi: teksDi};
})();
