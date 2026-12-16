-- =====================================================================
-- Ijol — Tes manual RLS/state machine untuk Supabase SQL Editor.
-- Jalankan SETELAH migration-20261216-trust.sql, idealnya di project
-- staging/branch, BUKAN langsung di produksi (tes membuat data).
--
-- PERSIAPAN (sekali):
-- 1. Buat 4 user lewat Authentication (email/Google): A (owner),
--    B (requester), C (pihak ketiga), ADMIN.
-- 2. Ganti semua placeholder di bawah dengan UUID mereka:
--      USER_A_UUID, USER_B_UUID, USER_C_UUID, USER_ADMIN_UUID
-- 3. Jalankan blok SETUP (sebagai postgres, role default SQL editor).
-- 4. Jalankan blok tes SATU PER SATU, urut nomor. Blok yang
--    diharapkan ERROR akan membatalkan transaksinya sendiri; itu
--    memang hasil yang dicari, lanjut ke blok berikut.
-- 5. Terakhir jalankan blok CLEANUP untuk menghapus data tes.
--
-- Cara impersonasi: set_config request.jwt.claims + SET LOCAL ROLE
-- meniru persis yang dilakukan PostgREST untuk anon/authenticated,
-- jadi auth.uid() dan RLS berperilaku seperti dari aplikasi.
-- =====================================================================

-- ---------------------------------------------------------------------
-- SETUP (postgres / SQL editor, tanpa impersonasi)
-- ---------------------------------------------------------------------
insert into public.profiles
  (id, display_name, country_code, city, phone,
   age_confirmed_at, tos_version, privacy_version, consent_at)
values
  ('USER_A_UUID',     'Tes A',     'ID', 'Surabaya', '080000000001',
   now(), 'test-2026-12-16', 'test-2026-12-16', now()),
  ('USER_B_UUID',     'Tes B',     'ID', 'Surabaya', '080000000002',
   now(), 'test-2026-12-16', 'test-2026-12-16', now()),
  ('USER_C_UUID',     'Tes C',     'ID', 'Jakarta',  '080000000003',
   now(), 'test-2026-12-16', 'test-2026-12-16', now()),
  ('USER_ADMIN_UUID', 'Tes Admin', 'ID', 'Surabaya', null,
   now(), 'test-2026-12-16', 'test-2026-12-16', now())
on conflict (id) do update
  set account_status = 'active',
      age_confirmed_at = excluded.age_confirmed_at,
      consent_at = excluded.consent_at;

insert into public.user_roles (user_id, role)
values ('USER_ADMIN_UUID', 'admin')
on conflict do nothing;

insert into public.legal_documents (slug, version, effective_at)
values ('tos', 'test-2026-12-16', now()),
       ('privacy', 'test-2026-12-16', now())
on conflict do nothing;

-- Post approved milik A + kontak rahasia, post pending milik A,
-- dan post simulasi tanpa owner.
insert into public.posts
  (id, kind, jenis, jumlah, satuan, negara, kota, catatan,
   owner_id, is_simulation, moderation_status, status)
values
  ('test-post-approved', 'offer', 'sisa sayur tes', 5, 'kg',
   'Indonesia', 'Surabaya', 'post tes approved',
   'USER_A_UUID', false, 'approved', 'ditawarkan'),
  ('test-post-pending', 'offer', 'sisa buah tes', 3, 'kg',
   'Indonesia', 'Surabaya', 'post tes pending',
   'USER_A_UUID', false, 'pending', 'ditawarkan'),
  ('test-post-simulasi', 'offer', 'contoh simulasi', 10, 'kg',
   'Indonesia', 'Surabaya', 'SIMULASI',
   null, true, 'pending', 'ditawarkan')
on conflict (id) do nothing;

insert into public.post_contacts (post_id, owner_id, contact_type, contact_text)
values ('test-post-approved', 'USER_A_UUID', 'whatsapp', 'WA-RAHASIA-TEST')
on conflict (post_id) do nothing;

-- Hasil diharapkan SETUP: semua insert sukses tanpa error.

-- ---------------------------------------------------------------------
-- TES 1 — Anon hanya melihat listing publik, tanpa kontak.
-- Diharapkan: test-post-approved + test-post-simulasi terlihat,
-- test-post-pending TIDAK terlihat.
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select id, is_simulation, moderation_status from public.posts
where id like 'test-post-%' order by id;
rollback;

-- TES 1b — Kolom kontak sudah tidak ada di posts.
-- Diharapkan: ERROR column "kontak" does not exist.
select kontak from public.posts limit 1;

-- ---------------------------------------------------------------------
-- TES 2 — Anon tidak bisa insert post / membaca kontak / profil.
-- Diharapkan: ketiganya ERROR permission denied (jalankan terpisah).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam anon', 1, 'Indonesia', 'Surabaya');
rollback;

begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select * from public.post_contacts;
rollback;

begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select * from public.profiles;
rollback;

-- ---------------------------------------------------------------------
-- TES 3 — Spoofing owner/moderasi/simulasi oleh client dinetralkan.
-- A insert sambil mengaku owner=B, approved, simulasi.
-- Diharapkan: baris kembali dengan owner_id=A,
-- moderation_status='pending', is_simulation=false.
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.posts
  (kind, jenis, jumlah, negara, kota, owner_id, is_simulation,
   moderation_status)
values ('offer', 'tes spoof', 1, 'Indonesia', 'Surabaya',
        'USER_B_UUID', true, 'approved')
returning id, owner_id, is_simulation, moderation_status;
rollback;

-- ---------------------------------------------------------------------
-- TES 4 — B tidak bisa mengubah/menghapus post A.
-- Diharapkan: UPDATE 0, DELETE 0 (bukan error, baris tidak terlihat
-- untuk ditulis).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.posts set jenis = 'diubah B' where id = 'test-post-approved';
delete from public.posts where id = 'test-post-approved';
rollback;

-- ---------------------------------------------------------------------
-- TES 5 — Kontak sebelum request diterima: hanya owner.
-- Diharapkan: sebagai B = 0 baris, sebagai C = 0 baris,
-- sebagai A = 1 baris berisi WA-RAHASIA-TEST.
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.post_contacts where post_id = 'test-post-approved';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_C_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.post_contacts where post_id = 'test-post-approved';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.post_contacts where post_id = 'test-post-approved';
rollback;

-- ---------------------------------------------------------------------
-- TES 6 — Self-request ditolak.
-- Diharapkan: ERROR 'tidak bisa meminta post sendiri'
-- (atau pelanggaran RLS, keduanya penolakan yang benar).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.exchange_requests (post_id, requester_id, owner_id)
values ('test-post-approved', 'USER_A_UUID', 'USER_A_UUID');
rollback;

-- ---------------------------------------------------------------------
-- TES 7 — Post SIMULASI tidak menerima request nyata.
-- Diharapkan: ERROR 'post SIMULASI tidak bisa menerima request nyata'
-- atau pelanggaran RLS.
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.exchange_requests (post_id, requester_id, owner_id)
values ('test-post-simulasi', 'USER_B_UUID', 'USER_A_UUID');
rollback;

-- ---------------------------------------------------------------------
-- ALUR EXCHANGE (tes 8-13) — blok ini COMMIT (tanpa rollback) karena
-- state-nya berlanjut antar tes. Data dibersihkan di CLEANUP.
-- ---------------------------------------------------------------------

-- TES 8 — B mengajukan request, sambil spoof owner_id=C.
-- Diharapkan: sukses, state='INTERESTED', requester=B, owner=A
-- (spoof dinetralkan server). Catat id exchange dari RETURNING
-- untuk tes berikutnya: ganti EXCHANGE_ID di bawah.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.exchange_requests (post_id, requester_id, owner_id)
values ('test-post-approved', 'USER_B_UUID', 'USER_C_UUID')
returning id, post_id, requester_id, owner_id, state;
commit;

-- TES 9 — Requester tidak bisa menerima request-nya sendiri.
-- Diharapkan: ERROR 'hanya owner yang bisa menerima request'.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set state = 'REQUEST_ACCEPTED'
where id = 'EXCHANGE_ID';
rollback;

-- TES 10 — Owner menerima; kontak kini terbaca B, tetap tidak untuk C.
-- Diharapkan: UPDATE 1; query kontak B = 1 baris; query kontak C = 0.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set state = 'REQUEST_ACCEPTED'
where id = 'EXCHANGE_ID'
returning id, state, state_version;
commit;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
select contact_text from public.post_contacts
where post_id = 'test-post-approved';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_C_UUID","role":"authenticated"}', true);
set local role authenticated;
select contact_text from public.post_contacts
where post_id = 'test-post-approved';
rollback;

-- TES 11 — Transisi ilegal melompat ke COMPLETED ditolak.
-- Diharapkan: ERROR 'transisi tidak sah REQUEST_ACCEPTED -> COMPLETED'.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set state = 'COMPLETED'
where id = 'EXCHANGE_ID';
rollback;

-- TES 11b — Pihak ketiga tidak melihat exchange sama sekali.
-- Diharapkan: 0 baris.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_C_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.exchange_requests where id = 'EXCHANGE_ID';
rollback;

-- TES 12 — CONTACT_SHARED lalu SCHEDULED butuh jadwal masa depan.
-- 12a diharapkan sukses; 12b ERROR 'SCHEDULED butuh schedule_at...';
-- 12c sukses.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set state = 'CONTACT_SHARED'
where id = 'EXCHANGE_ID';
commit;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set state = 'SCHEDULED'
where id = 'EXCHANGE_ID';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests
set state = 'SCHEDULED', schedule_at = now() + interval '1 day'
where id = 'EXCHANGE_ID'
returning id, state, schedule_at;
commit;

-- TES 13 — Selesai butuh dua pihak; otomatis COMPLETED.
-- 13a: A menandai selesai -> state tetap SCHEDULED.
-- 13b: B mencoba menandai cap owner -> ERROR.
-- 13c: B menandai cap sendiri -> state COMPLETED.
-- 13d (postgres): notifikasi ada untuk A dan B, payload TIDAK
--      mengandung WA-RAHASIA-TEST; audit_log mencatat state_change.
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set owner_completed_at = now()
where id = 'EXCHANGE_ID'
returning state, owner_completed_at, requester_completed_at;
commit;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests
set owner_completed_at = now() + interval '1 hour'
where id = 'EXCHANGE_ID';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.exchange_requests set requester_completed_at = now()
where id = 'EXCHANGE_ID'
returning state, owner_completed_at, requester_completed_at;
commit;

select user_id, type, payload from public.notifications
where payload ->> 'exchange_id' = 'EXCHANGE_ID'
order by created_at;
-- Diharapkan: beberapa baris untuk A dan B; tidak ada payload yang
-- mengandung kontak. Cek eksplisit (diharapkan 0):
select count(*) as bocor_kontak from public.notifications
where payload::text like '%WA-RAHASIA-TEST%';

select actor_id, action, metadata from public.audit_log
where entity = 'exchange' and entity_id = 'EXCHANGE_ID'
order by created_at;

-- ---------------------------------------------------------------------
-- TES 14 — Eskalasi role & status akun ditolak; profil orang lain
-- tidak terbaca, tapi public_profiles terbaca tanpa phone.
-- 14a diharapkan ERROR permission denied.
-- 14b diharapkan ERROR 'account_status hanya bisa diubah admin'.
-- 14c diharapkan 0 baris; 14d 1 baris (id, display_name,
--     country_code, city — tanpa kolom phone).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.user_roles (user_id, role)
values ('USER_B_UUID', 'admin');
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_A_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.profiles set account_status = 'suspended'
where id = 'USER_A_UUID';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.profiles where id = 'USER_A_UUID';
rollback;

begin;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select * from public.public_profiles where id = 'USER_A_UUID';
rollback;

-- ---------------------------------------------------------------------
-- TES 15 — Rate limit post: insert ke-6 dalam sejam ditolak.
-- Diharapkan: 5 insert pertama sukses, ke-6 ERROR
-- 'rate limit: maks 5 post per jam'. (Kalau C sudah membuat post
-- dalam sejam terakhir, penolakan datang lebih awal — itu juga benar.)
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_C_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 1', 1, 'Indonesia', 'Jakarta');
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 2', 1, 'Indonesia', 'Jakarta');
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 3', 1, 'Indonesia', 'Jakarta');
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 4', 1, 'Indonesia', 'Jakarta');
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 5', 1, 'Indonesia', 'Jakarta');
insert into public.posts (kind, jenis, jumlah, negara, kota)
values ('offer', 'spam tes 6', 1, 'Indonesia', 'Jakarta');
rollback;

-- ---------------------------------------------------------------------
-- TES 16 — Laporan: reporter dipaksa diri sendiri, orang lain tidak
-- bisa membaca/mengubah statusnya.
-- Diharapkan: RETURNING reporter_id=B (bukan A yang di-spoof);
-- query C = 0 baris; update status oleh B = UPDATE 0.
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.user_reports
  (reporter_id, target_type, target_id, reason, status)
values ('USER_A_UUID', 'post', 'test-post-approved', 'tes laporan',
        'resolved')
returning id, reporter_id, status;
commit;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_C_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.user_reports where target_id = 'test-post-approved';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.user_reports set status = 'resolved'
where target_id = 'test-post-approved';
rollback;

-- ---------------------------------------------------------------------
-- TES 17 — Persetujuan legal hanya untuk diri sendiri.
-- 17a diharapkan ERROR pelanggaran RLS; 17b sukses (rollback).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.legal_acceptances (user_id, document_slug, version)
values ('USER_A_UUID', 'tos', 'test-2026-12-16');
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.legal_acceptances (user_id, document_slug, version)
values ('USER_B_UUID', 'tos', 'test-2026-12-16')
returning *;
rollback;

-- ---------------------------------------------------------------------
-- TES 18 — Moderasi/audit hanya admin.
-- 18a: B insert moderation_actions -> ERROR pelanggaran RLS.
-- 18b: B select audit_log -> 0 baris.
-- 18c: ADMIN menyembunyikan post -> sukses; anon sesudahnya tidak
--      melihatnya (cek dalam transaksi yang sama tidak bisa ganti
--      role dua kali dengan bersih, jadi cukup RETURNING).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
insert into public.moderation_actions (target_type, target_id, action)
values ('post', 'test-post-approved', 'hide');
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
select * from public.audit_log limit 5;
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_ADMIN_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.posts set moderation_status = 'hidden'
where id = 'test-post-approved'
returning id, moderation_status;
insert into public.moderation_actions
  (actor_id, target_type, target_id, action, reason)
values ('USER_ADMIN_UUID', 'post', 'test-post-approved', 'hide',
        'tes moderasi')
returning id, actor_id, action;
rollback;

-- ---------------------------------------------------------------------
-- TES 19 — Notifikasi: hanya milik sendiri, hanya read_at yang
-- bisa diubah client.
-- 19a: B membaca notifikasinya -> >=1 baris (dari alur tes 8-13).
-- 19b: B mengubah payload -> ERROR permission denied.
-- 19c: B menandai dibaca -> sukses (rollback).
-- ---------------------------------------------------------------------
begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
select id, type, payload, read_at from public.notifications
order by created_at;
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.notifications set payload = '{"x":1}'::jsonb
where user_id = 'USER_B_UUID';
rollback;

begin;
select set_config('request.jwt.claims',
  '{"sub":"USER_B_UUID","role":"authenticated"}', true);
set local role authenticated;
update public.notifications set read_at = now()
where user_id = 'USER_B_UUID' and read_at is null;
rollback;

-- ---------------------------------------------------------------------
-- CLEANUP (postgres) — hapus semua data tes. Urutan penting karena
-- FK restrict pada exchange_requests.
-- ---------------------------------------------------------------------
-- delete from public.exchange_requests where post_id like 'test-post-%';
-- delete from public.notifications
--   where user_id in ('USER_A_UUID','USER_B_UUID','USER_C_UUID',
--                     'USER_ADMIN_UUID');
-- delete from public.audit_log
--   where entity_id like 'test-post-%'
--      or metadata ->> 'post_id' like 'test-post-%';
-- delete from public.moderation_actions where target_id like 'test-post-%';
-- delete from public.user_reports where target_id like 'test-post-%';
-- delete from public.posts where id like 'test-post-%';
-- delete from public.legal_acceptances where version = 'test-2026-12-16';
-- delete from public.legal_documents where version = 'test-2026-12-16';
-- delete from public.user_roles where user_id = 'USER_ADMIN_UUID';
-- delete from public.profiles
--   where id in ('USER_A_UUID','USER_B_UUID','USER_C_UUID',
--                'USER_ADMIN_UUID');
-- (User Auth-nya sendiri hapus lewat dashboard Authentication.)
