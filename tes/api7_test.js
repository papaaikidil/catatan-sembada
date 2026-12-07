// Uji logika api.gs versi 7 dengan Google Sheet tiruan. Jalankan: node tes/api7_test.js
const assert = require('assert');
const fs = require('fs');
const { muat, tgl, isDate, formatTanggal, buatSheet } = require('./tiruan7');
const { buatData, isoHari } = require('./data_sembada');
const J = o => JSON.parse(JSON.stringify(o));
let langkah = 0;
const cek = nama => { langkah++; console.log('  ✓ ' + nama); };

// ------------------------------------------------------------------ 0. Tidak ada nama ganda dengan file Apps Script lain
const nama = {};
['Kode.gs', 'urut_otomatis.gs', 'ubah_kondisi_bahan.gs', 'api.gs'].forEach(f => {
  const isi = fs.readFileSync(__dirname + '/../apps-script/' + f, 'utf8');
  const re = /^(?:function\s+([A-Za-z0-9_$]+)|var\s+([A-Za-z0-9_$]+))/gm;
  let m;
  while ((m = re.exec(isi))) {
    const n = m[1] || m[2];
    assert.ok(!nama[n] || nama[n] === f, 'Nama ganda "' + n + '" di ' + f + ' dan ' + nama[n]);
    nama[n] = f;
  }
});
cek('tidak ada fungsi/variabel ganda dengan Kode.gs, urut_otomatis.gs, ubah_kondisi_bahan.gs');

const sheets = buatData();
const { ctx, ss, panggil, props, cache } = muat(sheets);
// urutkanTab_ tiruan: urutkan kolom isian (B..) berdasarkan Tanggal lalu Timestamp, terbaru di atas.
ctx.urutkanTab_ = sh => {
  const info = ctx.kolomForm_(sh);
  const akhir = sh.getLastRow();
  if (akhir >= 3) sh.getRange(2, 2, akhir - 1, info.kepala.length).sort([{ column: 3, ascending: false }, { column: 2, ascending: false }]);
};
const waktuMs = v => isDate(v) ? v.getTime() : 0;
const hariIni = isoHari(0), kemarin = isoHari(-1), lusa = isoHari(-2), besok = isoHari(1);
const objek = n => { const sh = sheets[n]; const k = sh.data[0]; return sh.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)).map(r => Object.fromEntries(k.map((h, j) => [h, r[j] === undefined ? '' : r[j]]))); };

// ------------------------------------------------------------------ 1. Masuk
let r = panggil({ aksi: 'masuk', pin: '250610' });
assert.strictEqual(r.kode, 'PERBARUI', 'aplikasi lama (PIN) diminta memperbarui');
assert.ok(!sheets['Akun Aplikasi'], 'akun belum dibuat sebelum ada yang masuk');
r = panggil({ aksi: 'masuk', pengguna: 'Wildan', sandi: '250610' });
assert.strictEqual(r.ok, true, JSON.stringify(r));
let tokPemilik = r.token;
assert.strictEqual(r.akses.pemilik, true); assert.strictEqual(r.akses.admin, true); assert.strictEqual(r.akses.nama, 'Mas Wildan');
assert.strictEqual(r.akses.tab.length, 7); assert.strictEqual(r.versiApi, 7);
const akun = objek('Akun Aplikasi');
assert.deepStrictEqual(akun.map(a => a['Nama pengguna']), ['wildan', 'rofik', 'pakmuh', 'romadi', 'eko', 'pakgatot'], 'PIN bersama tidak dibuatkan akun');
assert.deepStrictEqual(akun.map(a => a['Boleh mengisi']), ['Semua', 'Ambil Bahan', 'Ambil Bahan', 'Ambil Bahan', 'Produksi Suling', 'Produksi Suling']);
assert.ok(akun.every(a => a['Sandi (terenkripsi)'] && a['Garam'] && !/^\d+$/.test(a['Sandi (terenkripsi)'])), 'sandi terenkripsi');
assert.ok(!JSON.stringify(sheets['Akun Aplikasi'].data).includes('5420'), 'PIN tidak tersimpan terbuka');
assert.deepStrictEqual(J(sheets['Pengguna'].data[2]), ['Rofik', '5420', 'Pekerja', 'Ambil Bahan', 'Rofik', 'Ya', ''], 'tab Pengguna lama tidak diubah');
cek('akun dibuat dari PIN lama: wildan, rofik, pakmuh, romadi, eko, pakgatot');

r = panggil({ aksi: 'masuk', pengguna: 'rofik', sandi: '5420' });
assert.ok(r.ok); const tokRofik = r.token;
assert.deepStrictEqual(J(r.akses.tab), ['Ambil Bahan']); assert.strictEqual(r.akses.admin, false);
r = panggil({ aksi: 'masuk', pengguna: 'eko', sandi: '9937' });
assert.ok(r.ok); const tokEko = r.token;
assert.deepStrictEqual(J(r.akses.tab), ['Produksi Suling', 'Laporan Suling'], 'akses Produksi Suling lama = boleh mengisi Laporan Suling');
for (let i = 0; i < 5; i++) assert.strictEqual(panggil({ aksi: 'masuk', pengguna: 'romadi', sandi: '0000' }).kode, 'SALAH');
assert.strictEqual(panggil({ aksi: 'masuk', pengguna: 'romadi', sandi: '1508' }).kode, 'KUNCI', 'dikunci setelah 5 kali salah');
assert.strictEqual(panggil({ aksi: 'config', token: 'palsu' }).kode, 'SESI');
cek('masuk dengan nama pengguna + sandi, salah 5x dikunci, token palsu ditolak');

// ------------------------------------------------------------------ 2. Config
r = panggil({ aksi: 'config', token: tokPemilik });
assert.ok(r.ok, JSON.stringify(r));
assert.deepStrictEqual(r.master['Alat Suling'].map(m => m.nilai['Nama alat']), ['Ketel 1']);
assert.deepStrictEqual(r.master['Karyawan'].map(m => m.nilai['Nama']), ['Rofik', 'Pak Muh', 'Mas Romadi', 'Eko & Pak Gatot']);
assert.strictEqual(r.master['Karyawan'][3].nilai['Alat'], 'Ketel 1');
assert.strictEqual(r.master['Tarif Upah'].length, 10);
assert.strictEqual(r.master['Tarif Upah'][5].nilai['Jumlah sulingan'], 2);
assert.deepStrictEqual(r.master['Pilihan'].filter(m => m.nilai['Daftar'] === 'Daerah').map(m => m.nilai['Pilihan']), ['Aryojeding', 'Banjarejo', 'Plosokerep', 'Tanen']);
assert.deepStrictEqual(r.master['Pilihan'].filter(m => m.nilai['Daftar'] === 'Kerja lain untuk').length, 4);
assert.deepStrictEqual(r.master['Produk'].map(m => [m.nilai['Produk'], m.nilai['Satuan'], m.nilai['Harga biasa (Rp)']]),
  [['Minyak jeruk purut (campur)', 'kg', 600000], ['Minyak batang jeruk purut', 'kg', ''], ['Hidrosol', 'liter', '']]);
assert.deepStrictEqual(r.master['Kategori Kas'].map(m => m.nilai['Kategori']), ['Bensin & servis pikap', 'Proyek bangunan', 'Keluarga & pribadi', 'Pinjaman masuk', 'Bayar hutang', 'Bon pekerja (dipinjamkan)', 'Pelunasan bon pekerja']);
assert.deepStrictEqual(J(r.skema['Karyawan'].kolom[1].opsi), ['Pengumpul', 'Tim suling']);
assert.ok(r.skema['Pilihan'].hapus && !r.skema['Karyawan'].hapus && r.skema['Karyawan'].keluar);
assert.strictEqual(r.pengaturan.namaAplikasi, 'Catatan Sembada');
r = panggil({ aksi: 'config', token: tokRofik });
assert.strictEqual(r.skema, null, 'skema hanya untuk yang boleh mengatur');
cek('config: data induk dibaca dari tab Karyawan, Alat Suling, Tarif Upah, Daftar');

// ------------------------------------------------------------------ 3. Simpan Ambil Bahan (umum)
const ambilAwal = sheets['Ambil Bahan'].data.length;
const isiAmbil = { 'Tanggal': hariIni, 'Pengumpul': ['Rofik', 'Pak Muh'], 'Daerah': ['Tanen', 'Gilang'], 'Kondisi bahan': 'Segar semua',
  'Berat bahan (kg)': 1075, 'Uang dibawa (Rp)': 550000, 'Uang sisa (Rp)': 40000, 'Biaya lain di jalan (Rp)': 10000, 'Keterangan': ' hujan ' };
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Ambil Bahan', id: 'a1', nilai: isiAmbil });
assert.strictEqual(r.ok, true, JSON.stringify(r));
assert.strictEqual(sheets['Ambil Bahan'].data.length, ambilAwal + 1);
let ab = objek('Ambil Bahan')[0];
assert.strictEqual(ab['Pengumpul'], 'Rofik, Pak Muh'); assert.strictEqual(ab['Keterangan'], 'hujan'); assert.ok(isDate(ab['Tanggal']));
assert.strictEqual(ab['Uang beli bahan (Rp)'], '', 'kolom rumus tidak ditulis');
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Ambil Bahan', id: 'a1', nilai: isiAmbil });
assert.strictEqual(r.dobel, true); assert.strictEqual(sheets['Ambil Bahan'].data.length, ambilAwal + 1, 'kirim ulang tidak dobel');
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Ambil Bahan', id: 'a2', nilai: Object.assign({}, isiAmbil, { 'Tanggal': isoHari(31) }) });
assert.ok(/paling jauh 30 hari/.test(r.galat), 'lebih dari 30 hari ke depan ditolak: ' + r.galat);
// Tanggal besok boleh (isi untuk hari berikutnya). Baris uji dibuang lagi supaya data uji berikutnya tetap sama.
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Ambil Bahan', id: 'a2b', nilai: Object.assign({}, isiAmbil, { 'Tanggal': besok }) });
assert.ok(r.ok, 'tanggal besok boleh: ' + JSON.stringify(r));
{ const shA = sheets['Ambil Bahan']; const j = shA.data.findIndex(x => isDate(x[2]) && formatTanggal(x[2], 'yyyy-MM-dd') === besok); assert.ok(j > 0); shA.data.splice(j, 1); }
r = panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'ab-depan', nilai: { 'Tanggal': isoHari(40) }, baris: [{ 'Nama': 'Rofik', 'Pekerjaan': '1 trip' }] });
assert.ok(/paling jauh 30 hari/.test(r.galat), 'absensi 40 hari lagi ditolak: ' + JSON.stringify(r));
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Ambil Bahan', id: 'a3', nilai: { 'Tanggal': hariIni, 'Kolom aneh': 1 } });
assert.ok(/Kolom aneh/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokRofik, tab: 'Kas', id: 'a4', nilai: { 'Tanggal': hariIni } });
assert.ok(/tidak boleh mengisi Kas/.test(r.galat));
assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === 'Tambah' && x[2] === 'Ambil Bahan' && x[6] === 'Rofik'), 'dicatat di Log siapa yang mengisi');
cek('simpan Ambil Bahan: tidak dobel, tanggal besok boleh, lebih dari 30 hari ditolak, kolom asing ditolak, hak akses dicek');

// ------------------------------------------------------------------ 4. Produksi Suling
assert.ok(!sheets['Produksi Suling']);
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p1', nilai: { 'Tanggal': hariIni, 'Keterangan': 'lancar' },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 2, 'Operator': 'Eko & Pak Gatot', 'Kondisi alat': 'Normal' }] });
assert.strictEqual(r.ok, true, JSON.stringify(r));
let ps = objek('Produksi Suling');
assert.deepStrictEqual(sheets['Produksi Suling'].data[0], ['(rumus)', 'Timestamp', 'Tanggal', 'Alat suling', 'Operator', 'Jumlah sulingan', 'Kondisi alat',
  'Keterangan', 'Upah (Rp)', 'Diisi oleh', 'ID', 'ID isian']);
assert.strictEqual(ps.length, 1); assert.strictEqual(ps[0]['Upah (Rp)'], 180000); assert.strictEqual(ps[0]['Diisi oleh'], 'Eko');
assert.strictEqual(ps[0]['ID'], 'p1-1'); assert.strictEqual(ps[0]['ID isian'], 'p1');
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p2', nilai: { 'Tanggal': hariIni },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 3, 'Operator': 'Eko & Pak Gatot' }] });
assert.strictEqual(r.kode, 'SUDAH'); assert.ok(/sudah tercatat 2 sulingan/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p3', nilai: { 'Tanggal': hariIni },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 2, 'Operator': 'Eko & Pak Gatot' }] });
assert.strictEqual(r.dobel, true, 'isian sama persis dilewati');
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p4', nilai: { 'Tanggal': kemarin },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 4, 'Operator': 'Eko & Pak Gatot' }] });
assert.ok(r.ok);
ps = objek('Produksi Suling');
assert.strictEqual(ps[1]['Upah (Rp)'], 295000 + 90000, '4x = tarif 3x + 1x');
assert.strictEqual(formatTanggal(ps[0]['Tanggal'], 'yyyy-MM-dd'), hariIni, 'urut: tanggal terbaru di atas');
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p5', nilai: { 'Tanggal': lusa },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 1 }] });
assert.ok(/operator/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p6', nilai: { 'Tanggal': lusa },
  baris: [{ 'Alat suling': 'Ketel 9', 'Jumlah sulingan': 0 }] });
assert.ok(/tidak dikenal/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p7', nilai: { 'Tanggal': isoHari(-3) },
  baris: [{ 'Alat suling': 'Ketel 1', 'Jumlah sulingan': 0, 'Kondisi alat': 'Ketel bocor' }] });
assert.ok(r.ok, 'alat tidak jalan (0) boleh tanpa operator');
assert.strictEqual(objek('Produksi Suling')[2]['Upah (Rp)'], 0);
cek('Produksi Suling: tab dibuat, upah dari tarif 1x/2x/3x, bentrok & dobel dicek, urut tanggal');

// ------------------------------------------------------------------ 5. Absensi (satu orang untuk semua)
const ahAwal = objek('Absensi Harian').length;
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Absensi', id: 'b0', nilai: { 'Tanggal': hariIni }, baris: [{ 'Nama': 'Rofik', 'Pekerjaan': '1 trip' }] });
assert.ok(/tidak boleh mengisi Absensi/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'b1', nilai: { 'Tanggal': hariIni, 'Keterangan': 'hujan sore' }, baris: [
  { 'Nama': 'Rofik', 'Pekerjaan': '1 trip' },
  { 'Nama': 'Pak Muh', 'Pekerjaan': 'Harian kenek', 'Pekerjaan lain': 'tambal kolam', 'Upah kerja lain (Rp)': 50000, 'Kerja lain untuk': 'Proyek bangunan & lainnya' },
  { 'Nama': 'Mas Romadi', 'Pekerjaan lain': 'angkut kayu', 'Upah kerja lain (Rp)': 70000, 'Kerja lain untuk': 'Perawatan alat suling' },
  { 'Nama': 'Eko & Pak Gatot', 'Pekerjaan': 'Nyuling (upah dari produksi)' }] });
assert.strictEqual(r.ok, true, JSON.stringify(r)); assert.strictEqual(r.ditambah, 5);
let ah = objek('Absensi Harian').filter(x => formatTanggal(x['Tanggal'], 'yyyy-MM-dd') === hariIni);
const baris = n => ah.filter(x => x['Nama'] === n);
assert.strictEqual(baris('Rofik')[0]['Upah (Rp)'], 76000); assert.strictEqual(baris('Rofik')[0]['Pos upah'], 'Pengumpulan');
assert.strictEqual(baris('Pak Muh').length, 2);
const lainMuh = baris('Pak Muh').find(x => x['Pekerjaan'] === 'Kerja lain');
assert.strictEqual(lainMuh['Upah (Rp)'], 50000); assert.strictEqual(lainMuh['Pekerjaan lain'], 'tambal kolam'); assert.strictEqual(lainMuh['Pos upah'], 'Harian & lain');
assert.strictEqual(baris('Mas Romadi')[0]['Pos upah'], 'Perawatan alat');
const ekoAbs = baris('Eko & Pak Gatot')[0];
assert.strictEqual(ekoAbs['Upah (Rp)'], 0); assert.strictEqual(ekoAbs['Jumlah sulingan'], 0); assert.strictEqual(ekoAbs['Alat'], 'Ketel 1');
assert.ok(ah.every(x => x['Diisi oleh'] === 'Mas Wildan' && x['Keterangan'] === 'hujan sore' && x['Tim']));
r = panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'b2', nilai: { 'Tanggal': hariIni }, baris: [{ 'Nama': 'Rofik', 'Pekerjaan': '2 trip' }] });
assert.strictEqual(r.kode, 'SUDAH'); assert.ok(/Rofik sudah tercatat "1 trip"/.test(r.galat));
r = panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'b3', nilai: { 'Tanggal': hariIni }, baris: [{ 'Nama': 'Rofik', 'Pekerjaan': '3x suling' }] });
assert.ok(/bukan pilihan untuk Pengumpul/.test(r.galat));
// Antrian lama dari aplikasi versi 2 (sebelum diperbarui) tetap diterima.
r = panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'b4', nilai: { 'Tanggal': kemarin, 'Keterangan': '',
  baris: [{ nama: 'Rofik', pekerjaan: '2 trip', alat: '', upah: 0 }] } });
assert.ok(r.ok, JSON.stringify(r));
assert.strictEqual(objek('Absensi Harian').length, ahAwal + 6);
cek('Absensi: satu isian untuk semua orang, kerja lain jadi baris sendiri, bentrok dicek, antrian versi lama diterima');

// ------------------------------------------------------------------ 6. Riwayat, ubah, hapus
r = panggil({ aksi: 'terbaru', token: tokPemilik, tab: 'Absensi', n: 60 });
assert.ok(r.ok); assert.strictEqual(r.total, ahAwal + 6);
assert.ok(r.data[0].nilai['Tanggal'] === hariIni && /^r\d+\|/.test(r.data[0].id));
assert.ok(r.kepala.includes('Pekerjaan') && r.kepala.includes('Diisi oleh'));
let dRofik = r.data.find(d => d.nilai['Nama'] === 'Rofik' && d.nilai['Tanggal'] === hariIni);
// Catatan baru masuk dulu (nomor baris bergeser), lalu ubah tetap kena baris yang benar.
panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Absensi', id: 'b5', nilai: { 'Tanggal': isoHari(-5) }, baris: [{ 'Nama': 'Rofik', 'Pekerjaan': 'Libur' }] });
r = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Absensi', id: dRofik.id, nilai: { 'Tanggal': hariIni, 'Nama': 'Rofik', 'Pekerjaan': '2 trip',
  'Pekerjaan lain': '', 'Kerja lain untuk': '', 'Upah (Rp)': '', 'Keterangan': 'hujan sore' } });
assert.strictEqual(r.ok, true, JSON.stringify(r));
ah = objek('Absensi Harian').filter(x => formatTanggal(x['Tanggal'], 'yyyy-MM-dd') === hariIni && x['Nama'] === 'Rofik');
assert.strictEqual(ah.length, 1); assert.strictEqual(ah[0]['Upah (Rp)'], 126000); assert.ok(/diubah Mas Wildan/.test(ah[0]['Diisi oleh']));
r = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Absensi', id: dRofik.id, nilai: { 'Tanggal': hariIni, 'Nama': 'Rofik', 'Pekerjaan': '1 trip' } });
assert.strictEqual(r.kode, 'BERUBAH', 'tanda lama tidak cocok lagi');
r = panggil({ aksi: 'ubah', token: tokRofik, tab: 'Ambil Bahan', id: 'x', nilai: {} });
assert.ok(/Hanya pemilik/.test(r.galat));
r = panggil({ aksi: 'terbaru', token: tokPemilik, tab: 'Produksi Suling' });
assert.strictEqual(r.total, 3); assert.strictEqual(r.data[0].id, 'p1-1');
r = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Produksi Suling', id: 'p1-1', nilai: { 'Tanggal': hariIni, 'Alat suling': 'Ketel 1',
  'Operator': 'Eko & Pak Gatot', 'Jumlah sulingan': 3, 'Kondisi alat': 'Spiral bocor', 'Keterangan': 'lancar' } });
assert.ok(r.ok, JSON.stringify(r));
ps = objek('Produksi Suling').find(x => x['ID'] === 'p1-1');
assert.strictEqual(ps['Upah (Rp)'], 295000); assert.strictEqual(ps['Kondisi alat'], 'Spiral bocor'); assert.ok(/diubah/.test(ps['Diisi oleh']));
r = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Produksi Suling', id: 'p1-1', nilai: { 'Tanggal': kemarin } });
assert.ok(/sudah punya catatan lain/.test(r.galat));
r = panggil({ aksi: 'hapus', token: tokPemilik, tab: 'Produksi Suling', id: 'p7-1' });
assert.ok(r.ok); assert.strictEqual(objek('Produksi Suling').length, 2);
r = panggil({ aksi: 'terbaru', token: tokPemilik, tab: 'Kas' });
const dKas = r.data[0];
assert.strictEqual(dKas.nilai['Kategori'], 'Proyek bangunan'); assert.strictEqual(dKas.nilai['Arah'], 'Keluar');
r = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Kas', id: dKas.id, nilai: { 'Tanggal': kemarin, 'Kategori': 'Proyek bangunan', 'Jumlah (Rp)': 250000, 'Keterangan': 'service disel' } });
assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(objek('Kas')[0]['Jumlah (Rp)'], 250000);
r = panggil({ aksi: 'terbaru', token: tokPemilik, tab: 'Kas' });
r = panggil({ aksi: 'hapus', token: tokPemilik, tab: 'Kas', id: r.data[0].id });
assert.ok(r.ok); assert.strictEqual(objek('Kas').length, 0);
r = panggil({ aksi: 'terbaru', token: tokEko, tab: 'Produksi Suling' });
assert.ok(r.ok && r.data.length && r.data.every(d => d.nilai['Upah (Rp)'] === undefined) && !r.kepala.includes('Upah (Rp)'), 'tim suling tidak menerima angka upah');
assert.ok(panggil({ aksi: 'config', token: tokEko }).master['Tarif Upah'].every(m => m.nilai['Upah (Rp)'] === ''), 'tarif tanpa angka untuk tim suling');
assert.ok(panggil({ aksi: 'config', token: tokPemilik }).master['Tarif Upah'].some(m => m.nilai['Upah (Rp)'] > 0), 'pemilik tetap melihat tarif');
r = panggil({ aksi: 'terbaru', token: tokRofik, tab: 'Penjualan' });
assert.ok(/tidak boleh melihat/.test(r.galat));
cek('Riwayat, ubah, hapus: baris dicari lewat tanda isinya, upah dihitung ulang, Produksi lewat ID');

// ------------------------------------------------------------------ 7. Data induk
const simpanInduk = (tab, nilai, id) => panggil({ aksi: 'masterSimpan', token: tokPemilik, tab, id: id || '', nilai });
r = simpanInduk('Karyawan', { 'Nama': 'Pak Budi', 'Tim': 'Pengumpul', 'Alat': '', 'No HP': '0812', 'Catatan': '' });
assert.ok(r.ok, JSON.stringify(r));
assert.deepStrictEqual(J(sheets['Karyawan'].data[5].slice(0, 6)), ['Pak Budi', 'Pengumpul', '', 'Ya', '', '0812']);
assert.ok(/sudah ada/.test(simpanInduk('Karyawan', { 'Nama': 'pak budi', 'Tim': 'Pengumpul' }).galat));
assert.ok(/koma/.test(simpanInduk('Karyawan', { 'Nama': 'A, B', 'Tim': 'Pengumpul' }).galat));
assert.ok(/Alat Ketel 7/.test(simpanInduk('Karyawan', { 'Nama': 'Sri', 'Tim': 'Tim suling', 'Alat': 'Ketel 7' }).galat));
r = simpanInduk('Karyawan', { 'Nama': 'Pak Muhammad', 'Tim': 'Pengumpul', 'Alat': '', 'No HP': '', 'Catatan': '' }, 'Pak Muh');
assert.ok(r.ok); assert.ok(r.catatanDiganti >= 3, 'catatan lama ikut diganti: ' + r.catatanDiganti);
assert.ok(objek('Ambil Bahan').some(x => x['Pengumpul'] === 'Rofik, Pak Muhammad'));
assert.ok(!objek('Absensi Harian').some(x => x['Nama'] === 'Pak Muh'));
r = panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Karyawan', id: 'Pak Budi', aktif: false, tanggalKeluar: hariIni });
assert.ok(r.ok); assert.strictEqual(sheets['Karyawan'].data[5][3], 'Tidak'); assert.ok(isDate(sheets['Karyawan'].data[5][6]));
r = panggil({ aksi: 'masterUrut', token: tokPemilik, tab: 'Karyawan', ids: ['Eko & Pak Gatot', 'Rofik', 'Pak Muhammad', 'Mas Romadi'] });
assert.ok(r.ok);
assert.deepStrictEqual(sheets['Karyawan'].data.slice(1).map(x => x[0]), ['Eko & Pak Gatot', 'Rofik', 'Pak Muhammad', 'Mas Romadi', 'Pak Budi']);
assert.strictEqual(sheets['Karyawan'].data[1][2], 'Ketel 1'); assert.strictEqual(sheets['Karyawan'].data[1][4], 'Satu regu; upah dihitung untuk berdua.');
r = panggil({ aksi: 'config', token: tokRofik });
assert.ok(!r.master['Karyawan'].some(m => m.nilai['Nama'] === 'Pak Budi'), 'karyawan keluar tidak muncul untuk pencatat');
cek('Karyawan: tambah, ganti nama (catatan lama ikut), tandai keluar, urutkan');

assert.ok(simpanInduk('Alat Suling', { 'Nama alat': 'Ketel 2', 'Catatan': '' }).ok);
assert.ok(panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Alat Suling', id: 'Ketel 1', aktif: false }).ok);
assert.ok(/Minimal/.test(panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Alat Suling', id: 'Ketel 2', aktif: false }).galat));
assert.ok(panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Alat Suling', id: 'Ketel 1', aktif: true }).ok);
cek('Alat suling: tambah, nonaktif (minimal satu aktif)');

r = simpanInduk('Tarif Upah', { 'Pilihan': '4x suling', 'Untuk': 'Tim suling', 'Upah (Rp)': 380000, 'Jenis kerja': 'Penyulingan', 'Jumlah sulingan': 4 });
assert.ok(r.ok, JSON.stringify(r));
const tUpah = sheets['Tarif Upah'];
assert.deepStrictEqual(J(tUpah.data[11].slice(0, 5)), ['4x suling', 'Tim suling', 380000, 'Penyulingan', 4]);
assert.strictEqual(tUpah.data[11][8], 'Ya'); assert.strictEqual(tUpah.data[11][9], undefined, 'catatan kolom J tidak tersentuh');
assert.ok(tUpah.rumus['12,6'] && tUpah.rumus['12,8'], 'rumus F-H disalin ke baris baru');
assert.ok(/Jenis kerja tidak dikenal/.test(simpanInduk('Tarif Upah', { 'Pilihan': 'X', 'Untuk': 'Semua', 'Jenis kerja': 'Bebas' }).galat));
r = panggil({ aksi: 'simpan', token: tokEko, tab: 'Produksi Suling', id: 'p8', nilai: { 'Tanggal': isoHari(-4) },
  baris: [{ 'Alat suling': 'Ketel 2', 'Jumlah sulingan': 4, 'Operator': 'Eko & Pak Gatot' }] });
assert.strictEqual(objek('Produksi Suling').find(x => x['ID'] === 'p8-1')['Upah (Rp)'], 380000, 'tarif 4x baru langsung dipakai');
r = simpanInduk('Tarif Upah', { 'Pilihan': '2 trip pagi', 'Untuk': 'Pengumpul', 'Upah (Rp)': 126000, 'Jenis kerja': 'Pengumpulan', 'Jumlah sulingan': 0 }, '2 trip');
assert.ok(r.ok); assert.ok(r.catatanDiganti >= 1);
assert.ok(objek('Absensi Harian').some(x => x['Pekerjaan'] === '2 trip pagi'));
assert.ok(panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Tarif Upah', id: 'Harian 2 orang', aktif: false }).ok);
assert.strictEqual(tUpah.data[8][8], 'Tidak');
cek('Tarif upah: tambah (rumus ikut), ganti nama (absensi lama ikut), nonaktif');

r = simpanInduk('Pilihan', { 'Daftar': 'Daerah', 'Pilihan': 'Gilang' });
assert.ok(r.ok); assert.strictEqual(sheets['Daftar'].data[5][4], 'Gilang');
assert.ok(/sudah ada/.test(simpanInduk('Pilihan', { 'Daftar': 'Daerah', 'Pilihan': 'tanen' }).galat));
assert.ok(simpanInduk('Pilihan', { 'Daftar': 'Pembeli', 'Pilihan': 'Tanen' }).ok, 'nama sama di daftar lain boleh');
r = panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Pilihan', id: 'Daerah|Banjarejo', aktif: false });
assert.ok(r.ok && r.dihapus);
assert.deepStrictEqual(sheets['Daftar'].data.slice(1, 6).map(x => x[4]), ['Aryojeding', 'Plosokerep', 'Tanen', 'Gilang', '']);
assert.strictEqual(sheets['Daftar'].data[1][0], 'Rofik', 'kolom lain tidak tergeser');
r = panggil({ aksi: 'masterUrut', token: tokPemilik, tab: 'Pilihan', ids: ['Daerah|Tanen', 'Daerah|Aryojeding'] });
assert.deepStrictEqual(sheets['Daftar'].data.slice(1, 5).map(x => x[4]), ['Tanen', 'Aryojeding', 'Plosokerep', 'Gilang']);
r = simpanInduk('Pilihan', { 'Daftar': 'Kondisi alat', 'Pilihan': 'Gilang' }, 'Daerah|Gilang');
assert.ok(r.ok); assert.ok(sheets['Daftar'].data.some(x => x[8] === 'Gilang')); assert.ok(!sheets['Daftar'].data.some(x => x[4] === 'Gilang'));
cek('Daftar pilihan: tambah, hapus (kolom lain tidak tergeser), urutkan, pindah daftar');

r = simpanInduk('Produk', { 'Produk': 'Minyak premium', 'Satuan': 'kg', 'Dihitung sebagai minyak': 'Ya', 'Harga biasa (Rp)': 750000 });
assert.ok(r.ok); assert.deepStrictEqual(J(sheets['Daftar'].data[4].slice(12, 16)), ['Minyak premium', 'kg', 'Ya', 750000]);
r = panggil({ aksi: 'masterAktif', token: tokPemilik, tab: 'Produk', id: 'Hidrosol', aktif: false });
assert.ok(r.ok);
assert.deepStrictEqual(sheets['Daftar'].data.slice(1, 5).map(x => x[12]), ['Minyak jeruk purut (campur)', 'Minyak batang jeruk purut', 'Minyak premium', '']);
assert.strictEqual(sheets['Daftar'].data[3][15], 750000, 'harga ikut pindah bersama produknya');
r = simpanInduk('Kategori Kas', { 'Kategori': 'Bensin pikap', 'Arah': 'Keluar', 'Kelompok': 'Operasional usaha' }, 'Bensin & servis pikap');
assert.ok(r.ok);
const dataBaru = buatData({ tanpaHarga: true, tanpaAktif: true });
const m2 = muat(dataBaru);
const t2 = m2.panggil({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).token;
r = m2.panggil({ aksi: 'masterSimpan', token: t2, tab: 'Produk', id: 'Hidrosol', nilai: { 'Produk': 'Hidrosol', 'Satuan': 'liter', 'Dihitung sebagai minyak': 'Tidak', 'Harga biasa (Rp)': 25000 } });
assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(dataBaru['Daftar'].data[0][15], 'Harga biasa (Rp)', 'kolom harga dibuat tepat di kanan blok produk');
r = m2.panggil({ aksi: 'masterAktif', token: t2, tab: 'Tarif Upah', id: 'Libur', aktif: false });
assert.ok(r.ok); assert.strictEqual(dataBaru['Tarif Upah'].data[0][8], 'Aktif', 'kolom Aktif dibuat di kolom I yang kosong');
cek('Produk & kategori kas: tambah, hapus, kolom baru dibuat di tempat yang benar');

// ------------------------------------------------------------------ 8. Pengguna & sandi
r = panggil({ aksi: 'penggunaDaftar', token: tokRofik });
assert.ok(/Hanya pemilik/.test(r.galat));
r = panggil({ aksi: 'penggunaDaftar', token: tokPemilik });
assert.strictEqual(r.daftar.length, 6); assert.ok(r.daftar[0].saya); assert.strictEqual(r.daftar[0].boleh, 'Semua');
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, baru: true, pengguna: 'tata', nama: 'Tata', peran: 'Pencatat', boleh: ['Absensi', 'Kas'],
  mengatur: false, aktif: true, sandiBaru: '1234', wajibGanti: true });
assert.ok(r.ok, JSON.stringify(r));
r = panggil({ aksi: 'masuk', pengguna: 'tata', sandi: '1234' });
assert.ok(r.ok && r.akses.wajibGanti);
const tokTata = r.token;
assert.strictEqual(panggil({ aksi: 'simpan', token: tokTata, tab: 'Kas', nilai: {} }).kode, 'GANTI');
r = panggil({ aksi: 'sandiUbah', token: tokTata, sandiLama: '1234', sandiBaru: '12' });
assert.ok(/minimal 4/.test(r.galat));
r = panggil({ aksi: 'sandiUbah', token: tokTata, sandiLama: '1234', sandiBaru: 'kas2026' });
assert.ok(r.ok); assert.strictEqual(r.akses.wajibGanti, false);
assert.strictEqual(panggil({ aksi: 'config', token: tokTata }).kode, 'SESI', 'token lama tidak berlaku setelah ganti sandi');
assert.ok(panggil({ aksi: 'config', token: r.token }).ok);
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'wildan', nama: 'Mas Wildan', peran: 'Pencatat', boleh: 'Semua', aktif: true });
assert.ok(/minimal satu pemilik/.test(r.galat));
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'rofik', nama: 'Rofik', peran: 'Pencatat', boleh: ['Ambil Bahan'], aktif: false });
assert.ok(r.ok); assert.strictEqual(panggil({ aksi: 'config', token: tokRofik }).kode, 'SESI', 'akun nonaktif langsung keluar');
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'wildan', penggunaBaru: 'eko', nama: 'Mas Wildan', peran: 'Pemilik', boleh: 'Semua', aktif: true });
assert.ok(/sudah dipakai/.test(r.galat));
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'wildan', penggunaBaru: 'Mas Wildan', nama: 'Mas Wildan', peran: 'Pemilik', boleh: 'Semua', aktif: true });
assert.ok(/huruf kecil/.test(r.galat));
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'wildan', penggunaBaru: 'SKW.Wildan', nama: 'Mas Wildan', peran: 'Pemilik', boleh: 'Semua', mengatur: true, aktif: true });
assert.ok(r.ok && r.token && r.pengguna === 'skw.wildan', JSON.stringify(r));
assert.strictEqual(panggil({ aksi: 'config', token: tokPemilik }).kode, 'SESI', 'token dengan nama lama tidak berlaku');
tokPemilik = r.token;
assert.strictEqual(panggil({ aksi: 'config', token: tokPemilik }).akses.pengguna, 'skw.wildan', 'HP pemilik tetap masuk dengan sesi baru');
assert.strictEqual(panggil({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).kode, 'SALAH');
assert.ok(panggil({ aksi: 'masuk', pengguna: 'skw.wildan', sandi: '250610' }).ok, 'sandi tetap sama');
r = panggil({ aksi: 'penggunaSimpan', token: tokPemilik, pengguna: 'pakmuh', penggunaBaru: 'muh', nama: 'Pak Muh', peran: 'Pencatat', boleh: ['Ambil Bahan'], aktif: true });
assert.ok(r.ok && !r.token, 'ganti nama pengguna orang lain tidak memberi token');
assert.ok(panggil({ aksi: 'masuk', pengguna: 'muh', sandi: '9912' }).ok);
cek('Pengguna: daftar, tambah, wajib ganti sandi, sandi minimal 4, nonaktif, ganti nama pengguna');

// ------------------------------------------------------------------ 9. Ringkasan
// Biaya operasional (Kas, kelompok Operasional usaha) dan upah perawatan alat (Absensi Harian) untuk rincian angka.
sheets['Kas'].data.push(['', new Date(), tgl(hariIni), 'Bensin & servis pikap', 150000, 'ganti oli', 'Operasional usaha', 'Keluar']);
sheets['Kas'].data.push(['', new Date(), tgl(hariIni), 'Keluarga & pribadi', 54000, 'jajan', 'Keluarga & pribadi', 'Keluar']);
sheets['Absensi Harian'].data.push(['', new Date(), tgl(hariIni), 'Pak Muh', 'Pengumpul', 'Kerja lain', '', 0, 60000, 'Perawatan alat', 'las tungku', 'Perawatan alat suling', '', 'Mas Wildan']);
r = panggil({ aksi: 'ringkasan', token: tokPemilik });
assert.ok(r.ok, JSON.stringify(r));
assert.strictEqual(r.dataSampai, kemarin);
assert.strictEqual(r.minggu.length, 2, 'minggu depan tidak ikut');
const m0 = r.minggu[0];
assert.strictEqual(m0.penjualan, 9564000); assert.strictEqual(m0.sulingan, 2); assert.strictEqual(m0.minyakPerSulingan, null);
assert.strictEqual(m0.totalUpah, 228000 + 180000 + 730000);
assert.ok(m0.orang.length >= 4);
assert.ok(m0.alat.some(a => a.nama === 'Ketel 1'));
assert.ok(r.bulan.length === 1 && r.bulan[0].laba === 1564000 && r.bulan[0].cicilan === 3632000);
assert.deepStrictEqual(r.peringatan.map(p => p.status), ['PERHATIAN', 'Aman', 'Aman', 'PERHATIAN', 'PERHATIAN', 'Aman', 'Aman', 'BACA', 'Aman']);
const ket = m0.keterangan.map(k => k.bagian + ': ' + k.isi);
assert.ok(ket.includes('Absensi: hujan sore'), ket.join(' / '));
assert.ok(ket.some(k => /^Kerja lain: Pak Muhammad: tambal kolam \(untuk proyek bangunan & lainnya\), upah Rp50\.000$/.test(k)), ket.join(' / '));
assert.ok(ket.includes('Produksi suling: lancar') && ket.some(k => /Kondisi alat: Ketel 1: Spiral bocor/.test(k)), ket.join(' / '));
assert.strictEqual(ket.filter(k => k === 'Absensi: hujan sore').length, 1, 'keterangan yang sama dalam sehari cukup sekali');
cek('Ringkasan: angka dari Rekap, upah per orang & per alat dari catatan, peringatan dari Dashboard');

// Rincian angka: catatan asli tiap minggu, disaring persis seperti rumus Rekap Mingguan.
const isoT = v => formatTanggal(v, 'yyyy-MM-dd');
r.minggu.forEach(m => {
  const di = v => { const t = isoT(v); return t >= m.mulai && t <= m.sampai; };
  const ab = objek('Ambil Bahan').filter(x => di(x['Tanggal']));
  assert.strictEqual(m.rinci.bahan.length, ab.length, 'trip minggu ' + m.mulai);
  assert.strictEqual(m.rinci.bahan.reduce((t, x) => t + x.kg, 0), ab.reduce((t, x) => t + x['Berat bahan (kg)'], 0));
  const sm = objek('Saring Minyak').filter(x => di(x['Tanggal saring']));
  assert.strictEqual(Math.round(m.rinci.saring.reduce((t, x) => t + x.kg, 0) * 100), Math.round(sm.reduce((t, x) => t + x['Minyak (kg)'], 0) * 100));
  const pj = objek('Penjualan').filter(x => di(x['Tanggal']));
  assert.strictEqual(m.rinci.jual.reduce((t, x) => t + x.total, 0), pj.reduce((t, x) => t + x['Total (Rp)'], 0));
  assert.strictEqual(m.rinci.jual.filter(j => j.status && j.status !== 'Lunas').reduce((t, j) => t + j.total, 0), m.belumLunas, 'belum lunas = daftar');
  const urut = ['bahan', 'saring', 'jual', 'ops'].every(k => m.rinci[k].every((x, i, a) => !i || a[i - 1].tgl <= x.tgl));
  assert.ok(urut, 'daftar urut dari Senin ke Minggu');
  assert.strictEqual(m.hari.length, 7); assert.strictEqual(m.hari[0].tgl, m.mulai); assert.strictEqual(m.hari[6].tgl, m.sampai);
  // Hari per hari: sulingan = Absensi Harian + Produksi Suling; "kosong" = ada catatan tapi 0 sulingan (sama dengan rumus Hari ketel kosong).
  m.hari.forEach(h => {
    const a = objek('Absensi Harian').filter(x => isoT(x['Tanggal']) === h.tgl), p = objek('Produksi Suling').filter(x => isoT(x['Tanggal']) === h.tgl);
    assert.strictEqual(h.catat, a.length + p.length > 0, 'ada catatan ' + h.tgl);
    assert.strictEqual(h.sulingan, a.reduce((t, x) => t + (Number(x['Jumlah sulingan']) || 0), 0) + p.reduce((t, x) => t + (Number(x['Jumlah sulingan']) || 0), 0), 'sulingan ' + h.tgl);
  });
});
const opsHariIni = r.minggu[0].rinci.ops.filter(o => o.tgl === hariIni);
const perawatan = objek('Absensi Harian').filter(x => isoT(x['Tanggal']) === hariIni && x['Pos upah'] === 'Perawatan alat');
assert.strictEqual(opsHariIni.filter(o => o.apa === 'Upah perawatan alat').length, perawatan.length, 'semua upah perawatan alat hari ini');
assert.ok(opsHariIni.some(o => o.apa === 'Bensin & servis pikap' && o.rp === 150000 && o.ket === 'ganti oli'), JSON.stringify(opsHariIni));
assert.ok(opsHariIni.some(o => o.apa === 'Upah perawatan alat' && o.rp === 60000 && o.ket === 'Pak Muh: las tungku'), JSON.stringify(opsHariIni));
assert.ok(!r.minggu[0].rinci.ops.some(o => o.apa === 'Proyek bangunan'), 'kas proyek lain tidak masuk operasional');
// Bulan: rincian catatan per bulan (termasuk Kas per kelompok) dan hari per hari.
const b0 = r.bulan[0];
assert.ok(b0.rinci && b0.rinci.kas && b0.hari, 'bulan terbaru punya rincian');
const diBulan = v => isoT(v).slice(0, 7) === b0.bulan;
assert.strictEqual(b0.rinci.bahan.length, objek('Ambil Bahan').filter(x => diBulan(x['Tanggal'])).length);
assert.strictEqual(b0.rinci.jual.reduce((t, x) => t + x.total, 0), objek('Penjualan').filter(x => diBulan(x['Tanggal'])).reduce((t, x) => t + x['Total (Rp)'], 0));
const kelBulan = ['Pengembangan usaha', 'Cicilan kendaraan', 'Keluarga & pribadi', 'Proyek lain', 'Pembiayaan', 'Pemasukan lain'];
assert.strictEqual(b0.rinci.kas.reduce((t, x) => t + x.rp, 0), objek('Kas').filter(x => diBulan(x['Tanggal']) && kelBulan.includes(x['Kelompok'])).reduce((t, x) => t + x['Jumlah (Rp)'], 0));
assert.ok(b0.rinci.kas.some(x => x.kel === 'Keluarga & pribadi' && x.rp === 54000 && x.arah === 'Keluar'));
assert.ok(!b0.rinci.kas.some(x => x.kel === 'Operasional usaha') && b0.rinci.ops.some(x => x.apa === 'Bensin & servis pikap'));
const [by, bm] = b0.bulan.split('-').map(Number);
assert.strictEqual(b0.hari.length, new Date(by, bm, 0).getDate()); assert.strictEqual(b0.hari[0].tgl, b0.bulan + '-01');
// Upah per orang per hari (untuk gajian): jumlah rinciannya = total orang itu.
r.minggu.slice(0, 2).concat(r.bulan).forEach(m => m.orang.forEach(o => {
  assert.ok(Array.isArray(o.rinci), 'rincian per hari ' + o.nama);
  assert.strictEqual(o.rinci.reduce((t, x) => t + x.upah, 0), o.total, 'rincian upah ' + o.nama + ' ' + (m.mulai || m.bulan));
}));
const ekoBulan = b0.orang.find(o => o.nama === 'Eko & Pak Gatot');
assert.ok(ekoBulan && ekoBulan.rinci.some(x => x.pos === 'Penyulingan' && x.sulingan > 0), JSON.stringify(ekoBulan));
cek('Ringkasan: catatan asli di balik setiap angka minggu dan bulan (trip, saring, penjualan, kas, hari per hari, upah per orang per hari)');

// ------------------------------------------------------------------ 9b. Stok minyak
// Data: saring 5,44 kg (9 hari lalu) + 3,4? -> lihat fixture; penjualan 15,94 kg kemarin.
let st = r.stok;
assert.ok(st && st.dasar === null, 'belum pernah ditimbang');
const totalSaring = objek('Saring Minyak').reduce((t, x) => t + (Number(x['Minyak (kg)']) || 0), 0);
const totalJual = objek('Penjualan').reduce((t, x) => t + (Number(x['Minyak terjual (kg)']) || 0), 0);
assert.strictEqual(st.kg, Math.round((totalSaring - totalJual) * 100) / 100);
assert.strictEqual(panggil({ aksi: 'stokCatat', token: tokRofik, tanggal: hariIni, kg: 3 }).kode, 'SESI');
r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: isoHari(-3), kg: 2.5, keterangan: 'timbang semua jeriken' });
assert.ok(r.ok, JSON.stringify(r));
assert.strictEqual(r.catatan, Math.round((objek('Saring Minyak').filter(x => formatTanggal(x['Tanggal saring'], 'yyyy-MM-dd') <= isoHari(-3)).reduce((t, x) => t + x['Minyak (kg)'], 0) -
  objek('Penjualan').filter(x => formatTanggal(x['Tanggal'], 'yyyy-MM-dd') <= isoHari(-3)).reduce((t, x) => t + x['Minyak terjual (kg)'], 0)) * 100) / 100);
assert.strictEqual(r.selisih, Math.round((2.5 - r.catatan) * 100) / 100);
st = r.stok;
assert.strictEqual(st.dasar.tgl, isoHari(-3)); assert.strictEqual(st.dasar.sumber, 'Timbang');
const sesudahSaring = objek('Saring Minyak').filter(x => formatTanggal(x['Tanggal saring'], 'yyyy-MM-dd') > isoHari(-3)).reduce((t, x) => t + x['Minyak (kg)'], 0);
const sesudahJual = objek('Penjualan').filter(x => formatTanggal(x['Tanggal'], 'yyyy-MM-dd') > isoHari(-3)).reduce((t, x) => t + x['Minyak terjual (kg)'], 0);
assert.strictEqual(st.kg, Math.round((2.5 + sesudahSaring - sesudahJual) * 100) / 100, 'stok = timbang + disaring sesudahnya - terjual sesudahnya');
assert.strictEqual(st.riwayat[0].ket, 'timbang semua jeriken'); assert.strictEqual(st.riwayat[0].oleh, 'Mas Wildan');
assert.deepStrictEqual(sheets['Stok Minyak'].data[0], ['Timestamp', 'Tanggal', 'Stok ditimbang (kg)', 'Stok menurut catatan (kg)', 'Selisih (kg)', 'Keterangan', 'Diisi oleh',
  'Jenis', 'Diatur (kg)', 'Alasan']);
// Isian Saring Minyak dengan "Stok minyak di gudang" yang lebih baru jadi patokan baru.
panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Saring Minyak', id: 'sm-stok', nilai: { 'Tanggal saring': kemarin, 'Jumlah sulingan yang disaring': 2,
  'Minyak (kg)': 3.1, 'Kondisi bahan': 'Segar semua', 'Kondisi alat': ['Normal'], 'Stok minyak di gudang (kg)': 20 } });
st = panggil({ aksi: 'stok', token: tokPemilik }).stok;
assert.strictEqual(st.dasar.sumber, 'Saring'); assert.strictEqual(st.dasar.tgl, kemarin);
assert.strictEqual(st.kg, Math.round((20 - objek('Penjualan').filter(x => formatTanggal(x['Tanggal'], 'yyyy-MM-dd') > kemarin).reduce((t, x) => t + x['Minyak terjual (kg)'], 0)) * 100) / 100);
assert.ok(/paling jauh/.test(panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: isoHari(31), kg: 1 }).galat));
// Timbang pagi, jual siang di tanggal yang sama: penjualan yang dicatat sesudah timbangan mengurangi stok,
// yang dicatat sebelum timbangan dianggap sudah termasuk.
r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, kg: 16.58, keterangan: 'timbang pagi' });
assert.ok(r.ok && r.stok.kg === 16.58, JSON.stringify(r.stok));
const shJual = sheets['Penjualan'], kJual = shJual.data[0];
const barisJual = (menit, kg) => { const b = kJual.map(() => ''); b[kJual.indexOf('Timestamp')] = new Date(Date.now() + menit * 60e3);
  b[kJual.indexOf('Tanggal')] = tgl(hariIni); b[kJual.indexOf('Pembeli')] = 'Uji stok'; b[kJual.indexOf('Minyak terjual (kg)')] = kg; return b; };
const nJualAwal = shJual.data.length;
shJual.data.push(barisJual(-120, 3), barisJual(240, 10));
st = panggil({ aksi: 'stok', token: tokPemilik }).stok;
assert.strictEqual(st.kg, 6.58, 'jual 10 kg sesudah timbang dikurangi, jual 3 kg sebelum timbang tidak: ' + JSON.stringify(st));
assert.strictEqual(st.nKeluar, 1);
shJual.data.splice(nJualAwal, 2);
// Ubah & hapus hasil timbang: baris dicocokkan dengan nomor baris + Timestamp, selisih dihitung ulang, dicatat di Log.
st = panggil({ aksi: 'stok', token: tokPemilik }).stok;
let tb = st.riwayat[0];
assert.ok(tb.baris >= 2 && tb.w > 0 && tb.ket === 'timbang pagi', JSON.stringify(tb));
assert.strictEqual(panggil({ aksi: 'stokUbah', token: tokRofik, baris: tb.baris, w: tb.w, tanggalLama: tb.tgl, tanggal: hariIni, kg: 1 }).ok, false, 'pencatat tidak boleh');
r = panggil({ aksi: 'stokUbah', token: tokPemilik, baris: tb.baris, w: tb.w + 1, tanggalLama: tb.tgl, tanggal: hariIni, kg: 1 });
assert.strictEqual(r.kode, 'BERUBAH', 'Timestamp tidak cocok = baris lain');
const catatanLama = sheets['Stok Minyak'].data[tb.baris - 1][3];
r = panggil({ aksi: 'stokUbah', token: tokPemilik, baris: tb.baris, w: tb.w, tanggalLama: tb.tgl, tanggal: hariIni, kg: 17.1, keterangan: '3 jerigen' });
assert.ok(r.ok, JSON.stringify(r));
assert.strictEqual(r.catatan, catatanLama, 'stok menurut catatan tetap (tanggal & jam timbang sama)');
assert.strictEqual(r.selisih, Math.round((17.1 - catatanLama) * 100) / 100);
assert.strictEqual(r.stok.kg, 17.1); assert.strictEqual(r.stok.riwayat[0].ket, '3 jerigen');
const brs = sheets['Stok Minyak'].data[tb.baris - 1];
assert.strictEqual(brs[2], 17.1); assert.strictEqual(waktuMs(brs[0]), tb.w, 'jam timbang tidak berubah');
assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === 'Ubah timbang'), 'ubah timbang dicatat di Log');
// Hasil timbang untuk besok boleh; lalu dihapus.
r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: besok, kg: 5, keterangan: 'uji besok' });
assert.ok(r.ok && r.stok.dasar.tgl === besok, 'timbang tanggal besok boleh');
tb = r.stok.riwayat[0];
const nStok = sheets['Stok Minyak'].getLastRow();
r = panggil({ aksi: 'stokUbah', token: tokPemilik, hapus: true, baris: tb.baris, w: tb.w, tanggalLama: tb.tgl });
assert.ok(r.ok && r.stok.dasar.tgl === hariIni && r.stok.kg === 17.1, JSON.stringify(r.stok));
assert.strictEqual(sheets['Stok Minyak'].getLastRow(), nStok - 1);
assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === 'Hapus timbang'), 'hapus timbang dicatat di Log');
cek('Stok minyak: dari catatan, hasil timbang jadi patokan, selisih tercatat, Saring "stok di gudang" ikut dipakai, jual sesudah timbang di hari yang sama ikut dikurangi, timbang bisa diubah & dihapus');

// ------------------------------------------------------------------ 9b1. Atur stok: kurangi / tambah sekian kg
{
  // Tab lama (7 kolom, sebelum 3.14): kolom Jenis, Diatur (kg), Alasan ditambahkan di ujung saat pertama dipakai.
  const shS = sheets['Stok Minyak'];
  shS.data.forEach(r => r.splice(7));
  assert.strictEqual(panggil({ aksi: 'stok', token: tokPemilik }).stok.kg, 17.1);
  r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, jenis: 'Kurangi', jumlah: 2.9, alasan: 'Hilang', keterangan: 'jeriken di gudang berkurang' });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepStrictEqual([r.catatan, r.kg, r.selisih, r.stok.kg, r.stok.kurang, r.stok.nKurang], [17.1, 14.2, -2.9, 14.2, 2.9, 1],
    'stok sesudah hasil timbang tadi pagi dikurangi 2,9 kg');
  assert.deepStrictEqual(shS.data[0].slice(7), ['Jenis', 'Diatur (kg)', 'Alasan']);
  let at = objek('Stok Minyak')[0];
  assert.deepStrictEqual([at['Jenis'], at['Diatur (kg)'], at['Alasan'], at['Stok ditimbang (kg)'], at['Stok menurut catatan (kg)'], at['Selisih (kg)']],
    ['Kurangi', 2.9, 'Hilang', '', 17.1, -2.9]);
  assert.strictEqual(r.stok.dasar.tgl, hariIni, 'pengurangan bukan patokan: patokan tetap hasil timbang');
  const rw = r.stok.riwayat[0];
  assert.deepStrictEqual([rw.jenis, rw.jumlah, rw.alasan, rw.ket], ['Kurangi', 2.9, 'Hilang', 'jeriken di gudang berkurang']);
  // Tambah, lalu penjualan sesudahnya tetap mengurangi.
  r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, jenis: 'Tambah', jumlah: 0.5, alasan: 'Minyak lama ketemu' });
  assert.ok(r.ok && r.stok.kg === 14.7 && r.stok.tambah === 0.5, JSON.stringify(r.stok));
  // Pemeriksaan
  assert.ok(/tidak cukup/.test(panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, jenis: 'Kurangi', jumlah: 50 }).galat));
  assert.ok(/jumlah minyak/.test(panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, jenis: 'Kurangi', jumlah: 0 }).galat));
  assert.ok(/tidak dikenal/.test(panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, jenis: 'Buang', jumlah: 1 }).galat));
  assert.strictEqual(panggil({ aksi: 'stokCatat', token: tokRofik, tanggal: hariIni, jenis: 'Kurangi', jumlah: 1 }).ok, false, 'pencatat tidak boleh');
  // Mengubah pengurangan lama: stok ikut berubah (dihitung bertumpuk, bukan patokan).
  const kur = r.stok.riwayat.find(x => x.jenis === 'Kurangi');
  r = panggil({ aksi: 'stokUbah', token: tokPemilik, baris: kur.baris, w: kur.w, tanggalLama: kur.tgl, tanggal: hariIni, jenis: 'Kurangi', jumlah: 3.5, alasan: 'Tumpah / bocor' });
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(r.stok.kg, 14.1, '17,1 - 3,5 + 0,5');
  at = objek('Stok Minyak').find(x => x['Jenis'] === 'Kurangi');
  assert.deepStrictEqual([at['Diatur (kg)'], at['Alasan'], at['Selisih (kg)']], [3.5, 'Tumpah / bocor', -3.5]);
  assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === 'Atur stok') && sheets['Log Aplikasi'].data.some(x => x[1] === 'Ubah atur stok'));
  // Timbang ulang sesudahnya jadi patokan baru: pengurangan sebelumnya sudah termasuk.
  r = panggil({ aksi: 'stokCatat', token: tokPemilik, tanggal: hariIni, kg: 14, keterangan: 'timbang sore' });
  assert.ok(r.ok && r.stok.kg === 14 && r.stok.kurang === 0 && r.stok.dasar.kg === 14, JSON.stringify(r));
  // Hapus pengurangan & penambahan: kembali seperti sebelum diatur (patokan timbang sore tetap).
  for (const x of r.stok.riwayat.filter(y => y.jenis !== 'Timbang')) {
    const st2 = panggil({ aksi: 'stok', token: tokPemilik }).stok.riwayat.find(y => y.w === x.w && y.jenis === x.jenis);
    assert.ok(panggil({ aksi: 'stokUbah', token: tokPemilik, hapus: true, baris: st2.baris, w: st2.w, tanggalLama: st2.tgl }).ok);
  }
  assert.strictEqual(panggil({ aksi: 'stok', token: tokPemilik }).stok.kg, 14);
  // Hapus timbang sore juga: kembali ke 17,1 kg.
  const sore = panggil({ aksi: 'stok', token: tokPemilik }).stok.riwayat[0];
  assert.ok(panggil({ aksi: 'stokUbah', token: tokPemilik, hapus: true, baris: sore.baris, w: sore.w, tanggalLama: sore.tgl }).ok);
  assert.strictEqual(panggil({ aksi: 'stok', token: tokPemilik }).stok.kg, 17.1);
}
cek('Atur stok: kurangi/tambah sekian kg dengan alasan, tidak boleh minus, bisa diubah & dihapus, timbang ulang jadi patokan baru');

// ------------------------------------------------------------------ 9b2. Cache ringkasan
{
  const r1 = panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true });
  assert.ok(r1.ok && !r1.dariCache && /^\d\d:\d\d$/.test(r1.dihitung), 'segar: dihitung ulang');
  const r2 = panggil({ aksi: 'ringkasan', token: tokPemilik });
  assert.ok(r2.dariCache, 'kedua kalinya dari cache');
  delete r2.dariCache;
  assert.deepStrictEqual(r2, r1, 'isi cache sama persis dengan hasil hitung');
  panggil({ aksi: 'stok', token: tokPemilik });
  assert.ok(panggil({ aksi: 'ringkasan', token: tokPemilik }).dariCache, 'aksi baca tidak membuang cache');
  panggil({ aksi: 'simpan', token: tokPemilik, tab: 'Kas', id: 'kas-cache', nilai: { 'Tanggal': hariIni, 'Kategori': objek('Kas')[0]['Kategori'], 'Jumlah (Rp)': 1000, 'Keterangan': 'uji cache' } });
  const r3 = panggil({ aksi: 'ringkasan', token: tokPemilik });
  assert.ok(r3.ok && !r3.dariCache, 'sesudah ada catatan baru, ringkasan dihitung ulang');
  assert.strictEqual(panggil({ aksi: 'ringkasan', token: tokRofik }).ok, false, 'pencatat tetap tidak boleh melihat ringkasan (walau ada cache)');
}
cek('Ringkasan disimpan sebentar di cache, dibuang setiap ada perubahan data, tombol muat ulang menghitung ulang');

// ------------------------------------------------------------------ 9b3. Catatan bon
{
  assert.strictEqual(panggil({ aksi: 'bon', token: tokRofik }).ok, false, 'pencatat tidak boleh melihat bon');
  let rb = panggil({ aksi: 'bon', token: tokPemilik });
  assert.ok(rb.ok && Array.isArray(rb.bon) && rb.bon.length === 0, 'belum ada bon');
  assert.ok(!sheets['Bon'], 'tab Bon belum dibuat sebelum ada bon');
  assert.ok(/ngebon/.test(panggil({ aksi: 'bonSimpan', token: tokPemilik, arah: 'x', nama: 'A', jumlah: 1, tanggal: hariIni }).galat));
  assert.ok(/Jumlah/.test(panggil({ aksi: 'bonSimpan', token: tokPemilik, arah: 'Orang ngebon', nama: 'A', jumlah: 0, tanggal: hariIni }).galat));
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-rofik', arah: 'Orang ngebon', nama: 'Rofik', untuk: 'kasbon', jumlah: 300000, tanggal: kemarin, tempo: besok });
  assert.ok(rb.ok && rb.bon.length === 1, JSON.stringify(rb));
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-rofik', arah: 'Orang ngebon', nama: 'Rofik', untuk: 'kasbon', jumlah: 300000, tanggal: kemarin });
  assert.strictEqual(rb.bon.length, 1, 'kirim ulang tidak dobel');
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-toko', arah: 'Kita ngebon', nama: 'Toko Bangunan Jaya', untuk: 'semen 10 sak', jumlah: 650000, tanggal: hariIni });
  assert.strictEqual(rb.bon.length, 2);
  assert.deepStrictEqual(sheets['Bon'].data[0], ['ID', 'Timestamp', 'Tanggal', 'Arah', 'Nama', 'Untuk', 'Jumlah (Rp)', 'Jatuh tempo', 'Keterangan', 'Diisi oleh', 'Dibayar (Rp)', 'Sisa (Rp)', 'Status', 'Tanggal lunas', 'Bentuk', 'Masuk Kas', 'Kategori kas']);
  // Bon langsung tercatat di Kas: kasbon = uang keluar "Bon pekerja (dipinjamkan)"; pinjam uang = "Pinjaman masuk".
  const kasBon = id => objek('Kas').filter(x => String(x['Keterangan']).includes('[bon:' + id + ']'));
  const kasBayar = id => objek('Kas').filter(x => String(x['Keterangan']).includes('[bayar bon:' + id + ']'));
  let kb = kasBon('bon-rofik');
  assert.ok(kb.length === 1 && kb[0]['Kategori'] === 'Bon pekerja (dipinjamkan)' && kb[0]['Jumlah (Rp)'] === 300000 && formatTanggal(kb[0]['Tanggal'], 'yyyy-MM-dd') === kemarin, JSON.stringify(kb));
  assert.ok(/^Bon Rofik: kasbon \[bon:bon-rofik\]$/.test(kb[0]['Keterangan']), kb[0]['Keterangan']);
  assert.strictEqual(kasBon('bon-toko').length, 1); assert.strictEqual(kasBon('bon-toko')[0]['Kategori'], 'Pinjaman masuk');
  // Bayar sebagian -> Dicicil; lebih dari sisa ditolak; sisanya -> Lunas.
  rb = panggil({ aksi: 'bonBayar', token: tokPemilik, idBaru: 'bayar-1', idBon: 'bon-rofik', tanggal: hariIni, jumlah: 100000, cara: 'Potong upah' });
  let rofik = rb.bon.find(x => x.id === 'bon-rofik');
  assert.ok(rofik.status === 'Dicicil' && rofik.dibayar === 100000 && rofik.sisa === 200000, JSON.stringify(rofik));
  kb = kasBayar('bayar-1');
  assert.ok(kb.length === 1 && kb[0]['Kategori'] === 'Pelunasan bon pekerja' && kb[0]['Jumlah (Rp)'] === 100000 && /potong upah/.test(kb[0]['Keterangan']), JSON.stringify(kb));
  rb = panggil({ aksi: 'bonBayar', token: tokPemilik, idBaru: 'bayar-1', idBon: 'bon-rofik', tanggal: hariIni, jumlah: 100000, cara: 'Potong upah' });
  assert.strictEqual(rb.bon.find(x => x.id === 'bon-rofik').bayar.length, 1, 'pembayaran tidak dobel');
  assert.ok(/Lebih dari sisa bon \(Rp200\.000\)/.test(panggil({ aksi: 'bonBayar', token: tokPemilik, idBon: 'bon-rofik', tanggal: hariIni, jumlah: 250000 }).galat));
  rb = panggil({ aksi: 'bonBayar', token: tokPemilik, idBaru: 'bayar-2', idBon: 'bon-rofik', tanggal: hariIni, jumlah: 200000, cara: 'Tunai' });
  rofik = rb.bon.find(x => x.id === 'bon-rofik');
  assert.ok(rofik.status === 'Lunas' && rofik.sisa === 0 && rofik.tglLunas === hariIni && rofik.bayar.length === 2, JSON.stringify(rofik));
  const barisBon = objek('Bon').find(x => x['ID'] === 'bon-rofik');
  assert.ok(barisBon['Status'] === 'Lunas' && barisBon['Dibayar (Rp)'] === 300000 && barisBon['Sisa (Rp)'] === 0 && isDate(barisBon['Tanggal lunas']), JSON.stringify(barisBon));
  assert.strictEqual(objek('Bayar Bon').length, 2);
  assert.strictEqual(kasBayar('bayar-2').length, 1, 'pelunasan tunai juga masuk Kas');
  // Kas dari bon tidak bisa diubah/dihapus lewat Riwayat Kas.
  const rKas = panggil({ aksi: 'terbaru', token: tokPemilik, tab: 'Kas', n: 50 }).data.find(x => String(x.nilai['Keterangan']).includes('[bayar bon:bayar-2]'));
  assert.ok(/Catatan bon/.test(panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Kas', id: rKas.id, nilai: { 'Jumlah (Rp)': 1 } }).galat));
  assert.ok(/Catatan bon/.test(panggil({ aksi: 'hapus', token: tokPemilik, tab: 'Kas', id: rKas.id }).galat));
  // Hapus satu pembayaran -> kembali Dicicil.
  rb = panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bayar', id: 'bayar-2' });
  rofik = rb.bon.find(x => x.id === 'bon-rofik');
  assert.ok(rofik.status === 'Dicicil' && rofik.sisa === 200000);
  assert.strictEqual(objek('Bon').find(x => x['ID'] === 'bon-rofik')['Status'], 'Dicicil');
  assert.strictEqual(kasBayar('bayar-2').length, 0, 'baris Kas pembayaran ikut terhapus');
  // Ubah jumlah bon -> sisa dihitung ulang.
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, id: 'bon-rofik', arah: 'Orang ngebon', nama: 'Rofik', untuk: 'kasbon + bensin', jumlah: 350000, tanggal: kemarin });
  rofik = rb.bon.find(x => x.id === 'bon-rofik');
  assert.ok(rofik.sisa === 250000 && rofik.untuk === 'kasbon + bensin' && rofik.bayar.length === 1, JSON.stringify(rofik));
  kb = kasBon('bon-rofik');
  assert.ok(kb.length === 1 && kb[0]['Jumlah (Rp)'] === 350000 && /kasbon \+ bensin/.test(kb[0]['Keterangan']), 'baris Kas ikut berubah: ' + JSON.stringify(kb));
  // Bon lama yang dulu sudah dicatat manual di Kas: simpan tanpa Kas, lalu bisa dimasukkan belakangan.
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-lama', arah: 'Orang ngebon', nama: 'Pak Muh', untuk: 'bon lama', jumlah: 150000, tanggal: lusa, masukKas: false });
  assert.ok(rb.ok && kasBon('bon-lama').length === 0 && rb.bon.find(x => x.id === 'bon-lama').masukKas === false);
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, id: 'bon-lama', arah: 'Orang ngebon', nama: 'Pak Muh', untuk: 'bon lama', jumlah: 150000, tanggal: lusa, masukKas: true });
  assert.strictEqual(kasBon('bon-lama').length, 1, 'dicatat ke Kas belakangan');
  rb = panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-lama' });
  assert.strictEqual(kasBon('bon-lama').length, 0);
  // Kita ngebon barang (semen): Kas baru tercatat saat dibayar, dengan kategori pilihan; bayar dengan barang tidak masuk Kas.
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-semen', arah: 'Kita ngebon', bentuk: 'Barang', kategoriKas: 'Proyek bangunan', nama: 'Toko Jaya', untuk: 'semen 5 sak', jumlah: 300000, tanggal: hariIni });
  assert.ok(rb.ok && kasBon('bon-semen').length === 0, 'ambil barang dulu: belum ada uang keluar');
  rb = panggil({ aksi: 'bonBayar', token: tokPemilik, idBaru: 'bayar-semen', idBon: 'bon-semen', tanggal: hariIni, jumlah: 200000, cara: 'Transfer' });
  kb = kasBayar('bayar-semen');
  assert.ok(kb.length === 1 && kb[0]['Kategori'] === 'Proyek bangunan' && kb[0]['Jumlah (Rp)'] === 200000, JSON.stringify(kb));
  rb = panggil({ aksi: 'bonBayar', token: tokPemilik, idBaru: 'bayar-semen-2', idBon: 'bon-semen', tanggal: hariIni, jumlah: 100000, cara: 'Barang' });
  assert.ok(rb.bon.find(x => x.id === 'bon-semen').status === 'Lunas' && kasBayar('bayar-semen-2').length === 0);
  rb = panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-semen' });
  assert.strictEqual(kasBayar('bayar-semen').length, 0);
  // Kategori kas belum ada: bon tetap tersimpan, ada peringatan.
  const dKat = sheets['Daftar'].data.find(x => x[16] === 'Bon pekerja (dipinjamkan)');
  dKat[16] = '';
  rb = panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-tanpa-kat', arah: 'Orang ngebon', nama: 'Rofik', untuk: 'uji', jumlah: 1000, tanggal: hariIni });
  assert.ok(rb.ok && /belum ada di Kelola/.test(rb.peringatan) && kasBon('bon-tanpa-kat').length === 0, JSON.stringify(rb.peringatan));
  dKat[16] = 'Bon pekerja (dipinjamkan)';
  panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-tanpa-kat' });
  // Bayar per orang: cicil dibagi ke bon terlama dulu, lunas melunasi semua bon orang itu.
  panggil({ aksi: 'bonSimpan', token: tokPemilik, idBaru: 'bon-rofik-2', arah: 'Orang ngebon', nama: 'Rofik', untuk: 'bensin', jumlah: 100000, tanggal: hariIni });
  assert.ok(/Lebih dari sisa bon Rofik \(Rp350\.000\)/.test(panggil({ aksi: 'bonBayarOrang', token: tokPemilik, arah: 'Orang ngebon', nama: 'Rofik', jumlah: 400000, tanggal: hariIni }).galat));
  rb = panggil({ aksi: 'bonBayarOrang', token: tokPemilik, idBaru: 'cicil-1', arah: 'Orang ngebon', nama: 'Rofik', jumlah: 300000, tanggal: hariIni, cara: 'Potong upah' });
  const r1 = rb.bon.find(x => x.id === 'bon-rofik'), r2 = rb.bon.find(x => x.id === 'bon-rofik-2');
  assert.ok(r1.status === 'Lunas' && r2.status === 'Dicicil' && r2.sisa === 50000, 'bon terlama dilunasi dulu: ' + JSON.stringify([r1.sisa, r2.sisa]));
  assert.ok(kasBayar('cicil-1-1').length === 1 && kasBayar('cicil-1-2').length === 1 && kasBayar('cicil-1-1')[0]['Jumlah (Rp)'] === 250000);
  rb = panggil({ aksi: 'bonBayarOrang', token: tokPemilik, idBaru: 'cicil-1', arah: 'Orang ngebon', nama: 'Rofik', jumlah: 300000, tanggal: hariIni, cara: 'Potong upah' });
  assert.strictEqual(rb.bon.find(x => x.id === 'bon-rofik-2').sisa, 50000, 'kirim ulang tidak dobel');
  rb = panggil({ aksi: 'bonBayarOrang', token: tokPemilik, idBaru: 'lunas-1', arah: 'Orang ngebon', nama: 'Rofik', jumlah: 50000, tanggal: hariIni });
  assert.ok(rb.bon.filter(x => x.nama === 'Rofik').every(x => x.status === 'Lunas'));
  assert.strictEqual(panggil({ aksi: 'bonBayarOrang', token: tokPemilik, arah: 'Orang ngebon', nama: 'Rofik', jumlah: 1000, tanggal: hariIni }).kode, 'BERUBAH');
  panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-rofik-2' });
  ['cicil-1-1', 'lunas-1-1'].forEach(id => panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bayar', id }));
  rb = panggil({ aksi: 'bon', token: tokPemilik });
  assert.strictEqual(rb.bon.find(x => x.id === 'bon-rofik').sisa, 250000);
  // Hapus bon -> pembayarannya ikut terhapus.
  rb = panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-rofik' });
  assert.ok(rb.ok && rb.bon.length === 1 && objek('Bayar Bon').length === 0);
  assert.ok(kasBon('bon-rofik').length === 0 && kasBayar('bayar-1').length === 0, 'hapus bon: semua baris Kas-nya ikut terhapus');
  panggil({ aksi: 'bonHapus', token: tokPemilik, jenis: 'bon', id: 'bon-toko' });
  assert.strictEqual(kasBon('bon-toko').length, 0);
  ['Tambah bon', 'Bayar bon', 'Hapus bayar bon', 'Ubah bon', 'Hapus bon'].forEach(a => assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === a), 'log ' + a));
  // Penjualan belum dibayar ikut tampil dan bisa ditandai lunas lewat 'ubah'.
  const shJ = sheets['Penjualan'], kJ = shJ.data[0];
  const jIdx = shJ.data.findIndex((x, i) => i > 0 && x[kJ.indexOf('Pembeli')]);
  const stLama = shJ.data[jIdx][kJ.indexOf('Status bayar')];
  shJ.data[jIdx][kJ.indexOf('Status bayar')] = 'Belum dibayar';
  rb = panggil({ aksi: 'bon', token: tokPemilik });
  const j1 = rb.jual.find(x => x.status === 'Belum dibayar');
  assert.ok(j1 && j1.jumlah > 0 && j1.nama, JSON.stringify(rb.jual));
  assert.ok(panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Penjualan', id: j1.id, nilai: { 'Status bayar': 'Lunas' } }).ok);
  assert.ok(!panggil({ aksi: 'bon', token: tokPemilik }).jual.some(x => x.id === j1.id), 'sesudah ditandai lunas tidak tampil lagi');
  shJ.data[jIdx][kJ.indexOf('Status bayar')] = stLama;
}
// Tab Bon dari versi sebelumnya (14 kolom, bon Eko belum tercatat di Kas): kolom baru ditambah, bon bisa dicatat ke Kas.
{
  const s2 = buatData();
  s2['Bon'] = buatSheet('Bon', [['ID', 'Timestamp', 'Tanggal', 'Arah', 'Nama', 'Untuk', 'Jumlah (Rp)', 'Jatuh tempo', 'Keterangan', 'Diisi oleh', 'Dibayar (Rp)', 'Sisa (Rp)', 'Status', 'Tanggal lunas'],
    ['8b9bb46ab28e38d0', new Date(), tgl(isoHari(-3)), 'Orang ngebon', 'Eko & Pak Gatot', 'Bayar angsuran motor', 1500000, '', '', 'Mas Wildan', 0, 1500000, 'Belum lunas', '']]);
  const sv2 = muat(s2);
  const t2 = sv2.panggil({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).token;
  let r2 = sv2.panggil({ aksi: 'bon', token: t2 });
  const eko = r2.bon[0];
  assert.ok(eko && eko.masukKas === false && eko.sisa === 1500000, JSON.stringify(eko));
  r2 = sv2.panggil({ aksi: 'bonSimpan', token: t2, id: eko.id, arah: eko.arah, nama: eko.nama, untuk: eko.untuk, jumlah: eko.jumlah, tanggal: eko.tgl, masukKas: true });
  assert.ok(r2.ok && r2.bon[0].masukKas === true, JSON.stringify(r2));
  assert.deepStrictEqual(s2['Bon'].data[0].slice(14), ['Bentuk', 'Masuk Kas', 'Kategori kas'], 'kolom baru ditambahkan di kanan');
  assert.strictEqual(s2['Bon'].data[1][15], 'Ya');
  const kasEko = s2['Kas'].data.filter(x => String(x[5]).includes('[bon:8b9bb46ab28e38d0]'));
  assert.ok(kasEko.length === 1 && kasEko[0][3] === 'Bon pekerja (dipinjamkan)' && kasEko[0][4] === 1500000, JSON.stringify(kasEko));
}
cek('Catatan bon: dua arah, cicilan sampai lunas, ubah & hapus, kirim ulang tidak dobel, penjualan belum dibayar bisa ditandai lunas, semua perubahan ikut tercatat di Kas');

// ------------------------------------------------------------------ 9c. Batas peringatan
assert.strictEqual(panggil({ aksi: 'batas', token: tokRofik }).ok, false, 'pencatat tidak boleh');
r = panggil({ aksi: 'batas', token: tokPemilik });
assert.ok(r.ok, JSON.stringify(r));
const bt = Object.fromEntries(r.batas.map(x => [x.k, x]));
assert.deepStrictEqual(['hargaBahan', 'rendemen', 'ketelKosong', 'laba', 'periodeLaba', 'pangsa', 'periodePangsa', 'jatahKeluarga', 'belumDibayar', 'keterangan', 'kasTanpaKategori']
  .map(k => bt[k].nilai), [15, 20, 2, 0, 1, 80, 90, 7000000, 0, 0, 0]);
assert.ok(r.batas.every(x => !x.rusak), JSON.stringify(r.batas.filter(x => x.rusak)));
assert.strictEqual(bt.laba.sekarang.status, 'PERHATIAN'); assert.strictEqual(bt.pangsa.sekarang.nilai, '98,4%');
const pg = (sel) => sheets['Pengaturan'].getRange(sel).getValue(), db = (sel) => sheets['Dashboard'].getRange(sel).getValue();
r = panggil({ aksi: 'batasSimpan', token: tokPemilik, nilai: { hargaBahan: 12.5, periodeLaba: 4, jatahKeluarga: '', keterangan: 20 } });
assert.ok(r.ok, JSON.stringify(r));
assert.strictEqual(pg('B6'), 0.125); assert.strictEqual(pg('B10'), ''); assert.strictEqual(db('D22'), 20);
assert.deepStrictEqual([pg('A16'), pg('B16')], ['Periode laba di peringatan (minggu)', 4], 'baris periode laba dibuat');
assert.strictEqual(pg('B7'), 0.2, 'yang tidak dikirim tidak berubah');
assert.strictEqual(sheets['Pengaturan'].getRange('A18').getValue(), 'PIN aplikasi Catatan Sembada', 'bagian lain Pengaturan tidak bergeser');
assert.strictEqual(Object.fromEntries(r.batas.map(x => [x.k, x.nilai])).periodeLaba, 4);
const logBatas = sheets['Log Aplikasi'].data.filter(x => x[1] === 'Ubah batas peringatan');
assert.strictEqual(logBatas.length, 1); assert.strictEqual(logBatas[0][6], 'Mas Wildan');
r = panggil({ aksi: 'batasSimpan', token: tokPemilik, nilai: { pangsa: 150, ketelKosong: 1.5, hargaBahan: '' } });
assert.ok(!r.ok && /10 sampai 100/.test(r.salah.pangsa) && /bulat/.test(r.salah.ketelKosong) && /Wajib/.test(r.salah.hargaBahan), JSON.stringify(r));
assert.strictEqual(pg('B6'), 0.125, 'tidak ada yang ditulis kalau ada yang salah');
sheets['Dashboard'].rumus['21,4'] = '=X';
r = panggil({ aksi: 'batasSimpan', token: tokPemilik, nilai: { belumDibayar: 500000 } });
assert.ok(!r.ok && /rumus/.test(r.salah.belumDibayar), 'sel berumus tidak ditimpa');
delete sheets['Dashboard'].rumus['21,4'];
sheets['Pengaturan'].data[6][0] = 'Catatan lain';
r = panggil({ aksi: 'batasSimpan', token: tokPemilik, nilai: { rendemen: 25 } });
assert.ok(!r.ok && /Susunan tab Pengaturan berubah/.test(r.salah.rendemen), JSON.stringify(r));
assert.strictEqual(pg('B7'), 0.2);
assert.ok(panggil({ aksi: 'batas', token: tokPemilik }).batas.find(x => x.k === 'rendemen').rusak);
sheets['Pengaturan'].data[6][0] = 'Batas penurunan rendemen';
cek('Batas peringatan: dibaca dan diubah di sel yang sama dengan Dashboard, judul baris & rumus dicek, dicatat di Log');

// ------------------------------------------------------------------ 10. Tampilan & logo
r = panggil({ aksi: 'tampilanSimpan', token: tokPemilik, tampilan: { warna: 'biru', beranda: 1 }, namaAplikasi: 'Catatan SKW', logo: 'data:image/png;base64,iVBORw0KGgo=' });
assert.ok(r.ok, JSON.stringify(r)); assert.ok(r.logoTanda);
r = panggil({ aksi: 'config', token: tokPemilik });
assert.strictEqual(r.tampilan.warna, 'biru'); assert.strictEqual(r.pengaturan.namaAplikasi, 'Catatan SKW'); assert.ok(r.logoTanda);
assert.strictEqual(panggil({ aksi: 'logo', token: tokPemilik }).logo, 'data:image/png;base64,iVBORw0KGgo=');
assert.ok(/tidak valid/.test(panggil({ aksi: 'tampilanSimpan', token: tokPemilik, logo: 'javascript:alert(1)' }).galat));
cek('Tampilan, nama aplikasi, dan logo disimpan untuk semua HP');

// ------------------------------------------------------------------ 10b. Laporan Suling (diisi tim suling)
{
  assert.ok(!sheets['Laporan Suling'], 'tab Laporan Suling belum ada sebelum laporan pertama');
  const lo = panggil({ aksi: 'masuk', pengguna: 'eko', sandi: '9937' });
  assert.ok(lo.ok && lo.akses.tab.includes('Laporan Suling'), JSON.stringify(lo));
  const tokE = lo.token;
  // Jumlah sulingan menurut Absensi (+ Produksi Suling lama) di tanggal itu, untuk cek "jumlah beda".
  const nAbsen = objek('Absensi Harian').filter(a => isoT(a['Tanggal']) === lusa && (a['Jumlah sulingan'] > 0 || a['Tim'] === 'Tim suling'))
    .reduce((t, a) => t + (Number(a['Jumlah sulingan']) || 0), 0) +
    objek('Produksi Suling').filter(p => isoT(p['Tanggal']) === lusa).reduce((t, p) => t + (Number(p['Jumlah sulingan']) || 0), 0);
  assert.ok(nAbsen > 0, 'data uji: ada absensi tim suling di tanggal itu');
  const isian = { 'Tanggal': lusa, 'Anggota tim': ['Eko', 'Pak Gatot'], 'Jumlah suling': nAbsen + 1, 'Kondisi bahan': 'Segar semua',
    'Mulai nyuling': '7:15', 'Selesai nyuling': '01:45', 'Kondisi alat': ['Normal', 'Spiral bocor'], 'Keterangan': 'kayu bakar tinggal sedikit' };
  let rl = panggil({ aksi: 'simpan', token: tokE, tab: 'Laporan Suling', id: 'lap-uji-1', nilai: isian });
  assert.ok(rl.ok, JSON.stringify(rl));
  const shL = sheets['Laporan Suling'];
  assert.deepStrictEqual(J(shL.data[0].slice(1, 11)), ['Timestamp', 'Tanggal', 'Anggota tim', 'Jumlah suling', 'Kondisi bahan', 'Mulai nyuling',
    'Selesai nyuling', 'Kondisi alat', 'Keterangan', 'Diisi oleh']);
  assert.ok(/WEEKDAY/.test(shL.rumus['1,1']) && /TIMEVALUE/.test(shL.rumus['1,12']), 'kolom Hari dan Lama nyuling berupa rumus');
  assert.deepStrictEqual(J(ctx.kolomForm_(shL).kepala), ['Timestamp', 'Tanggal', 'Anggota tim', 'Jumlah suling', 'Kondisi bahan', 'Mulai nyuling',
    'Selesai nyuling', 'Kondisi alat', 'Keterangan', 'Diisi oleh'], 'kolom isian berhenti sebelum kolom rumus');
  assert.strictEqual(shL.format[7], '@'); assert.strictEqual(shL.format[8], '@');
  let lap = objek('Laporan Suling');
  assert.strictEqual(lap.length, 1);
  assert.ok(isDate(lap[0]['Tanggal']) && isoT(lap[0]['Tanggal']) === lusa);
  assert.strictEqual(lap[0]['Anggota tim'], 'Eko, Pak Gatot'); assert.strictEqual(lap[0]['Jumlah suling'], nAbsen + 1);
  assert.strictEqual(lap[0]['Mulai nyuling'], '07:15', 'jam dirapikan jadi 2 digit'); assert.strictEqual(lap[0]['Selesai nyuling'], '01:45');
  assert.strictEqual(lap[0]['Kondisi alat'], 'Normal, Spiral bocor'); assert.strictEqual(lap[0]['Diisi oleh'], 'Eko', 'pengisi dicatat otomatis');
  assert.ok(panggil({ aksi: 'simpan', token: tokE, tab: 'Laporan Suling', id: 'lap-uji-1', nilai: isian }).dobel, 'kiriman ulang tidak dobel');
  assert.strictEqual(objek('Laporan Suling').length, 1);
  const salahLap = (ubahan) => panggil({ aksi: 'simpan', token: tokE, tab: 'Laporan Suling', nilai: Object.assign({}, isian, ubahan) });
  assert.ok(/harus jam/.test(salahLap({ 'Mulai nyuling': '25:00' }).galat));
  assert.ok(/angka bulat/.test(salahLap({ 'Jumlah suling': -1 }).galat));
  assert.ok(/angka bulat/.test(salahLap({ 'Jumlah suling': 1.5 }).galat));
  assert.ok(/wajib/.test(salahLap({ 'Jumlah suling': '' }).galat));
  assert.ok(/paling jauh 30 hari/.test(salahLap({ 'Tanggal': isoHari(31) }).galat));
  assert.strictEqual(objek('Laporan Suling').length, 1, 'isian salah tidak ditulis');
  const lr = panggil({ aksi: 'masuk', pengguna: 'rofik', sandi: '5420' });
  if (lr.ok) assert.ok(/tidak boleh/.test(panggil({ aksi: 'simpan', token: lr.token, tab: 'Laporan Suling', nilai: isian }).galat), 'pengumpul tidak boleh');
  // Riwayat: jam tetap teks "07:15", juga kalau di Sheet terlanjur berupa angka waktu.
  let t = panggil({ aksi: 'terbaru', token: tokE, tab: 'Laporan Suling', n: 10 });
  assert.ok(t.ok && t.total === 1, JSON.stringify(t));
  assert.strictEqual(t.data[0].nilai['Mulai nyuling'], '07:15');
  // Ringkasan: keterangan, kondisi alat bukan Normal, dan jumlah yang beda dengan Absensi.
  const mingguLusa = rs => rs.minggu.find(m => m.mulai <= lusa && lusa <= m.sampai);
  let rk = panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true });
  let ketL = mingguLusa(rk).keterangan.map(k => k.bagian + ': ' + k.isi);
  assert.ok(ketL.includes('Laporan suling: kayu bakar tinggal sedikit'), ketL.join(' / '));
  assert.ok(ketL.includes('Kondisi alat: Saat nyuling: Spiral bocor'), ketL.join(' / '));
  assert.ok(ketL.includes('Laporan suling: Jumlah suling beda: laporan tim ' + (nAbsen + 1) + 'x, Absensi ' + nAbsen + 'x. Cek mana yang benar (upah & rekap dihitung dari Absensi).'), ketL.join(' / '));
  assert.strictEqual(mingguLusa(rk).sulingan, mingguLusa(panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true })).sulingan, 'laporan tidak menambah sulingan di Rekap');
  // Pemilik mengubah: jumlah disamakan, jam dirapikan, pengisi tetap.
  assert.ok(/Hanya pemilik/.test(panggil({ aksi: 'ubah', token: tokE, tab: 'Laporan Suling', id: t.data[0].id, nilai: { 'Jumlah suling': 1 } }).galat));
  rl = panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Laporan Suling', id: t.data[0].id, nilai: Object.assign({}, isian, { 'Jumlah suling': nAbsen, 'Mulai nyuling': '6:30' }) });
  assert.ok(rl.ok, JSON.stringify(rl));
  lap = objek('Laporan Suling');
  assert.strictEqual(lap[0]['Jumlah suling'], nAbsen); assert.strictEqual(lap[0]['Mulai nyuling'], '06:30'); assert.strictEqual(lap[0]['Diisi oleh'], 'Eko');
  assert.ok(/harus jam/.test(panggil({ aksi: 'ubah', token: tokPemilik, tab: 'Laporan Suling', id: panggil({ aksi: 'terbaru', token: tokE, tab: 'Laporan Suling', n: 10 }).data[0].id, nilai: { 'Selesai nyuling': 'sore' } }).galat));
  rk = panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true });
  assert.ok(!mingguLusa(rk).keterangan.some(k => /beda/.test(k.isi)), 'setelah disamakan, peringatan beda hilang');
  // Jam yang diketik langsung di Sheet (jadi angka waktu) tetap tampil sebagai jam.
  const jKol = shL.data[0].indexOf('Selesai nyuling');
  shL.data[1][jKol] = new Date('1899-12-30T16:20:00+07:00');
  t = panggil({ aksi: 'terbaru', token: tokE, tab: 'Laporan Suling', n: 10 });
  assert.strictEqual(t.data[0].nilai['Selesai nyuling'], '16:20');
  // Hapus oleh pemilik.
  assert.ok(panggil({ aksi: 'hapus', token: tokPemilik, tab: 'Laporan Suling', id: t.data[0].id }).ok);
  assert.strictEqual(objek('Laporan Suling').length, 0);
  assert.ok(sheets['Log Aplikasi'].data.some(x => x[1] === 'Buat tab' && x[2] === 'Laporan Suling'), 'pembuatan tab dicatat di Log');
}
cek('Laporan Suling: tab dibuat otomatis, jam sebagai teks, pengisi tercatat, beda jumlah dengan Absensi muncul di Ringkasan');

// ------------------------------------------------------------------ 10c. Data pembeli
{
  const pjLama = J(sheets['Penjualan'].data);
  const daftarLama = J(sheets['Daftar'].data);
  assert.ok(/Hanya pemilik/.test(panggil({ aksi: 'pembeli', token: panggil({ aksi: 'masuk', pengguna: 'eko', sandi: '9937' }).token }).galat), 'pencatat tidak boleh');
  let rp = panggil({ aksi: 'pembeli', token: tokPemilik });
  assert.ok(rp.ok, JSON.stringify(rp));
  assert.ok(!sheets['Data Pembeli'], 'membaca tidak membuat tab');
  const totalPj = nama => objek('Penjualan').filter(x => x['Pembeli'] === nama)
    .reduce((t, x) => t + (x['Total (Rp)'] !== '' ? x['Total (Rp)'] : Math.round(x['Jumlah'] * x['Harga satuan (Rp)'])), 0);
  const lus = rp.daftar.find(p => p.nama === 'Lusiani');
  assert.ok(lus && lus.diDaftar && !lus.adaKontak, 'pembeli dari daftar pilihan & penjualan ikut tampil walau belum ada kontak');
  assert.strictEqual(lus.total, totalPj('Lusiani'));
  assert.strictEqual(lus.trx, objek('Penjualan').filter(x => x['Pembeli'] === 'Lusiani').length);
  assert.ok(lus.beli.every((b, i, a) => !i || a[i - 1].tgl >= b.tgl), 'riwayat beli terbaru di atas');
  assert.ok(rp.daftar.find(p => p.nama === 'Bapak'), 'pembeli di daftar pilihan tanpa penjualan tetap tampil');
  // Lengkapi kontak pembeli lama (nama beda huruf besar/kecil tetap cocok).
  rp = panggil({ aksi: 'pembeliSimpan', token: tokPemilik, nilai: { 'Nama': ' lusiani ', 'Jenis': 'Perorangan', 'Nama kontak': 'Bu Lusi', 'No HP': '0812-3456-7890',
    'Email': 'Lusi@Contoh.com', 'Alamat': 'Kepuh, Tulungagung', 'Website': '', 'Catatan': 'kirim tiap Sabtu' } });
  assert.ok(rp.ok, JSON.stringify(rp));
  assert.strictEqual(rp.daftarBerubah, false, 'sudah ada di daftar pilihan: tidak ditambah lagi');
  const shP = sheets['Data Pembeli'];
  assert.ok(shP && shP.format[6] === '@', 'kolom No HP berformat teks');
  let kp = objek('Data Pembeli');
  assert.strictEqual(kp.length, 1);
  assert.deepStrictEqual([kp[0]['Nama'], kp[0]['No HP'], kp[0]['Email'], kp[0]['Diubah oleh']], ['lusiani', '0812-3456-7890', 'lusi@contoh.com', 'Mas Wildan']);
  let l2 = rp.daftar.filter(p => p.key === 'lusiani');
  assert.strictEqual(l2.length, 1, 'tidak dobel');
  assert.ok(l2[0].adaKontak && l2[0].hp === '0812-3456-7890' && l2[0].total === totalPj('Lusiani'));
  // Nama yang sudah dipakai di Penjualan tidak bisa diganti dari sini.
  rp = panggil({ aksi: 'pembeliSimpan', token: tokPemilik, id: l2[0].id, nilai: { 'Nama': 'Bu Lusiani', 'No HP': '0812-3456-7890' } });
  assert.ok(/sudah dipakai di catatan Penjualan/.test(rp.galat), JSON.stringify(rp));
  // Pembeli baru: masuk ke daftar pilihan Pembeli supaya bisa dipilih di formulir Penjualan.
  rp = panggil({ aksi: 'pembeliSimpan', token: tokPemilik, nilai: { 'Nama': 'PT Haldin Pacifik', 'Jenis': 'Perusahaan', 'Nama kontak': 'Bagian pembelian',
    'No HP': '+62 21 1234 5678', 'Email': 'beli@haldin.co.id', 'Website': 'www.haldin.co.id', 'Alamat': 'Jakarta' } });
  assert.ok(rp.ok && rp.daftarBerubah, JSON.stringify(rp));
  assert.ok(panggil({ aksi: 'config', token: tokPemilik }).master['Pilihan'].some(m => m.nilai['Daftar'] === 'Pembeli' && m.nilai['Pilihan'] === 'PT Haldin Pacifik'));
  const hal = rp.daftar.find(p => p.nama === 'PT Haldin Pacifik');
  assert.ok(hal.adaKontak && hal.diDaftar && hal.total === 0 && hal.trx === 0);
  // Salah ketik nama pembeli baru (belum ada penjualan): boleh diganti, daftar pilihan ikut diganti.
  rp = panggil({ aksi: 'pembeliSimpan', token: tokPemilik, id: hal.id, nilai: { 'Nama': 'PT Haldin Pacific', 'Jenis': 'Perusahaan', 'No HP': '+62 21 1234 5678' } });
  assert.ok(rp.ok, JSON.stringify(rp));
  const pilihanP = panggil({ aksi: 'config', token: tokPemilik }).master['Pilihan'].filter(m => m.nilai['Daftar'] === 'Pembeli').map(m => m.nilai['Pilihan']);
  assert.ok(pilihanP.includes('PT Haldin Pacific') && !pilihanP.includes('PT Haldin Pacifik'), pilihanP.join(', '));
  // Pemeriksaan isian.
  const salahP = (n) => panggil({ aksi: 'pembeliSimpan', token: tokPemilik, nilai: Object.assign({ 'Nama': 'Toko Uji' }, n) }).galat || '';
  assert.ok(/wajib/.test(salahP({ 'Nama': '' })));
  assert.ok(/koma/.test(salahP({ 'Nama': 'CV Maju, Jaya' })));
  assert.ok(/No HP/.test(salahP({ 'No HP': 'telpon aja' })));
  assert.ok(/Email/.test(salahP({ 'Email': 'bukan-email' })));
  assert.ok(/Website/.test(salahP({ 'Website': 'haldin' })));
  assert.ok(/Jenis/.test(salahP({ 'Jenis': 'Pabrik' })));
  assert.ok(/sudah ada/.test(salahP({ 'Nama': 'pt haldin pacific' })), 'nama kembar ditolak');
  assert.strictEqual(objek('Data Pembeli').length, 2, 'isian salah tidak ditulis');
  // Hapus kontak: Penjualan & daftar pilihan tidak berubah, pembelinya tetap tampil dari Penjualan.
  rp = panggil({ aksi: 'pembeliHapus', token: tokPemilik, id: objek('Data Pembeli').find(x => x['Nama'] === 'lusiani')['ID'] });
  assert.ok(rp.ok, JSON.stringify(rp));
  assert.strictEqual(objek('Data Pembeli').length, 1);
  const l3 = rp.daftar.find(p => p.key === 'lusiani');
  assert.ok(l3 && !l3.adaKontak && l3.total === totalPj('Lusiani'));
  assert.deepStrictEqual(J(sheets['Penjualan'].data), pjLama, 'tab Penjualan tidak berubah sama sekali');
  assert.deepStrictEqual(J(sheets['Daftar'].data.map(r => r[10])).filter(x => x && x !== 'PT Haldin Pacific'), daftarLama.map(r => r[10]).filter(x => x), 'daftar Pembeli lama tetap');
  assert.ok(['Tambah pembeli', 'Ubah pembeli', 'Hapus pembeli'].every(a => sheets['Log Aplikasi'].data.some(x => x[1] === a)), 'dicatat di Log');
}
cek('Data pembeli: gabungan kontak, daftar pilihan & Penjualan; total dari Penjualan; pembeli baru masuk daftar pilihan; Penjualan tidak diubah');

// ------------------------------------------------------------------ 10d. Data supplier
{
  const tokE2 = panggil({ aksi: 'masuk', pengguna: 'eko', sandi: '9937' }).token;
  assert.ok(/Hanya pemilik/.test(panggil({ aksi: 'suplier', token: tokE2 }).galat), 'pencatat tidak boleh melihat');
  let rs = panggil({ aksi: 'suplier', token: tokPemilik });
  assert.ok(rs.ok && rs.daftar.length === 0 && !sheets['Data Supplier'], 'membaca tidak membuat tab');
  rs = panggil({ aksi: 'suplierSimpan', token: tokPemilik, nilai: { 'Nama': ' Pak  Darmo ', 'Supplier apa': ['Kayu bakar', 'Bahan jeruk purut'], 'No HP': '0813-1111-2222',
    'Alamat': 'Ngunut, Tulungagung', 'Catatan': 'kirim tiap Kamis, Rp350rb/rit' } });
  assert.ok(rs.ok, JSON.stringify(rs));
  const shSp = sheets['Data Supplier'];
  assert.deepStrictEqual(shSp.data[0], ['ID', 'Timestamp', 'Nama', 'Supplier apa', 'No HP', 'Alamat', 'Catatan', 'Diubah oleh']);
  assert.strictEqual(shSp.format[5], '@', 'No HP teks');
  let sp = objek('Data Supplier');
  assert.deepStrictEqual([sp[0]['Nama'], sp[0]['Supplier apa'], sp[0]['No HP'], sp[0]['Diubah oleh']], ['Pak Darmo', 'Kayu bakar, Bahan jeruk purut', '0813-1111-2222', 'Mas Wildan']);
  assert.ok(rs.daftar.length === 1 && rs.daftar[0].barang === 'Kayu bakar, Bahan jeruk purut' && rs.daftar[0].id === rs.id && rs.daftar[0].baris === undefined);
  // Ubah
  rs = panggil({ aksi: 'suplierSimpan', token: tokPemilik, id: rs.id, nilai: { 'Nama': 'Pak Darmo', 'Supplier apa': 'Kayu bakar', 'No HP': '0813 1111 2222', 'Alamat': 'Ngunut' } });
  assert.ok(rs.ok && objek('Data Supplier').length === 1 && objek('Data Supplier')[0]['Supplier apa'] === 'Kayu bakar', JSON.stringify(rs));
  // Pemeriksaan
  const salahS = n => panggil({ aksi: 'suplierSimpan', token: tokPemilik, nilai: Object.assign({ 'Nama': 'Toko Jeriken Jaya', 'Supplier apa': 'Jeriken' }, n) }).galat || '';
  assert.ok(/Nama supplier wajib/.test(salahS({ 'Nama': '' })));
  assert.ok(/Supplier apa wajib/.test(salahS({ 'Supplier apa': [] })));
  assert.ok(/No HP/.test(salahS({ 'No HP': 'tanya pak RT' })));
  assert.ok(/sudah ada/.test(salahS({ 'Nama': 'pak darmo' })), 'nama kembar ditolak');
  assert.strictEqual(objek('Data Supplier').length, 1);
  assert.ok(/Hanya pemilik/.test(panggil({ aksi: 'suplierSimpan', token: tokE2, nilai: { 'Nama': 'X', 'Supplier apa': 'Y' } }).galat));
  // Hapus
  rs = panggil({ aksi: 'suplierHapus', token: tokPemilik, id: rs.id });
  assert.ok(rs.ok && rs.daftar.length === 0 && objek('Data Supplier').length === 0);
  assert.ok(['Tambah supplier', 'Ubah supplier', 'Hapus supplier'].every(a => sheets['Log Aplikasi'].data.some(x => x[1] === a)), 'dicatat di Log');
}
cek('Data supplier: tab dibuat saat pertama disimpan, No HP teks, kembar ditolak, ubah & hapus, hanya pemilik/admin');

// ------------------------------------------------------------------ 10e. Laba bersih per minggu (setelah semua pengeluaran)
{
  const shK = sheets['Kas'];
  const kosong = shK.data[0].map(() => '');
  const baris = (kat, rp) => { const r = kosong.slice(); r[1] = new Date(); r[2] = tgl(hariIni); r[3] = kat; r[4] = rp; r[5] = 'uji laba bersih'; return r; };
  // Kategori operasional yang masih ada di daftar (sudah termasuk biaya produksi, jadi tidak dikurangi lagi).
  const katOps = panggil({ aksi: 'config', token: tokPemilik }).master['Kategori Kas'].find(m => m.nilai['Kelompok'] === 'Operasional usaha').nilai['Kategori'];
  const awalRk = panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true });
  const m0 = awalRk.minggu[0];
  const cek0 = m => m.labaSetelahCicilan - m.keluarga - m.proyekLain - (m.upahHarian || 0) - m.lainKeluar + m.pemasukanLain;
  assert.strictEqual(m0.labaBersih, cek0(m0), 'rumus laba bersih');
  assert.strictEqual(m0.labaSetelahCicilan, m0.laba - m0.pengembangan - m0.cicilan);
  // Tambah: keluarga 100rb, proyek 40rb, kategori tak dikenal 25rb, bon pekerja 500rb (pembiayaan, tidak dihitung), bensin 30rb (sudah biaya produksi).
  shK.data.splice(1, 0, baris('Keluarga & pribadi', 100000), baris('Proyek bangunan', 40000), baris('Kategori aneh', 25000),
    baris('Bon pekerja (dipinjamkan)', 500000), baris(katOps, 30000));
  const rk = panggil({ aksi: 'ringkasan', token: tokPemilik, segar: true });
  const m1 = rk.minggu[0];
  assert.strictEqual(m1.keluarga - m0.keluarga, 100000);
  assert.strictEqual(m1.proyekLain - m0.proyekLain, 40000);
  assert.strictEqual(m1.lainKeluar - m0.lainKeluar, 25000, 'kategori yang belum dikenal ikut dikurangi');
  assert.strictEqual(m1.pembiayaan - m0.pembiayaan, -500000, 'bon tercatat di pembiayaan');
  assert.strictEqual(m0.labaBersih + (m1.laba - m0.laba) - m1.labaBersih, 165000,
    'laba bersih turun 100rb + 40rb + 25rb (bensin lewat laba usaha); bon tidak mengurangi');
  assert.strictEqual(m1.labaBersih, cek0(m1));
  assert.ok(m1.rinci && m1.rinci.kas.some(k => k.kel === 'Keluarga & pribadi' && k.rp === 100000) && m1.rinci.kas.some(k => k.kel === 'Belum dikategorikan' && k.rp === 25000),
    'catatan kas minggu ini ikut dikirim untuk rincian');
  // Bulan: laba bersih juga ada.
  const b0 = rk.bulan[0];
  assert.strictEqual(b0.labaBersih, b0.labaSetelahCicilan - b0.keluarga - b0.proyekLain - (b0.upahHarian || 0) - b0.lainKeluar + b0.pemasukanLain);
  shK.data.splice(1, 5);
}
cek('Laba bersih: laba usaha − pengembangan − cicilan − keluarga − proyek lain − upah harian − Kas belum dikategorikan + pemasukan lain; bon/pinjaman tidak dihitung');

// ------------------------------------------------------------------ 10f. Uang usaha & uang pribadi (dompet, pindah uang, hitung uang, bayar upah)
{
  const sh = buatData();
  const u = muat(sh);
  u.ctx.urutkanTab_ = s => {
    const info = u.ctx.kolomForm_(s);
    const akhir = s.getLastRow();
    if (akhir >= 3) s.getRange(2, 2, akhir - 1, info.kepala.length).sort([{ column: 3, ascending: false }, { column: 2, ascending: false }]);
  };
  const P = req => u.panggil(req);
  const ob = n => { const s = sh[n]; const k = s.data[0]; return s.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)).map(r => Object.fromEntries(k.map((h, j) => [h, r[j] === undefined ? '' : r[j]]))); };
  const tok = P({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).token;
  assert.ok(P({ aksi: 'penggunaSimpan', token: tok, baru: true, pengguna: 'tata', nama: 'Tata', peran: 'Pencatat', boleh: ['Kas'], mengatur: true, aktif: true,
    sandiBaru: '1234', wajibGanti: false }).ok);
  const tokTata = P({ aksi: 'masuk', pengguna: 'tata', sandi: '1234' }).token;
  assert.strictEqual(P({ aksi: 'config', token: tok }).fitur.dompet, true, 'aplikasi tahu API mendukung dompet');
  const kepalaKas = sh['Kas'].data[0].slice();
  const kasAwal = J(sh['Kas'].data.slice(1));
  const uang = () => { const x = P({ aksi: 'uang', token: tok, segar: true }); assert.ok(x.ok, JSON.stringify(x)); return x.uang; };
  const tunggu = () => { const t = Date.now(); while (Date.now() === t) { /* Timestamp berbeda */ } };
  let simpanKe = 0;
  const kas = (nilai, jenis, token) => { tunggu(); const x = P({ aksi: 'simpan', token: token || tok, tab: 'Kas', id: 'uang' + (++simpanKe), nilai, jenis }); return x; };

  // Hanya pemilik.
  assert.strictEqual(P({ aksi: 'uang', token: tokTata }).ok, false);
  assert.strictEqual(P({ aksi: 'uangHitung', token: tokTata, tanggal: hariIni, cara: 'Terpisah', usaha: 1, pribadi: 0, upah: 0 }).ok, false);
  assert.strictEqual(kas({ 'Tanggal': hariIni, 'Dari': 'Usaha', 'Jumlah (Rp)': 1000 }, 'pindah', tokTata).ok, false, 'pencatat tidak bisa pindah uang');
  // Belum pernah dihitung: belum ada saldo, tapi upah minggu ini sudah terhitung untuk isian awal.
  let x = uang();
  assert.strictEqual(x.ada, false); assert.strictEqual(x.usaha, null);
  assert.ok(x.upahMingguIni >= 0 && x.seninIni <= hariIni);

  // Catatan Kas dengan pilihan dompet: tab Kas tetap sama, dompet di tab tersembunyi.
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Bensin & servis pikap', 'Jumlah (Rp)': 70000, 'Keterangan': 'bensin pakai uang pribadi', 'Dompet': 'Pribadi' }).ok);
  assert.deepStrictEqual(sh['Kas'].data[0], kepalaKas, 'judul tab Kas tidak berubah (tidak ada kolom baru)');
  assert.ok(sh['Dompet Kas'] && sh['Dompet Kas'].tersembunyi, 'tab Dompet Kas dibuat & disembunyikan');
  const barisBensin = ob('Kas').find(k => k['Keterangan'] === 'bensin pakai uang pribadi');
  assert.deepStrictEqual(ob('Dompet Kas').map(d => [d['Kunci kas'], d['Dompet']]), [['w' + barisBensin['Timestamp'].getTime(), 'Pribadi']]);
  assert.strictEqual(kas({ 'Tanggal': hariIni, 'Kategori': 'Bensin & servis pikap', 'Jumlah (Rp)': 1, 'Keterangan': 'x', 'Dompet': 'Tabungan' }).ok, false);
  // Pencatat (bukan pemilik): pilihan dompet diabaikan, catatan tetap masuk.
  assert.ok(kas({ 'Tanggal': kemarin, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 15000, 'Keterangan': 'dicatat tata', 'Dompet': 'Usaha' }, undefined, tokTata).ok);
  assert.strictEqual(ob('Dompet Kas').length, 1);

  // Hitung uang pertama (patokan): terpisah.
  tunggu();
  let h = P({ aksi: 'uangHitung', token: tok, tanggal: hariIni, cara: 'Terpisah', usaha: 5000000, pribadi: 1000000, upah: 300000, keterangan: 'awal' });
  assert.ok(h.ok, JSON.stringify(h));
  assert.strictEqual(h.selisih, null, 'hitungan pertama belum punya pembanding');
  x = h.uang;
  assert.deepStrictEqual([x.ada, x.usaha, x.pribadi, x.total, x.upahUtang, x.bebas], [true, 5000000, 1000000, 6000000, 300000, 4700000]);
  const hu = ob('Hitung Uang');
  assert.strictEqual(hu.length, 1);
  assert.ok(String(hu[0]['Penjualan belum lunas']).length > 1, 'penjualan yang belum dibayar saat dihitung diingat');
  assert.strictEqual(hu[0]['Usaha menurut catatan (Rp)'], '');

  // Sesudah dihitung: Kas (dompet bawaan & pilihan), pindah uang, ambil bahan, penjualan, upah, bayar upah.
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 200000, 'Keterangan': 'jajan (bawaan: pribadi)' }).ok);
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Bensin & servis pikap', 'Jumlah (Rp)': 50000, 'Keterangan': 'bensin usaha', 'Dompet': 'Usaha' }).ok);
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Bensin & servis pikap', 'Jumlah (Rp)': 30000, 'Keterangan': 'bensin pribadi', 'Dompet': 'Pribadi' }).ok);
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Pinjaman masuk', 'Jumlah (Rp)': 100000, 'Keterangan': 'pinjam' }).ok, 'uang masuk');
  x = uang();
  assert.deepStrictEqual([x.usaha, x.pribadi], [5000000 - 50000 + 100000, 1000000 - 200000 - 30000]);
  // Pindah uang (gaji) lewat formulir Kas.
  let pn = kas({ 'Tanggal': hariIni, 'Dari': 'Usaha', 'Jumlah (Rp)': 2000000, 'Keterangan': 'Gaji minggu ini' }, 'pindah');
  assert.ok(pn.ok, JSON.stringify(pn));
  assert.deepStrictEqual(ob('Pindah Uang').map(p => [p['Dari'], p['Ke'], p['Jumlah (Rp)'], p['Keterangan']]), [['Usaha', 'Pribadi', 2000000, 'Gaji minggu ini']]);
  assert.strictEqual(sh['Kas'].data.length, kasAwal.length + 7, 'pindah uang tidak masuk tab Kas');
  assert.strictEqual(kas({ 'Tanggal': hariIni, 'Dari': 'Dompet', 'Jumlah (Rp)': 1 }, 'pindah').ok, false);
  assert.strictEqual(kas({ 'Tanggal': hariIni, 'Dari': 'Pribadi', 'Jumlah (Rp)': 0 }, 'pindah').ok, false);
  // Ambil bahan: uang dibawa − uang sisa keluar dari uang usaha.
  tunggu();
  assert.ok(P({ aksi: 'simpan', token: tok, tab: 'Ambil Bahan', id: 'ab1', nilai: { 'Tanggal': hariIni, 'Pengumpul': 'Rofik', 'Daerah': 'Tanen',
    'Kondisi bahan': 'Segar semua', 'Berat bahan (kg)': 1000, 'Uang dibawa (Rp)': 600000, 'Uang sisa (Rp)': 50000, 'Biaya lain di jalan (Rp)': 20000 } }).ok);
  // Penjualan lunas (Total dihitung dari jumlah × harga), dan penjualan lama yang baru dibayar.
  tunggu();
  assert.ok(P({ aksi: 'simpan', token: tok, tab: 'Penjualan', id: 'pj1', nilai: { 'Tanggal': hariIni, 'Pembeli': 'Bapak', 'Produk': 'Minyak jeruk purut (campur)',
    'Jumlah': 2, 'Harga satuan (Rp)': 600000, 'Status bayar': 'Lunas' } }).ok);
  tunggu();
  assert.ok(P({ aksi: 'simpan', token: tok, tab: 'Penjualan', id: 'pj2', nilai: { 'Tanggal': hariIni, 'Pembeli': 'Bapak', 'Produk': 'Minyak jeruk purut (campur)',
    'Jumlah': 1, 'Harga satuan (Rp)': 600000, 'Status bayar': 'Belum dibayar' } }).ok);
  x = uang();
  const usahaSebelumLunas = 5050000 - 2000000 - 550000 + 1200000;
  assert.deepStrictEqual([x.usaha, x.pribadi], [usahaSebelumLunas, 770000 + 2000000]);
  assert.strictEqual(x.piutang.rp, 9564000 + 600000);
  const tr = P({ aksi: 'terbaru', token: tok, tab: 'Penjualan', n: 50 });
  const lusiani = tr.data.find(d => d.nilai['Pembeli'] === 'Lusiani');
  const nl = Object.assign({}, lusiani.nilai); nl['Status bayar'] = 'Lunas';
  ['Hari', 'Timestamp', 'Satuan', 'Total (Rp)', 'Minyak terjual (kg)'].forEach(k => delete nl[k]);
  assert.ok(P({ aksi: 'ubah', token: tok, tab: 'Penjualan', id: lusiani.id, nilai: nl }).ok);
  x = uang();
  assert.strictEqual(x.usaha, usahaSebelumLunas + 9564000, 'penjualan lama yang dibayar sesudah dihitung menambah uang usaha');
  assert.strictEqual(x.rinci.Usaha.jual.n, 2);
  assert.strictEqual(x.piutang.rp, 600000);
  // Upah: dikerjakan menambah upah belum dibayar; dibayar mengurangi uang usaha.
  const ab = sh['Absensi Harian'];
  const barisUpah = ab.data[0].map(() => '');
  barisUpah[1] = new Date(Date.now() + 5000); barisUpah[2] = tgl(hariIni); barisUpah[3] = 'Rofik'; barisUpah[5] = '1 trip'; barisUpah[8] = 180000;
  ab.data.splice(1, 0, barisUpah);
  x = uang();
  assert.strictEqual(x.upahUtang, 300000 + 180000);
  let bu = P({ aksi: 'uangBayarUpah', token: tok, tanggal: hariIni, jumlah: 400000, keterangan: 'gajian Sabtu' });
  assert.ok(bu.ok, JSON.stringify(bu));
  x = bu.uang;
  const usahaKini = usahaSebelumLunas + 9564000 - 400000;
  assert.deepStrictEqual([x.usaha, x.upahUtang, x.bebas], [usahaKini, 80000, usahaKini - 80000]);
  assert.strictEqual(x.rinci.Usaha.gajian.rp, 400000);
  assert.strictEqual(x.rinci.Usaha.bahan.rp, 550000);
  assert.strictEqual(x.rinci.Pribadi.pindahMasuk.rp, 2000000);
  assert.ok(x.catatan.some(c => c.jenis === 'pindahKeluar' && c.dompet === 'Usaha' && c.rp === -2000000));
  assert.strictEqual(P({ aksi: 'uangBayarUpah', token: tok, tanggal: hariIni, jumlah: 0 }).ok, false);

  // Riwayat Kas: dompet setiap catatan, pindah uang ikut tampil; pencatat tidak melihatnya.
  let rw = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50 });
  assert.ok(rw.kepala.includes('Dompet'));
  const pindahR = rw.data.find(d => /^p:/.test(d.id));
  assert.ok(pindahR && pindahR.nilai['Jenis'] === 'Pindah uang' && pindahR.nilai['Dompet'] === 'Usaha → Pribadi');
  assert.strictEqual(rw.data.find(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)').nilai['Dompet'], 'Pribadi');
  assert.strictEqual(rw.data.find(d => d.nilai['Keterangan'] === 'bensin usaha').nilai['Dompet'], 'Usaha');
  assert.strictEqual(rw.data.find(d => d.nilai['Keterangan'] === 'dicatat tata').nilai['Dompet'], 'Pribadi', 'pilihan pencatat diabaikan: bawaan kelompok');
  assert.strictEqual(rw.total, sh['Kas'].data.length - 1 + 1);
  const urutTgl = rw.data.map(d => d.nilai['Tanggal']);
  assert.deepStrictEqual(urutTgl, urutTgl.slice().sort().reverse(), 'riwayat tetap urut tanggal');
  assert.ok(rw.data.findIndex(d => d.nilai['Keterangan'] === 'pinjam') > rw.data.indexOf(pindahR), 'pindah uang (dicatat belakangan) di atas catatan sebelumnya');
  const rwTata = P({ aksi: 'terbaru', token: tokTata, tab: 'Kas', n: 50 });
  assert.ok(!rwTata.data.some(d => /^p:/.test(d.id)) && !rwTata.kepala.includes('Dompet') && rwTata.data.every(d => d.nilai['Dompet'] === undefined));
  // Riwayat Kas dipisah per uang: hanya catatan uang itu, pindah uang tampil di keduanya; jumlah total ikut tersaring.
  const rwP = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50, dompet: 'Pribadi' });
  const rwU = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50, dompet: 'Usaha' });
  assert.strictEqual(rwP.dompetSaring, 'Pribadi');
  assert.ok(rwP.data.every(d => /^p:/.test(d.id) || d.nilai['Dompet'] === 'Pribadi') && rwP.data.some(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)'));
  assert.ok(rwU.data.every(d => /^p:/.test(d.id) || d.nilai['Dompet'] === 'Usaha') && rwU.data.some(d => d.nilai['Keterangan'] === 'bensin usaha'));
  assert.ok(rwP.data.some(d => d.id === pindahR.id) && rwU.data.some(d => d.id === pindahR.id), 'pindah uang di keduanya');
  assert.strictEqual(rwP.total + rwU.total - 1, rw.total, 'usaha + pribadi = semua (pindah uang dihitung sekali)');
  assert.deepStrictEqual(rwP.data.find(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)').id, rw.data.find(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)').id, 'ID sama dengan daftar Semua');
  assert.strictEqual(P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 1, dompet: 'Pribadi' }).total, rwP.total, 'total untuk "tampilkan lebih banyak"');
  const rwTataP = P({ aksi: 'terbaru', token: tokTata, tab: 'Kas', n: 50, dompet: 'Pribadi' });
  assert.ok(!rwTataP.dompetSaring && rwTataP.total === rwTata.total, 'pencatat: pilihan uang diabaikan');
  assert.ok(!P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50, dompet: 'Lain' }).dompetSaring, 'pilihan tidak dikenal = semua');

  // Ubah dompet catatan Kas (tanggal ikut diubah: baris pindah posisi, dompet tetap menempel).
  const bensinP = rw.data.find(d => d.nilai['Keterangan'] === 'bensin pribadi');
  assert.ok(P({ aksi: 'ubah', token: tok, tab: 'Kas', id: bensinP.id, nilai: { 'Tanggal': hariIni, 'Kategori': 'Bensin & servis pikap', 'Jumlah (Rp)': 30000,
    'Keterangan': 'bensin pribadi', 'Dompet': 'Usaha' } }).ok);
  x = uang();
  assert.deepStrictEqual([x.usaha, x.pribadi], [usahaKini - 30000, 2770000 + 30000]);
  rw = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50 });
  const jajan = rw.data.find(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)');
  assert.ok(P({ aksi: 'ubah', token: tok, tab: 'Kas', id: jajan.id, nilai: { 'Tanggal': kemarin, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 200000,
    'Keterangan': 'jajan (bawaan: pribadi)', 'Dompet': 'Usaha' } }).ok);
  rw = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50 });
  assert.strictEqual(rw.data.find(d => d.nilai['Keterangan'] === 'jajan (bawaan: pribadi)').nilai['Dompet'], 'Usaha', 'dompet ikut walau baris pindah tempat');
  assert.strictEqual(rw.data.find(d => d.nilai['Keterangan'] === 'bensin pakai uang pribadi').nilai['Dompet'], 'Pribadi');
  x = uang();
  assert.deepStrictEqual([x.usaha, x.pribadi], [usahaKini - 30000, 3000000], 'dipindah ke kemarin (sebelum dihitung): tidak dihitung lagi');
  // Ubah & hapus pindah uang lewat Riwayat Kas.
  assert.ok(P({ aksi: 'ubah', token: tok, tab: 'Kas', id: pindahR.id, nilai: { 'Tanggal': hariIni, 'Dari': 'Usaha', 'Jumlah (Rp)': 1500000, 'Keterangan': 'Gaji' } }).ok);
  x = uang();
  assert.deepStrictEqual([x.usaha, x.pribadi], [usahaKini - 30000 + 500000, 2500000]);
  assert.strictEqual(P({ aksi: 'ubah', token: tokTata, tab: 'Kas', id: pindahR.id, nilai: { 'Tanggal': hariIni, 'Dari': 'Usaha', 'Jumlah (Rp)': 1 } }).ok, false);
  assert.ok(P({ aksi: 'hapus', token: tok, tab: 'Kas', id: pindahR.id }).ok);
  assert.strictEqual(ob('Pindah Uang').length, 0);
  assert.strictEqual(P({ aksi: 'hapus', token: tok, tab: 'Kas', id: pindahR.id }).kode, 'BERUBAH');
  // Hapus catatan Kas: dompetnya ikut dihapus.
  const nDompet = ob('Dompet Kas').length;
  rw = P({ aksi: 'terbaru', token: tok, tab: 'Kas', n: 50 });
  assert.ok(P({ aksi: 'hapus', token: tok, tab: 'Kas', id: rw.data.find(d => d.nilai['Keterangan'] === 'bensin usaha').id }).ok);
  assert.strictEqual(ob('Dompet Kas').length, nDompet - 1);
  x = uang();
  const usahaAkhir = usahaKini - 30000 + 2000000 + 50000, pribadiAkhir = 1000000;
  assert.deepStrictEqual([x.usaha, x.pribadi], [usahaAkhir, pribadiAkhir]);

  // Hitung uang lagi, jadi satu: uang pribadi dianggap sesuai catatan, selisih dibanding catatan.
  tunggu();
  h = P({ aksi: 'uangHitung', token: tok, tanggal: hariIni, cara: 'Jadi satu', total: usahaAkhir + pribadiAkhir - 25000, upah: 80000 });
  assert.ok(h.ok, JSON.stringify(h));
  assert.strictEqual(h.selisih, -25000);
  assert.deepStrictEqual([h.uang.usaha, h.uang.pribadi, h.uang.dasar.cara], [usahaAkhir - 25000, pribadiAkhir, 'Jadi satu']);
  assert.deepStrictEqual(h.catatan, { usaha: usahaAkhir, pribadi: pribadiAkhir });
  const hitung2 = ob('Hitung Uang').find(r => r['Cara'] === 'Jadi satu');
  assert.deepStrictEqual([hitung2['Total dihitung (Rp)'], hitung2['Usaha menurut catatan (Rp)'], hitung2['Selisih (Rp)']], [usahaAkhir + pribadiAkhir - 25000, usahaAkhir, -25000]);
  // Ubah hitungan: angka catatan saat itu tetap, selisih dihitung ulang. Hapus: patokan kembali ke hitungan sebelumnya.
  h = P({ aksi: 'uangHitung', token: tok, id: h.uang.dasar.id, cara: 'Jadi satu', total: usahaAkhir + pribadiAkhir, upah: 80000, keterangan: 'cocok' });
  assert.ok(h.ok, JSON.stringify(h));
  assert.strictEqual(h.selisih, 0);
  assert.strictEqual(h.uang.usaha, usahaAkhir);
  h = P({ aksi: 'uangHitung', token: tok, id: h.uang.dasar.id, hapus: true });
  assert.ok(h.ok);
  assert.deepStrictEqual([h.uang.usaha, h.uang.pribadi, h.uang.dasar.ket], [usahaAkhir, pribadiAkhir, 'awal']);
  assert.strictEqual(P({ aksi: 'uangHitung', token: tok, tanggal: besok, cara: 'Terpisah', usaha: 1, pribadi: 1, upah: 0 }).ok, false, 'tidak bisa menghitung untuk besok');
  assert.strictEqual(P({ aksi: 'uangHitung', token: tok, tanggal: hariIni, cara: 'Terpisah', usaha: '', pribadi: 1, upah: 0 }).ok, false);
  // Bayar upah: ubah & hapus.
  const idBayar = h.uang.bayarUpah[0].id;
  assert.ok(P({ aksi: 'uangBayarUpah', token: tok, id: idBayar, tanggal: hariIni, jumlah: 480000 }).ok);
  assert.strictEqual(uang().upahUtang, 0);
  assert.ok(P({ aksi: 'uangBayarUpah', token: tok, id: idBayar, hapus: true }).ok);
  assert.strictEqual(uang().upahUtang, 480000);

  // Data lama tidak berubah: baris Kas yang sudah ada sebelum uji tetap sama persis.
  const kasAkhir = J(sh['Kas'].data.slice(1));
  kasAwal.forEach(b => assert.ok(kasAkhir.some(a => JSON.stringify(a) === JSON.stringify(b)), 'baris Kas lama tetap ada: ' + JSON.stringify(b)));
  assert.deepStrictEqual(sh['Kas'].data[0], kepalaKas);
  // Cache: hasil disimpan, dan langsung dibuang setelah ada perubahan.
  P({ aksi: 'uang', token: tok });
  assert.ok(P({ aksi: 'uang', token: tok }).ok);
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 10000, 'Keterangan': 'cache' }).ok);
  assert.strictEqual(P({ aksi: 'uang', token: tok }).uang.pribadi, pribadiAkhir - 10000, 'uang dihitung ulang setelah catatan baru');
  // Uang pemberian untuk pribadi: kategori Masuk dengan kelompok buatan sendiri "Pemasukan pribadi".
  // Otomatis masuk uang pribadi, tidak menambah laba bersih (bukan hasil usaha).
  const d = sh['Daftar'].data;
  const kosongD = d[0].map(() => '');
  const barisKat = kosongD.slice(); barisKat[16] = 'Pemberian (pribadi)'; barisKat[17] = 'Masuk'; barisKat[18] = 'Pemasukan pribadi';
  const iKat = d.findIndex((r, i) => i > 0 && !r[16]);
  if (iKat > 0) { d[iKat][16] = barisKat[16]; d[iKat][17] = barisKat[17]; d[iKat][18] = barisKat[18]; } else d.push(barisKat);
  const lbSebelum = P({ aksi: 'ringkasan', token: tok, segar: true }).minggu[0].labaBersih;
  assert.ok(kas({ 'Tanggal': hariIni, 'Kategori': 'Pemberian (pribadi)', 'Jumlah (Rp)': 500000, 'Keterangan': 'dari bapak' }).ok);
  assert.strictEqual(uang().pribadi, pribadiAkhir - 10000 + 500000, 'pemberian otomatis menambah uang pribadi');
  assert.strictEqual(P({ aksi: 'ringkasan', token: tok, segar: true }).minggu[0].labaBersih, lbSebelum, 'pemberian pribadi tidak menambah laba bersih');
}
cek('Uang usaha & pribadi: dompet Kas di tab terpisah, pindah uang lewat Kas, riwayat Kas dipisah per uang, hitung uang (terpisah/jadi satu), bayar upah, penjualan lunas belakangan, hanya pemilik');

// ------------------------------------------------------------------ 10g. Lebih cepat: baca sekali, banyak sekaligus, cache terdampak, hangatkan, idKirim
{
  const sh = buatData();
  const u = muat(sh);
  u.ctx.urutkanTab_ = s => {
    const info = u.ctx.kolomForm_(s);
    const akhir = s.getLastRow();
    if (akhir >= 3) s.getRange(2, 2, akhir - 1, info.kepala.length).sort([{ column: 3, ascending: false }, { column: 2, ascending: false }]);
  };
  const P = req => u.panggil(req);
  const tok = P({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).token;
  const cfg = P({ aksi: 'config', token: tok });
  assert.deepStrictEqual([cfg.fitur.banyak, cfg.fitur.antrianAksi], [true, true]);
  const nolkan = () => Object.values(sh).forEach(s => { s.dibaca = 0; });
  const dibaca = n => sh[n].dibaca || 0;

  // Config: tab Daftar dibaca sekali walau semua data induk diambil darinya.
  nolkan();
  assert.ok(P({ aksi: 'config', token: tok }).ok);
  assert.strictEqual(dibaca('Daftar'), 1, 'Daftar dibaca sekali untuk semua data induk');

  // Banyak sekaligus: config + ringkasan + uang dalam satu permintaan; setiap tab cukup dibaca sekali.
  P({ aksi: 'uangHitung', token: tok, tanggal: hariIni, cara: 'Terpisah', usaha: 1000000, pribadi: 0, upah: 0 });
  nolkan();
  let b = P({ aksi: 'banyak', token: tok, minta: [{ aksi: 'config' }, { aksi: 'ringkasan', segar: true }, { aksi: 'uang', segar: true }] });
  assert.ok(b.ok, JSON.stringify(b).slice(0, 300));
  assert.deepStrictEqual(b.hasil.map(x => x.ok), [true, true, true]);
  assert.ok(b.hasil[0].akses && b.hasil[1].minggu && b.hasil[2].uang.ada);
  ['Kas', 'Penjualan', 'Ambil Bahan', 'Absensi Harian', 'Daftar', 'Saring Minyak'].forEach(n => assert.ok(dibaca(n) <= 1, n + ' dibaca ' + dibaca(n) + ' kali'));
  // Tanpa banyak (permintaan terpisah) hasilnya sama.
  const r1 = P({ aksi: 'ringkasan', token: tok, segar: true });
  delete r1.dihitung; delete b.hasil[1].dihitung;
  assert.deepStrictEqual(b.hasil[1], r1, 'ringkasan lewat banyak = ringkasan biasa');
  // Hanya aksi baca.
  b = P({ aksi: 'banyak', token: tok, minta: [{ aksi: 'simpan', tab: 'Kas', nilai: {} }, { aksi: 'hapus' }, { aksi: 'banyak' }] });
  assert.deepStrictEqual(b.hasil.map(x => x.ok), [false, false, false]);
  assert.strictEqual(P({ aksi: 'banyak', token: 'salah', minta: [{ aksi: 'config' }] }).kode, 'SESI');
  // Pekerja (bukan admin): ringkasan & uang ditolak di dalam banyak, config tetap.
  const tokEko = P({ aksi: 'masuk', pengguna: 'eko', sandi: '9937' }).token;
  b = P({ aksi: 'banyak', token: tokEko, minta: [{ aksi: 'config' }, { aksi: 'ringkasan' }, { aksi: 'uang' }] });
  assert.deepStrictEqual(b.hasil.map(x => x.ok), [true, false, false]);

  // Cache terdampak: kontak pembeli & hitung uang tidak membuang cache ringkasan.
  P({ aksi: 'ringkasan', token: tok });
  assert.ok(P({ aksi: 'ringkasan', token: tok }).dariCache);
  assert.ok(P({ aksi: 'pembeliSimpan', token: tok, id: '', nilai: { 'Nama': 'Toko Cepat', 'No HP': '081234567890' } }).ok);
  assert.ok(P({ aksi: 'ringkasan', token: tok }).dariCache, 'kontak pembeli tidak membuang ringkasan');
  assert.ok(P({ aksi: 'uangBayarUpah', token: tok, tanggal: hariIni, jumlah: 1000 }).ok);
  assert.ok(P({ aksi: 'ringkasan', token: tok }).dariCache, 'bayar upah tidak membuang ringkasan');
  assert.ok(P({ aksi: 'uang', token: tok }).ok);
  assert.ok(P({ aksi: 'stokCatat', token: tok, jenis: 'Timbang', kg: 3, tanggal: hariIni }).ok);
  assert.ok(!P({ aksi: 'ringkasan', token: tok }).dariCache, 'atur stok membuang ringkasan (stok ada di ringkasan)');

  // Hangatkan: setelah menulis, ringkasan & uang terbaru ikut dikirim balik dan tersimpan di cache.
  let s1 = P({ aksi: 'simpan', token: tok, tab: 'Kas', id: 'cepat1', hangatkan: true,
    nilai: { 'Tanggal': hariIni, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 25000, 'Keterangan': 'hangat' } });
  assert.ok(s1.ok && s1.segar && s1.segar.ringkasan.ok && s1.segar.uang.ada);
  assert.strictEqual(s1.segar.uang.pribadi, -25000 - 0, 'uang yang dikirim balik sudah termasuk catatan ini');
  assert.ok(P({ aksi: 'ringkasan', token: tok }).dariCache, 'ringkasan yang dikirim balik juga sudah di cache');
  assert.strictEqual(P({ aksi: 'uang', token: tok }).uang.pribadi, -25000);
  const tanpa = P({ aksi: 'simpan', token: tok, tab: 'Kas', id: 'cepat2', nilai: { 'Tanggal': hariIni, 'Kategori': 'Keluarga & pribadi', 'Jumlah (Rp)': 1, 'Keterangan': 'x' } });
  assert.ok(tanpa.ok && tanpa.segar === undefined, 'tanpa hangatkan tidak ada data tambahan');
  // Pekerja yang menyimpan: tidak dikirimi ringkasan/uang.
  const ek = P({ aksi: 'simpan', token: tokEko, tab: 'Laporan Suling', id: 'cepat3', hangatkan: true, nilai: { 'Tanggal': hariIni, 'Anggota tim': ['Eko'],
    'Jumlah suling': 1, 'Kondisi bahan': 'Segar semua', 'Kondisi alat': 'Normal' } });
  assert.ok(ek.ok, JSON.stringify(ek));
  assert.deepStrictEqual(ek.segar, {});

  // idKirim: kiriman ulang dari antrian tidak dijalankan dua kali (untuk aksi selain simpan juga).
  const nBayar = () => (sh['Bayar Upah'].data.length);
  const sebelum = nBayar();
  assert.ok(P({ aksi: 'uangBayarUpah', token: tok, idKirim: 'kirim-ulang-1', tanggal: hariIni, jumlah: 5000 }).ok);
  const ulang = P({ aksi: 'uangBayarUpah', token: tok, idKirim: 'kirim-ulang-1', tanggal: hariIni, jumlah: 5000 });
  assert.ok(ulang.ok && ulang.dobel);
  assert.strictEqual(nBayar(), sebelum + 1);
  // Yang gagal boleh dikirim ulang.
  assert.strictEqual(P({ aksi: 'uangBayarUpah', token: tok, idKirim: 'kirim-ulang-2', tanggal: hariIni, jumlah: 0 }).ok, false);
  assert.ok(P({ aksi: 'uangBayarUpah', token: tok, idKirim: 'kirim-ulang-2', tanggal: hariIni, jumlah: 7000 }).ok);
  assert.strictEqual(nBayar(), sebelum + 2);

  // Pembeli & supplier baru memakai ID dari HP (supaya bisa langsung dibuka/diubah sebelum terkirim); ID aneh diganti.
  const pb = P({ aksi: 'pembeliSimpan', token: tok, id: '', idBaru: 'a1b2c3d4e5f60718', nilai: { 'Nama': 'CV Cepat Wangi' } });
  assert.ok(pb.ok && pb.id === 'a1b2c3d4e5f60718', JSON.stringify(pb).slice(0, 200));
  const sp = P({ aksi: 'suplierSimpan', token: tok, id: '', idBaru: '0123456789abcdef', nilai: { 'Nama': 'Pak Kilat', 'Supplier apa': ['Kayu bakar'] } });
  assert.ok(sp.ok && sp.id === '0123456789abcdef', JSON.stringify(sp).slice(0, 200));
  const aneh = P({ aksi: 'suplierSimpan', token: tok, id: '', idBaru: '=HAPUS()', nilai: { 'Nama': 'Pak Aneh', 'Supplier apa': ['Kayu bakar'] } });
  assert.ok(aneh.ok && /^[0-9a-f]{16}$/.test(aneh.id) && aneh.id !== '=HAPUS()');
  // Kiriman ulang pembeli baru dengan idKirim yang sama: tidak jadi dua baris.
  const nPb = () => sh['Data Pembeli'].data.length;
  const awalPb = nPb();
  assert.ok(P({ aksi: 'pembeliSimpan', token: tok, id: '', idBaru: 'ffff0000eeee1111', idKirim: 'pb-ulang', nilai: { 'Nama': 'Toko Ulang' } }).ok);
  assert.ok(P({ aksi: 'pembeliSimpan', token: tok, id: '', idBaru: 'ffff0000eeee1111', idKirim: 'pb-ulang', nilai: { 'Nama': 'Toko Ulang' } }).dobel);
  assert.strictEqual(nPb(), awalPb + 1);
}
cek('Lebih cepat: tab dibaca sekali per permintaan, banyak permintaan sekaligus, cache yang terdampak saja, hangatkan setelah menulis, kiriman ulang tidak dobel, ID pembeli/supplier dari HP');

// ------------------------------------------------------------------ 11. Semua file Apps Script dimuat bersama
const m3 = muat(buatData(), { semuaBerkas: true });
assert.ok(m3.panggil({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).ok);
cek('api.gs berjalan bersama Kode.gs, urut_otomatis.gs, ubah_kondisi_bahan.gs');

console.log('\nSemua uji API versi 7 lulus (' + langkah + ' kelompok).');
