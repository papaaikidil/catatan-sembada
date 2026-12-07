// Uji "simpanan di HP" (3.21): riwayat semua catatan, bon, pembeli, supplier disimpan di HP dan diperbarui diam-diam,
// jadi layar langsung tampil walau Google lambat; catatan baru yang belum terkirim tampil di Riwayat.
// Jalankan: node tes/lokal_test.js
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { muat } = require('./tiruan7');
const { buatData } = require('./data_sembada');

const ASAL = 'https://papaaikidil.github.io/catatan-sembada/';
const API = 'https://script.google.com/macros/s/TES-SEMBADA/exec';
const OUT = process.env.OUT || '/tmp/sembada-layar';
const DOCS = path.join(__dirname, '..', 'docs');
fs.mkdirSync(OUT, { recursive: true });
const sheets = buatData();
const server = muat(sheets);
const objek = n => { const sh = sheets[n]; if (!sh) return []; const k = sh.data[0]; return sh.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)).map(r => Object.fromEntries(k.map((h, j) => [h, r[j] === undefined ? '' : r[j]]))); };
const cek = n => console.log('  ✓ ' + n);
const galat = [];
const jaringan = { lambat: 0, putus: false };
const log = [];

async function buka(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const page = await ctx.newPage();
  page.on('pageerror', e => galat.push(e.message));
  page.on('dialog', d => d.accept());
  await page.route(API + '**', async route => {
    const req = JSON.parse(route.request().postData() || '{}');
    if (jaringan.putus) return route.abort('internetdisconnected');
    log.push(req.aksi === 'banyak' ? 'banyak:' + (req.minta || []).map(m => m.aksi + (m.tab ? '/' + m.tab : '')).join('+') : req.aksi);
    if (jaringan.lambat) await new Promise(s => setTimeout(s, jaringan.lambat));
    const r = server.panggil(req);
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(r) });
  });
  await page.route(ASAL + '**', async route => {
    const f = new URL(route.request().url()).pathname.replace('/catatan-sembada/', '') || 'index.html';
    if (f === 'config.js') return route.fulfill({ contentType: 'application/javascript', body: `window.SEMBADA_CONFIG={API_URL:'${API}',VERSI:'tes'};` });
    const p = path.join(DOCS, f);
    if (!fs.existsSync(p)) return route.fulfill({ status: 404, body: 'tidak ada' });
    const jenis = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream';
    await route.fulfill({ contentType: jenis, body: fs.readFileSync(p) });
  });
  await page.goto(ASAL);
  await page.waitForSelector('#form-masuk');
  await page.fill('#pengguna', 'wildan');
  await page.fill('#sandi', '250610');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.grid-catatan');
  return { ctx, page };
}
async function sinyal(ctx, ada) { jaringan.putus = !ada; await ctx.setOffline(!ada); }
const ada = (page, k) => page.evaluate(k => localStorage.getItem('sembada7.' + k) !== null, k);
async function terkirim(page) { await page.waitForFunction(() => JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length === 0, null, { timeout: 15000 }); }
async function isi(page, sel, nilai) { await page.fill(sel, ''); await page.fill(sel, String(nilai)); }
async function pilih(page, nama, nilai) {
  const ok = await page.evaluate(([n, v]) => { const i = [...document.querySelectorAll('input[name="' + n + '"]')].find(x => x.value === v); if (!i) return false; i.closest('label').click(); return true; }, [nama, nilai]);
  assert.ok(ok, 'pilihan tidak ada: ' + nama + '=' + nilai);
}
async function simpanForm(page) {
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/');
}
// Layar tampil dari HP: isinya ada dalam waktu singkat walau Google lambat, tanpa "Memuat…".
async function langsungTampil(page, hash, sel, batas) {
  const t0 = Date.now();
  await page.evaluate(h => { location.hash = h; }, hash);
  await page.waitForSelector(sel, { timeout: batas || 700 });
  assert.strictEqual(await page.$('.memuat'), null, hash + ' tanpa "Memuat…"');
  return Date.now() - t0;
}

(async () => {
  const browser = await chromium.launch();
  const { ctx, page } = await buka(browser);

  // 1. Sesudah masuk: riwayat semua catatan, bon, pembeli, supplier ikut disimpan di HP (di belakang).
  await page.waitForFunction(() => ['terbaru.ambil', 'terbaru.saring', 'terbaru.absensi', 'terbaru.jual', 'terbaru.kas', 'bon', 'pembeli', 'suplier']
    .every(k => localStorage.getItem('sembada7.' + k) !== null), null, { timeout: 15000 }).catch(async e => {
    console.log('kunci:', await page.evaluate(() => Object.keys(localStorage)), log); throw e;
  });
  const banyak = log.filter(l => /^banyak:.*terbaru/.test(l));
  assert.ok(banyak.length >= 1 && banyak.length <= 2, 'satu-dua panggilan saja: ' + log.join(' | '));
  assert.ok(!log.includes('terbaru'), 'tidak ada panggilan riwayat satu per satu');
  cek('sesudah masuk: riwayat semua catatan, bon, pembeli, dan supplier disimpan di HP lewat ' + banyak.length + ' panggilan');

  // 2. Google lambat: semua layar langsung tampil dari HP, lalu diperbarui di belakang.
  jaringan.lambat = 3000;
  const ms = [];
  ms.push(await langsungTampil(page, '#/terbaru/ambil', '#daftar-entri .entri'));
  ms.push(await langsungTampil(page, '#/terbaru/kas', '#daftar-entri .entri'));
  ms.push(await langsungTampil(page, '#/terbaru/absensi', '#daftar-entri .kartu'));
  ms.push(await langsungTampil(page, '#/bon', '#bon-tambah'));
  ms.push(await langsungTampil(page, '#/pembeli', '#daftar-pembeli .kartu-pembeli'));
  ms.push(await langsungTampil(page, '#/suplier', '#suplier-tambah'));
  ms.push(await langsungTampil(page, '#/ringkasan', '.isi .kartu'));
  jaringan.lambat = 0;
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('.grid-catatan');
  cek('Google lambat 3 detik: Riwayat, Bon, Data pembeli, Data supplier, Ringkasan langsung tampil (' + Math.max(...ms) + ' md paling lama)');

  // 3. Tanpa sinyal: catatan baru langsung ada di Riwayat (paling atas, "Belum terkirim"); ketuk = daftar Belum terkirim.
  await sinyal(ctx, false);
  await page.evaluate(() => { location.hash = '#/isi/kas'; });
  await page.waitForSelector('#formulir');
  await page.selectOption('[name=b3]', 'Keluarga & pribadi');
  await isi(page, '[name=b4]', '75000');
  await isi(page, '[name=b6]', 'beli susu anak');
  await simpanForm(page);
  await page.evaluate(() => { location.hash = '#/isi/ambil'; });
  await page.waitForSelector('#formulir');
  await pilih(page, 'b1', 'Rofik');
  await pilih(page, 'b2', 'Tanen');
  await pilih(page, 'b3', 'Segar semua');
  await isi(page, '[name=b4]', '200');
  await isi(page, '[name=b5]', '400000');
  await isi(page, '[name=b6]', '0');
  await simpanForm(page);
  await langsungTampil(page, '#/terbaru/kas', '#daftar-entri [data-tunggu]');
  const atas = await page.textContent('#daftar-entri .entri');
  assert.ok(/beli susu anak/.test(atas) && /Belum terkirim/.test(atas) && /dari uang pribadi/.test(atas) && /Rp75\.000/.test(atas), atas);
  assert.ok(/1 catatan Kas masih di HP/.test(await page.textContent('#kotak-tunggu')));
  await page.screenshot({ path: path.join(OUT, 'lokal-riwayat-kas.png') });
  // Saring uang usaha: catatan pribadi yang belum terkirim tidak ikut.
  await pilih(page, 'saring-dompet', 'Usaha');
  await page.waitForSelector('.saring-dompet input[value="Usaha"]:checked');
  await page.waitForTimeout(200);
  assert.ok(!/beli susu anak/.test(await page.textContent('#daftar-entri')));
  await pilih(page, 'saring-dompet', '');
  await page.waitForFunction(() => /beli susu anak/.test(document.getElementById('daftar-entri').textContent));
  await langsungTampil(page, '#/terbaru/ambil', '#daftar-entri [data-tunggu]');
  const ab = await page.textContent('#daftar-entri .entri');
  assert.ok(/Rofik/.test(ab) && /Rp2\.000/.test(ab) && /Belum terkirim/.test(ab), 'harga per kg diperkirakan di HP: ' + ab);
  await page.click('#daftar-entri [data-tunggu]');
  await page.waitForFunction(() => location.hash === '#/antrian');
  cek('tanpa sinyal: catatan baru langsung di Riwayat paling atas (Belum terkirim, angka diperkirakan), ikut saringan uang, ketuk = Belum terkirim');

  // 4. Sinyal kembali: terkirim, Riwayat yang tidak sedang dibuka ikut diperbarui di belakang.
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('.grid-catatan');
  log.length = 0;
  await sinyal(ctx, true);
  await terkirim(page);
  await page.waitForFunction(() => {
    const k = JSON.parse(localStorage.getItem('sembada7.terbaru.kas') || '{}');
    const a = JSON.parse(localStorage.getItem('sembada7.terbaru.ambil') || '{}');
    return (k.data || []).some(d => d.nilai['Keterangan'] === 'beli susu anak') && (a.data || []).some(d => /Rofik/.test(d.nilai['Pengumpul']) && d.nilai['Berat bahan (kg)'] === 200);
  }, null, { timeout: 10000 });
  assert.ok(objek('Kas').some(k => k['Keterangan'] === 'beli susu anak'));
  jaringan.lambat = 3000;
  await langsungTampil(page, '#/terbaru/kas', '#daftar-entri .entri');
  const kas = await page.textContent('#daftar-entri');
  assert.ok(/beli susu anak/.test(kas) && !/Belum terkirim/.test(kas), 'sudah dari Google, tanpa tanda: ' + kas.slice(0, 200));
  jaringan.lambat = 0;
  cek('sinyal kembali: terkirim, Riwayat Kas & Ambil Bahan di HP ikut diperbarui di belakang, langsung tampil tanpa tanda');

  // 5. Keluar: salinan di HP dihapus (HP bisa dipakai orang lain).
  await page.evaluate(() => { location.hash = '#/akun'; });
  await page.waitForTimeout(300);
  const tombolKeluar = await page.$('#keluar');
  if (tombolKeluar) {
    await tombolKeluar.click();
    await page.waitForSelector('#form-masuk');
    for (const k of ['terbaru.kas', 'bon', 'pembeli', 'suplier', 'ringkasan', 'uang']) assert.ok(!(await ada(page, k)), k + ' terhapus saat keluar');
    cek('keluar: salinan riwayat, bon, pembeli, supplier, ringkasan, dan uang dihapus dari HP');
  }

  await ctx.close();
  await browser.close();
  if (galat.length) { console.error('Galat JavaScript:', galat); process.exit(1); }
  console.log('Uji simpanan di HP lulus.');
})().catch(e => { console.error(e); process.exit(1); });
