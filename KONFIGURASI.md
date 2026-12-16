# Ijol — Konfigurasi persis (Google OAuth, Supabase Auth, email, deploy)

Konteks: PWA statis vanilla JS + Supabase, live di `https://ijol.vercel.app`,
repo `unuserv01-lab/ijol`, proyek Supabase
`https://xxzgsclmmbkgmxgefyjf.supabase.co`. Mandat $0 tanpa kartu kredit.
Uang tidak lewat Ijol. Deadline Arbiter: Senin 21 Desember 2026, 12.00 WIB.

Urutan di bawah penting: OAuth client dulu, baru provider di Supabase,
baru migrasi, baru admin pertama, baru email, terakhir deploy.

---

## 1. Buat Google OAuth client (Google Cloud Console)

Masuk dengan akun **aceharival@gmail.com** (akun pemilik proyek).

1. Buka https://console.cloud.google.com — pastikan akun aktif di kanan
   atas adalah aceharival@gmail.com.
2. Buat/pilih project, mis. nama `ijol`. (Project gratis, tanpa billing
   account — bila diminta kartu, berhenti: OAuth tidak membutuhkannya.)
3. **APIs & Services → OAuth consent screen**:
   - User type: **External** → Create.
   - App name: `Ijol`
   - User support email: aceharival@gmail.com
   - App logo: opsional, lewati.
   - Application home page: `https://ijol.vercel.app`
   - Authorized domains: tambahkan `vercel.app` dan `supabase.co`
     (bila diminta; domain sendiri ditambahkan bila kelak punya).
   - Developer contact email: aceharival@gmail.com
   - **Scopes**: tambahkan hanya `openid`, `.../auth/userinfo.email`,
     `.../auth/userinfo.profile`. Jangan minta scope lain.
   - Test users: selama status masih *Testing*, hanya email yang
     didaftarkan di sini yang bisa login Google. Tambahkan email
     penguji (termasuk aceharival@gmail.com). Untuk publik, klik
     **Publish app** — dengan scope dasar di atas umumnya tidak perlu
     verifikasi Google yang panjang, tetapi statusnya harus dicek
     jujur di console, jangan diasumsikan.
   - Save and continue sampai selesai.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `Ijol Web (Supabase Auth)`
   - **Authorized JavaScript origins** — tambahkan persis:
     - `https://ijol.vercel.app`
     - (opsional untuk tes lokal) `http://localhost:3000` — sesuaikan
       port yang benar-benar dipakai, hapus lagi bila tidak perlu.
   - **Authorized redirect URIs** — tambahkan persis satu ini (callback
     Supabase, bukan URL aplikasi):
     - `https://xxzgsclmmbkgmxgefyjf.supabase.co/auth/v1/callback`
   - Create. Catat **Client ID** dan **Client secret** yang tampil.
     Secret hanya akan dimasukkan ke Supabase Dashboard pada langkah 2 —
     jangan commit, jangan tempel di chat/repo/Vercel.

Kesalahan umum: menaruh `https://ijol.vercel.app` sebagai redirect URI
(itu origin, bukan callback) → error `redirect_uri_mismatch`.

## 2. Aktifkan provider di Supabase Auth

Dashboard proyek `xxzgsclmmbkgmxgefyjf` → **Authentication**.

### 2a. URL Configuration

- **Site URL**: `https://ijol.vercel.app`
- **Redirect URLs** (allowlist, tambahkan satu per baris):
  - `https://ijol.vercel.app/**`
  - `https://ijol.vercel.app/admin.html`
  - (opsional lokal) `http://localhost:3000/**`

Tanpa allowlist ini, login Google/OTP berhasil di Supabase tetapi
gagal kembali ke aplikasi.

### 2b. Provider Google

**Authentication → Providers → Google** → Enable.
- Client ID: dari langkah 1.
- Client Secret: dari langkah 1 (hanya di sini).
- Save. Callback URL yang ditampilkan dashboard harus sama persis
  dengan redirect URI di langkah 1:
  `https://xxzgsclmmbkgmxgefyjf.supabase.co/auth/v1/callback`

### 2c. Provider Email + OTP

**Authentication → Providers → Email** → Enable.
- Aktifkan **Email OTP** (kode 6 digit) — panel admin memakai
  `signInWithOtp` + `verifyOtp`, bukan magic link saja. Bila template
  email hanya memuat tautan, tambahkan `{{ .Token }}` ke template
  (Authentication → Emails → Templates) agar kode tampil.
- **Confirm email**: aktifkan, supaya akun baru wajib verifikasi.
- Panel admin sengaja memakai `shouldCreateUser: false` — akun admin
  harus sudah terdaftar lebih dulu; panel tidak membuat akun baru.

### 2d. Batas email bawaan

Pengirim email bawaan Supabase hanya untuk pengembangan (batas kirim
sangat rendah). Untuk OTP yang benar-benar sampai, pasang Custom SMTP
pada langkah 5. Jangan mengklaim OTP berfungsi untuk publik sebelum
SMTP custom terpasang dan dites dengan email nyata.

## 3. Jalankan migrasi SQL

1. Dashboard → **SQL Editor** → New query.
2. Tempel isi `db/migration-20261216-trust.sql` (sumber kebenaran skema:
   `profiles`, `user_roles`, `posts` + `moderation_status`
   `pending/approved/rejected/hidden` dan kolom `kontak` di-drop,
   `post_contacts`, `exchange_requests`, `notifications`,
   `user_reports` status `open/reviewing/resolved/dismissed`,
   `moderation_actions`, `legal_documents`, `legal_acceptances`,
   `audit_log`, view `public_profiles`, beserta trigger + RLS-nya)
   → **Run**. Catatan: migrasi ini **tidak** membuat
   `notification_preferences` (lihat "Migrasi tambahan" di bawah).
3. Verifikasi, jangan berasumsi:
   - Table Editor: semua tabel ada.
   - Authentication → Policies (atau SQL `select * from pg_policies`):
     RLS aktif di tiap tabel; policy admin memeriksa `user_roles`.
   - Jalankan query uji sebagai anon (SQL Editor memakai peran
     postgres yang melewati RLS — untuk menguji RLS pakai aplikasi
     dengan akun nyata, lihat acceptance-tests.md).
4. Migrasi harus idempoten (`create table if not exists`,
   `drop policy if exists` sebelum `create policy`) agar aman
   dijalankan ulang. Bila error di tengah, perbaiki dan jalankan ulang
   dari awal — jangan lanjut ke langkah berikutnya dengan skema separuh.

## 4. Jadikan admin pertama

Admin pertama tidak bisa dibuat dari aplikasi (itu memang disengaja:
tidak ada jalan menaikkan role sendiri). Lewat SQL Editor:

1. Daftar dulu di aplikasi memakai aceharival@gmail.com (Google atau
   OTP) supaya barisnya ada di `auth.users`.
2. SQL Editor, jalankan (ganti email bila perlu). Penting:
   `user_roles.user_id` ber-FK ke `profiles(id)`, jadi baris `profiles`
   harus ada dulu — SQL di bawah membuatnya bila aplikasi belum:

```sql
insert into public.profiles (id, display_name)
select id,
       coalesce(nullif(raw_user_meta_data->>'full_name', ''),
                split_part(email, '@', 1))
from auth.users
where email = 'aceharival@gmail.com'
on conflict (id) do nothing;

insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where email = 'aceharival@gmail.com'
on conflict (user_id, role) do nothing;

-- Verifikasi: harus mengembalikan tepat satu baris.
select u.email, r.role
from public.user_roles r
join auth.users u on u.id = r.user_id
where u.email = 'aceharival@gmail.com';
```

Bila `insert` menghasilkan 0 baris, akun belum terdaftar di
`auth.users` — selesaikan pendaftaran dulu, jangan membuat user manual.
Admin berikutnya ditambahkan dengan cara yang sama oleh pemilik proyek;
daftar `ADMIN_EMAILS` di `.env.example` hanya catatan bootstrap, bukan
penegak hak (penegaknya `user_roles` + RLS).

## 5. Setup email provider (tier gratis, tanpa kartu)

Detail dan batas: `notifications.md`. Ringkasnya:

1. Daftar provider transaksional (mis. Resend) dengan email proyek.
   **Verifikasi batas tier gratis dan syarat kartu di halaman pricing
   saat daftar** — bila diminta kartu, berhenti dan pilih opsi lain.
2. Verifikasi domain pengirim (DNS SPF/DKIM). Tanpa domain sendiri,
   pengiriman terbatas (demo saja) — nyatakan jujur, jangan diklaim
   siap publik.
3. Buat API key. Simpan hanya sebagai secret server/Edge Function:
   - Supabase: Dashboard → Edge Functions → Secrets →
     `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM`, `EMAIL_PROVIDER=resend`.
   - Jangan taruh di repo, kode browser, atau Vercel env aplikasi statis.
4. **Custom SMTP untuk Supabase Auth**: Authentication → Emails →
   SMTP Settings → isi host/port/username/password SMTP dari provider,
   sender email = alamat terverifikasi, sender name `Ijol`. Simpan,
   lalu tes OTP ke email nyata dan catat hasilnya.
5. Tes email produk lewat `notifications.js` dari sisi server.
   Bila env kosong, hasil yang benar adalah
   `provider_not_configured` + peringatan — itu perilaku yang
   diharapkan, bukan bug, dan tidak boleh diganti simulasi terkirim.
   Status email tidak tersimpan di DB (tidak ada kolom `email_status`);
   notifikasi exchange in-app ditulis trigger DB, bukan modul.
6. **Jangan** menghubungkan Gmail pribadi sebagai pengirim.

## 6. Deploy ke Vercel + rollback

Aplikasi statis; tidak ada build step dan tidak ada secret di klien
(anon key publik, lihat `.env.example`).

Deploy (pilih satu jalur yang sudah dipakai proyek):
- **Git**: push ke repo `unuserv01-lab/ijol` → Vercel deploy otomatis
  dari branch produksi. Periksa deployment di dashboard Vercel sampai
  status **Ready**, lalu buka `https://ijol.vercel.app` dan
  `https://ijol.vercel.app/admin.html` di ponsel (bukan hanya dari
  sini) sebelum menyatakan selesai.
- File baru mandat (`admin.html`, `admin.js`, `notifications.js`)
  harus ikut ter-commit agar terdeploy; `admin.html` mengharapkan
  `admin.js` di folder yang sama.

Rollback ke deployment sebelumnya:
1. Vercel Dashboard → proyek ijol → **Deployments**.
2. Pilih deployment terakhir yang diketahui baik → menu **⋯** →
   **Promote to Production** (atau *Rollback* bila tersedia di plan).
3. Verifikasi `https://ijol.vercel.app` menampilkan versi lama.
4. Catat penyebab rollback; perbaiki di commit berikutnya. Rollback
   tidak mengubah database Supabase — migrasi yang sudah jalan tetap
   jalan, jadi migrasi harus kompatibel mundur (tambah kolom/tabel,
   jangan hapus yang dipakai versi lama) selama masa penilaian.

## 7. Commit ke repo

```bash
git status            # periksa tidak ada .env / secret ikut
git add admin.html admin.js notifications.js notifications.md \
        KONFIGURASI.md acceptance-tests.md .env.example tests/
git commit -m "Ijol mandat: panel admin, notifikasi, konfigurasi, tes"
git push
```

Sebelum push, grep pengaman (harus kosong; anon key publik di
`admin.js` memang boleh ada, yang dilarang secret):

```bash
git grep -nE "service_role|GOOGLE_OAUTH_CLIENT_SECRET=.+[^_]|EMAIL_PROVIDER_API_KEY=.+" -- . ':!.env.example' || true
```

`.gitignore` wajib memuat `.env`. Anon key publik boleh ada di kode
klien (keamanan di RLS); client secret Google dan API key email tidak
boleh ada di repo dalam keadaan apa pun.

## Migrasi tambahan yang dibutuhkan (belum ada di skema final)

`notification_preferences` **tidak ada** di
`migration-20261216-trust.sql`. Akibatnya opt-in marketing dan
unsubscribe belum bisa disimpan, `catatUnsubscribeMarketing()` di
`notifications.js` menolak jujur, dan email marketing tidak boleh
dikirim. Bila fitur itu mau dihidupkan, buat migrasi tambahan
(terpisah, jangan ubah migrasi final yang sudah jalan), kurang lebih:

```sql
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email_transactional boolean not null default true,
  email_marketing boolean not null default false,
  marketing_unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
-- Policy: user hanya baca/ubah barisnya sendiri; unsubscribe satu-klik
-- tanpa login harus lewat Edge Function bertoken, bukan policy anon.
create policy notif_prefs_select on public.notification_preferences
  for select to authenticated using (user_id = auth.uid());
create policy notif_prefs_insert on public.notification_preferences
  for insert to authenticated with check (user_id = auth.uid());
create policy notif_prefs_update on public.notification_preferences
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
```

Sesudah migrasi itu jalan, `catatUnsubscribeMarketing()` perlu
diimplementasikan ulang (upsert ke tabel ini) dan dites — sebelum itu
jangan klaim unsubscribe/marketing berfungsi. Hal lain yang sengaja
tidak ada di skema final: kolom `email_status`/`category`/`title`/`body`
di `notifications` (status email hanya laporan fungsi; kategori+judul
di `payload`).
