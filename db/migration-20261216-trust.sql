-- =====================================================================
-- Ijol — Migrasi trust/identity 2026-12-16
-- Target: Supabase (Postgres 15+), project ref xxzgsclmmbkgmxgefyjf
-- Jalankan SEKALI di Supabase Dashboard > SQL Editor (lihat README-db.md).
-- PENTING: tempel file ini PERSIS apa adanya (copy-paste utuh), JANGAN
-- ketik ulang per bagian — penyalinan manual pernah mengubah constraint
-- kolom jenis menjadi constraint kolom judul (yang TIDAK ADA di posts)
-- dan migrasi abort 42703 pada 2026-12-16.
-- posts tidak punya kolom judul/nama/deskripsi; judul listing = jenis.
-- Idempotent sejauh bisa: aman dijalankan ulang setelah sukses penuh
-- (create if not exists, drop policy/trigger if exists, constraint
--  dibungkus exception duplicate_object). TIDAK menjamin pemulihan
--  dari kegagalan parsial di tengah jalan — baca README-db.md.
--
-- Prinsip yang ditegakkan skema ini:
--  1. Tidak ada uang lewat Ijol. Tidak ada kolom pembayaran/escrow.
--     Data simulasi berlabel is_simulation=true (UI wajib menampilkan
--     label "SIMULASI") dan TIDAK bisa menerima exchange request nyata.
--  2. Kontak privat tidak pernah terbaca anon/pihak ketiga: kolom
--     posts.kontak DIPINDAH ke tabel post_contacts lalu DI-DROP.
--  3. Client tidak dipercaya: owner_id/requester_id dipaksa auth.uid()
--     oleh trigger + policy WITH CHECK. moderation_status/is_simulation/
--     account_status tidak bisa diubah user biasa (trigger guard).
--  4. Role admin hanya bisa diubah service-role / SQL editor (tidak ada
--     policy insert/update/delete untuk user_roles bagi client).
--
-- Keputusan: TIDAK ada tabel exchange_participants. Satu exchange
-- selalu tepat dua pihak dengan peran tetap (owner + requester),
-- jadi dua kolom FK cukup; tabel peserta hanya menambah risiko
-- rekursi RLS dan ambiguitas peran. Kalau kelak ada pihak ketiga
-- (mis. kurir/penengah), barulah tabel peserta diperlukan.
-- =====================================================================

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. profiles — 1 baris per auth.users. phone bersifat privat:
--    profiles hanya terbaca pemiliknya/admin. Nama publik diekspos
--    lewat view public_profiles (tanpa phone) di bagian bawah.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 80),
  country_code text
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  city text check (city is null or char_length(city) <= 120),
  -- Privat. Tidak pernah diekspos ke anon/user lain; pertukaran kontak
  -- hanya lewat post_contacts setelah request diterima.
  phone text check (phone is null or char_length(phone) between 5 and 32),
  account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'deleted')),
  age_confirmed_at timestamptz,
  tos_version text check (tos_version is null or char_length(tos_version) <= 40),
  privacy_version text check (privacy_version is null or char_length(privacy_version) <= 40),
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. user_roles — hanya service-role/SQL editor yang bisa mengubah
--    (tidak ada policy tulis untuk client; lihat bagian RLS).
-- ---------------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Helper admin. SECURITY DEFINER supaya policy yang memanggilnya tidak
-- rekursi ke RLS user_roles. Pemilik fungsi (postgres) bypass RLS;
-- karena itu JANGAN aktifkan FORCE ROW LEVEL SECURITY di tabel mana pun.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------
-- 3. Perluas posts (tabel lama: id text, kind, jenis, jumlah, satuan,
--    negara, kota, radius_km, jadwal, untuk, kontak, catatan,
--    daging_ikan, status, created_at). id tetap text agar kompatibel;
--    post baru sebaiknya memakai gen_random_uuid()::text (default di
--    bawah) supaya tidak bisa ditebak/ditabrak client.
--    Tabel/kolom lama dibuat/ditambah bila belum ada (create/add if
--    not exists) supaya migrasi tidak abort hanya karena skema live
--    bergeser dari supabase-schema.sql; di produksi tabelnya sudah ada
--    sehingga blok ini no-op. TIDAK ada kolom judul di posts.
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id text primary key,
  kind text not null check (kind in ('offer', 'need')),
  jenis text not null,
  jumlah numeric not null,
  satuan text not null default 'kg',
  negara text not null,
  kota text not null,
  radius_km numeric not null default 10,
  jadwal text,
  untuk text,
  kontak text not null,
  catatan text,
  daging_ikan boolean not null default false,
  status text not null default 'ditawarkan',
  created_at timestamptz not null default now()
);

create table if not exists public.upcycle (
  id text primary key,
  dari text not null,
  nama text not null,
  bahan jsonb not null default '[]'::jsonb,
  alat jsonb not null default '[]'::jsonb,
  waktu text,
  kesulitan text,
  langkah jsonb not null default '[]'::jsonb,
  hasil text,
  kreator text,
  dukung text,
  created_at timestamptz not null default now()
);

-- Kolom lama posts: tambah bila hilang SEBELUM constraint di bawah
-- memakainya. Default aman untuk baris lama; app selalu mengisi nilai
-- nyata saat insert. kontak sengaja tidak ditambah di sini: bila kolom
-- itu sudah ter-drop oleh run sebelumnya, menambahnya lagi lalu
-- men-drop lagi tidak ada gunanya (blok pemindahan di bagian 4 sudah
-- memeriksa keberadaannya).
alter table public.posts
  add column if not exists kind text not null default 'offer',
  add column if not exists jenis text not null default 'lainnya',
  add column if not exists jumlah numeric not null default 1,
  add column if not exists satuan text not null default 'kg',
  add column if not exists negara text not null default 'ID',
  add column if not exists kota text not null default '-',
  add column if not exists radius_km numeric not null default 10,
  add column if not exists jadwal text,
  add column if not exists untuk text,
  add column if not exists catatan text,
  add column if not exists daging_ikan boolean not null default false,
  add column if not exists status text not null default 'ditawarkan',
  add column if not exists created_at timestamptz not null default now();

alter table public.posts
  add column if not exists owner_id uuid
    references public.profiles (id) on delete set null,
  add column if not exists is_simulation boolean not null default false,
  add column if not exists moderation_status text not null default 'pending',
  add column if not exists updated_at timestamptz not null default now();

alter table public.posts
  alter column id set default gen_random_uuid()::text;

-- Constraint tambahan (tabel posts kosong saat migrasi ditulis;
-- kalau ternyata berisi data melanggar, migrasi akan gagal di sini —
-- itu disengaja, perbaiki datanya dulu, jangan longgarkan diam-diam).
do $$
begin
  begin
    alter table public.posts add constraint posts_moderation_status_check
      check (moderation_status in ('pending', 'approved', 'rejected', 'hidden'));
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_jenis_len
      check (char_length(btrim(jenis)) between 1 and 120);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_jumlah_range
      check (jumlah > 0 and jumlah <= 1000000);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_satuan_len
      check (char_length(satuan) between 1 and 30);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_negara_len
      check (char_length(btrim(negara)) between 1 and 120);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_kota_len
      check (char_length(btrim(kota)) between 1 and 120);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_radius_range
      check (radius_km > 0 and radius_km <= 100);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_jadwal_len
      check (jadwal is null or char_length(jadwal) <= 200);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_untuk_len
      check (untuk is null or char_length(untuk) <= 60);
  exception when duplicate_object then null; end;
  begin
    alter table public.posts add constraint posts_catatan_len
      check (catatan is null or char_length(catatan) <= 2000);
  exception when duplicate_object then null; end;
  -- Catatan: TIDAK ada constraint "post nyata wajib owner" supaya
  -- post lama tanpa owner tidak menggagalkan migrasi. Post seperti
  -- itu aman: moderation_status default 'pending' menyembunyikannya
  -- dari publik, dan trigger exchange menolak request ke post
  -- tanpa owner. Post baru dari client selalu dipaksa owner_id =
  -- auth.uid() oleh trigger + policy.
end $$;

-- upcycle: tambah pemilik untuk akuntabilitas (feed tetap global).
alter table public.upcycle
  add column if not exists owner_id uuid
    references public.profiles (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------
-- 4. post_contacts — kontak privat, terpisah dari listing publik.
--    Terbaca hanya oleh owner dan requester yang request-nya sudah
--    diterima (state REQUEST_ACCEPTED dan sesudahnya, kecuali
--    CANCELLED). Sekali dibagikan tidak bisa ditarik kembali secara
--    teknis; CANCELLED sesudah berbagi tetap menyembunyikan dari
--    query baru, tapi penerima mungkin sudah menyalinnya.
-- ---------------------------------------------------------------------
create table if not exists public.post_contacts (
  post_id text primary key
    references public.posts (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null,
  contact_type text not null default 'whatsapp'
    check (contact_type in ('whatsapp', 'phone', 'email', 'other')),
  contact_text text not null
    check (char_length(btrim(contact_text)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pindahkan kontak lama lalu DROP kolomnya, supaya tidak ada jalur
-- baca publik yang tersisa. Post lama tanpa owner: kontaknya masuk
-- dengan owner_id null -> tidak terbaca siapa pun kecuali admin/
-- service-role (lihat risiko di README-db.md).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'posts'
      and column_name = 'kontak'
  ) then
    execute $q$
      insert into public.post_contacts (post_id, owner_id, contact_text)
      select id, owner_id, left(btrim(kontak), 200)
      from public.posts
      where kontak is not null and btrim(kontak) <> ''
      on conflict (post_id) do nothing
    $q$;
    execute 'alter table public.posts drop column kontak';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. exchange_requests — state machine pertukaran.
--    POSTED ada di daftar state untuk kelengkapan siklus listing,
--    tapi baris request baru WAJIB mulai di INTERESTED (trigger):
--    POSTED adalah tahap listing, bukan tahap request.
--    Transisi sah + siapa yang boleh: ditegakkan trigger
--    guard_exchange_transition (bagian 9), bukan hanya policy.
-- ---------------------------------------------------------------------
create table if not exists public.exchange_requests (
  id uuid primary key default gen_random_uuid(),
  post_id text not null references public.posts (id) on delete restrict,
  requester_id uuid not null
    references public.profiles (id) on delete restrict,
  owner_id uuid not null
    references public.profiles (id) on delete restrict,
  state text not null default 'INTERESTED'
    check (state in ('POSTED', 'INTERESTED', 'REQUEST_ACCEPTED',
                     'CONTACT_SHARED', 'SCHEDULED', 'COMPLETED',
                     'CANCELLED', 'DISPUTED', 'MODERATION_HOLD')),
  prev_state text
    check (prev_state is null or prev_state in
      ('POSTED', 'INTERESTED', 'REQUEST_ACCEPTED', 'CONTACT_SHARED',
       'SCHEDULED', 'COMPLETED', 'CANCELLED', 'DISPUTED')),
  state_version int not null default 1 check (state_version >= 1),
  schedule_at timestamptz,
  owner_completed_at timestamptz,
  requester_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> owner_id)
);

-- Satu request aktif per (post, requester); sesudah CANCELLED boleh
-- mengajukan lagi.
create unique index if not exists exchange_one_active_per_requester
  on public.exchange_requests (post_id, requester_id)
  where state <> 'CANCELLED';

-- Satu post hanya boleh diterima satu requester pada satu waktu
-- (mencegah double-accept balapan). Kalau kelak jumlah bisa dibagi
-- ke banyak penerima, index ini yang harus dilonggarkan secara sadar.
create unique index if not exists exchange_one_accepted_per_post
  on public.exchange_requests (post_id)
  where state in ('REQUEST_ACCEPTED', 'CONTACT_SHARED', 'SCHEDULED');

-- ---------------------------------------------------------------------
-- 6. notifications — hanya ditulis trigger/service-role. payload
--    TIDAK BOLEH berisi data privat (kontak/phone); trigger hanya
--    mengisi id + state.
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (char_length(type) between 1 and 60),
  payload jsonb not null default '{}'::jsonb
    check (pg_column_size(payload) <= 4096),
  read_at timestamptz,
  dedupe_key text not null unique
    check (char_length(dedupe_key) between 1 and 200),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7. user_reports, moderation_actions, legal_*, audit_log
-- ---------------------------------------------------------------------
create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null
    check (target_type in ('post', 'profile', 'exchange', 'upcycle')),
  target_id text not null check (char_length(target_id) between 1 and 200),
  reason text not null check (char_length(btrim(reason)) between 1 and 80),
  details text check (details is null or char_length(details) <= 2000),
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  target_type text not null
    check (target_type in ('post', 'profile', 'exchange', 'upcycle', 'report')),
  target_id text not null check (char_length(target_id) between 1 and 200),
  action text not null
    check (action in ('approve', 'reject', 'hide', 'unhide', 'hold',
                      'release', 'suspend_user', 'unsuspend_user',
                      'resolve_report', 'dismiss_report', 'note')),
  reason text check (reason is null or char_length(reason) <= 1000),
  created_at timestamptz not null default now()
);

-- Dokumen legal berversi. Versi draf yang dipakai auth.js
-- (LEGAL_VERSION v1.0-draf-2026-12-16, slug tos/privacy) ditanam di
-- bawah supaya FK legal_acceptances tidak gagal saat user pertama
-- menyimpan profil; effective_at sengaja null karena teksnya masih
-- DRAF menunggu tinjauan ahli hukum, bukan dokumen final berlaku.
create table if not exists public.legal_documents (
  slug text not null check (char_length(slug) between 1 and 60),
  version text not null check (char_length(version) between 1 and 40),
  effective_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (slug, version)
);

insert into public.legal_documents (slug, version, effective_at)
values ('tos', 'v1.0-draf-2026-12-16', null),
       ('privacy', 'v1.0-draf-2026-12-16', null)
on conflict (slug, version) do nothing;

create table if not exists public.legal_acceptances (
  user_id uuid not null references public.profiles (id) on delete cascade,
  document_slug text not null,
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, document_slug, version),
  foreign key (document_slug, version)
    references public.legal_documents (slug, version) on delete restrict
);

-- audit_log: hanya ditulis trigger SECURITY DEFINER / service-role.
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  entity text not null check (char_length(entity) between 1 and 60),
  entity_id text not null check (char_length(entity_id) between 1 and 200),
  action text not null check (char_length(action) between 1 and 80),
  metadata jsonb not null default '{}'::jsonb
    check (pg_column_size(metadata) <= 4096),
  created_at timestamptz not null default now()
);

-- Index pendukung query umum.
create index if not exists posts_owner_idx on public.posts (owner_id);
create index if not exists posts_public_idx
  on public.posts (moderation_status, is_simulation, created_at desc);
create index if not exists exchange_post_idx
  on public.exchange_requests (post_id);
create index if not exists exchange_requester_idx
  on public.exchange_requests (requester_id, state);
create index if not exists exchange_owner_idx
  on public.exchange_requests (owner_id, state);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, read_at, created_at desc);
create index if not exists reports_status_idx
  on public.user_reports (status, created_at desc);
create index if not exists audit_entity_idx
  on public.audit_log (entity, entity_id, created_at desc);

-- ---------------------------------------------------------------------
-- 8. Trigger umum: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_posts_updated on public.posts;
create trigger trg_posts_updated before update on public.posts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_upcycle_updated on public.upcycle;
create trigger trg_upcycle_updated before update on public.upcycle
  for each row execute function public.set_updated_at();

drop trigger if exists trg_post_contacts_updated on public.post_contacts;
create trigger trg_post_contacts_updated before update on public.post_contacts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_exchange_updated on public.exchange_requests;
create trigger trg_exchange_updated before update on public.exchange_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_reports_updated on public.user_reports;
create trigger trg_reports_updated before update on public.user_reports
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 9. Guard trigger: kolom yang tidak boleh dimanipulasi client.
--    Konvensi: auth.uid() null = service-role / SQL editor (anon tidak
--    bisa sampai sini untuk update karena policy USING menyaring
--    baris; untuk insert, nilai yang dipaksa ke null akan gagal di
--    policy WITH CHECK). Admin dikenali lewat is_admin().
-- ---------------------------------------------------------------------

-- profiles: user tidak bisa mengaktifkan diri dari suspended,
-- tidak bisa mengubah id/created_at, cap persetujuan sekali isi.
create or replace function public.guard_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      new.account_status := 'active';
    end if;
    return new;
  end if;
  -- UPDATE
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'profiles: id/created_at tidak bisa diubah';
  end if;
  if auth.uid() is not null and not public.is_admin() then
    -- Satu-satunya transisi status yang boleh dilakukan sendiri:
    -- active -> deleted (hapus akun sendiri). suspended hanya admin.
    if new.account_status <> old.account_status
       and not (old.account_status = 'active'
                and new.account_status = 'deleted') then
      raise exception 'profiles: account_status hanya bisa diubah admin';
    end if;
    if old.age_confirmed_at is not null
       and new.age_confirmed_at is distinct from old.age_confirmed_at then
      raise exception 'profiles: age_confirmed_at sudah tercatat';
    end if;
    if old.consent_at is not null
       and new.consent_at is distinct from old.consent_at then
      raise exception 'profiles: consent_at sudah tercatat';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile on public.profiles;
create trigger trg_guard_profile before insert or update on public.profiles
  for each row execute function public.guard_profile();

-- posts: owner dipaksa auth.uid(); user biasa selalu mulai 'pending'
-- dan tidak pernah bisa menandai postingannya sendiri sebagai
-- simulasi (atau sebaliknya menyamarkan simulasi jadi nyata).
-- Rate limit: maks 5 post nyata/jam/user.
create or replace function public.guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.owner_id := auth.uid();
      if not public.is_admin() then
        new.moderation_status := 'pending';
        new.is_simulation := false;
      end if;
    end if;
    if not new.is_simulation and new.owner_id is not null then
      select count(*) into v_count from public.posts
      where owner_id = new.owner_id
        and created_at > now() - interval '1 hour';
      if v_count >= 5 then
        raise exception 'rate limit: maks 5 post per jam';
      end if;
    end if;
    return new;
  end if;
  -- UPDATE
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'posts: id/created_at tidak bisa diubah';
  end if;
  if auth.uid() is not null and not public.is_admin() then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'posts: owner_id tidak bisa diubah';
    end if;
    if new.moderation_status <> old.moderation_status then
      raise exception 'posts: moderation_status hanya bisa diubah admin';
    end if;
    if new.is_simulation <> old.is_simulation then
      raise exception 'posts: is_simulation hanya bisa diubah admin';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_post on public.posts;
create trigger trg_guard_post before insert or update on public.posts
  for each row execute function public.guard_post();

-- upcycle: owner dipaksa auth.uid(), tidak bisa dialihkan.
create or replace function public.guard_upcycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.owner_id := auth.uid();
    end if;
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin()
     and new.owner_id is distinct from old.owner_id then
    raise exception 'upcycle: owner_id tidak bisa diubah';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_upcycle on public.upcycle;
create trigger trg_guard_upcycle before insert or update on public.upcycle
  for each row execute function public.guard_upcycle();

-- post_contacts: owner harus sama dengan owner post-nya.
create or replace function public.guard_post_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_owner uuid;
begin
  select owner_id into v_post_owner from public.posts where id = new.post_id;
  if not found then
    raise exception 'post_contacts: post tidak ditemukan';
  end if;
  if auth.uid() is not null and not public.is_admin() then
    if v_post_owner is distinct from auth.uid() then
      raise exception 'post_contacts: hanya owner post yang bisa mengisi kontak';
    end if;
    new.owner_id := auth.uid();
  else
    new.owner_id := coalesce(new.owner_id, v_post_owner);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_post_contact on public.post_contacts;
create trigger trg_guard_post_contact
  before insert or update on public.post_contacts
  for each row execute function public.guard_post_contact();

-- exchange_requests: cegah self-request, request ke post simulasi/
-- belum approved, paksa requester/owner dari data server, rate limit
-- 10 request/jam/requester, dan state machine + hak aktor.
--
-- Transisi sah (aktor):
--   INTERESTED       -> REQUEST_ACCEPTED (owner)
--   INTERESTED       -> CANCELLED        (owner/requester)
--   POSTED           -> INTERESTED       (requester; baris POSTED
--                                         hanya bisa dibuat admin/
--                                         service, request client
--                                         wajib mulai INTERESTED)
--   REQUEST_ACCEPTED -> CONTACT_SHARED   (owner/requester)
--   CONTACT_SHARED   -> SCHEDULED        (owner/requester,
--                                         schedule_at wajib & future)
--   SCHEDULED        -> COMPLETED        (otomatis saat kedua pihak
--                                         menandai selesai; update
--                                         langsung hanya jika kedua
--                                         cap selesai sudah ada)
--   REQUEST_ACCEPTED/CONTACT_SHARED/SCHEDULED -> CANCELLED (peserta)
--   REQUEST_ACCEPTED/CONTACT_SHARED/SCHEDULED/COMPLETED -> DISPUTED
--                                        (peserta)
--   * kecuali CANCELLED -> MODERATION_HOLD (admin)
--   MODERATION_HOLD  -> INTERESTED/REQUEST_ACCEPTED/CONTACT_SHARED/
--                       SCHEDULED/CANCELLED (admin saja)
--   DISPUTED         -> CANCELLED/COMPLETED (admin saja)
-- Update se-state yang diizinkan peserta: schedule_at (saat
-- CONTACT_SHARED/SCHEDULED) dan cap selesai miliknya sendiri
-- (saat SCHEDULED). CANCELLED terminal.
create or replace function public.guard_exchange()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_post record;
  v_count int;
  v_is_owner boolean;
  v_is_requester boolean;
  v_legal boolean;
begin
  if tg_op = 'INSERT' then
    select id, owner_id, is_simulation, moderation_status, status
      into v_post from public.posts where id = new.post_id;
    if not found then
      raise exception 'exchange: post tidak ditemukan';
    end if;
    if v_uid is not null then
      new.requester_id := v_uid;  -- jangan percaya client
    end if;
    new.owner_id := v_post.owner_id;  -- selalu dari post, bukan client
    if new.owner_id is null then
      raise exception 'exchange: post tanpa owner tidak bisa diminta';
    end if;
    if new.requester_id = new.owner_id then
      raise exception 'exchange: tidak bisa meminta post sendiri';
    end if;
    if v_post.is_simulation then
      raise exception 'exchange: post SIMULASI tidak bisa menerima request nyata';
    end if;
    if v_post.moderation_status <> 'approved' then
      raise exception 'exchange: post belum approved';
    end if;
    if v_uid is not null and not v_admin and new.state <> 'INTERESTED' then
      raise exception 'exchange: request baru wajib mulai dari INTERESTED';
    end if;
    new.prev_state := null;
    new.state_version := 1;
    new.owner_completed_at := null;
    new.requester_completed_at := null;
    select count(*) into v_count from public.exchange_requests
    where requester_id = new.requester_id
      and created_at > now() - interval '1 hour';
    if v_count >= 10 then
      raise exception 'rate limit: maks 10 exchange request per jam';
    end if;
    return new;
  end if;

  -- UPDATE: identitas tidak bisa diubah siapa pun lewat client.
  if new.id <> old.id or new.post_id <> old.post_id
     or new.requester_id <> old.requester_id
     or new.owner_id <> old.owner_id
     or new.created_at <> old.created_at then
    raise exception 'exchange: kolom identitas tidak bisa diubah';
  end if;
  new.state_version := old.state_version;
  new.prev_state := old.prev_state;

  v_is_owner := (v_uid = old.owner_id);
  v_is_requester := (v_uid = old.requester_id);

  -- Cap selesai: hanya pihak bersangkutan, hanya saat SCHEDULED,
  -- tidak bisa dihapus/diubah sesudah terisi, nilainya dipaksa now().
  if new.owner_completed_at is distinct from old.owner_completed_at then
    if old.owner_completed_at is not null then
      raise exception 'exchange: owner_completed_at sudah tercatat';
    end if;
    if v_uid is not null and not v_is_owner then
      raise exception 'exchange: hanya owner yang bisa menandai selesai (owner)';
    end if;
    if old.state <> 'SCHEDULED' then
      raise exception 'exchange: selesai hanya bisa ditandai saat SCHEDULED';
    end if;
    new.owner_completed_at := now();
  end if;
  if new.requester_completed_at is distinct from old.requester_completed_at then
    if old.requester_completed_at is not null then
      raise exception 'exchange: requester_completed_at sudah tercatat';
    end if;
    if v_uid is not null and not v_is_requester then
      raise exception 'exchange: hanya requester yang bisa menandai selesai (requester)';
    end if;
    if old.state <> 'SCHEDULED' then
      raise exception 'exchange: selesai hanya bisa ditandai saat SCHEDULED';
    end if;
    new.requester_completed_at := now();
  end if;

  -- Kedua pihak selesai -> otomatis COMPLETED.
  if old.state = 'SCHEDULED' and new.state = 'SCHEDULED'
     and new.owner_completed_at is not null
     and new.requester_completed_at is not null then
    new.state := 'COMPLETED';
  end if;

  -- Perubahan schedule_at oleh peserta hanya saat CONTACT_SHARED/
  -- SCHEDULED (admin/service bebas).
  if new.schedule_at is distinct from old.schedule_at
     and v_uid is not null and not v_admin
     and old.state not in ('CONTACT_SHARED', 'SCHEDULED') then
    raise exception 'exchange: schedule_at hanya bisa diubah saat CONTACT_SHARED/SCHEDULED';
  end if;

  if new.state = old.state then
    -- Update se-state (jadwal/cap selesai) sudah divalidasi di atas.
    -- State terminal tidak boleh diubah isinya oleh peserta.
    if old.state in ('COMPLETED', 'CANCELLED')
       and v_uid is not null and not v_admin
       and (new.schedule_at is distinct from old.schedule_at) then
      raise exception 'exchange: state terminal tidak bisa diubah';
    end if;
    return new;
  end if;

  -- Transisi state: cek legalitas pasangan state.
  v_legal := case
    when old.state = 'POSTED' and new.state = 'INTERESTED' then true
    when old.state = 'INTERESTED'
         and new.state in ('REQUEST_ACCEPTED', 'CANCELLED') then true
    when old.state = 'REQUEST_ACCEPTED'
         and new.state in ('CONTACT_SHARED', 'CANCELLED', 'DISPUTED') then true
    when old.state = 'CONTACT_SHARED'
         and new.state in ('SCHEDULED', 'CANCELLED', 'DISPUTED') then true
    when old.state = 'SCHEDULED'
         and new.state in ('COMPLETED', 'CANCELLED', 'DISPUTED') then true
    when old.state = 'COMPLETED' and new.state = 'DISPUTED' then true
    when old.state = 'DISPUTED'
         and new.state in ('CANCELLED', 'COMPLETED') then true
    when old.state = 'MODERATION_HOLD'
         and new.state in ('INTERESTED', 'REQUEST_ACCEPTED',
                           'CONTACT_SHARED', 'SCHEDULED', 'CANCELLED') then true
    when new.state = 'MODERATION_HOLD' and old.state <> 'CANCELLED' then true
    else false
  end;
  if not v_legal then
    raise exception 'exchange: transisi tidak sah % -> %', old.state, new.state;
  end if;

  -- Cek hak aktor (service-role/SQL editor: v_uid null, dilewati —
  -- legalitas transisi di atas tetap berlaku untuk mereka).
  if v_uid is not null and not v_admin then
    if not (v_is_owner or v_is_requester) then
      raise exception 'exchange: bukan peserta';
    end if;
    if new.state = 'MODERATION_HOLD' or old.state = 'MODERATION_HOLD'
       or old.state = 'DISPUTED' then
      raise exception 'exchange: transisi ini hanya untuk admin';
    end if;
    if old.state = 'INTERESTED' and new.state = 'REQUEST_ACCEPTED'
       and not v_is_owner then
      raise exception 'exchange: hanya owner yang bisa menerima request';
    end if;
    if old.state = 'POSTED' and new.state = 'INTERESTED'
       and not v_is_requester then
      raise exception 'exchange: hanya requester yang bisa menyatakan minat';
    end if;
    if new.state = 'COMPLETED'
       and (new.owner_completed_at is null
            or new.requester_completed_at is null) then
      raise exception 'exchange: COMPLETED butuh tanda selesai kedua pihak';
    end if;
  end if;

  if new.state = 'SCHEDULED'
     and (new.schedule_at is null or new.schedule_at <= now()) then
    raise exception 'exchange: SCHEDULED butuh schedule_at di masa depan';
  end if;

  if new.state = 'MODERATION_HOLD' then
    new.prev_state := old.state;
  elsif old.state = 'MODERATION_HOLD' then
    new.prev_state := null;
  end if;
  new.state_version := old.state_version + 1;
  return new;
end;
$$;

drop trigger if exists trg_guard_exchange on public.exchange_requests;
create trigger trg_guard_exchange
  before insert or update on public.exchange_requests
  for each row execute function public.guard_exchange();

-- user_reports: reporter dipaksa auth.uid(), status awal open,
-- rate limit 5 laporan/jam/reporter. Status hanya diubah admin
-- (policy update admin saja; trigger ini lapis kedua).
create or replace function public.guard_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.reporter_id := auth.uid();
      if not public.is_admin() then
        new.status := 'open';
      end if;
    end if;
    if new.reporter_id is not null then
      select count(*) into v_count from public.user_reports
      where reporter_id = new.reporter_id
        and created_at > now() - interval '1 hour';
      if v_count >= 5 then
        raise exception 'rate limit: maks 5 laporan per jam';
      end if;
    end if;
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'reports: hanya admin yang bisa mengubah laporan';
  end if;
  if new.reporter_id is distinct from old.reporter_id
     or new.target_type <> old.target_type
     or new.target_id <> old.target_id then
    raise exception 'reports: kolom identitas tidak bisa diubah';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_report on public.user_reports;
create trigger trg_guard_report before insert or update on public.user_reports
  for each row execute function public.guard_report();

-- moderation_actions: actor dipaksa auth.uid() untuk client.
create or replace function public.guard_moderation_action()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.actor_id := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_moderation_action
  on public.moderation_actions;
create trigger trg_guard_moderation_action
  before insert on public.moderation_actions
  for each row execute function public.guard_moderation_action();

-- ---------------------------------------------------------------------
-- 10. Audit + notifikasi (AFTER trigger, SECURITY DEFINER supaya bisa
--     menulis ke tabel yang tidak punya policy insert untuk client).
--     Payload/metadata tidak berisi kontak/phone.
-- ---------------------------------------------------------------------
create or replace function public.audit_exchange()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipients uuid[];
  v_recipient uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (actor_id, entity, entity_id, action, metadata)
    values (auth.uid(), 'exchange', new.id::text, 'created',
            jsonb_build_object('post_id', new.post_id, 'state', new.state));
    insert into public.notifications (user_id, type, payload, dedupe_key)
    values (new.owner_id, 'exchange_requested',
            jsonb_build_object('exchange_id', new.id, 'post_id', new.post_id,
                               'state', new.state),
            'exchange:' || new.id || ':v' || new.state_version
              || ':' || new.owner_id)
    on conflict (dedupe_key) do nothing;
    return new;
  end if;

  if new.state <> old.state then
    insert into public.audit_log (actor_id, entity, entity_id, action, metadata)
    values (auth.uid(), 'exchange', new.id::text, 'state_change',
            jsonb_build_object('from', old.state, 'to', new.state,
                               'post_id', new.post_id));
    -- Penerima: pihak lawan dari aktor; admin/service -> kedua pihak.
    if auth.uid() = new.owner_id then
      v_recipients := array[new.requester_id];
    elsif auth.uid() = new.requester_id then
      v_recipients := array[new.owner_id];
    else
      v_recipients := array[new.owner_id, new.requester_id];
    end if;
    foreach v_recipient in array v_recipients loop
      insert into public.notifications (user_id, type, payload, dedupe_key)
      values (v_recipient, 'exchange_state',
              jsonb_build_object('exchange_id', new.id,
                                 'post_id', new.post_id,
                                 'state', new.state),
              'exchange:' || new.id || ':v' || new.state_version
                || ':' || v_recipient)
      on conflict (dedupe_key) do nothing;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_exchange on public.exchange_requests;
create trigger trg_audit_exchange
  after insert or update on public.exchange_requests
  for each row execute function public.audit_exchange();

-- Audit perubahan moderation_status post.
create or replace function public.audit_post_moderation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.moderation_status <> old.moderation_status then
    insert into public.audit_log (actor_id, entity, entity_id, action, metadata)
    values (auth.uid(), 'post', new.id, 'moderation_status_change',
            jsonb_build_object('from', old.moderation_status,
                               'to', new.moderation_status));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_post_moderation on public.posts;
create trigger trg_audit_post_moderation after update on public.posts
  for each row execute function public.audit_post_moderation();

-- ---------------------------------------------------------------------
-- 11. RLS. Policy lama anon INSERT ("tulis publik") DIHAPUS.
--     Anon hanya SELECT listing publik (tanpa kontak — kolomnya sudah
--     tidak ada) + upcycle + dokumen legal + public_profiles.
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.posts enable row level security;
alter table public.upcycle enable row level security;
alter table public.post_contacts enable row level security;
alter table public.exchange_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.user_reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.legal_documents enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.audit_log enable row level security;

-- Hapus policy lama skema demo.
drop policy if exists "baca publik" on public.posts;
drop policy if exists "tulis publik" on public.posts;
drop policy if exists "baca publik" on public.upcycle;
drop policy if exists "tulis publik" on public.upcycle;

-- profiles: sendiri atau admin. Tidak ada policy delete (soft-delete
-- lewat account_status; hapus auth user meng-cascade profil).
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- user_roles: client hanya bisa membaca role-nya sendiri (admin bisa
-- membaca semua). TIDAK ADA policy insert/update/delete: perubahan
-- role hanya lewat service-role/SQL editor.
drop policy if exists user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- posts: publik hanya simulasi (berlabel SIMULASI di UI) atau yang
-- approved dan tidak disembunyikan. Owner melihat semua miliknya,
-- admin melihat semua. Insert wajib login + profil aktif + sudah
-- konfirmasi umur & consent. owner_id dicek = auth.uid().
drop policy if exists posts_select_public on public.posts;
create policy posts_select_public on public.posts for select
  to anon, authenticated
  using (
    (is_simulation or moderation_status = 'approved')
    and status <> 'disembunyikan'
    or owner_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.account_status = 'active'
        and p.age_confirmed_at is not null
        and p.consent_at is not null
    )
  );

drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update
  to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- upcycle: baca publik (global), tulis wajib login sebagai diri
-- sendiri, ubah/hapus hanya owner/admin.
drop policy if exists upcycle_select_public on public.upcycle;
create policy upcycle_select_public on public.upcycle for select
  to anon, authenticated
  using (true);

drop policy if exists upcycle_insert on public.upcycle;
create policy upcycle_insert on public.upcycle for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists upcycle_update on public.upcycle;
create policy upcycle_update on public.upcycle for update
  to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists upcycle_delete on public.upcycle;
create policy upcycle_delete on public.upcycle for delete
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- post_contacts: HANYA owner, admin, atau requester yang request-nya
-- sudah diterima (REQUEST_ACCEPTED/CONTACT_SHARED/SCHEDULED/
-- COMPLETED/DISPUTED — kontak sudah terlanjur dibagikan pada state
-- itu; CANCELLED dan INTERESTED tidak memberi akses).
drop policy if exists post_contacts_select on public.post_contacts;
create policy post_contacts_select on public.post_contacts for select
  to authenticated
  using (
    owner_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.exchange_requests e
      where e.post_id = post_contacts.post_id
        and e.requester_id = auth.uid()
        and e.state in ('REQUEST_ACCEPTED', 'CONTACT_SHARED',
                        'SCHEDULED', 'COMPLETED', 'DISPUTED')
    )
  );

drop policy if exists post_contacts_insert on public.post_contacts;
create policy post_contacts_insert on public.post_contacts for insert
  to authenticated
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists post_contacts_update on public.post_contacts;
create policy post_contacts_update on public.post_contacts for update
  to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists post_contacts_delete on public.post_contacts;
create policy post_contacts_delete on public.post_contacts for delete
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- exchange_requests: hanya peserta (+admin) yang bisa melihat.
-- Insert: requester = diri sendiri, post approved non-simulasi,
-- owner cocok dengan owner post. Update hanya peserta/admin —
-- legalitas transisi + hak aktor ditegakkan trigger guard_exchange.
-- Tidak ada policy delete (jejak exchange tidak boleh dihapus client).
drop policy if exists exchange_select on public.exchange_requests;
create policy exchange_select on public.exchange_requests for select
  to authenticated
  using (
    requester_id = auth.uid()
    or owner_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists exchange_insert on public.exchange_requests;
create policy exchange_insert on public.exchange_requests for insert
  to authenticated
  with check (
    requester_id = auth.uid()
    and exists (
      select 1 from public.posts p
      where p.id = exchange_requests.post_id
        and p.owner_id = exchange_requests.owner_id
        and p.moderation_status = 'approved'
        and not p.is_simulation
        and p.owner_id <> auth.uid()
    )
    and exists (
      select 1 from public.profiles pr
      where pr.id = auth.uid()
        and pr.account_status = 'active'
        and pr.age_confirmed_at is not null
        and pr.consent_at is not null
    )
  );

drop policy if exists exchange_update on public.exchange_requests;
create policy exchange_update on public.exchange_requests for update
  to authenticated
  using (
    requester_id = auth.uid()
    or owner_id = auth.uid()
    or public.is_admin()
  )
  with check (
    requester_id = auth.uid()
    or owner_id = auth.uid()
    or public.is_admin()
  );

-- notifications: baca + tandai dibaca milik sendiri. Insert hanya
-- trigger/service-role (tidak ada policy insert). Grant update
-- dibatasi kolom read_at di bagian grants.
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- user_reports: insert + baca laporan sendiri; admin baca/ubah semua.
drop policy if exists reports_select on public.user_reports;
create policy reports_select on public.user_reports for select
  to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists reports_insert on public.user_reports;
create policy reports_insert on public.user_reports for insert
  to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists reports_update on public.user_reports;
create policy reports_update on public.user_reports for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- moderation_actions + audit_log: hanya admin (audit tidak bisa
-- ditulis client sama sekali).
drop policy if exists moderation_select on public.moderation_actions;
create policy moderation_select on public.moderation_actions for select
  to authenticated
  using (public.is_admin());

drop policy if exists moderation_insert on public.moderation_actions;
create policy moderation_insert on public.moderation_actions for insert
  to authenticated
  with check (public.is_admin() and actor_id = auth.uid());

drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select
  to authenticated
  using (public.is_admin());

-- legal_documents: baca publik (transparansi versi), tulis admin.
drop policy if exists legal_docs_select on public.legal_documents;
create policy legal_docs_select on public.legal_documents for select
  to anon, authenticated
  using (true);

drop policy if exists legal_docs_insert on public.legal_documents;
create policy legal_docs_insert on public.legal_documents for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists legal_docs_update on public.legal_documents;
create policy legal_docs_update on public.legal_documents for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists legal_docs_delete on public.legal_documents;
create policy legal_docs_delete on public.legal_documents for delete
  to authenticated
  using (public.is_admin());

-- legal_acceptances: insert + baca milik sendiri, tidak bisa diubah/
-- dihapus client (bukti persetujuan).
drop policy if exists legal_accept_select on public.legal_acceptances;
create policy legal_accept_select on public.legal_acceptances for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists legal_accept_insert on public.legal_acceptances;
create policy legal_accept_insert on public.legal_acceptances for insert
  to authenticated
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 12. View profil publik: hanya kolom aman, hanya akun aktif.
--     View berjalan sebagai pemilik (postgres) sehingga bypass RLS
--     profiles — itu disengaja dan aman HANYA karena kolomnya
--     dibatasi di sini. JANGAN tambah phone/email ke view ini.
-- ---------------------------------------------------------------------
create or replace view public.public_profiles as
select id, display_name, country_code, city
from public.profiles
where account_status = 'active';

-- ---------------------------------------------------------------------
-- 13. Grants (lapis di bawah RLS). Supabase memberi grant longgar ke
--     anon/authenticated secara default; di sini dipersempit eksplisit.
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.user_roles, public.post_contacts,
  public.exchange_requests, public.notifications, public.user_reports,
  public.moderation_actions, public.legal_acceptances, public.audit_log
  from anon;
revoke insert, update, delete on public.posts, public.upcycle,
  public.legal_documents from anon;

grant select on public.posts, public.upcycle, public.legal_documents,
  public.public_profiles to anon;

grant select, insert, update on public.profiles, public.user_reports
  to authenticated;
grant select, insert, update, delete on public.posts, public.upcycle,
  public.post_contacts to authenticated;
grant select, insert, update on public.exchange_requests to authenticated;
grant select, insert on public.legal_acceptances to authenticated;
grant select, insert, update, delete on public.legal_documents
  to authenticated;
grant select, insert on public.moderation_actions to authenticated;
grant select on public.audit_log, public.user_roles,
  public.public_profiles to authenticated;

-- notifications: client hanya boleh mengubah read_at.
revoke insert, update, delete on public.notifications from authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- user_roles + audit_log: client tidak bisa menulis sama sekali.
revoke insert, update, delete on public.user_roles, public.audit_log
  from authenticated;

grant execute on function public.is_admin() to anon, authenticated;

commit;

-- =====================================================================
-- SESUDAH MIGRASI (manual, bukan bagian transaksi di atas):
-- 1. Buat user admin lewat Auth (Google OAuth), lalu jadikan admin
--    HANYA lewat SQL editor / service-role, contoh:
--      insert into public.user_roles (user_id, role)
--      values ('<uuid-user-admin>', 'admin')
--      on conflict do nothing;
--    (profil user tsb harus sudah ada — FK ke profiles.)
-- 2. Versi draf tos/privacy v1.0-draf-2026-12-16 sudah ditanam migrasi
--    (effective_at null). Setelah teks final ditinjau ahli hukum, tanam
--    versi baru dan naikkan LEGAL_VERSION di auth.js bersamaan.
-- 3. Data simulasi (kalau dipakai) ditanam admin/service-role dengan
--    is_simulation = true; UI wajib melabeli "SIMULASI".
-- =====================================================================
