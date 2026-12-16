-- Ijol Final Optimization 17 Des 2026 — non-destruktif, idempoten.
-- Jalankan di Supabase SQL Editor SEBELUM/SESUDAH client v6 (client
-- punya fallback bila kolom kelurahan belum ada).
begin;

-- BUG 05: kelurahan wajib di form tapi tidak pernah tersimpan.
alter table public.posts
  add column if not exists kelurahan text
  check (kelurahan is null or char_length(btrim(kelurahan)) between 1 and 80);

-- BUG 09: listing selesai tidak ditawarkan lagi. Saat exchange
-- COMPLETED (kedua cap terisi), post asal -> status 'selesai'.
create or replace function public.ijol_post_selesai()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.state = 'COMPLETED'
     and new.owner_completed_at is not null
     and new.requester_completed_at is not null then
    update public.posts set status = 'selesai' where id = new.post_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_ijol_post_selesai on public.exchange_requests;
create trigger trg_ijol_post_selesai
  after update of state on public.exchange_requests
  for each row execute function public.ijol_post_selesai();

-- Phase 3: agregat dampak nyata publik. Hanya exchange COMPLETED
-- dengan kedua cap; jumlah dari listing asal (satuan kg). Tanpa data
-- pribadi. security_invoker=false agar anon bisa membaca agregat saja.
create or replace view public.impact_agregat as
select
  coalesce(sum(p.jumlah), 0)::numeric as total_kg,
  count(*)::int as total_pertukaran
from public.exchange_requests e
join public.posts p on p.id = e.post_id
where e.state = 'COMPLETED'
  and e.owner_completed_at is not null
  and e.requester_completed_at is not null
  and p.is_simulation = false
  and p.satuan = 'kg';

grant select on public.impact_agregat to anon, authenticated;

commit;
