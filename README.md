# Catatan Sembada

Aplikasi pencatatan harian Sembada Karya Wangi: ambil bahan, produksi suling, saring minyak, absensi, penjualan, dan kas.
Semua catatan masuk ke Google Sheet "Catatan Usaha Sembada Karya Wangi", jadi Dashboard, Rekap, dan HPP tetap jalan seperti biasa.

Sejak versi 3 (API 7) tampilan dan fiturnya sama dengan Catatan Sembada Kepuh, tetapi tetap memakai Google Sheet Sembada yang lama.
Catatan lama tidak diubah.

## Yang bisa dilakukan

- **Masuk dengan nama pengguna dan sandi** masing-masing (tab tersembunyi "Akun Aplikasi", sandi terenkripsi).
  Saat pertama dipakai, akun dibuat otomatis dari tab "Pengguna": PIN lama menjadi sandi awal.
- **Produksi Suling** diisi sekali sehari untuk semua alat (jumlah sulingan, operator, kondisi alat) ke tab "Produksi Suling".
  Upahnya dihitung dari Tarif Upah jenis Penyulingan (1x, 2x, 3x suling; lebih dari itu = tarif tertinggi + tarif 1x per sulingan tambahan).
- **Absensi** diisi sekali sehari untuk semua karyawan (satu baris per orang di tab "Absensi Harian"), dengan tombol isi cepat per tim
  dan isian kerja lain. Tim suling cukup memilih "Nyuling (upah dari produksi)".
- **Kelola** (pemilik dan pengguna yang boleh mengatur): alat suling, karyawan, tarif upah, daftar pilihan, produk, dan kategori kas.
  Semuanya tersimpan di tab yang sudah ada (Karyawan, Alat Suling, Tarif Upah, Daftar). Ganti nama ikut mengganti catatan lama supaya rekap utuh.
- **Pengguna & sandi**, **Tampilan & tata letak** (nama, logo, warna, ukuran huruf, susunan beranda, urutan/nama menu, isian formulir).
- **Ringkasan**: angka minggu dan bulan dibaca langsung dari tab Rekap Mingguan dan Rekap Bulanan (sama dengan Dashboard);
  upah per orang dan per alat dihitung dari catatan. Setiap kotak angka minggu dan bulan bisa diketuk untuk melihat cara hitung,
  komponennya (bisa dibuka satu per satu), dan catatan aslinya (trip, saring, penjualan, operasional, kas, hari per hari).
  Upah per orang bisa dibuka per hari untuk gajian.
- **Batas peringatan** (Kelola › Batas peringatan, atau dari kartu Peringatan di Ringkasan): batas disimpan di sel yang sama
  dengan Dashboard (tab Pengaturan kolom B dan Dashboard kolom D). Laba usaha di peringatan bisa dihitung 1–4 minggu terakhir.
- **Semua upah dari Absensi**: tim suling memilih 1x, 2x, atau 3x suling (jumlah sulingan dan upahnya ikut tercatat),
  atau "Kerja lain…" untuk pekerjaan dengan upah khusus. Formulir Produksi Suling tidak ditampilkan lagi supaya tidak tercatat dua kali.
- **Laporan Suling** (3.12) diisi tim suling setiap hari setelah nyuling, ke tab baru "Laporan Suling" (dibuat otomatis saat laporan pertama):
  tanggal (hari ikut otomatis), anggota tim (terisi dari regu tim suling, misalnya "Eko & Pak Gatot" menjadi Eko dan Pak Gatot),
  jumlah suling, kondisi bahan, jam mulai & selesai (lama nyuling dihitung otomatis, termasuk yang lewat tengah malam),
  kondisi alat, dan keterangan lapangan. Pengisinya tercatat di kolom "Diisi oleh". Jam disimpan sebagai teks "07:30".
  Laporan **tidak** menambah sulingan atau upah di Rekap (tetap dari Absensi); kalau jumlahnya beda dengan Absensi di tanggal
  yang sama, muncul sebagai keterangan "Jumlah suling beda" di Ringkasan. Akun yang dulu boleh mengisi Produksi Suling
  otomatis boleh mengisi Laporan Suling; akun lain diberi akses lewat Kelola › Pengguna › Boleh mengisi.
- **Data pembeli** (3.13, Beranda › Data pembeli, untuk pemilik dan yang boleh mengatur): kontak pembeli (nama PT/orang, jenis,
  nama kontak, No HP/WhatsApp, email, alamat, website, catatan) di tab baru "Data Pembeli" (semua kolom teks), dibuat otomatis
  saat kontak pertama disimpan. Daftarnya gabungan tab itu, daftar pilihan "Pembeli", dan nama pembeli di tab Penjualan, jadi
  pembeli lama langsung muncul dan tinggal dilengkapi kontaknya. Total pembelian, jumlah (kg/liter), terakhir beli, dan
  yang belum lunas dihitung dari Penjualan (tab Penjualan tidak diubah). Tombol Telepon, WhatsApp/WA Bisnis, Email, Website,
  dan Peta; di samping No HP (dan di kartu daftar) ada tombol WhatsApp yang menawarkan pilihan WhatsApp pribadi atau
  WA Bisnis lalu langsung membuka percakapan (Android: lewat nama paket; iPhone: api.whatsapp.com / whatsapp://). Cari lewat nama, alamat, No HP, atau email. Pembeli baru otomatis masuk daftar pilihan "Pembeli" di formulir
  Penjualan. Nama yang sudah dipakai di Penjualan tidak bisa diganti dari sini supaya totalnya tetap cocok.
- **Uang usaha & uang pribadi** (3.18, hanya pemilik): kartu "Uang usaha & pribadi" di Beranda dan layar Uang (Rincian ›).
  - Formulir **Kas** punya *Jenis catatan*: "Uang keluar/masuk" (seperti biasa, ditambah pilihan **Pakai uang**: uang usaha /
    uang pribadi; kategori yang kelompoknya ada kata "pribadi" otomatis uang pribadi, kategori lain uang usaha, bisa diganti) atau **Pindah uang**
    (uang usaha → uang pribadi, misalnya gaji mingguan pemilik, atau sebaliknya). Pencatat lain dan Apps Script lama tetap
    melihat formulir Kas yang lama.
  - **Hitung uang**: hitung uang yang benar-benar ada (tunai + saldo rekening; tabungan & e-wallet tidak ikut), terpisah atau
    "masih jadi satu" (uang pribadi dianggap sesuai catatan). Hitungan terakhir jadi patokan; saldo = patokan + semua catatan
    sesudahnya: Kas (sesuai pilihan uang), uang dibawa − uang sisa di Ambil Bahan, penjualan yang sudah dibayar (penjualan yang
    belum dibayar saat dihitung ikut masuk begitu ditandai lunas), bayar upah, dan pindah uang. Selisih dengan catatan tersimpan.
  - **Bayar upah**: upah karyawan mengurangi uang usaha saat dibayar. Upah yang sudah dikerjakan tapi belum dibayar mengurangi
    "uang usaha bebas dipakai", begitu juga uang pribadi yang minus (terpakai dari uang usaha).
  - **Uang pemberian untuk pribadi** (3.18.1): buat sekali di Kelola › Kategori kas: kategori "Pemberian (pribadi)", arah Masuk,
    kelompok Lainnya… "Pemasukan pribadi". Otomatis masuk uang pribadi dan tidak ikut laba bersih maupun Rekap (bukan hasil usaha).
    Jangan pakai "Pemasukan lain" untuk ini, karena itu menambah laba bersih.
  - Riwayat Kas menampilkan uang yang dipakai dan catatan pindah uang (bisa diubah/dihapus). Laba dan Rekap tidak berubah.
  - **Riwayat Kas dipisah** (3.20): pilihan *Semua · Uang usaha · Uang pribadi* di atas Riwayat Kas (pilihan terakhir diingat
    di HP). Disaring di Apps Script (`terbaru` dengan `dompet`), jadi "Tampilkan lebih banyak" tetap per uang; pindah uang
    tampil di keduanya. Catatan yang uangnya diganti lewat Ubah langsung pindah daftar. Pencatat tidak melihat pilihan ini.
  - Data di tab baru (dibuat otomatis): **Pindah Uang**, **Hitung Uang**, **Bayar Upah**, dan tab tersembunyi **Dompet Kas**
    (pilihan uang per catatan Kas, dikunci dengan Timestamp baris Kas). Tab Kas dan isinya tidak diubah sama sekali.
- **Laba bersih** (3.17): kotak baru di Ringkasan (minggu & bulan) dan di Beranda, sesudah Laba usaha. Laba bersih = laba usaha
  − semua pengeluaran lain di periode itu yang bukan biaya produksi (pengembangan usaha, cicilan kendaraan, keluarga & pribadi,
  proyek lain, upah kerja harian & lain, Kas yang kategorinya belum ada di daftar) + pemasukan lain. Bon dan pinjaman
  (Pembiayaan) tidak dihitung karena bukan untung/rugi. Mingguan dihitung Apps Script dari tab Kas; bulanan dari Rekap Bulanan.
  Ketuk kotaknya untuk rincian per kelompok beserta catatan Kas-nya. Tidak mengubah Sheet.
- **Ambil dari kontak HP** (3.16): tombol di atas formulir Data pembeli dan Data supplier. APK 1.0.6+ memakai pemilih kontak
  Android (window.SembadaKontak, tanpa izin membaca semua kontak: hanya nama + nomor kontak yang dipilih); Chrome Android memakai
  Contact Picker (ikut email & alamat; kalau kontak punya beberapa nomor, dipilih dulu); iPhone memakai IsiOtomatis Kontak
  › Kontak Lain dari Safari (isian diberi autocomplete name/tel/email/street-address). Nama yang sudah diisi tidak ditimpa;
  nama orangnya masuk ke "Nama kontak". APK lama diarahkan ke APK terbaru; di komputer tombol tidak tampil.
- **Data supplier** (3.15, Beranda › Data supplier, untuk pemilik dan yang boleh mengatur): buku kontak supplier — nama,
  supplier apa (bisa lebih dari satu: bahan jeruk purut, kayu bakar, jeriken/kemasan, alat & perbaikan, angkutan, atau
  tulis sendiri), No HP/WhatsApp, alamat, catatan (harga, jadwal kirim). Disimpan di tab baru "Data Supplier" (semua kolom
  teks), dibuat otomatis saat supplier pertama disimpan. Kotak cari mencari kata apa saja di semua isian (No HP boleh tanpa
  spasi/tanda hubung, semua kata harus ada) dan kata yang cocok disorot; bisa disaring per barang. Rincian: Telepon, Peta,
  dan Chat WhatsApp (pilihan WA pribadi / WA Bisnis). Tidak dihubungkan ke catatan lain.
- **Catatan bon** (Beranda › Catatan bon, untuk pemilik dan yang boleh mengatur): bon dua arah, yaitu "orang ngebon ke kita"
  (kasbon karyawan: nama dipilih dari daftar Karyawan aktif, atau Lainnya…) dan "kita ngebon ke orang" (utang ke toko/pemasok). Setiap orang
  punya catatan bon sendiri (semua bonnya, sisa, riwayat cicilan) dengan tombol Cicil (isi jumlah) dan Bayar lunas; cicilan dibagi ke bon
  yang paling lama dulu. Cara bayar: tunai, transfer, potong upah, barang; disaring belum/sudah lunas, dikelompokkan per nama, tanda lewat jatuh tempo. Disimpan di tab
  "Bon" dan "Bayar Bon" (dibuat otomatis). Penjualan dengan status bayar belum lunas ikut tampil dan bisa ditandai lunas.
  Bon langsung tercatat di tab Kas dan ikut berubah/terhapus bersama bonnya: kasbon = "Bon pekerja (dipinjamkan)" (keluar),
  pembayarannya = "Pelunasan bon pekerja" (masuk, termasuk potong upah); pinjam uang = "Pinjaman masuk", dibayar = "Bayar hutang";
  ambil barang dulu = belum ada uang keluar, saat dibayar tercatat dengan kategori pilihan. Dibayar dengan barang tidak masuk Kas.
  Bon lama yang sudah pernah dicatat manual di Kas bisa disimpan tanpa Kas. Baris Kas dari bon ditandai "[bon:...]" di Keterangan
  dan hanya bisa diubah lewat Catatan bon.
- **Slip upah mingguan** (Ringkasan › Upah per orang › "Slip upah & cetak"): per orang atau semua sekaligus, rincian per hari,
  tambahan (bonus) dan potongan (kasbon) yang hanya tertulis di slip, kertas 58 mm atau 80 mm. Bisa dicetak langsung ke
  printer thermal Bluetooth dari APK (ESC/POS lewat Bluetooth klasik; printer dipasangkan dulu di Pengaturan Bluetooth HP),
  lewat aplikasi RawBT di Chrome Android, sebagai gambar selebar kertas lewat menu Bagikan ke aplikasi printer (iPhone), atau dikirim ke nomor HP karyawan lewat WhatsApp biasa atau WA Bisnis (dipilih).
- **Minyak dari sisa saringan** (endapan, kain saring, wadah): dicatat di Saring Minyak dengan jumlah sulingan 0.
  Kondisi bahan & alat boleh kosong, keterangan wajib. Ikut menambah stok dan minyak dihasilkan, tidak menambah sulingan.
- **Stok minyak**: hasil timbang jadi patokan; saring dan penjualan yang dicatat sesudah timbangan (termasuk di hari yang sama)
  ikut menambah atau mengurangi stok. Hasil timbang di Ringkasan bisa diketuk untuk diubah atau dihapus (tercatat di Log Aplikasi).
  **Atur stok** (3.14): tombol di kartu Stok minyak dengan tiga cara — *Kurangi stok* sekian kg (alasan: hilang, tumpah/bocor,
  sampel, dipakai sendiri, rusak, lainnya), *Tambah stok* sekian kg (minyak lama ketemu, koreksi catatan, titipan/beli), atau
  *Samakan dengan timbangan* (hasil timbang jadi patokan seperti sebelumnya). Ada pratinjau "stok sekarang → stok jadi", dan
  stok tidak boleh minus. Kurangi/tambah disimpan di tab Stok Minyak (kolom Jenis, Diatur (kg), Alasan ditambahkan di ujung
  tab) dan dihitung bertumpuk seperti saring/penjualan sesudah patokan terakhir, jadi bisa diubah atau dihapus kapan saja
  dan stok ikut berubah. Tidak mengubah angka produksi, Rekap, maupun Kas.
- **Tanggal masa depan**: semua isian boleh diisi untuk besok atau beberapa hari ke depan (paling jauh 30 hari),
  dengan peringatan di layar "Periksa lagi".
- **Cepat dibuka**: aplikasi dibuka dari salinan di HP (tidak menunggu sinyal); versi baru diambil di belakang dan
  ditawarkan lewat "Versi baru aplikasi sudah siap". Ringkasan disimpan sebentar di server (cache 30 menit) dan
  dihitung ulang setiap ada catatan baru lewat aplikasi; tombol muat ulang di Ringkasan selalu menghitung ulang.
- **Lebih cepat** (3.19, perlu api.gs terbaru):
  - *Simpan tanpa menunggu*: Hitung uang, Bayar upah, Atur stok, Catatan bon (bon baru, ubah, cicil, lunas, hapus, ke Kas,
    tandai penjualan lunas), Data pembeli, Data supplier, serta Ubah/Hapus di Riwayat langsung tertutup dan angkanya langsung
    berubah di layar (perkiraan, dihitung dengan cara yang sama dengan API). Pengirimannya lewat antrian yang sama dengan
    catatan baru: tanpa sinyal tetap tersimpan di HP, tampil di "Belum terkirim", dan dikirim saat sinyal kembali. Yang belum
    terkirim diberi tanda "belum terkirim" dan tidak bisa diubah dulu; data dari Google tidak menimpa perkiraan sampai semua
    perubahannya terkirim. Setiap kiriman membawa tanda unik (`idKirim`), jadi kalau jawaban Google hilang di jalan, kiriman
    ulang tidak menulis dua kali. Pembeli & supplier baru memakai ID dari HP supaya bisa langsung dibuka.
  - *Satu panggilan*: saat aplikasi dibuka, pengaturan + ringkasan + uang diminta sekaligus (aksi `banyak`, paling banyak 8).
    Kiriman terakhir di antrian minta ringkasan & uang terbaru ikut dibawa pulang (`hangatkan`), jadi Beranda tidak perlu
    memuat lagi.
  - *Hitung yang perlu saja*: dalam satu permintaan setiap tab dibaca sekali (memo baca); setelah menulis hanya cache yang
    terdampak yang dibuang (mis. data pembeli/supplier tidak membuang ringkasan; hitung uang & bayar upah hanya membuang
    cache uang; atur stok hanya ringkasan).
  - Apps Script lama: aplikasi kembali ke cara lama (satu per satu) secara otomatis.
- **Simpanan di HP** (3.21, "jalan tengah"): riwayat semua catatan, catatan bon, data pembeli & supplier, ringkasan, dan uang
  disimpan di HP dan diperbarui diam-diam: sesudah masuk, saat aplikasi dibuka atau kembali dibuka (paling sering 5 menit
  sekali), saat sinyal kembali, dan riwayat tab yang berubah sesudah antrian terkirim. Semuanya lewat satu-dua panggilan
  `banyak` (paling banyak 8 permintaan sekali panggil). Layar mana pun langsung tampil dari HP, lalu menyusul data terbaru.
  Catatan baru yang belum terkirim tampil paling atas di Riwayat (bertanda "Belum terkirim"; harga per kg, total, dan minyak
  per sulingan diperkirakan di HP; ketuk untuk membuka daftar Belum terkirim). Perubahan di HP yang belum terkirim tidak
  ditimpa. Kalau penyimpanan HP penuh, salinan riwayat dibuang dulu supaya antrian tetap tersimpan. Saat keluar, semua
  salinan dihapus. Google Sheet, Dashboard, dan Rekap tetap seperti biasa.
- **Tablet dan layar landscape**: menu pindah ke samping kiri, beranda dan ringkasan dibagi dua kolom
  (ringkasan minggu di kiri; stok, peringatan, dan tombol catatan di kanan), riwayat dan menu Kelola berjajar,
  formulir dua kolom di dalam panel, dan rincian tampil sebagai kotak di tengah. Di HP tegak tampilannya tetap sama.

## Isi repo

| Folder | Isi |
|---|---|
| `docs/` | Aplikasi web (dibuka di HP, bisa dipasang). Diterbitkan lewat GitHub Pages. |
| `apps-script/api.gs` | API versi 7. Ditempel di file "api" pada project Apps Script "Sembada Sheet". |
| `apps-script/Kode.gs`, `urut_otomatis.gs`, `ubah_kondisi_bahan.gs` | Cadangan file Apps Script lain di project yang sama (form, pengurutan otomatis). |
| `android/` | Pembungkus APK Android. Isinya hanya membuka aplikasi web, jadi perbaikan aplikasi tidak perlu pasang ulang APK. |
| `tes/` | Uji otomatis: `node tes/api7_test.js` (logika API) dan `node tes/ui7_test.js` (alur aplikasi di browser), `node tes/lebar_test.js` (tata letak tablet, landscape, dan HP), `node tes/sw_test.js` (buka cepat & versi baru), `node tes/slip_test.js` (slip upah & cetak), `node tes/bon_test.js` (catatan bon), `node tes/uang_test.js` (uang usaha & pribadi), `node tes/pembeli_test.js`, `node tes/suplier_test.js`, `node tes/kontak_test.js`, dan `node tes/cepat_test.js` (simpan tanpa menunggu, satu panggilan, kiriman ulang tidak dobel), dan `node tes/lokal_test.js` (simpanan di HP). Uji slip & bon memakai minggu berjalan: kalau dijalankan hari Senin, geser jam beberapa hari. |

## Memperbarui

- Ubah file di `docs/`, simpan ke cabang `main`. GitHub Pages memperbarui aplikasi dalam 1–2 menit; HP ikut terbarui saat aplikasi dibuka dengan sinyal.
- Kalau `api.gs` berubah: tempel ulang seluruh isinya di file **api** (bukan Kode.gs), simpan, lalu
  **Terapkan > Kelola deployment > pensil > Versi baru > Terapkan**. Alamat `/exec` tetap sama.
- APK hanya perlu dirakit ulang kalau isi `android/` berubah (otomatis lewat GitHub Actions, hasilnya di Releases).

## Perubahan di Google Sheet untuk versi 3

- Tab baru **Produksi Suling** (setelah Ambil Bahan).
- Rumus Rekap Mingguan & Bulanan kolom Sulingan, Hari ketel kosong, Upah penyuling, dan upah per orang kini menjumlahkan
  Absensi Harian + Produksi Suling. Dashboard (Data sampai, keterangan) ikut membaca Produksi Suling.
  Semua angka minggu dan bulan lama sudah dicek sama persis sebelum dan sesudah perubahan.
- Kolom tambahan: Karyawan (No HP, Tanggal keluar), Tarif Upah (Aktif, kolom I), Daftar (Harga biasa (Rp), kolom P),
  dan satu tarif baru "Nyuling (upah dari produksi)".

Catatan: kunci tanda tangan APK disimpan di repo supaya rakitan otomatis bisa memperbarui APK lama. APK ini tidak menyimpan data;
semua data ada di Google Sheet dan dilindungi nama pengguna + sandi.
