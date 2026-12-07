// Uji "lebih cepat" (3.19): simpan tanpa menunggu Google, Beranda dimuat dengan satu panggilan,
// kiriman yang jawabannya hilang dikirim ulang tanpa dobel, layar menyusul data server setelah terkirim.
// Jalankan: node tes/cepat_test.js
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

// Pengaturan jaringan tiruan: lambat (ms), dan "jawaban hilang" untuk aksi tertentu (server sudah menulis, HP tidak menerima jawaban).
const jaringan = { lambat: 0, hilang: {}, putus: false };
// Tanpa sinyal: navigator.onLine palsu dan semua panggilan ke Google gagal.
async function sinyal(ctx, ada) { jaringan.putus = !ada; await ctx.setOffline(!ada); }
const log = [];
async function buka(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const page = await ctx.newPage();
  page.on('pageerror', e => galat.push(e.message));
  page.on('dialog', d => d.accept());
  await page.route(API + '**', async route => {
    const req = JSON.parse(route.request().postData() || '{}');
    log.push(req.aksi === 'banyak' ? 'banyak:' + (req.minta || []).map(p => p.aksi).join('+') : req.aksi);
    if (jaringan.putus) return route.abort('internetdisconnected');
    if (jaringan.lambat) await new Promise(s => setTimeout(s, jaringan.lambat));
    const r = server.panggil(req);
    if (jaringan.hilang[req.aksi]) { jaringan.hilang[req.aksi]--; return route.abort('failed'); }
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
const antrian = page => page.evaluate(() => JSON.parse(localStorage.getItem('sembada7.antrian') || '[]'));
async function terkirim(page) { await page.waitForFunction(() => JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length === 0, null, { timeout: 15000 }); }
async function isi(page, sel, nilai) { await page.fill(sel, ''); await page.fill(sel, String(nilai)); }
async function pilihChip(page, nama, nilai) {
  const ok = await page.evaluate(([n, v]) => { const i = [...document.querySelectorAll('.tirai input[name="' + n + '"]')].find(x => x.value === v); if (!i) return false; i.closest('label').click(); return true; }, [nama, nilai]);
  assert.ok(ok, 'pilihan tidak ada: ' + nama + '=' + nilai);
}
// Lembar tertutup dalam waktu singkat walau Google lambat.
async function lembarCepatTertutup(page, batas) {
  const t0 = Date.now();
  await page.waitForSelector('.tirai', { state: 'detached', timeout: batas });
  return Date.now() - t0;
}
const angkaUang = page => page.$$eval('#kotak-uang .angka b', xs => xs.map(x => Number(x.textContent.replace(/[^\d-]/g, ''))));

(async () => {
  const browser = await chromium.launch();
  const { ctx, page } = await buka(browser);

  // 1. Beranda saat aplikasi dibuka lagi: pengaturan, ringkasan, dan uang diminta dalam satu panggilan.
  await page.waitForSelector('#kotak-uang [data-uang="hitung"]');
  await page.waitForSelector('#kotak-ringkas .angka');
  log.length = 0;
  await page.reload();
  await page.waitForSelector('#kotak-uang [data-uang="hitung"]');
  await page.waitForSelector('#kotak-ringkas .angka');
  await page.waitForTimeout(400);
  assert.deepStrictEqual(log, ['banyak:config+ringkasan+uang'], 'satu panggilan saat dibuka: ' + log.join(', '));
  cek('Beranda dibuka: pengaturan, ringkasan, dan uang dalam satu panggilan ke Google');

  // 2. Hitung uang saat Google lambat: lembar langsung tertutup, angka langsung berubah, dikirim di belakang.
  jaringan.lambat = 1500;
  log.length = 0;
  await page.click('#kotak-uang [data-uang="hitung"]');
  await page.waitForSelector('.tirai [name=h0]');
  await isi(page, '.tirai [name=h2]', '5000000');
  await isi(page, '.tirai [name=h3]', '500000');
  await page.click('.tirai [data-aksi="simpan"]');
  const ms = await lembarCepatTertutup(page, 600);
  assert.deepStrictEqual((await angkaUang(page)).slice(0, 2), [5000000, 500000], 'angka langsung berubah');
  assert.ok(await page.$('#kotak-uang .label-tunggu'), 'tanda belum terkirim tampil');
  assert.strictEqual((await antrian(page)).length, 1);
  assert.strictEqual(objek('Hitung Uang').length, 0, 'belum sampai di Sheet');
  await page.screenshot({ path: path.join(OUT, 'cepat-hitung-uang.png') });
  await terkirim(page);
  await page.waitForFunction(() => !document.querySelector('#kotak-uang .label-tunggu'));
  assert.strictEqual(objek('Hitung Uang').length, 1);
  assert.ok(log.some(a => a === 'uangHitung'), log.join(', '));
  // Ringkasan & uang terbaru ikut dibawa pulang oleh kiriman (hangatkan): tidak ada panggilan muat terpisah.
  await page.waitForTimeout(300);
  assert.ok(!log.includes('uang') && !log.includes('ringkasan'), 'tanpa muat ulang terpisah: ' + log.join(', '));
  cek('hitung uang saat Google lambat (' + ms + ' md): lembar langsung tertutup, angka langsung berubah, terkirim di belakang tanpa muat ulang');

  // 3. Jawaban hilang di jalan (server sudah menulis): dikirim ulang tanpa jadi dua baris.
  jaringan.lambat = 0;
  jaringan.hilang.uangHitung = 1;
  await page.click('#kotak-uang [data-ke="#/uang"]');
  await page.waitForSelector('#isi-uang [data-uang="hitung"]');
  await page.click('#isi-uang [data-uang="hitung"]');
  await page.waitForSelector('.tirai [name=h0]');
  await isi(page, '.tirai [name=h2]', '4800000');
  await isi(page, '.tirai [name=h3]', '450000');
  await page.click('.tirai [data-aksi="simpan"]');
  await lembarCepatTertutup(page, 600);
  await page.waitForFunction(() => /menunggu dikirim|Tanpa sinyal/.test(document.getElementById('kotak-status') ? document.getElementById('kotak-status').textContent : '') || JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length === 1);
  await page.waitForTimeout(300);
  assert.strictEqual(objek('Hitung Uang').length, 2, 'server sudah menulis');
  assert.strictEqual((await antrian(page)).length, 1, 'di HP masih menunggu (jawaban tidak sampai)');
  await sinyal(ctx, false);
  await sinyal(ctx, true);   // sinyal kembali: antrian dikirim ulang
  await terkirim(page);
  assert.strictEqual(objek('Hitung Uang').length, 2, 'kiriman ulang tidak menambah baris');
  cek('jawaban Google hilang di jalan: dikirim ulang saat sinyal kembali, tidak dobel di Sheet');

  // 4. Bon baru saat Google lambat: langsung tampil dengan tanda "belum terkirim".
  jaringan.lambat = 1500;
  await page.goto(ASAL + '#/bon');
  await page.waitForSelector('#bon-tambah');
  await page.click('#bon-tambah');
  await page.waitForSelector('.tirai [name=n0]');
  await pilihChip(page, 'k0', 'Rofik');
  await isi(page, '.tirai [name=n0]', 'kasbon cepat');
  await isi(page, '.tirai [name=n1]', '120000');
  await page.click('.tirai [data-aksi="simpan"]');
  await lembarCepatTertutup(page, 600);
  await page.waitForFunction(() => /kasbon cepat/.test(document.getElementById('isi-bon').textContent) && /belum terkirim/.test(document.getElementById('isi-bon').textContent));
  assert.ok(/Rp120\.000/.test(await page.textContent('.bon-orang')));
  await page.screenshot({ path: path.join(OUT, 'cepat-bon.png') });
  await terkirim(page);
  await page.waitForFunction(() => /kasbon cepat/.test(document.getElementById('isi-bon').textContent) && !/belum terkirim/.test(document.getElementById('isi-bon').textContent));
  assert.strictEqual(objek('Bon').filter(b => b['Untuk'] === 'kasbon cepat').length, 1);
  cek('bon baru saat Google lambat: langsung tampil, tanda "belum terkirim" hilang setelah terkirim');

  // 5. Supplier tanpa sinyal: tersimpan di HP, tampil di daftar, terkirim saat sinyal kembali dengan ID yang sama.
  jaringan.lambat = 0;
  await page.goto(ASAL + '#/suplier');
  await page.waitForSelector('#suplier-tambah');
  await sinyal(ctx, false);
  await page.click('#suplier-tambah');
  await page.waitForSelector('.tirai [name=s0]');
  await isi(page, '.tirai [name=s0]', 'Pak Cepat');
  await pilihChip(page, 's1', 'Kayu bakar');
  await isi(page, '.tirai [name=s2]', '0813-5555-6666');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai .rinci-kepala');
  await page.click('.tirai [data-aksi="tutup"]');
  await page.waitForFunction(() => !document.querySelector('.tirai'));
  const kartu = await page.textContent('#daftar-suplier');
  assert.ok(/Pak Cepat/.test(kartu) && /Belum terkirim/.test(kartu), kartu);
  const idLokal = await page.$eval('#daftar-suplier [data-suplier]', e => e.dataset.suplier);
  assert.strictEqual(objek('Data Supplier').length, 0);
  await sinyal(ctx, true);
  await terkirim(page);
  await page.waitForFunction(() => !/Belum terkirim/.test(document.getElementById('daftar-suplier').textContent));
  assert.deepStrictEqual(objek('Data Supplier').map(s => [s['Nama'], s['ID']]), [['Pak Cepat', idLokal]], 'ID dari HP dipakai di Sheet');
  cek('supplier tanpa sinyal: tampil di daftar, terkirim saat sinyal kembali dengan ID yang sama');

  // 6. Hapus dari Riwayat saat Google lambat: langsung hilang, pesan "masih di HP" sampai terkirim.
  jaringan.lambat = 1500;
  await page.goto(ASAL + '#/terbaru/ambil');
  await page.waitForSelector('#daftar-entri .entri [data-hapus]');
  const nAwal = objek('Ambil Bahan').length;
  const nLayar = await page.$$eval('#daftar-entri .entri', x => x.length);
  await page.click('#daftar-entri .entri [data-hapus]');
  await page.click('.tirai [data-aksi="hapus"]');
  await page.waitForFunction(n => document.querySelectorAll('#daftar-entri .entri').length === n - 1, nLayar, { timeout: 400 });
  assert.ok(/1 perubahan masih di HP/.test(await page.textContent('#kotak-tunggu')));
  await terkirim(page);
  await page.waitForFunction(() => !document.getElementById('kotak-tunggu').textContent.trim());
  assert.strictEqual(objek('Ambil Bahan').length, nAwal - 1);
  cek('hapus dari Riwayat saat Google lambat: langsung hilang dari daftar, terkirim di belakang');

  // 7. Daftar antrian menampilkan perubahan yang belum terkirim dengan jelas.
  jaringan.lambat = 0;
  await page.goto(ASAL + '#/pembeli');
  await page.waitForSelector('#pembeli-tambah');
  await sinyal(ctx, false);
  await page.click('#pembeli-tambah');
  await page.waitForSelector('.tirai [name=p0]');
  await isi(page, '.tirai [name=p0]', 'CV Wangi Cepat');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai .aksi-kontak, .tirai .rinci-kepala');
  await page.click('.tirai [data-aksi="tutup"]');
  await page.goto(ASAL + '#/antrian');
  await page.waitForFunction(() => /Data pembeli/.test(document.body.textContent) && /CV Wangi Cepat/.test(document.body.textContent));
  await page.screenshot({ path: path.join(OUT, 'cepat-antrian.png') });
  await sinyal(ctx, true);
  await terkirim(page);
  assert.ok(objek('Data Pembeli').some(p => p['Nama'] === 'CV Wangi Cepat'));
  cek('daftar antrian menampilkan perubahan yang belum terkirim; terkirim saat sinyal kembali');

  await ctx.close();
  await browser.close();
  if (galat.length) { console.error('Galat JavaScript:', galat); process.exit(1); }
  console.log('Uji lebih cepat lulus.');
})().catch(e => { console.error(e); process.exit(1); });
