# Ijol — Global Waste Exchange

> **Live sejak 16 Desember 2026** (mandat Trust/Identity + Final Optimization 17 Des). Legal tetap draf menunggu tinjauan ahli hukum; email produk belum aktif.
>
**Live demo:** https://ijol.vercel.app/
**Repo:** https://github.com/unuserv01-lab/ijol

"Ijol" berarti tukar / barter dalam bahasa Jawa. Prinsipnya satu:
**sampah itu lokal, ide itu global** (*waste is local, ideas are global*).

Ijol menjawab satu pertanyaan lewat satu pintu: *"Saya punya sampah
ini — bisa jadi apa?"* Pilih jenis sampah, lalu tiga jalan muncul
sekaligus:

1. orang terdekat (negara sama, area sama diprioritaskan) yang
   membutuhkannya,
2. kebutuhan daur ulang nyata (bukan direktori pengepul) di negara yang sama, dengan contoh
   harga,
3. ide upcycle untuk bahan yang sama dari mana pun di dunia, dengan
   tautan dukungan milik kreatornya sendiri.

Tidak ada uang yang mengalir lewat Ijol. Tautan dukungan adalah milik
kreator; pada demo, tautan tersebut adalah placeholder.

## Kejujuran cakupan (baca dulu)

- **Semua penawaran & kebutuhan pada demo (Surabaya, Tokyo, Berlin)
  adalah DATA CONTOH / SIMULASI**, berlabel `SIMULASI` per record di
  aplikasi. Bukan pengguna asli, bukan mitra.
- Harga pengepul adalah contoh; pembayaran, bila ditampilkan,
  adalah simulasi.
- Belum ada pengguna nyata, kemitraan, atau pilot lapangan yang
  dapat diklaim.
- Ijol **tidak mengklaim kepatuhan regulasi** di yurisdiksi mana pun.
  Kartu aturan tujuan adalah panduan informatif dengan sumber dan
  tanggal cek, bukan nasihat hukum.
- Ijol **tidak mengklaim sebagai yang pertama di dunia**. Setiap
  bagiannya ada di tempat lain (lihat Diferensiasi). Kontribusinya
  adalah menggabungkan tiga jalan dalam satu pintu, dengan aturan
  tujuan per negara, dan — setelah mandat ini terkonfigurasi —
  lapisan identitas/kepercayaan di atasnya.

## Aturan tujuan per negara

Aturan tujuan dicek **sebelum** kecocokan ditampilkan, dengan model
*allowlist* (hanya kombinasi yang diizinkan yang lolos):

- **Indonesia:** sisa dapur boleh ke pakan ternak atau kompos sebagai
  praktik umum yang **belum terverifikasi penuh**; ada peringatan
  risiko penyakit (ASF / demam babi Afrika, terkonfirmasi di
  Indonesia sejak 2019) — terutama jangan berikan sisa dapur ke babi.
- **Uni Eropa:** sisa dapur/katering hanya boleh ke kompos, tidak ke
  pakan hewan ternak (Regulation (EC) No 1069/2009, Article 11).
  Contoh Berlin pada demo menampilkan kebutuhan pakan yang
  **terblokir** beserta alasannya.
- **Negara yang belum dicek** (termasuk Jepang pada demo — sistem
  pakan berlisensi *eco-feed* Jepang belum dimodelkan): default aman
  ke kompos, ditampilkan jujur sebagai "belum dicek", bukan seolah
  hukum negara itu.
- **Daging dan ikan tidak pernah** menjadi pakan ternak di negara
  mana pun pada model aturan ini.
- Bahan anorganik (plastik, kaca, logam, dst.) tidak lolos ke pakan
  lewat celah label jenis sampah.

Penukaran sampah bersifat **lokal saja**: penawaran dan kebutuhan
hanya cocok di negara yang sama, area yang sama diprioritaskan, dan
hanya status aktif yang di-match. Feed upcycle bersifat **global**:
20 proyek contoh yang dapat dijelajahi siapa pun, di mana pun.

## Status fitur: sudah ada vs butuh konfigurasi

### Sudah ada di kode / live sebelum mandat (Phase 0 baseline, 16 Des 2026)

- PWA statis mobile-first (HTML, CSS, JavaScript vanilla), UI bahasa
  Indonesia, deploy di Vercel.
- Alur satu pintu tiga jalan; feed upcycle global (20 proyek contoh).
- Mesin aturan tujuan *allowlist* + kartu aturan per negara
  (boleh / bersyarat / dilarang + sumber + catatan bukan nasihat
  hukum); pemilih negara daftar ISO + alias, kota field terpisah.
- Label `SIMULASI` / `NYATA` per record; data contoh digabung dengan
  postingan database (bukan diganti); filter kota untuk postingan
  nyata.
- Listing bersama di Supabase (Postgres) tier gratis; tanpa Supabase
  aplikasi tetap jalan dari data contoh lokal + `localStorage`.
- Perbaikan keamanan audit 16 Des: escaping semua teks pengguna
  (anti stored-XSS), ID pola aman, tautan dukungan hanya
  `http`/`https`, batas panjang input, kegagalan tulis ditampilkan
  jujur (bukan alert sukses palsu), cache service worker v2.
- Status listing pada baseline bersifat **lokal saja** (belum
  tersinkron / belum ada kepemilikan akun) — lihat bagian mandat.

### Ditambahkan mandat Trust / Identity / Governance — butuh konfigurasi live

Fitur berikut adalah cakupan mandat Phase 0–10. **Kode/dokumennya
dapat ada di repo, tetapi fiturnya hanya benar-benar hidup setelah
konfigurasi di bawah selesai dan diverifikasi di produksi.** Sampai
saat itu, jangan mengklaimnya sebagai fitur live:

| Fitur mandat | Bergantung pada |
|---|---|
| Login Google (OAuth) | Google Cloud OAuth client dibuat + provider Google diaktifkan di Supabase Auth dashboard + redirect URL produksi benar |
| Login email (OTP / magic link) | Provider email Supabase Auth aktif + template/redirect benar + uji kirim-terima nyata |
| Profil pengguna & kepemilikan listing | Migrasi skema (tabel profil, `owner_id`) dijalankan di Supabase + RLS baru terverifikasi |
| Kontak terlindungi (kontak tidak tampil publik; terbuka setelah permintaan tukar diterima) | Migrasi kontak keluar dari kolom publik + RLS/policy baca kontak hanya untuk pihak terkait + uji dua akun |
| Siklus tukar (*exchange lifecycle*): permintaan → diterima/ditolak → dijemput → selesai, tersimpan di server | Tabel permintaan tukar + policy transisi status + uji dua akun |
| Laporan & moderasi (report listing/pengguna, antrean admin) | Tabel laporan + peran admin ditetapkan + policy admin terverifikasi |
| Halaman legal (syarat, privasi, aturan komunitas) + persetujuan saat daftar | Halaman legal ter-deploy + tautan dari aplikasi + teks ditinjau (draf, bukan nasihat hukum) |
| Notifikasi (bila termasuk fase akhir) | Kanal notifikasi terkonfigurasi + uji kirim nyata |

Catatan baseline yang jujur: sebelum mandat, **tidak ada auth/profil,
INSERT anonim, kontak tampil publik di kartu, status lokal saja,
tidak ada kepemilikan, tidak ada permintaan tukar, tidak ada
laporan/moderasi/admin, tidak ada halaman legal/persetujuan, tidak
ada notifikasi**, dan RLS live belum terverifikasi dari kode saja
(harus dicek di dashboard Supabase). Mandat ini ada untuk menutup
celah-celah itu — bukan untuk mengklaimnya sudah tertutup sebelum
bukti uji ada.

## Arsitektur

```
Browser (PWA statis)
  index.html / style.css / app.js / data.js / sw.js
        │
        ├── data contoh lokal (seed Surabaya/Tokyo/Berlin, SIMULASI)
        ├── localStorage (postingan lokal / fallback offline)
        └── Supabase (Postgres + Auth)  ← satu-satunya backend
              ├── listing bersama
              ├── auth (Google OAuth / email)   [butuh konfigurasi]
              ├── profil, permintaan tukar,
              │   laporan/moderasi              [butuh migrasi]
              └── Row Level Security di semua tabel
Hosting: Vercel (statis). Biaya jalan saat ini: tier gratis
(Vercel + Supabase free tier) — bukan "tanpa server"; Supabase
adalah servernya.
```

- **Frontend:** HTML/CSS/JavaScript vanilla, tanpa framework, tanpa
  langkah build. PWA: `manifest.webmanifest` + service worker
  (`sw.js`, cache berversi — naikkan versi cache setiap rilis yang
  mengubah aset).
- **Backend:** Supabase saja (Postgres + Auth + RLS). Tidak ada
  server aplikasi sendiri.
- **Matching:** jenis sampah sama + negara sama + lolos mesin aturan
  tujuan; skor memprioritaskan area/sub-distrik yang sama, lalu
  wilayah yang sama, lalu kecukupan kuantitas. Tidak ada radius
  jarak nyata pada versi ini — klaimnya "negara sama, area sama
  diprioritaskan", bukan "terdekat".
- **Fallback:** bila Supabase tidak terjangkau, aplikasi menampilkan
  data contoh lokal dan menyatakan kegagalan tulis dengan jujur.

## Cara jalan lokal

Tidak ada build step. Dari folder repo:

```bash
# opsi 1: server statis apa pun, contoh Python
python3 -m http.server 8000
# buka http://localhost:8000

# opsi 2: npx serve
npx serve .
```

Catatan lokal:

- Membuka `index.html` langsung sebagai `file://` dapat membatasi
  service worker dan sebagian fetch; gunakan server statis lokal.
- Tanpa konfigurasi Supabase sendiri, aplikasi jalan dari data
  contoh lokal + `localStorage`. Anon key Supabase pada kode adalah
  **publik by design**; keamanan bertumpu pada RLS (lihat Keamanan).
  Jangan pernah menaruh *service-role key* di frontend/repo.
- Login Google/email **tidak akan bekerja** hanya dari membuka file
  lokal: keduanya butuh konfigurasi OAuth/Auth dan redirect URL
  yang terdaftar (localhost harus didaftarkan eksplisit bila ingin
  menguji login secara lokal).
- Uji di jendela privat setelah mengubah seed/cache agar
  `localStorage`/cache lama tidak menyembunyikan perubahan.

## Migrasi database (urutan jalan di Supabase SQL Editor)

Semua definisi skema produksi ada di repo, jalankan berurutan:

1. `db/migration-20261216-trust.sql` — auth/profil, posts,
   post_contacts, exchange, RLS.
2. `db/migration-20261217-final.sql` — kolom `kelurahan`, trigger
   listing selesai, view `impact_agregat` (satuan kg saja).
3. `db/migration-20261217-rpc-atomik.sql` — RPC
   `ijol_buat_posting` (listing + kontak atomik satu transaksi);
   memuat ulang definisi nomor 2 secara idempoten.

## Struktur file

Struktur baseline (sebelum mandat) — nama file mandat final
mengikuti hasil implementasi Phase 0–10, verifikasi sebelum
mempublikasikan README ini:

```
.
├── index.html              # kerangka UI satu halaman
├── style.css               # gaya mobile-first
├── app.js                  # logika UI, matching, aturan tujuan, render
├── data.js                 # data contoh (SIMULASI), feed upcycle, aturan
├── manifest.webmanifest    # manifes PWA
├── sw.js                   # service worker (cache berversi)
├── icon-192.png            # ikon PWA
├── icon-512.png            # ikon PWA
├── supabase-schema.sql     # skema baseline + RLS
└── README.md               # dokumen ini (setelah diverifikasi)
```

Tambahan mandat (folder kerja `ijol-mandat/`, sebagian masuk repo
setelah terverifikasi):

```
ijol-mandat/
├── BASELINE-phase0.md      # baseline jujur sebelum mandat
├── db/                     # migrasi SQL mandat (auth/profil/tukar/moderasi)
├── legal/                  # halaman legal draf (index.html, legal.css)
├── ops/tests/              # uji operasional (RLS, dua akun, dsb.)
└── docs/                   # README-baru, teks Devpost, naskah video
```

## Keamanan & RLS (ringkas)

- **Anon key publik by design.** Semua keamanan data bertumpu pada
  Row Level Security Supabase. *Service-role key* tidak pernah ada
  di frontend atau repo.
- **Baseline (sebelum mandat):** RLS dimaksudkan hanya mengizinkan
  `SELECT` + `INSERT` publik pada listing, tanpa policy
  `UPDATE`/`DELETE`, sehingga pengunjung tidak dapat mengubah/
  menghapus postingan orang lain. Keadaan RLS live **wajib dicek di
  dashboard Supabase** — kode saja tidak membuktikannya.
- **Setelah mandat (target, butuh verifikasi):**
  - menulis listing hanya untuk pengguna terautentikasi, sebagai
    pemilik (`owner_id = auth.uid()`);
  - mengubah/menghapus hanya listing milik sendiri;
  - kontak **tidak** terbaca publik — hanya pihak dalam permintaan
    tukar yang diterima yang dapat membacanya;
  - transisi status tukar hanya oleh pihak terkait dan hanya
    mengikuti urutan siklus yang sah;
  - laporan hanya terbaca/ditindak admin; peran admin tidak dapat
    diklaim sendiri oleh pengguna biasa.
- **XSS:** semua teks pengguna di-escape saat render; ID divalidasi
  pola aman; tautan eksternal hanya `http`/`https`; panjang input
  dibatasi. Data bersama berarti satu postingan jahat tidak boleh
  jalan di browser pengunjung lain — ini diuji dengan teks uji tak
  berbahaya.
- **Privasi:** foto pada form bersifat referensi lokal dan tidak
  diupload pada versi baseline. Nama/kontak pada baseline tampil
  publik — itulah yang mandat kontak-terlindungi perbaiki; sampai
  migrasi + uji dua akun lolos, anggap kontak masih publik dan
  jangan memasukkan kontak asli ke demo.
- **Batas jujur:** belum ada audit keamanan eksternal, belum ada
  jaminan anti-spam/anti-penyalahgunaan yang teruji, dan moderasi
  bergantung pada admin manusia. Laporkan celah secara bertanggung
  jawab ke pemilik repo; jangan menguji dengan data orang lain.

## Legal (draf)

Halaman legal mandat (syarat penggunaan, kebijakan privasi, aturan
komunitas) adalah **draf** yang disiapkan untuk ditinjau, bukan
nasihat hukum dan bukan klaim kepatuhan. Garis besarnya:

- Ijol adalah papan pertemuan lokal; kesepakatan, penjemputan, dan
  keamanan pertemuan adalah tanggung jawab para pihak. Tidak ada
  uang yang mengalir lewat Ijol; Ijol bukan pihak dalam transaksi,
  bukan perantara pembayaran, bukan penjamin mutu/keamanan bahan.
- Pengguna bertanggung jawab mematuhi hukum setempat tentang bahan
  yang mereka tawarkan/minta. Kartu aturan tujuan bersifat
  informatif, dapat kedaluwarsa, dan tidak menggantikan nasihat
  hukum/otoritas setempat.
- Data pribadi yang diproses (setelah auth aktif): identitas akun
  dari provider login, profil tampilan, listing, permintaan tukar,
  laporan. Kontak hanya dibagikan ke pihak tukar yang diterima.
  Detail retensi/penghapusan mengikuti teks privasi final yang
  ter-deploy — verifikasi teks itu sebelum mengklaim isinya.
- Konten terlarang & moderasi: listing menyesatkan, bahan
  berbahaya/ilegal, pelecehan, dan spam dapat dilaporkan dan
  diturunkan; akun dapat dibatasi. Keputusan moderasi adalah
  kebijakan platform, bukan putusan hukum.
- Data contoh berlabel `SIMULASI` bukan tawaran nyata dan tidak
  menciptakan kewajiban apa pun.

## Diferensiasi

Sejauh yang kami temukan:

- **Farm Connect** menghubungkan petani dengan pembeli dan input
  dalam marketplace pertanian. Ijol bukan marketplace pertanian: ia
  mulai dari sampah rumah tangga dan lingkungan segala jenis,
  organik dan anorganik, mencocokkannya secara lokal untuk pakan,
  kompos, atau daur ulang, dan menambahkan feed ide upcycle global.
- **Banksam Trashure** mengikuti model bank sampah: setor sampah
  anorganik terpilah, dapat poin atau uang. Ijol tidak punya
  setoran, poin, atau penanganan uang sama sekali; ia adalah tukar
  peer-to-peer lokal + pengarahan ke pengepul + ide upcycle, dengan
  aturan tujuan per negara sebelum kecocokan ditampilkan.
- Setiap bagian Ijol ada di tempat lain — ShareWaste dan Peels
  untuk sisa dapur ke tetangga, Olio untuk berbagi lokal, Rapel,
  Octopus, dan Duitin untuk sampah anorganik di Indonesia, YouTube
  untuk konten upcycle. Sejauh yang kami temukan, kombinasi tiga
  jalan satu pintu + aturan tujuan per negara + kontak terlindungi
  sampai tukar diterima adalah pembedanya. Ini bukan klaim
  pertama-di-dunia dan bukan klaim tidak ada pesaing serupa.

## Roadmap

1. Selesaikan konfigurasi live mandat: OAuth Google + login email,
   migrasi + RLS terverifikasi, uji dua akun (kontak terlindungi,
   siklus tukar), laporan/moderasi, halaman legal ter-deploy.
2. Verifikasi aturan tujuan negara lain dengan sumber lokal;
   jadikan aturan data (tabel), bukan if/else di kode; tautan
   "laporkan aturan negaramu".
3. Pilot nyata kecil satu lingkungan Surabaya + satu pengepul,
   hanya dengan izin, berlabel `NYATA` terpisah dari `SIMULASI`,
   tanpa klaim kemitraan sebelum ada kesepakatan.
4. Penjadwalan penjemputan & notifikasi yang teruji; jarak kasar
   (bukan hanya area sama) bila privasi lokasi dapat dijaga.
5. Saran jenis sampah dari foto (hari ini foto hanya referensi);
   tautan dukungan kreator hidup — tetap tanpa uang lewat Ijol.

## Lisensi & kontribusi

Lisensi mengikuti file lisensi repo bila ada; draf ini tidak
menetapkan lisensi baru. Kontribusi aturan negara sangat diterima:
sertakan sumber resmi + tanggal cek, dan tandai yang belum
terverifikasi sebagai belum terverifikasi.

## English summary (for judges)

**Waste is local. Ideas are global.** Ijol is a circular-economy
platform built around one question: "I have this waste — what can it
become?" One door shows three paths: a nearby person who needs the
material (same country, same area first), a same-country recycling
need, and upcycle ideas from anywhere in the world. Per-country
destination guidance (sourced, dated, honest about what is unchecked)
guards unsafe routes — e.g. EU catering waste never to animal feed.
Exchange is local-only; the upcycle feed is global. No money flows
through Ijol.

Impact is reported in three separate blocks — actual (exchanges
completed and confirmed by both parties), simulated (labelled sample
listings), and estimated potential (active real offers awaiting a
match). Listings alone never count as waste diverted.

Differentiation: Farm Connect and Banksam Trashure each cover part of
this space; Ijol combines local exchange + recycling needs + global
upcycle inspiration + per-country destination rules in one door. Ijol
does not claim to be first in the world, has no claimed pilot,
partners, or regulatory compliance yet. AI assistance was used in
development and is disclosed in the Devpost submission.
