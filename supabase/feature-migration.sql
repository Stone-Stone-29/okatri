-- Add secure, optional check-in codes for spots.
begin;
create table if not exists public.okatri_spot_codes (
  spot_id text primary key references public.okatri_spots(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);
alter table public.okatri_spot_codes enable row level security;
revoke all on public.okatri_spot_codes from public,anon,authenticated;

create or replace function public.okatri_set_spot_code(p_spot_id text,p_code_hash text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'okatri_admin','')<>'true' then raise exception 'Admin required'; end if;
  if not exists(select 1 from public.okatri_spots where id=p_spot_id) or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid spot or code'; end if;
  insert into public.okatri_spot_codes(spot_id,code_hash,updated_at) values(p_spot_id,p_code_hash,now())
  on conflict(spot_id) do update set code_hash=excluded.code_hash,updated_at=now();
end $$;
revoke all on function public.okatri_set_spot_code(text,text) from public,anon;
grant execute on function public.okatri_set_spot_code(text,text) to authenticated;

create or replace function public.okatri_check_in_code(p_code_hash text)
returns text language plpgsql security definer set search_path='' as $$
declare s_id text; b_id text;
begin
  if auth.uid() is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid code or session'; end if;
  select spot_id into s_id from public.okatri_spot_codes where code_hash=p_code_hash limit 1;
  if s_id is null then raise exception 'Invalid code'; end if;
  select id into b_id from public.okatri_books where s_id=any(spot_ids) order by created_at limit 1;
  if b_id is null then raise exception 'No book for spot'; end if;
  insert into public.okatri_checkins(user_id,book_id,spot_id) values(auth.uid(),b_id,s_id) on conflict do nothing;
  return s_id;
end $$;
revoke all on function public.okatri_check_in_code(text) from public,anon;
grant execute on function public.okatri_check_in_code(text) to authenticated;
commit;
