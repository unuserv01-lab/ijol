-- Ijol audit ulang Astra 17 Des 2026 — RPC atomik + reproduksibilitas.
-- Non-destruktif, idempoten. Jalankan di Supabase SQL Editor.
-- Berisi juga definisi kelurahan + trigger listing selesai +
-- impact_agregat (sama dengan migration-20261217-final.sql) supaya
-- konfigurasi produksi bisa direproduksi dari repository saja.
begin;

-- E: kolom kelurahan (BUG 05).
alter table public.posts
  add column if not exists kelurahan text
  check (kelurahan is null or char_length(btrim(kelurahan)) between 1 and 80);

-- E/D: listing selesai tidak ditawarkan lagi (BUG 09).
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

-- E/A: agregat dampak nyata publik. Hanya exchange COMPLETED dengan
-- kedua cap, listing non-simulasi, dan satuan 'kg' saja — kg/hari dan
-- kg/minggu tidak pernah dijumlahkan ke total kg.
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

-- C: simpan listing + kontak ATOMIK dalam satu transaksi.
-- security invoker: RLS posts_insert / post_contacts_insert tetap
-- berlaku persis seperti insert langsung dari client; owner_id
-- dipaksa auth.uid(). Kalau insert kontak gagal, insert postingan
-- ikut rollback — tidak ada postingan yatim tanpa kontak.
create or replace function public.ijol_buat_posting(
  p_id text,
  p_kind text,
  p_jenis text,
  p_jumlah numeric,
  p_satuan text,
  p_negara text,
  p_kota text,
  p_kelurahan text,
  p_jadwal text,
  p_untuk text,
  p_catatan text,
  p_daging_ikan boolean,
  p_kontak text
) returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'ijol_buat_posting: wajib login';
  end if;
  if p_kind not in ('offer', 'need') then
    raise exception 'ijol_buat_posting: kind tidak valid';
  end if;
  if p_jumlah is null or p_jumlah <= 0 or p_jumlah > 100000 then
    raise exception 'ijol_buat_posting: jumlah tidak valid';
  end if;
  if p_kontak is null or char_length(btrim(p_kontak)) not between 1 and 200 then
    raise exception 'ijol_buat_posting: kontak wajib 1-200 karakter';
  end if;

  insert into public.posts (
    id, kind, jenis, jumlah, satuan, negara, kota, kelurahan,
    radius_km, jadwal, untuk, owner_id, catatan, daging_ikan, status
  ) values (
    p_id, p_kind, p_jenis, p_jumlah, coalesce(nullif(btrim(p_satuan), ''), 'kg'),
    p_negara, p_kota, nullif(btrim(coalesce(p_kelurahan, '')), ''),
    10, nullif(btrim(coalesce(p_jadwal, '')), ''),
    nullif(btrim(coalesce(p_untuk, '')), ''),
    v_uid, nullif(btrim(coalesce(p_catatan, '')), ''),
    coalesce(p_daging_ikan, false), 'ditawarkan'
  );

  insert into public.post_contacts (post_id, owner_id, contact_type, contact_text)
  values (p_id, v_uid, 'whatsapp', btrim(p_kontak));

  return p_id;
end $$;

revoke all on function public.ijol_buat_posting(
  text, text, text, numeric, text, text, text, text, text, text, text, boolean, text
) from public, anon;
grant execute on function public.ijol_buat_posting(
  text, text, text, numeric, text, text, text, text, text, text, text, boolean, text
) to authenticated;

commit;
