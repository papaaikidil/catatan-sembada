// Uji uang usaha & uang pribadi di aplikasi (3.18): kartu di Beranda, hitung uang, catatan Kas dengan pilihan uang,
// pindah uang lewat formulir Kas, bayar upah, layar Uang, ubah pindah uang dari Riwayat, pencatat & Apps Script lama.
// Jalankan: node tes/uang_test.js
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
// Kategori uang pemberian (dibuat sendiri di Kelola › Kategori kas): Masuk, kelompok "Pemasukan pribadi".
{ const d = sheets['Daftar'].data; const r = d.findIndex((x, i) => i > 0 && !x[16]); const b = r > 0 ? d[r] : (d.push(d[0].map(() => '')), d[d.length - 1]);
  b[16] = 'Pemberian (pribadi)'; b[17] = 'Masuk'; b[18] = 'Pemasukan pribadi'; }
const server = muat(sheets);
server.ctx.urutkanTab_ = sh => {
  const info = server.ctx.kolomForm_(sh);
  const akhir = sh.getLastRow();
  if (akhir >= 3) sh.getRange(2, 2, akhir - 1, info.kepala.length).sort([{ column: 3, ascending: false }, { column: 2, ascending: false }]);
};
const objek = n => { const sh = sheets[n]; if (!sh) return []; const k = sh.data[0]; return sh.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)).map(r => Object.fromEntries(k.map((h, j) => [h, r[j] === undefined ? '' : r[j]]))); };
const cek = n => console.log('  ✓ ' + n);
const galat = [];
const angkaRp = t => Number(String(t).replace(/[^\d-]/g, ''));

async function buka(browser, opsi) {
  opsi = opsi || {};
  const ctx = await browser.newContext({ viewport: opsi.viewport || { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const page = await ctx.newPage();
  page.on('pageerror', e => galat.push(e.message));
  await page.route(API + '**', async route => {
    const req = JSON.parse(route.request().postData() || '{}');
    const r = server.panggil(req);
    if (opsi.apiLama && req.aksi === 'config' && r.fitur) delete r.fitur;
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
  await page.fill('#pengguna', opsi.pengguna || 'wildan');
  await page.fill('#sandi', opsi.sandi || '250610');
  await page.click('#form-masuk button[type=submit]');
  await page.waitForSelector('.grid-catatan');
  return { ctx, page };
}
// 3.19: simpanan langsung tampil di HP lalu dikirim di belakang; tunggu antrian kosong sebelum memeriksa Sheet.
async function terkirim(page) { await page.waitForFunction(() => JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length === 0); }
async function isi(page, sel, nilai) { await page.fill(sel, ''); await page.fill(sel, String(nilai)); }
async function pilih(page, nama, nilai, akar) {
  const ok = await page.evaluate(([n, v, a]) => {
    const i = [...(a ? document.querySelector(a) : document).querySelectorAll('input[name="' + n + '"]')].find(x => x.value === v);
    if (!i) return false; i.closest('label').click(); return true;
  }, [nama, nilai, akar || '']);
  assert.ok(ok, 'pilihan tidak ada: ' + nama + '=' + nilai);
}
async function simpanForm(page) {
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length, null, { timeout: 8000 });
}
async function angkaKartu(page, akar) {
  return page.$$eval((akar || '#kotak-uang') + ' .angka b', xs => xs.map(x => x.textContent));
}
async function tungguAngka(page, usaha, pribadi, akar) {
  await page.waitForFunction(([u, p, a]) => {
    const b = [...document.querySelectorAll(a + ' .angka b')].map(x => Number(x.textContent.replace(/[^\d-]/g, '')));
    return b.length >= 2 && b[0] === u && b[1] === p;
  }, [usaha, pribadi, akar || '#kotak-uang'], { timeout: 8000 }).catch(async () => {
    throw new Error('Angka kartu uang: ' + JSON.stringify(await angkaKartu(page, akar)) + ', harusnya ' + usaha + ' / ' + pribadi);
  });
}

(async () => {
  const browser = await chromium.launch();
  // Pencatat Kas (bukan pemilik) untuk uji di bawah.
  const tok = server.panggil({ aksi: 'masuk', pengguna: 'wildan', sandi: '250610' }).token;
  assert.ok(server.panggil({ aksi: 'penggunaSimpan', token: tok, baru: true, pengguna: 'tata', nama: 'Tata', peran: 'Pencatat', boleh: ['Kas'],
    mengatur: false, aktif: true, sandiBaru: '1234', wajibGanti: false }).ok);

  const { ctx, page } = await buka(browser);

  // 1. Belum pernah dihitung: kartu mengajak menghitung uang.
  await page.waitForSelector('#kotak-uang [data-uang="hitung"]');
  assert.ok(/Hitung sekali uang yang ada sekarang/.test(await page.textContent('#kotak-uang')));
  await page.screenshot({ path: path.join(OUT, 'uang-awal.png') });
  await page.click('#kotak-uang [data-uang="hitung"]');
  await page.waitForSelector('.tirai [name=h0]');
  assert.ok(/Hitungan pertama/.test(await page.textContent('#pratinjau-uang')));
  assert.ok(await page.isHidden('.tirai .bidang[data-h="Total uang (Rp)"]'), 'total uang hanya untuk "masih jadi satu"');
  await isi(page, '.tirai [name=h2]', '5000000');
  await isi(page, '.tirai [name=h3]', '500000');
  await isi(page, '.tirai [name=h5]', '300000');
  await page.screenshot({ path: path.join(OUT, 'uang-hitung-pertama.png') });
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai', { state: 'detached' });
  await tungguAngka(page, 5000000, 500000);
  assert.ok(/Upah karyawan belum dibayar[\s\S]*Uang usaha bebas dipakai[\s\S]*4\.700\.000/.test(await page.textContent('#kotak-uang')));
  await terkirim(page);
  assert.deepStrictEqual(objek('Hitung Uang').map(h => [h['Uang usaha (Rp)'], h['Uang pribadi (Rp)'], h['Upah belum dibayar (Rp)']]), [[5000000, 500000, 300000]]);
  cek('hitung uang pertama dari Beranda: jadi patokan, upah belum dibayar mengurangi uang bebas');

  // 2. Catatan Kas: Keluarga & pribadi otomatis memakai uang pribadi.
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  await page.selectOption('[name=b3]', 'Keluarga & pribadi');
  await isi(page, '[name=b4]', '100000');
  await isi(page, '[name=b6]', 'jajan anak');
  assert.ok(/Uang keluar Rp100\.000 dari uang pribadi/.test(await page.textContent('#pratinjau')));
  await simpanForm(page);
  await tungguAngka(page, 5000000, 400000);
  // Bensin pikap dibayar pakai uang pribadi (dipilih sendiri; kategori lain tidak mengubah pilihan lagi).
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  await page.selectOption('[name=b3]', 'Bensin & servis pikap');
  await pilih(page, 'b5', 'Uang pribadi');
  await page.selectOption('[name=b3]', 'Proyek bangunan');
  assert.ok(await page.$eval('input[name=b5][value="Uang pribadi"]', e => e.checked), 'pilihan sendiri tidak ditimpa');
  await page.selectOption('[name=b3]', 'Bensin & servis pikap');
  await isi(page, '[name=b4]', '50000');
  await isi(page, '[name=b6]', 'bensin pakai uang sendiri');
  await simpanForm(page);
  await tungguAngka(page, 5000000, 350000);
  // Uang pemberian: kategori Masuk berkelompok "Pemasukan pribadi" otomatis masuk uang pribadi.
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  await page.selectOption('[name=b3]', 'Pemberian (pribadi)');
  assert.ok(await page.$eval('input[name=b5][value="Uang pribadi"]', e => e.checked), 'pemberian = uang pribadi');
  assert.strictEqual((await page.textContent('#b5 > .label')).trim(), 'Masuk ke');
  await isi(page, '[name=b4]', '250000');
  await isi(page, '[name=b6]', 'dari bapak');
  assert.ok(/Uang masuk Rp250\.000 ke uang pribadi/.test(await page.textContent('#pratinjau')));
  await simpanForm(page);
  await tungguAngka(page, 5000000, 600000);
  // Supaya angka langkah berikutnya tetap: uang pemberian dibelanjakan lagi dari uang pribadi.
  await page.goto(ASAL + '#/isi/kas');
  await page.waitForSelector('#formulir');
  await page.selectOption('[name=b3]', 'Keluarga & pribadi');
  await isi(page, '[name=b4]', '250000');
  await isi(page, '[name=b6]', 'belanja dari uang pemberian');
  await simpanForm(page);
  await tungguAngka(page, 5000000, 350000);
  cek('catatan Kas: uang pribadi otomatis untuk kategori pribadi (termasuk uang pemberian masuk), bisa dipilih sendiri untuk kategori lain');

  // 3. Pindah uang dari tombol di kartu: formulir Kas langsung di "Pindah uang".
  await page.click('#kotak-uang [data-ke="#/isi/kas/pindah"]');
  await page.waitForSelector('#formulir');
  assert.ok(await page.$eval('input[name=b0][value="Pindah uang"]', e => e.checked));
  assert.ok(await page.isHidden('#b3') && await page.isHidden('#b5'), 'kategori & pilihan uang tersembunyi saat pindah uang');
  assert.ok(await page.isVisible('#b2'));
  await pilih(page, 'b2', 'Uang usaha → uang pribadi');
  await isi(page, '[name=b4]', '2000000');
  await isi(page, '[name=b6]', 'Gaji mingguan');
  assert.ok(/Uang usaha → uang pribadi: Rp2\.000\.000/.test(await page.textContent('#pratinjau')));
  await page.screenshot({ path: path.join(OUT, 'uang-pindah.png') });
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  const ringkas = await page.textContent('.tirai .ringkas');
  assert.ok(/Pindah uang/.test(ringkas) && /Rp2\.000\.000/.test(ringkas) && !/Kategori/.test(ringkas), 'layar periksa hanya isian pindah uang');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('sembada7.antrian') || '[]').length, null, { timeout: 8000 });
  await tungguAngka(page, 3000000, 2350000);
  assert.deepStrictEqual(objek('Pindah Uang').map(p => [p['Dari'], p['Ke'], p['Jumlah (Rp)'], p['Keterangan']]), [['Usaha', 'Pribadi', 2000000, 'Gaji mingguan']]);
  assert.ok(!objek('Kas').some(k => k['Keterangan'] === 'Gaji mingguan'), 'pindah uang tidak masuk tab Kas');
  cek('pindah uang lewat formulir Kas: uang usaha → uang pribadi, tidak masuk tab Kas');

  // 4. Bayar upah dari kartu.
  await page.click('#kotak-uang [data-uang="bayar"]');
  await page.waitForSelector('.tirai [name=g1]');
  assert.strictEqual(await page.inputValue('.tirai [name=g1]'), '300000', 'terisi upah yang belum dibayar');
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai', { state: 'detached' });
  await tungguAngka(page, 2700000, 2350000);
  assert.strictEqual(await page.$('#kotak-uang [data-uang="bayar"]'), null, 'tombol bayar upah hilang setelah lunas');
  await page.screenshot({ path: path.join(OUT, 'uang-beranda.png') });
  cek('bayar upah: terisi otomatis, mengurangi uang usaha');

  // 5. Riwayat Kas: pindah uang & pilihan uang tampil; pindah uang bisa diubah.
  await page.goto(ASAL + '#/terbaru/kas');
  await page.waitForSelector('#daftar-entri .entri');
  await page.waitForFunction(() => /Pindah uang/.test(document.getElementById('daftar-entri').textContent));
  const teksRiwayat = await page.textContent('#daftar-entri');
  assert.ok(/Uang usaha → uang pribadi Rp2\.000\.000/.test(teksRiwayat));
  assert.ok(/dari uang pribadi/.test(teksRiwayat) && /bensin pakai uang sendiri/.test(teksRiwayat));
  await page.screenshot({ path: path.join(OUT, 'uang-riwayat.png') });
  // Riwayat Kas dipisah: Uang pribadi / Uang usaha (pindah uang tampil di keduanya), pilihan diingat.
  const teksDaftar = () => page.textContent('#daftar-entri');
  await pilih(page, 'saring-dompet', 'Pribadi');
  await page.waitForFunction(() => /Hanya catatan uang pribadi/.test(document.body.textContent) && !document.querySelector('#daftar-entri .memuat'));
  await page.waitForFunction(() => /bensin pakai uang sendiri/.test(document.getElementById('daftar-entri').textContent) && !/service disel/.test(document.getElementById('daftar-entri').textContent));
  assert.ok(/Pindah uang/.test(await teksDaftar()), 'pindah uang ikut di uang pribadi');
  await page.screenshot({ path: path.join(OUT, 'uang-riwayat-pribadi.png') });
  await pilih(page, 'saring-dompet', 'Usaha');
  await page.waitForFunction(() => /service disel/.test(document.getElementById('daftar-entri').textContent) && !/bensin pakai uang sendiri/.test(document.getElementById('daftar-entri').textContent));
  assert.ok(/Pindah uang/.test(await teksDaftar()) && !/jajan anak/.test(await teksDaftar()));
  await page.goto(ASAL + '#/');
  await page.goto(ASAL + '#/terbaru/kas');
  await page.waitForSelector('.saring-dompet input[value="Usaha"]:checked');
  await pilih(page, 'saring-dompet', '');
  await page.waitForFunction(() => /bensin pakai uang sendiri/.test(document.getElementById('daftar-entri').textContent) && /service disel/.test(document.getElementById('daftar-entri').textContent));
  const idx = await page.$$eval('#daftar-entri .entri', xs => xs.findIndex(x => /Pindah uang/.test(x.textContent)));
  await page.click('#daftar-entri .entri:nth-child(' + (idx + 1) + ') [data-ubah]');
  await page.waitForSelector('#formulir');
  assert.strictEqual(await page.$('input[name=b0][value="Pindah uang"]'), null, 'jenis catatan tidak bisa diganti saat mengubah');
  assert.strictEqual(await page.inputValue('[name=b3]'), '2000000');
  const isiUbah = await page.$$eval('#formulir .bidang:not([hidden])', xs => xs.map(x => x.dataset.h));
  assert.deepStrictEqual(isiUbah, ['Tanggal', 'Pindahkan', 'Jumlah (Rp)', 'Keterangan']);
  await isi(page, '[name=b3]', '1500000');
  await page.click('#tombol-simpan');
  await page.waitForSelector('.tirai [data-aksi="kirim"]');
  await page.click('.tirai [data-aksi="kirim"]');
  await page.waitForFunction(() => location.hash === '#/terbaru/kas');
  await terkirim(page);
  assert.deepStrictEqual(objek('Pindah Uang').map(p => p['Jumlah (Rp)']), [1500000]);
  cek('Riwayat Kas: pindah uang & pilihan uang tampil; dipisah Uang usaha / Uang pribadi; pindah uang diubah lewat formulir Kas (jenisnya tetap)');

  // 6. Layar Uang: dari mana angkanya, catatan sesudah dihitung, hitung lagi (masih jadi satu) dengan selisih.
  await page.goto(ASAL + '#/uang');
  await page.waitForSelector('#isi-uang .kartu-uang');
  await tungguAngka(page, 3200000, 1850000, '#isi-uang');
  const teksUang = await page.textContent('#isi-uang');
  assert.ok(/Dari mana angkanya/.test(teksUang) && /Ke uang pribadi/.test(teksUang) && /Bayar upah/.test(teksUang) && /Catatan sesudah dihitung/.test(teksUang));
  await page.screenshot({ path: path.join(OUT, 'uang-layar.png'), fullPage: true });
  await page.click('#isi-uang [data-uang="hitung"]');
  await page.waitForSelector('.tirai [name=h0]');
  await pilih(page, 'h0', 'Masih jadi satu', '.tirai');
  assert.ok(await page.isVisible('.tirai .bidang[data-h="Total uang (Rp)"]') && await page.isHidden('.tirai .bidang[data-h="Uang usaha (Rp)"]'));
  await isi(page, '.tirai [name=h4]', String(3200000 + 1850000 - 75000));
  await page.waitForFunction(() => /kurang Rp75\.000/.test(document.getElementById('pratinjau-uang').textContent));
  await page.screenshot({ path: path.join(OUT, 'uang-hitung-selisih.png') });
  await page.click('.tirai [data-aksi="simpan"]');
  await page.waitForSelector('.tirai', { state: 'detached' });
  await tungguAngka(page, 3200000 - 75000, 1850000, '#isi-uang');
  await terkirim(page);
  const h2 = objek('Hitung Uang').find(h => h['Cara'] === 'Jadi satu');
  assert.deepStrictEqual([h2['Selisih (Rp)'], h2['Uang pribadi (Rp)']], [-75000, 1850000]);
  // Ubah & hapus hitungan terakhir dari daftar.
  await page.click('#isi-uang [data-hitung="0"]');
  await page.waitForSelector('.tirai [data-aksi="hapus"]');
  await page.click('.tirai [data-aksi="hapus"]');
  await page.waitForFunction(() => document.querySelectorAll('.tirai').length === 2);
  await page.locator('.tirai').last().locator('[data-aksi="hapus"]').click();
  await tungguAngka(page, 3200000, 1850000, '#isi-uang');
  cek('layar Uang: rincian & catatan; hitung "masih jadi satu" dengan selisih; hitungan bisa dihapus');

  // 7. Layar lebar: kartu uang di kolom kanan.
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(ASAL + '#/');
  await page.waitForSelector('#kotak-uang .angka');
  await page.screenshot({ path: path.join(OUT, 'uang-beranda-lebar.png') });
  const kotak = await page.$eval('#kotak-uang', e => e.getBoundingClientRect().left);
  assert.ok(kotak > 600, 'kartu uang di kolom kanan layar lebar');
  await ctx.close();
  cek('layar lebar: kartu uang di kolom kanan');

  // 8. Pencatat: formulir Kas seperti biasa, tanpa kartu uang.
  {
    const b = await buka(browser, { pengguna: 'tata', sandi: '1234' });
    assert.strictEqual(await b.page.$('#kotak-uang'), null);
    await b.page.goto(ASAL + '#/terbaru/kas');
    await b.page.waitForSelector('#daftar-entri .entri');
    assert.strictEqual(await b.page.$('.saring-dompet'), null, 'pencatat: tanpa pilihan uang di Riwayat Kas');
    await b.page.goto(ASAL + '#/isi/kas');
    await b.page.waitForSelector('#formulir');
    assert.deepStrictEqual(await b.page.$$eval('#formulir .bidang', xs => xs.map(x => x.dataset.h)), ['Tanggal', 'Kategori', 'Jumlah (Rp)', 'Keterangan']);
    await b.ctx.close();
  }
  // 9. Apps Script lama (config tanpa fitur dompet): formulir Kas pemilik seperti sebelumnya.
  {
    const b = await buka(browser, { apiLama: true });
    assert.strictEqual(await b.page.$('#kotak-uang'), null);
    await b.page.goto(ASAL + '#/isi/kas');
    await b.page.waitForSelector('#formulir');
    assert.deepStrictEqual(await b.page.$$eval('#formulir .bidang', xs => xs.map(x => x.dataset.h)), ['Tanggal', 'Kategori', 'Jumlah (Rp)', 'Keterangan']);
    await b.ctx.close();
  }
  cek('pencatat & Apps Script lama: formulir Kas tetap seperti sebelumnya, tanpa kartu uang');

  assert.deepStrictEqual(galat, [], 'tidak ada galat di halaman');
  await browser.close();
  console.log('Uji uang usaha & pribadi lulus.');
})().catch(e => { console.error(e); process.exit(1); });
