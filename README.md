# Ijol — Global Waste Exchange

> **Live sejak 16 Desember 2026** (mandat Trust/Identity + Final Optimization 17 Des). Legal tetap draf menunggu tinjauan ahli hukum; email produk belum aktif.
>
**Live demo:** https://ijol.vercel.app/
**Video demo:** https://youtu.be/8WsCFZQ57V4
**Hackathon:** Arbiter Hacks V1 — Theme track (Rethinking Waste)
**Repo:** https://github.com/unuserv01-lab/ijol

![Kartu Ijol — Waste is local. Ideas are global.](docs/kartu-ijol.svg)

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
  tujuan per negara, dan lapisan identitas/kepercayaan di atasnya
  (login, moderasi, kontak terlindungi — lihat Status fitur).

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

## Status fitur (live, terverifikasi 16–20 Des 2026)

- PWA statis mobile-first (HTML, CSS, JavaScript vanilla), UI
  **English/Indonesia (EN/ID)**, tema terang/gelap, pemilih area,
  deploy di Vercel.
- Alur satu pintu tiga jalan; feed upcycle global (20 proyek contoh).
- Mesin aturan tujuan *allowlist* + kartu aturan per negara
  (boleh / bersyarat / dilarang / belum dicek + sumber + catatan
  bukan nasihat hukum); pemilih negara daftar ISO + alias, kota
  field terpisah.
- Label `SIMULASI` / `NYATA` per record; data contoh digabung dengan
  postingan database (bukan diganti); filter kota untuk postingan
  nyata.
- Listing bersama di Supabase (Postgres) tier gratis; tanpa Supabase
  aplikasi tetap jalan dari data contoh lokal + `localStorage`.
- **Login Google (OAuth, scope openid/email/profile saja)** live;
  profil 18+ dengan persetujuan Syarat/Privasi tercatat.
- **Kontak tersembunyi sampai pemilik menerima** permintaan tukar —
  ditegakkan Row Level Security di database, bukan hanya UI;
  teruji dua akun (minta → kontak tersembunyi → diterima → kontak
  terbaca), baca anonim ke tabel privat ditolak, posting anonim
  ditolak.
- **Pra-moderasi** listing baru (pending → approved, tercatat di
  audit log); laporan listing/pengguna dan antrean admin live.
- Halaman legal ter-deploy (syarat, privasi, pedoman komunitas,
  keselamatan, sengketa; draf menunggu tinjauan ahli hukum).
- Notifikasi dalam aplikasi; **email produk belum aktif**.
- Keamanan: escaping semua teks pengguna (anti stored-XSS), ID pola
  aman, tautan dukungan hanya `http`/`https`, batas panjang input,
  kegagalan tulis ditampilkan jujur, cache service worker
  `ijol-v12-navfix-20261220`.

**Belum terbukti, tidak diklaim:** login email OTP ujung-ke-ujung
(template/SMTP belum terkonfigurasi). Jangan mengklaim OTP sebagai
fitur live sampai uji kirim-terima nyata lolos.

## Arsitektur

```
Browser (PWA statis)
  index.html / style.css / app.js / data.js / en.js / prefs.js
  auth.js / exchange.js / notifications.js / admin.html / sw.js
        │
        ├── data contoh lokal (seed Surabaya/Tokyo/Berlin, SIMULASI)
        ├── localStorage (postingan lokal / fallback offline)
        └── Supabase (Postgres + Auth)  ← satu-satunya backend
              ├── listing bersama
              ├── auth (Google OAuth live; email OTP belum terbukti)
              ├── profil, permintaan tukar,
              │   laporan/moderasi (live, RLS)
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
- Login Google **tidak akan bekerja** hanya dari membuka file
  lokal: ia butuh redirect URL yang terdaftar (localhost harus
  didaftarkan eksplisit bila ingin menguji login secara lokal).
  Login email OTP belum terbukti di produksi (SMTP belum).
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

```
.
├── index.html              # kerangka UI satu halaman
├── style.css               # gaya mobile-first
├── auth.css                # gaya login/profil
├── app.js                  # logika UI, matching, aturan tujuan, render
├── data.js                 # data contoh (SIMULASI), feed upcycle, aturan
├── en.js                   # teks UI English (EN/ID)
├── prefs.js                # bahasa, tema, pemilih area
├── auth.js                 # login Google, profil, persetujuan
├── exchange.js             # permintaan tukar, kontak terlindungi
├── notifications.js        # notifikasi dalam aplikasi
├── admin.html / admin.js   # antrean moderasi admin
├── hero-lampion.webp       # gambar hero
├── upcycle/                # 20 gambar proyek upcycle (u1–u20.webp)
├── legal/                  # halaman legal draf + legal/en.js
├── db/                     # migrasi SQL + rls-tests.sql
├── tests/                  # tests/i18n.test.cjs
├── docs/kartu-ijol.svg     # kartu pembuka README ini
├── manifest.webmanifest    # manifes PWA
├── sw.js                   # service worker (cache ijol-v12-navfix-20261220)
├── icon-192.png / icon-512.png  # ikon PWA
├── supabase-schema.sql     # skema baseline + RLS
├── KONFIGURASI.md          # catatan konfigurasi produksi
├── vercel.json             # header keamanan / deploy Vercel
├── .env.example            # contoh variabel (tanpa secret)
└── README.md               # dokumen ini
```

## Keamanan & RLS (ringkas)

- **Anon key publik by design.** Semua keamanan data bertumpu pada
  Row Level Security Supabase. *Service-role key* tidak pernah ada
  di frontend atau repo.
- **RLS live (terverifikasi 16–17 Des 2026, uji dua akun + baca
  anonim):**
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
- **Privasi:** foto pada form hanya referensi lokal, tidak
  diupload. Kontak tidak tampil publik; hanya pihak yang
  permintaannya diterima yang dapat membacanya (RLS).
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
- Data pribadi yang diproses: identitas akun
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

1. Selesaikan login email OTP ujung-ke-ujung (template + SMTP +
   uji kirim-terima nyata) dan email produk; sampai itu lolos, OTP
   tidak diklaim live.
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
through Ijol. Live and verified: Google sign-in, 18+ consent,
pre-moderation, and contact details hidden until the owner accepts
a request, enforced by database Row Level Security and tested with
two accounts. Email OTP is not yet proven end-to-end and is not
claimed. Demo video: https://youtu.be/8WsCFZQ57V4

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
