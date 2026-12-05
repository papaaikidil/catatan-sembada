// Uji alur aplikasi (versi 3, API 7) di browser HP dengan api.gs asli di atas Google Sheet tiruan.
// Jalankan: node tes/ui7_test.js   (gambar layar disimpan di folder OUT)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { muat, formatTanggal } = require('./tiruan7');
const { buatData, isoHari } = require('./data_sembada');

const ASAL = 'https://papaaikidil.github.io/catatan-sembada/';
const API = 'https://script.google.com/macros/s/TES-SEMBADA/exec';
const OUT = process.env.OUT || '/tmp/sembada-layar';
const DOCS = path.join(__dirname, '..', 'docs');
fs.mkdirSync(OUT, { recursive: true });

const sheets = buatData();
const server = muat(sheets);
server.ctx.urutkanTab_ = sh => {
  const info = server.ctx.kolomForm_(sh);
  const akhir = sh.getLastRow();
  if (akhir >= 3) sh.getRange(2, 2, akhir - 1, info.kepala.length).sort([{ column: 3, ascending: false }, { column: 2, ascending: false }]);
};
const hariIni = isoHari(0), kemarin = isoHari(-1);
let jaringanMati = false;

const objek = n => { const sh = sheets[n]; const k = sh.data[0]; return sh.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)).map(r => Object.fromEntries(k.map((h, j) => [h, r[j] === undefined ? '' : r[j]]))); };
const iso = d => formatTanggal(d, 'yyyy-MM-dd');
const tunggu = ms => new Promise(r => setTimeout(r, ms));
let langkah = 0;
const cek = (nama) => { langkah++; console.log('  ✓ ' + nama); };

async function pasang(page) {
  await page.route(API + '**', async route => {
    if (jaringanMati) return route.abort('internetdisconnected');
    const req = JSON.parse(route.request().postData() || '{}');
    const body = server.panggil(req);
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route(ASAL + '**', async route => {
    const url = new URL(route.request().url());
    let f = url.pathname.replace('/catatan-sembada/', '') || 'index.html';
    if (f === 'config.js') return route.fulfill({ contentType: 'application/javascript', body: `window.SEMBADA_CONFIG={API_URL:'${API}',VERSI:'tes'};` });
    const p = path.join(DOCS, f);
    if (!fs.existsSync(p)) return route.fulfill({ status: 404, body: 'tidak ada' });
    const jenis = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[path.extname(p)] || 'application/octet-stream';
    await route.fulfill({ contentType: jenis, body: fs.readFileSync(p) });
  });
}

async function foto(page, nama, penuh) { await page.screenshot({ path: path.join(OUT, nama + '.png'), fullPage: !!penuh }); }
async function pilih(page, nama, nilai, akar) {
  const ok = await page.evaluate(([n, v, a]) => {
    const wadah = a ? document.querySelector(a) : document;
    const i = [...wadah.querySelectorAll('input[name="' + n + '"]')].find(x => x.value === v);
    if (!i) return false;
    i.closest('label').click();
    return true;
  }, [nama, nilai, akar || '']);
  assert.ok(ok, 'pilihan tidak ada: ' + nama + '=' + nilai);
}
async function isi(page, sel, nilai) { await page.fill(sel, ''); await page.fill(sel, String(nilai)); }
async function simpanDanKonfirmasi(page) {
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  await foto(page, 'konfirmasi-' + langkah);
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length, null, { timeout: 8000 });
}
// Gambar PNG polos 40x30 untuk uji unggah logo.
function pngPolos(w, h) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const potong = (jenis, data) => { const pj = Buffer.alloc(4); pj.writeUInt32BE(data.length); const jd = Buffer.concat([Buffer.from(jenis), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(jd)); return Buffer.concat([pj, jd, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const baris = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [200, 120, 30]).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), potong('IHDR', ihdr), potong('IDAT', zlib.deflateSync(baris)), potong('IEND', Buffer.alloc(0))]);
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const page = await context.newPage();
  const galatHalaman = [];
  page.on('pageerror', e => galatHalaman.push(e.message));
  page.on('console', m => { if (m.type() === 'error') galatHalaman.push(m.text()); });
  page.on('dialog', d => d.accept());
  await pasang(page);

  console.log('Dari aplikasi versi lama');
  // HP yang sebelumnya memakai versi 2 (PIN) dan masih punya 1 absensi belum terkirim.
  await page.goto(ASAL + 'tidak-ada');
  await page.evaluate(([tgl]) => {
    localStorage.setItem('sembada.sesi', JSON.stringify({pin: '250610', nama: 'Mas Wildan'}));
    localStorage.setItem('sembada.antrian', JSON.stringify([{id: 'lama1', tab: 'Absensi', waktu: Date.now(), status: 'galat', galat: 'PIN salah',
      nilai: {'Tanggal': tgl, 'Keterangan': 'dari HP lama', baris: [{nama: 'Rofik', pekerjaan: '2 trip', alat: '', upah: 0}]}}]));
    localStorage.setItem('kepuh.sesi', '{"token":"punya-kepuh"}');
  }, [isoHari(-6)]);
  await page.goto(ASAL);
  await page.waitForSelector('#form-masuk');
  const sisa = await page.evaluate(() => Object.keys(localStorage).sort());
  assert.ok(!sisa.some(k => k.indexOf('sembada.') === 0), 'data versi lama (termasuk PIN) dihapus: ' + sisa);
  assert.ok(sisa.includes('kepuh.sesi'), 'data Catatan Sembada Kepuh di alamat yang sama tidak disentuh');
  assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('sembada7.antrian')).length), 1);
  await foto(page, '01-masuk');
  cek('antrian versi lama dipindahkan, PIN lama dihapus, data Kepuh tidak tersentuh');

  console.log('Masuk');
  await isi(page, '#pengguna', 'wildan');
  await isi(page, '#sandi', '1234');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.galat-kartu');
  await isi(page, '#sandi', '250610');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.grid-catatan');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length);
  assert.ok(objek('Absensi Harian').some(a => a['Keterangan'] === 'dari HP lama' && a['Pekerjaan'] === '2 trip'), 'absensi dari HP lama terkirim');
  const menu = await page.$$eval('.tombol-catatan b', bs => bs.map(b => b.textContent));
  assert.deepStrictEqual(menu, ['Ambil Bahan', 'Laporan Suling', 'Saring Minyak', 'Absensi', 'Penjualan', 'Kas', 'Data pembeli', 'Data supplier', 'Catatan bon'], 'Produksi Suling tidak ditampilkan lagi (diganti Laporan Suling); pemilik dapat Data pembeli, Data supplier & Catatan bon');
  await page.waitForSelector('#kotak-ringkas .angka-grid');
  await page.waitForSelector('#kotak-ringkas .kartu-stok');
  assert.ok(/Stok minyak sekarang/.test(await page.textContent('#kotak-ringkas')), 'stok minyak di beranda');
  await foto(page, '02-beranda', true);
  cek('masuk dengan nama pengguna + PIN lama sebagai sandi; antrian lama terkirim');

  console.log('Absensi (semua upah dari absensi)');
  await page.goto(ASAL + '#/isi/suling');
  await page.waitForFunction(() => location.hash === '#/');
  await page.goto(ASAL + '#/isi/absensi');
  await page.waitForSelector('.baris-kisi');
  const judulTim = await page.$$eval('.kelompok-judul span', s => s.map(x => x.textContent));
  assert.deepStrictEqual(judulTim, ['Pengumpul · 3 orang', 'Tim suling · 1 orang']);
  const opsiSuling = await page.$$eval('.baris-kisi[data-peran="Tim suling"] input', i => i.map(x => x.value));
  assert.deepStrictEqual(opsiSuling, ['', 'Libur', '1x suling', '2x suling', '3x suling', 'Harian 2 orang', '__kerjaLain'], opsiSuling.join());
  assert.strictEqual(await page.$('[data-isi-semua="Tim suling"]'), null, 'isi cepat tidak perlu untuk tim satu regu');
  await page.click('[data-isi-semua="Pengumpul"]');
  const namaOrang = await page.evaluate(() => JSON.parse(localStorage.getItem('sembada7.konfig')).master.Karyawan.filter(k => k.aktif).map(k => k.nilai.Nama));
  const j = n => namaOrang.indexOf(n);
  await pilih(page, 'b1_o' + j('Eko & Pak Gatot'), '2x suling');
  await pilih(page, 'b1_o' + j('Mas Romadi'), 'Harian kenek');
  // "Kerja lain…" di baris Pak Muh membuka isian kerja lain dengan Pak Muh sudah dicentang.
  await pilih(page, 'b1_o' + j('Pak Muh'), '__kerjaLain');
  await page.waitForSelector('.bidang-kerja-lain .kerja-lain:not([hidden])');
  assert.ok(await page.$eval('input[name=b2_siapa][value="Pak Muh"]', e => e.checked), 'Pak Muh tercentang di kerja lain');
  await isi(page, '[name=b2_kerja]', 'Tambal kolam');
  await page.click('#tombol-simpan');
  await page.waitForSelector('.bidang-kerja-lain.salah');
  assert.ok(/untuk apa/.test(await page.textContent('.bidang-kerja-lain .pesan-salah')));
  await pilih(page, 'b2_untuk', 'Proyek bangunan & lainnya');
  await isi(page, '[name=b2_u' + j('Pak Muh') + ']', '50000');
  await page.waitForSelector('#pratinjau:not([hidden])');
  assert.ok(/Rp406\.000/.test(await page.textContent('#pratinjau')), 'perkiraan upah: 76.000 + 100.000 + 180.000 + 50.000: ' + await page.textContent('#pratinjau'));
  await foto(page, '04-absensi', true);
  await simpanDanKonfirmasi(page);
  const ah = objek('Absensi Harian').filter(a => iso(a['Tanggal']) === hariIni);
  assert.strictEqual(ah.find(a => a.Nama === 'Rofik')['Upah (Rp)'], 76000);
  assert.strictEqual(ah.find(a => a.Nama === 'Mas Romadi')['Pekerjaan'], 'Harian kenek');
  const kl = ah.find(a => a.Nama === 'Pak Muh' && a['Pekerjaan'] === 'Kerja lain');
  assert.strictEqual(kl['Upah (Rp)'], 50000); assert.strictEqual(kl['Kerja lain untuk'], 'Proyek bangunan & lainnya'); assert.strictEqual(kl['Pos upah'], 'Harian & lain');
  assert.ok(!ah.some(a => a.Nama === 'Pak Muh' && a['Pekerjaan'] !== 'Kerja lain'), 'Pak Muh hari ini hanya kerja lain');
  const eko = ah.find(a => a.Nama === 'Eko & Pak Gatot');
  assert.deepStrictEqual([eko['Pekerjaan'], eko['Jumlah sulingan'], eko['Upah (Rp)'], eko['Pos upah'], eko['Alat']], ['2x suling', 2, 180000, 'Penyulingan', 'Ketel 1']);
  assert.strictEqual(ah.length, 4);
  assert.ok(!sheets['Produksi Suling'] || !objek('Produksi Suling').length, 'tidak ada catatan ganda di Produksi Suling');
  cek('absensi: tim suling 1x/2x/3x suling (sulingan & upah ikut tercatat), "Kerja lain…" membuka isian kerja lain');

  console.log('Ambil bahan, saring, penjualan, kas');
  await page.goto(ASAL + '#/isi/ambil');
  await page.waitForSelector('#formulir');
  await pilih(page, 'b1', 'Rofik');
  await pilih(page, 'b1', 'Mas Romadi');
  await pilih(page, 'b2', 'Tanen');
  await pilih(page, 'b3', 'Segar semua');
  await isi(page, '[name=b4]', '1.075');
  await isi(page, '[name=b5]', '550000');
  await isi(page, '[name=b6]', '40000');
  await simpanDanKonfirmasi(page);
  const ab = objek('Ambil Bahan')[0];
  assert.strictEqual(ab['Berat bahan (kg)'], 1075); assert.strictEqual(ab['Pengumpul'], 'Rofik, Mas Romadi'); assert.strictEqual(ab['Biaya lain di jalan (Rp)'], 0);
  await page.goto(ASAL + '#/isi/saring');
  await page.waitForSelector('#formulir');
  await isi(page, '[name=b1]', '2');
  await isi(page, '[name=b2]', '3,4');
  await pilih(page, 'b4', 'Segar semua');
  await pilih(page, 'b5', 'Normal');
  await simpanDanKonfirmasi(page);
  const sm = objek('Saring Minyak')[0];
  assert.strictEqual(sm['Minyak (kg)'], 3.4); assert.strictEqual(sm['Kondisi alat'], 'Normal');
  // Minyak dari sisa saringan: 0 sulingan, kondisi boleh kosong, keterangan wajib.
  await page.goto(ASAL + '#/isi/saring');
  await page.waitForSelector('#formulir');
  await isi(page, '[name=b1]', '0');
  await isi(page, '[name=b2]', '0,85');
  assert.ok(/sisa saringan/.test(await page.textContent('#pratinjau')), 'pratinjau minyak sisa saringan');
  await page.click('#tombol-simpan');
  await page.waitForSelector('.bidang.salah[data-h="Keterangan"]');
  assert.strictEqual(await page.$('.bidang.salah[data-h="Kondisi bahan"]'), null, 'kondisi bahan boleh kosong');
  await isi(page, '[name=b7]', 'kumpulan sisa saringan seminggu');
  await simpanDanKonfirmasi(page);
  const smSisa = objek('Saring Minyak').find(x => x['Keterangan'] === 'kumpulan sisa saringan seminggu');
  assert.ok(smSisa && smSisa['Jumlah sulingan yang disaring'] === 0 && smSisa['Minyak (kg)'] === 0.85 && smSisa['Kondisi bahan'] === '', JSON.stringify(smSisa));
  await page.goto(ASAL + '#/terbaru/saring');
  await page.waitForFunction(() => /dari sisa saringan/.test(document.querySelector('#daftar-entri').textContent));
  await foto(page, 'saring-sisa');
  { const shS = sheets['Saring Minyak']; const j = shS.data.findIndex(x => x.includes('kumpulan sisa saringan seminggu')); shS.data.splice(j, 1); }
  await page.goto(ASAL + '#/isi/jual');
  await page.waitForSelector('#formulir');
  await pilih(page, 'b1', 'Lusiani');
  await pilih(page, 'b2', 'Minyak jeruk purut (campur)');
  assert.strictEqual(await page.inputValue('[name=b4]'), '600000', 'harga biasa terisi otomatis');
  await isi(page, '[name=b3]', '10');
  await pilih(page, 'b5', 'Lunas');
  await simpanDanKonfirmasi(page);
  assert.strictEqual(objek('Penjualan')[0]['Jumlah'], 10);
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  // Pemilik: jenis catatan (uang keluar/masuk atau pindah uang) dan pilihan uang usaha/pribadi yang ikut kategori.
  assert.ok(await page.$eval('input[name=b0][value="Uang keluar/masuk"]', e => e.checked));
  assert.ok(await page.isHidden('#b2'), 'arah pindah uang tersembunyi saat mencatat uang keluar/masuk');
  await page.selectOption('[name=b3]', 'Keluarga & pribadi');
  assert.ok(await page.$eval('input[name=b5][value="Uang pribadi"]', e => e.checked), 'keluarga & pribadi = uang pribadi');
  await page.selectOption('[name=b3]', 'Bensin & servis pikap');
  assert.ok(await page.$eval('input[name=b5][value="Uang usaha"]', e => e.checked), 'kategori usaha = uang usaha');
  await isi(page, '[name=b4]', '150000');
  await isi(page, '[name=b6]', 'bensin grandmax');
  await simpanDanKonfirmasi(page);
  assert.strictEqual(objek('Kas')[0]['Kategori'], 'Bensin & servis pikap');
  assert.deepStrictEqual(objek('Dompet Kas').map(d => d['Dompet']), ['Usaha']);
  // Tanggal masa depan: besok boleh (dengan peringatan di layar periksa), lebih dari 30 hari ditolak.
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  await page.fill('[name=b1]', isoHari(31));
  await page.selectOption('[name=b3]', 'Bensin & servis pikap');
  await isi(page, '[name=b4]', '1000');
  await isi(page, '[name=b6]', 'uji tanggal');
  await page.click('#tombol-simpan');
  await page.waitForSelector('.bidang.salah .pesan-salah:not([hidden])');
  assert.ok(/paling jauh 30 hari/.test(await page.textContent('.bidang.salah .pesan-salah')));
  await page.fill('[name=b1]', isoHari(1));
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  assert.ok(/adalah besok/.test(await page.textContent('.tirai .pratinjau.awas')), 'peringatan tanggal besok');
  await foto(page, 'konfirmasi-besok');
  await page.click('.tirai [data-aksi="ubah"]');
  await page.click('#tombol-kosong');
  cek('ambil bahan, saring minyak, penjualan (harga otomatis), kas; tanggal besok boleh, lebih dari 30 hari ditolak');

  console.log('Ringkasan & riwayat');
  await page.goto(ASAL + '#/ringkasan');
  await page.waitForSelector('.daftar-baris');
  const teks = await page.textContent('.isi');
  assert.ok(/Per alat suling/.test(teks) && /Ketel 1/.test(teks) && /Upah per orang/.test(teks) && /PERHATIAN/.test(teks) && /Cicilan kendaraan/.test(teks), teks.slice(0, 400));
  await page.waitForSelector('#daftar-keterangan .baris-ket');
  await page.click('#catat-timbang');
  await page.waitForSelector('.tirai form');
  assert.strictEqual(await page.$eval('.tirai input[name=t0]:checked', x => x.value), 'Kurangi stok', 'cara bawaan: kurangi stok');
  await pilih(page, 't0', 'Samakan dengan timbangan');
  assert.ok(await page.isHidden('.tirai [name=t2]') && await page.isVisible('.tirai [name=t3]'), 'isian berganti sesuai cara');
  await isi(page, '.tirai [name=t3]', '12,5');
  await isi(page, '.tirai [name=t6]', 'dua jeriken');
  await foto(page, '05a-timbang');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => !document.querySelector('.tirai') && /Timbang & atur stok terakhir/.test(document.querySelector('.kartu-stok').textContent));
  const stokSheet = objek('Stok Minyak');
  assert.strictEqual(stokSheet.length, 1); assert.strictEqual(stokSheet[0]['Stok ditimbang (kg)'], 12.5); assert.strictEqual(stokSheet[0]['Diisi oleh'], 'Mas Wildan');
  assert.ok(/12,5 kg/.test(await page.textContent('.kartu-stok')));
  // Hasil timbang bisa diketuk lalu diubah
  await page.click('.kartu-stok [data-timbang="0"]');
  await page.waitForSelector('.tirai [data-aksi="hapus"]');
  assert.strictEqual(await page.inputValue('.tirai [name=t3]'), '12,5', 'isian terisi hasil timbang lama');
  await isi(page, '.tirai [name=t3]', '13,25');
  await foto(page, '05b-ubah-timbang');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => !document.querySelector('.tirai') && /13,25 kg/.test(document.querySelector('.kartu-stok').textContent));
  assert.strictEqual(objek('Stok Minyak').length, 1); assert.strictEqual(objek('Stok Minyak')[0]['Stok ditimbang (kg)'], 13.25);
  assert.strictEqual(objek('Stok Minyak')[0]['Keterangan'], 'dua jeriken');
  // Atur stok: kurangi 2,9 kg karena hilang (pratinjau stok jadi), tidak boleh lebih dari stok.
  await page.click('#catat-timbang');
  await page.waitForSelector('.tirai [name=t2]');
  await isi(page, '.tirai [name=t2]', '20');
  await pilih(page, 't4', 'Hilang');
  await page.waitForFunction(() => /13,25 kg → -6,75 kg[\s\S]*tidak boleh minus/.test(document.getElementById('pratinjau-stok').textContent));
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai .bidang.salah[data-h="Jumlah (kg)"]');
  await isi(page, '.tirai [name=t2]', '2,9');
  await isi(page, '.tirai [name=t6]', 'jeriken berkurang');
  await page.waitForFunction(() => /13,25 kg → 10,35 kg/.test(document.getElementById('pratinjau-stok').textContent));
  await foto(page, '05c-kurangi-stok');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => !document.querySelector('.tirai') && /10,35 kg/.test(document.querySelector('.kartu-stok .stok-angka').textContent));
  let atur = objek('Stok Minyak')[0];
  assert.deepStrictEqual([atur['Jenis'], atur['Diatur (kg)'], atur['Alasan'], atur['Keterangan']], ['Kurangi', 2.9, 'Hilang', 'jeriken berkurang']);
  const kartuStok = await page.textContent('.kartu-stok');
  assert.ok(/− dikurangi 2,9 kg/.test(kartuStok) && /Dikurangi[\s\S]*−2,9 kg[\s\S]*Hilang/.test(kartuStok), kartuStok);
  await foto(page, '05d-stok-dikurangi');
  // Ubah jumlahnya, lalu hapus: stok kembali.
  await page.click('.kartu-stok [data-timbang="0"]');
  await page.waitForSelector('.tirai [data-aksi="hapus"]');
  assert.strictEqual(await page.inputValue('.tirai [name=t2]'), '2,9');
  assert.ok(await page.$eval('.tirai input[name=t4][value="Hilang"]', x => x.checked));
  await isi(page, '.tirai [name=t2]', '3');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => !document.querySelector('.tirai') && /10,25 kg/.test(document.querySelector('.kartu-stok .stok-angka').textContent));
  await page.click('.kartu-stok [data-timbang="0"]');
  await page.click('.tirai [data-aksi="hapus"]');
  await page.waitForFunction(() => document.querySelectorAll('.tirai').length === 2);
  await page.locator('.tirai').last().locator('[data-aksi="hapus"]').click();
  await page.waitForFunction(() => !document.querySelector('.tirai') && /13,25 kg/.test(document.querySelector('.kartu-stok .stok-angka').textContent));
  assert.strictEqual(objek('Stok Minyak').length, 1);
  assert.ok(/Tambal kolam/.test(await page.textContent('#daftar-keterangan')), 'kerja lain muncul di daftar keterangan');
  await page.click('details.lipat summary');
  await foto(page, '05-ringkasan', true);

  // Setiap kotak angka minggu bisa diketuk dan menampilkan rinciannya.
  const kunciAngka = await page.$$eval('.angka-grid .angka[data-jenis="minggu"]', a => a.map(x => x.dataset.angka));
  assert.deepStrictEqual(kunciAngka, ['penjualan', 'laba', 'labaBersih', 'minyak', 'minyakPerSulingan', 'sulingan', 'rendemen', 'bahanKg', 'hargaBahan', 'biayaPerKg', 'totalUpah', 'belumLunas', 'hariKosong']);
  const harap = {
    penjualan: /Catatan penjualan · \d+[\s\S]*Lusiani/, laba: /Penjualan[\s\S]*Beli bahan[\s\S]*Upah penyuling[\s\S]*Operasional & perawatan[\s\S]*Laba usaha/,
    labaBersih: /Laba usaha[\s\S]*Pengembangan usaha[\s\S]*Cicilan kendaraan[\s\S]*Keluarga & pribadi[\s\S]*Proyek lain[\s\S]*Upah kerja harian[\s\S]*Laba bersih\s*-?Rp/,
    minyak: /Catatan saring · \d+/, minyakPerSulingan: /Minyak dihasilkan ÷ jumlah sulingan/, sulingan: /Ketel 1[\s\S]*Hari per hari/,
    rendemen: /× 100%/, bahanKg: /Trip ambil bahan · \d+[\s\S]*Tanen/, hargaBahan: /Harga per trip[\s\S]*\/kg/, biayaPerKg: /Biaya produksi[\s\S]*÷/,
    totalUpah: /Upah pengumpul[\s\S]*Per orang[\s\S]*Rofik/, belumLunas: /Penjualan belum lunas · \d+/, hariKosong: /Hari per hari[\s\S]*(Kosong|sulingan|Tidak ada catatan)/
  };
  for (const k of kunciAngka) {
    await page.click('.kartu .angka[data-jenis="minggu"][data-angka="' + k + '"]');
    await page.waitForSelector('.lembar-rinci');
    const isiLembar = await page.textContent('.lembar-rinci');
    assert.ok(harap[k].test(isiLembar), k + ': ' + isiLembar.slice(0, 300));
    assert.ok(!/setelah Apps Script diperbarui/.test(isiLembar), k + ': catatan asli sudah ada');
    if (['laba', 'labaBersih', 'hariKosong', 'bahanKg', 'biayaPerKg'].includes(k)) {
      // Lembar dibentangkan supaya seluruh isinya terlihat di gambar.
      await page.addStyleTag({ content: '.tirai{position:absolute;bottom:auto;min-height:100%}.lembar{max-height:none}#toast{display:none}' });
      await page.locator('.lembar').screenshot({ path: path.join(OUT, '05b-rinci-' + k + '.png') });
      await page.evaluate(() => document.querySelectorAll('style').forEach(x => { if (/min-height:100%/.test(x.textContent)) x.remove(); }));
    }
    await page.click('.lembar-rinci .tombol-tutup');
    await page.waitForFunction(() => !document.querySelector('.tirai'));
  }
  // Komponen biaya bisa dibuka: upah penyuling menunjukkan siapa dan pekerjaannya.
  await page.click('.kartu .angka[data-jenis="minggu"][data-angka="laba"]');
  await page.waitForSelector('.lembar-rinci');
  await page.evaluate(() => [...document.querySelectorAll('.lembar-rinci details.rinci-lipat summary')].find(x => /Upah penyuling/.test(x.textContent)).click());
  assert.ok(/Eko & Pak Gatot[\s\S]*2x suling/.test(await page.textContent('.lembar-rinci details[open] .lipat-isi')), 'upah penyuling dirinci per orang per hari');
  await page.addStyleTag({ content: '.tirai{position:absolute;bottom:auto;min-height:100%}.lembar{max-height:none}#toast{display:none}' });
  await page.locator('.lembar').screenshot({ path: path.join(OUT, '05c-rinci-laba-dibuka.png') });
  await page.evaluate(() => document.querySelectorAll('style').forEach(x => { if (/min-height:100%/.test(x.textContent)) x.remove(); }));
  await page.click('.lembar-rinci .tombol-tutup');
  await page.waitForFunction(() => !document.querySelector('.tirai'));
  // Upah per orang di kartu Minggu: ketuk nama untuk upah per hari (untuk gajian).
  await page.evaluate(() => [...document.querySelectorAll('.kartu details.rinci-lipat summary')].find(x => /Eko & Pak Gatot/.test(x.textContent)).click());
  assert.ok(/2x suling/.test(await page.evaluate(() => [...document.querySelectorAll('.kartu details.rinci-lipat[open]')].map(x => x.textContent).join(' '))));

  // Setiap kotak di kartu Bulan juga bisa diketuk.
  const kunciBulan = await page.$$eval('.angka[data-jenis="bulan"]', a => a.map(x => x.dataset.angka));
  assert.deepStrictEqual(kunciBulan, ['penjualan', 'laba', 'labaBersih', 'minyak', 'sulingan', 'biayaProduksi', 'totalUpah', 'cicilan', 'labaSetelahCicilan', 'keluarga',
    'proyekLain', 'pemasukanLain', 'belumDibayar', 'perubahanKas']);
  const harapBulan = {
    penjualan: /Catatan penjualan · \d+/, laba: /Beli bahan[\s\S]*Laba usaha/, labaBersih: /Laba usaha[\s\S]*Keluarga & pribadi[\s\S]*Laba bersih/,
    minyak: /Catatan saring · \d+/, sulingan: /Ketel 1[\s\S]*Hari yang ada catatan/,
    biayaProduksi: /Upah pengumpul[\s\S]*Biaya produksi/, totalUpah: /Per orang \(untuk gajian\)[\s\S]*Rofik/, cicilan: /Cicilan kendaraan/,
    labaSetelahCicilan: /Pengembangan usaha[\s\S]*Cicilan kendaraan/, keluarga: /Keluarga & pribadi/, proyekLain: /Proyek lain \(bahan & bayar\)[\s\S]*Upah kerja harian/,
    pemasukanLain: /Pemasukan lain/, belumDibayar: /Penjualan belum dibayar · \d+/, perubahanKas: /Laba setelah cicilan[\s\S]*Pembiayaan bersih[\s\S]*Perubahan kas/
  };
  for (const k of kunciBulan) {
    await page.click('.angka[data-jenis="bulan"][data-angka="' + k + '"]');
    await page.waitForSelector('.lembar-rinci');
    const isiLembar = await page.textContent('.lembar-rinci');
    assert.ok(harapBulan[k].test(isiLembar), 'bulan ' + k + ': ' + isiLembar.slice(0, 300));
    assert.ok(!/setelah Apps Script diperbarui|hanya disiapkan/.test(isiLembar), 'bulan ' + k + ': catatan asli sudah ada');
    if (['perubahanKas', 'totalUpah'].includes(k)) {
      if (k === 'totalUpah') await page.evaluate(() => [...document.querySelectorAll('.lembar-rinci .daftar-baris details.rinci-lipat summary')].find(x => /Rofik/.test(x.textContent)).click());
      await page.addStyleTag({ content: '.tirai{position:absolute;bottom:auto;min-height:100%}.lembar{max-height:none}#toast{display:none}' });
      await page.locator('.lembar').screenshot({ path: path.join(OUT, '05d-bulan-' + k + '.png') });
      await page.evaluate(() => document.querySelectorAll('style').forEach(x => { if (/min-height:100%/.test(x.textContent)) x.remove(); }));
    }
    await page.click('.lembar-rinci .tombol-tutup');
    await page.waitForFunction(() => !document.querySelector('.tirai'));
  }

  // Catatan saring untuk membetulkan stok diberi tanda; Apps Script lama (tanpa catatan asli) tetap bisa dibuka.
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('sembada7.ringkasan'));
    r.minggu[0].rinci.saring.push({tgl: r.minggu[0].mulai, sulingan: 4, kg: 7.04, ket: 'Catatan ini hanya agar stok real time kembali ke 0'});
    localStorage.setItem('sembada7.ringkasan', JSON.stringify(r));
  });
  await page.click('.kartu .angka[data-jenis="minggu"][data-angka="minyak"]');
  await page.waitForSelector('.lembar-rinci');
  assert.ok(/membetulkan stok/.test(await page.textContent('.lembar-rinci')));
  await page.click('.lembar-rinci [data-aksi="tutup"].tombol');
  await page.waitForFunction(() => !document.querySelector('.tirai'));
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('sembada7.ringkasan'));
    r.minggu.forEach(m => { delete m.rinci; delete m.hari; });
    localStorage.setItem('sembada7.ringkasan', JSON.stringify(r));
  });
  await page.selectOption('#pilih-minggu', await page.evaluate(() => JSON.parse(localStorage.getItem('sembada7.ringkasan')).minggu[1].mulai));
  await page.click('.kartu .angka[data-jenis="minggu"][data-angka="hariKosong"]');
  await page.waitForSelector('.lembar-rinci');
  assert.ok(/setelah Apps Script diperbarui/.test(await page.textContent('.lembar-rinci')));
  await page.keyboard.press('Escape');
  await page.click('.tirai', { position: { x: 10, y: 10 } });
  await page.waitForFunction(() => !document.querySelector('.tirai'));
  await page.selectOption('#pilih-minggu', await page.evaluate(() => JSON.parse(localStorage.getItem('sembada7.ringkasan')).minggu[0].mulai));
  // Kotak di Beranda juga bisa diketuk. (Aplikasi dibuka ulang: ringkasan dimuat lagi dari API karena salinan di HP tadi dipangkas.)
  await page.goto(ASAL + '#/');
  await page.reload();
  await page.waitForFunction(() => { const r = JSON.parse(localStorage.getItem('sembada7.ringkasan') || 'null'); return r && r.minggu[0].rinci; });
  await page.waitForSelector('#kotak-ringkas .angka[data-angka="penjualan"]');
  await page.click('#kotak-ringkas .angka[data-angka="penjualan"]');
  await page.waitForSelector('.lembar-rinci');
  assert.ok(/Catatan penjualan/.test(await page.textContent('.lembar-rinci')));
  await page.click('.lembar-rinci .tombol-tutup');
  cek('kotak angka minggu bisa diketuk: cara hitung, komponen, dan catatan asli');
  await page.goto(ASAL + '#/terbaru/absensi');
  await page.waitForSelector('.baris-entri');
  await foto(page, '06-riwayat-absensi', true);
  await page.evaluate(() => [...document.querySelectorAll('.baris-entri')].find(x => x.querySelector('b').textContent === 'Mas Romadi').querySelector('[data-ubah]').click());
  await page.waitForSelector('#formulir');
  await pilih(page, 'b2', '2 trip');
  await foto(page, '07-ubah-absensi', true);
  await page.click('#tombol-simpan');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/terbaru/absensi');
  await tunggu(200);
  assert.strictEqual(objek('Absensi Harian').find(a => a.Nama === 'Mas Romadi' && iso(a['Tanggal']) === hariIni)['Upah (Rp)'], 126000);
  await page.goto(ASAL + '#/terbaru/absensi');
  await page.waitForSelector('.baris-entri');
  assert.ok(!(await page.$$eval('.pilih-tab button', b => b.map(x => x.textContent))).includes('Produksi Suling'));
  assert.ok(/2x suling/.test(await page.textContent('#daftar-entri')));
  await page.goto(ASAL + '#/terbaru/ambil');
  await page.waitForSelector('.entri');
  await foto(page, '08-riwayat-ambil');
  // "Tampilkan lebih banyak": catatan lain dimuat di tempat, layar tidak loncat ke atas.
  {
    const shA = sheets['Ambil Bahan'];
    const contoh = shA.data[1].slice();
    const kolKet = shA.data[0].indexOf('Keterangan');
    const tambahan = [];
    for (let i = 0; i < 30; i++) { const r = contoh.slice(); r[kolKet] = 'uji lebih ' + i; tambahan.push(r); }
    shA.data.push(...tambahan);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto(ASAL + '#/');
    await page.goto(ASAL + '#/terbaru/ambil');
    await page.waitForFunction(() => document.querySelectorAll('#daftar-entri .entri').length === 15 && document.querySelector('[data-lebih]'));
    await page.evaluate(() => document.querySelector('[data-lebih]').scrollIntoView({ block: 'center' }));
    await tunggu(100);
    const yAwal = await page.evaluate(() => window.scrollY);
    assert.ok(yAwal > 200, 'sudah tergulir ke bawah: ' + yAwal);
    await page.click('[data-lebih]');
    await page.waitForFunction(() => document.querySelectorAll('#daftar-entri .entri').length > 15);
    const yAkhir = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(yAkhir - yAwal) <= 2, 'posisi gulir tetap setelah memuat lebih banyak: ' + yAwal + ' -> ' + yAkhir);
    const total = objek('Ambil Bahan').length;
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#daftar-entri .entri').length), Math.min(total, 35));
    assert.strictEqual(!!(await page.$('[data-lebih]')), total > 35, 'tombol hanya ada kalau masih ada catatan lain');
    // Ubah catatan di bagian bawah daftar: setelah disimpan, kembali ke posisi catatan itu (bukan ke paling atas).
    await page.evaluate(() => {
      const e = [...document.querySelectorAll('#daftar-entri .entri')].filter(x => /uji lebih/.test(x.textContent)).pop();
      e.scrollIntoView({ block: 'center' });
    });
    await tunggu(100);
    const yUbah = await page.evaluate(() => window.scrollY);
    assert.ok(yUbah > 1000, 'catatan yang diubah ada jauh di bawah: ' + yUbah);
    await page.evaluate(() => [...document.querySelectorAll('#daftar-entri .entri')].filter(x => /uji lebih/.test(x.textContent)).pop().querySelector('[data-ubah]').click());
    await page.waitForSelector('#formulir');
    await page.click('#tombol-simpan');
    await page.click('.tirai [data-aksi="kirim"]');
    await page.waitForFunction(() => location.hash === '#/terbaru/ambil');
    await tunggu(300);
    const yKembali = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(yKembali - yUbah) <= 2, 'setelah simpan perubahan kembali ke posisi catatan: ' + yUbah + ' -> ' + yKembali);
    // Batal (tombol kembali) juga kembali ke posisi tadi.
    await page.evaluate(() => [...document.querySelectorAll('#daftar-entri .entri')].filter(x => /uji lebih/.test(x.textContent)).pop().querySelector('[data-ubah]').click());
    await page.waitForSelector('#formulir');
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#/terbaru/ambil' && document.querySelectorAll('#daftar-entri .entri').length > 15);
    await tunggu(300);
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - yKembali) <= 2, 'kembali tanpa menyimpan juga ke posisi tadi');
    // Membuka Riwayat dari menu tetap mulai dari atas.
    await page.goto(ASAL + '#/');
    await page.goto(ASAL + '#/terbaru/ambil');
    await page.waitForSelector('#daftar-entri .entri');
    assert.strictEqual(await page.evaluate(() => window.scrollY), 0, 'Riwayat dari menu mulai dari atas');
    shA.data.splice(shA.data.length - tambahan.length, tambahan.length);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  cek('ringkasan, riwayat per tanggal, ubah absensi, tampilkan lebih banyak & simpan perubahan tanpa loncat ke atas');

  console.log('Kelola');
  await page.goto(ASAL + '#/kelola');
  await page.waitForSelector('.menu-kelola');
  await foto(page, '09-kelola');
  await page.click('a[href="#/kelola/karyawan"]');
  await page.waitForSelector('#tambah-induk');
  await page.click('#tambah-induk');
  await page.waitForSelector('.tirai form');
  await isi(page, '.tirai [name=m0]', 'Pak Budi');
  await pilih(page, 'm1', 'Pengumpul', '.tirai');
  await foto(page, '10-tambah-karyawan');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.item-induk b')].some(b => b.textContent === 'Pak Budi') && !document.querySelector('.tirai'));
  assert.ok(objek('Karyawan').some(k => k.Nama === 'Pak Budi' && k.Tim === 'Pengumpul' && k.Aktif === 'Ya'));
  await foto(page, '11-karyawan');
  await page.goto(ASAL + '#/kelola/tarif');
  await page.waitForSelector('#tambah-induk');
  await page.click('#tambah-induk');
  await page.waitForSelector('.tirai form');
  await isi(page, '.tirai [name=m0]', '4x suling');
  await pilih(page, 'm1', 'Tim suling', '.tirai');
  await isi(page, '.tirai [name=m2]', '380000');
  await pilih(page, 'm3', 'Penyulingan', '.tirai');
  await isi(page, '.tirai [name=m4]', '4');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.item-induk b')].some(b => b.textContent === '4x suling') && !document.querySelector('.tirai'));
  await foto(page, '12-tarif', true);
  await page.goto(ASAL + '#/kelola/pilihan');
  await page.waitForSelector('.pilih-tab');
  await page.click('[data-kel="Daerah"]');
  await page.click('#tambah-induk');
  await page.waitForSelector('.tirai form');
  await isi(page, '.tirai [name=m1]', 'Gilang');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.item-induk b')].some(b => b.textContent === 'Gilang'));
  await page.evaluate(() => [...document.querySelectorAll('.item-induk .teks')].find(x => x.querySelector('b').textContent === 'Banjarejo').click());
  await page.waitForSelector('.tirai [data-aksi="mati"]');
  assert.strictEqual((await page.textContent('.tirai [data-aksi="mati"]')).trim(), 'Hapus dari daftar');
  await page.click('.tirai [data-aksi="mati"]');
  await page.waitForFunction(() => !document.querySelector('.tirai') && ![...document.querySelectorAll('.item-induk b')].some(b => b.textContent === 'Banjarejo'));
  assert.ok(!sheets['Daftar'].data.some(r => r[4] === 'Banjarejo') && sheets['Daftar'].data.some(r => r[4] === 'Gilang'));
  await foto(page, '13-pilihan');
  await page.goto(ASAL + '#/isi/absensi');
  await page.waitForSelector('.baris-kisi');
  assert.ok((await page.$$eval('.baris-kisi[data-peran="Tim suling"] input', i => i.map(x => x.value))).includes('4x suling'), 'tarif baru langsung tampil di absensi tim suling');
  cek('kelola karyawan, tarif borongan, dan daftar pilihan dari aplikasi');

  console.log('Batas peringatan');
  await page.goto(ASAL + '#/ringkasan');
  await page.waitForSelector('#atur-batas');
  await page.click('#atur-batas');
  await page.waitForSelector('#form-batas');
  assert.strictEqual(await page.inputValue('#form-batas [name=p0]'), '15', 'harga bahan 15%');
  assert.ok(await page.$eval('#form-batas input[value="1 minggu"]', e => e.checked), 'laba dihitung 1 minggu (seperti semula)');
  assert.ok(/Pangsa pembeli terbesar[\s\S]*98,4%/.test(await page.textContent('#form-batas')), 'status sekarang ikut tampil');
  await isi(page, '#form-batas [name=p0]', '12,5');
  await pilih(page, 'p3', '4 minggu', '#form-batas');
  await isi(page, '#form-batas [name=p9]', '');
  await page.click('#simpan-batas');
  await page.waitForSelector('#form-batas .bidang.salah');
  assert.ok(/Wajib/.test(await page.textContent('#form-batas .bidang.salah')), 'yang wajib tidak boleh kosong');
  await isi(page, '#form-batas [name=p9]', '5');
  await page.click('#simpan-batas');
  await page.waitForFunction(() => /7 sampai 365/.test(document.querySelector('#form-batas').textContent));
  await isi(page, '#form-batas [name=p9]', '90');
  await foto(page, '12b-batas', true);
  await page.click('#simpan-batas');
  await page.waitForFunction(() => /tersimpan/i.test(document.getElementById('toast').textContent));
  assert.strictEqual(sheets['Pengaturan'].getRange('B6').getValue(), 0.125);
  assert.strictEqual(sheets['Pengaturan'].getRange('B16').getValue(), 4);
  assert.strictEqual(sheets['Pengaturan'].getRange('B7').getValue(), 0.2, 'yang tidak diubah tidak ditulis');
  await page.goto(ASAL + '#/kelola');
  await page.waitForSelector('a[href="#/batas"]');
  cek('batas peringatan: dibuka dari Ringkasan atau Kelola, diubah, tersimpan di Google Sheet');

  console.log('Tampilan, nama & logo');
  await page.goto(ASAL + '#/tampilan');
  await page.waitForSelector('#kartu-identitas');
  await isi(page, '#nama-aplikasi', 'Catatan SKW');
  await page.setInputFiles('#berkas-logo', { name: 'logo.png', mimeType: 'image/png', buffer: pngPolos(40, 30) });
  await page.waitForFunction(() => /^data:image/.test(document.querySelector('.logo-pratinjau').src));
  await page.click('#simpan-identitas');
  await page.waitForFunction(() => document.querySelector('#simpan-identitas') && document.querySelector('#simpan-identitas').disabled && /Simpan nama/.test(document.querySelector('#simpan-identitas').textContent));
  await page.click('[data-preset="laut"]');
  await pilih(page, 't-beranda', '1');
  await page.click('#tampilan-simpan');
  await page.waitForFunction(() => document.querySelector('#tampilan-simpan').textContent === 'Tersimpan');
  await foto(page, '14-tampilan', true);
  await page.goto(ASAL + '#/');
  await page.waitForSelector('.grid-catatan.k1');
  assert.ok((await page.textContent('.kepala h1')).startsWith('Catatan SKW'), 'nama aplikasi baru di kepala');
  assert.ok(/^data:image/.test(await page.getAttribute('.logo-kecil', 'src')));
  await foto(page, '15-beranda-baru');
  const app = objek('Pengaturan Aplikasi');
  assert.ok(app.some(x => x.Kunci === 'namaAplikasi' && x.Nilai === 'Catatan SKW'));
  assert.ok(app.some(x => x.Kunci === 'logo' && /^data:image\/png;base64,/.test(x.Nilai)));
  cek('nama aplikasi, logo, warna, dan tata letak beranda bisa diatur');

  console.log('Pengguna');
  await page.goto(ASAL + '#/pengguna');
  await page.waitForSelector('#tambah-bawah');
  const daftarAkun = await page.textContent('#daftar-pengguna');
  ['wildan', 'rofik', 'pakmuh', 'romadi', 'eko', 'pakgatot'].forEach(u => assert.ok(daftarAkun.includes(u + ' ·'), u));
  await foto(page, '16-pengguna', true);
  await page.click('#tambah-bawah');
  await page.waitForSelector('.tirai form');
  await isi(page, '.tirai [name=u0]', 'Tata');
  await isi(page, '.tirai [name=u1]', 'tata');
  await pilih(page, 'u2', 'Pencatat', '.tirai');
  await page.evaluate(() => document.querySelectorAll('.tirai input[name=u3]').forEach(i => { if (i.checked) i.closest('label').click(); }));
  await pilih(page, 'u3', 'Absensi', '.tirai');
  await pilih(page, 'u3', 'Kas', '.tirai');
  await isi(page, '.tirai [name=u6]', '2468');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => /Tata/.test(document.getElementById('daftar-pengguna').textContent));
  // Pemilik mengganti nama penggunanya sendiri dan tetap masuk.
  await page.evaluate(() => [...document.querySelectorAll('#daftar-pengguna .teks')].find(x => /\(Anda\)/.test(x.textContent)).click());
  await page.waitForSelector('.tirai form');
  assert.strictEqual(await page.inputValue('.tirai [name=u1]'), 'wildan');
  await isi(page, '.tirai [name=u1]', 'skw.wildan');
  await foto(page, '16b-ganti-nama-pengguna', true);
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForFunction(() => /skw\.wildan ·/.test(document.getElementById('daftar-pengguna').textContent));
  assert.ok(objek('Akun Aplikasi').some(a => a['Nama pengguna'] === 'skw.wildan'));
  await page.goto(ASAL + '#/akun');
  await page.waitForSelector('#keluar');
  assert.ok((await page.textContent('.isi')).includes('skw.wildan'), 'masih masuk dengan nama pengguna baru');
  cek('daftar akun hasil PIN lama tampil; pemilik menambah pengguna dan mengganti nama penggunanya sendiri');

  await page.goto(ASAL + '#/akun');
  await page.click('#keluar');
  await page.waitForSelector('#form-masuk');
  assert.strictEqual(await page.textContent('.layar-masuk h1'), 'Catatan SKW', 'nama aplikasi juga di layar masuk');
  assert.strictEqual(await page.inputValue('#pengguna'), 'skw.wildan', 'nama pengguna baru sudah terisi di layar masuk');
  await isi(page, '#pengguna', 'eko');
  await isi(page, '#sandi', '9937');
  await page.click('#form-masuk button[type=submit]');
  // Akun tim suling yang dulu boleh mengisi Produksi Suling sekarang mengisi Laporan Suling.
  await page.waitForSelector('.grid-catatan');
  assert.deepStrictEqual(await page.$$eval('.tombol-catatan b', bs => bs.map(b => b.textContent)), ['Laporan Suling']);
  assert.strictEqual(await page.$('.nav a[href="#/kelola"]'), null);
  await foto(page, '17-beranda-eko');
  await page.click('a[href="#/isi/laporan"]');
  await page.waitForSelector('#formulir');
  // Anggota tim terisi otomatis dari regu tim suling (Eko & Pak Gatot dipecah per orang).
  assert.deepStrictEqual(await page.$$eval('input[name=b1]:checked', xs => xs.map(x => x.value)), ['Eko', 'Pak Gatot']);
  await pilih(page, 'b2', '2');
  await pilih(page, 'b3', 'Segar semua');
  await page.fill('[name=b4]', '19:30');
  await page.fill('[name=b5]', '05:00');
  await pilih(page, 'b6', 'Normal');
  await isi(page, '[name=b7]', 'kayu bakar tinggal untuk 2 hari');
  await page.waitForFunction(() => /Lama nyuling: 9 jam 30 menit \(selesai lewat tengah malam\), rata-rata 4 jam 45 menit per sulingan/.test(document.getElementById('pratinjau').textContent));
  assert.ok(/Hari: \w+, \d{2}\/\d{2}\/\d{4}/.test(await page.textContent('#pratinjau')), 'hari tampil dari tanggal');
  await foto(page, '17b-laporan-suling', true);
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  await foto(page, '17c-laporan-periksa');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length, null, { timeout: 8000 });
  const lapS = objek('Laporan Suling');
  assert.strictEqual(lapS.length, 1);
  assert.deepStrictEqual([lapS[0]['Anggota tim'], lapS[0]['Jumlah suling'], lapS[0]['Kondisi bahan'], lapS[0]['Mulai nyuling'], lapS[0]['Selesai nyuling'],
    lapS[0]['Kondisi alat'], lapS[0]['Keterangan'], lapS[0]['Diisi oleh']],
    ['Eko, Pak Gatot', 2, 'Segar semua', '19:30', '05:00', 'Normal', 'kayu bakar tinggal untuk 2 hari', 'Eko']);
  assert.strictEqual(iso(lapS[0]['Tanggal']), hariIni);
  // Tidak nyuling (0): jam & kondisi boleh kosong, tapi alasannya wajib ditulis.
  await page.click('a[href="#/isi/laporan"]');
  await page.waitForSelector('#formulir');
  await pilih(page, 'b2', '0');
  await page.click('#tombol-simpan');
  await page.waitForSelector('.bidang.salah[data-h="Keterangan"]');
  assert.strictEqual(await page.$('.bidang.salah[data-h="Mulai nyuling"]'), null, 'jam boleh kosong kalau tidak nyuling');
  await page.click('#tombol-kosong');
  // Riwayat tim suling: kartu laporan tanpa tombol ubah/hapus.
  await page.goto(ASAL + '#/terbaru/laporan');
  await page.waitForSelector('#daftar-entri .entri');
  const kartuLap = await page.textContent('#daftar-entri .entri');
  assert.ok(/2x suling/.test(kartuLap) && /Jam 19:30–05:00 · 9 jam 30 menit/.test(kartuLap) && /Eko, Pak Gatot/.test(kartuLap) && /kayu bakar/.test(kartuLap), kartuLap);
  assert.strictEqual(await page.$('#daftar-entri [data-ubah]'), null);
  await foto(page, '17d-riwayat-laporan');
  cek('akun Eko (dulu Produksi Suling) mengisi Laporan Suling: anggota terisi otomatis, lama nyuling dihitung, tercatat siapa pengisinya');

  // Pencatat (bukan pemilik) mengisi absensi tanpa sinyal: tidak melihat angka upah, lalu terkirim saat online.
  await page.goto(ASAL + '#/akun');
  await page.click('#keluar');
  await page.waitForSelector('#form-masuk');
  await isi(page, '#pengguna', 'tata');
  await isi(page, '#sandi', '2468');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.grid-catatan');
  assert.deepStrictEqual(await page.$$eval('.tombol-catatan b', bs => bs.map(b => b.textContent)), ['Absensi', 'Kas']);
  jaringanMati = true;
  await context.setOffline(true);
  await page.evaluate(() => { location.hash = '#/isi/absensi'; });
  await page.waitForSelector('.baris-kisi');
  await page.fill('[name=b0]', kemarin);
  await pilih(page, 'b1_o' + j('Eko & Pak Gatot'), '3x suling');
  assert.ok(!/Rp/.test(await page.textContent('#formulir')), 'formulir pencatat tanpa angka upah');
  await page.click('#tombol-simpan');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForSelector('.status.tunggu');
  await foto(page, '18-tanpa-sinyal');
  jaringanMati = false;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForSelector('.status.aman');
  assert.ok(objek('Absensi Harian').some(r => r['Diisi oleh'] === 'Tata' && r['Nama'] === 'Eko & Pak Gatot' && r['Jumlah sulingan'] === 3 && r['Upah (Rp)'] === 295000));
  cek('catatan tanpa sinyal tersimpan di HP lalu terkirim; pencatat tidak melihat angka upah');

  // Apps Script belum diperbarui (belum kenal Laporan Suling): pemilik tetap melihat tombolnya, isian aman di HP lalu dikirim ulang.
  const tabBaru = server.ctx.URUTAN_TAB;
  server.ctx.URUTAN_TAB = tabBaru.filter(t => t !== 'Laporan Suling');
  await page.goto(ASAL + '#/akun');
  await page.click('#keluar');
  await page.waitForSelector('#form-masuk');
  await isi(page, '#pengguna', 'skw.wildan');
  await isi(page, '#sandi', '250610');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.grid-catatan');
  const tLap = await page.$('a.tombol-catatan[href="#/isi/laporan"]');
  assert.ok(tLap, 'tombol Laporan Suling tetap ada di beranda pemilik');
  assert.ok(/Perlu perbarui Apps Script/.test(await tLap.textContent()));
  await foto(page, '19-beranda-api-lama', true);
  await tLap.click();
  await page.waitForSelector('#formulir');
  assert.ok(/Apps Script belum diperbarui/.test(await page.textContent('.isi .pratinjau.awas')));
  await pilih(page, 'b2', '1');
  await pilih(page, 'b3', 'Segar semua');
  await page.fill('[name=b4]', '08:00');
  await page.fill('[name=b5]', '12:15');
  await pilih(page, 'b6', 'Normal');
  await page.click('#tombol-simpan');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForSelector('.status.galat');
  await page.click('.status.galat');
  await page.waitForSelector('[data-ulang]');
  assert.ok(/Apps Script belum diperbarui/.test(await page.textContent('.isi')));
  server.ctx.URUTAN_TAB = tabBaru;
  await page.click('[data-ulang]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length, null, { timeout: 8000 });
  assert.ok(objek('Laporan Suling').some(r => r['Mulai nyuling'] === '08:00' && r['Diisi oleh'] === 'Mas Wildan'), 'terkirim setelah Apps Script diperbarui');
  cek('Apps Script lama: tombol Laporan Suling tetap tampil untuk pemilik, isian tersimpan di HP lalu terkirim ulang');

  assert.deepStrictEqual(galatHalaman.filter(g => !/ERR_INTERNET_DISCONNECTED|status of 404/.test(g)), [], 'tidak ada galat di halaman');
  await browser.close();
  console.log('\n' + langkah + ' langkah lulus. Gambar layar: ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
