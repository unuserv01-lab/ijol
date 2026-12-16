-- Ijol — skema Supabase (paket gratis, Rp0)
-- Jalankan di Supabase Dashboard > SQL Editor.
--
-- Alasan: web statis murni tidak cukup — tanpa database bersama,
-- postingan juri A tidak kelihatan oleh juri B. Supabase gratis
-- menyelesaikan itu tanpa server dan tanpa biaya.
--
-- Prinsip: "Sampah itu lokal, ide itu global."
-- Tukar sampah HANYA lokal (negara sama, radius dekat).
-- Feed upcycle bersifat global.
--
-- Cara pakai di aplikasi: isi SUPABASE_URL + SUPABASE_ANON_KEY
-- di app.js (atau set window.SUPABASE_URL / window.SUPABASE_ANON_KEY
-- sebelum app.js). Kalau masih placeholder, aplikasi pakai data
-- lokal (data.js) + localStorage — tetap jalan.
-- JANGAN commit kunci asli ke repo.

create table if not exists posts (
  id text primary key,
  -- 'offer' = penawaran sampah, 'need' = kebutuhan sampah
  kind text not null check (kind in ('offer', 'need')),
  jenis text not null,
  jumlah numeric not null,
  satuan text not null default 'kg',
  -- Negara (teks bebas, negara mana pun). Matching lokal mensyaratkan
  -- negara sama; kota/kelurahan dipakai sebagai proksi radius dekat.
  negara text not null,
  kota text not null,
  -- Radius dalam km (default 10). Matching memakai kota sama sebagai
  -- proksi radius dekat; kolom ini mendokumentasikan radiusnya.
  radius_km numeric not null default 10,
  jadwal text,
  -- 'untuk' hanya untuk kind='need' (pakan-ternak / kompos /
  -- daur-ulang / bahan-baku)
  untuk text,
  kontak text not null,
  -- Detail / catatan postingan
  catatan text,
  -- Mengandung daging/ikan? Daging dan ikan TIDAK PERNAH boleh jadi
  -- pakan ternak (di negara mana pun) — aturan tujuan memeriksanya.
  daging_ikan boolean not null default false,
  status text not null default 'ditawarkan',
  created_at timestamptz not null default now()
);

create table if not exists upcycle (
  id text primary key,
  dari text not null,
  -- Judul konten upcycle
  nama text not null,
  bahan jsonb not null default '[]'::jsonb,
  alat jsonb not null default '[]'::jsonb,
  waktu text,
  kesulitan text,
  langkah jsonb not null default '[]'::jsonb,
  -- Deskripsi / hasil proyek
  hasil text,
  -- Kreator + link dukungan milik kreator sendiri
  -- (Saweria / Ko-fi / PayPal). Uang TIDAK lewat Ijol.
  kreator text,
  dukung text,
  created_at timestamptz not null default now()
);

alter table posts enable row level security;
alter table upcycle enable row level security;

-- Demo hackathon: baca/tulis publik tanpa login.
-- Untuk produksi, ganti dengan policy berbasis auth.
-- SENGAJA: tidak ada policy DELETE dan UPDATE.
-- DELETE tidak ada policy = ditolak untuk semua orang (RLS default-deny),
-- jadi tidak ada yang bisa menghapus postingan orang lain.
-- UPDATE juga dihapus (aplikasi hanya SELECT + INSERT, tidak pernah
-- update) supaya tidak ada yang bisa mengubah postingan orang lain.
create policy "baca publik" on posts for select using (true);
create policy "tulis publik" on posts for insert with check (true);
create policy "baca publik" on upcycle for select using (true);
create policy "tulis publik" on upcycle for insert with check (true);
