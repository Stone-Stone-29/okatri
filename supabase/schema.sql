-- OKATRI 専用テーブル。Supabase SQL Editor で実行します。
begin;
create table if not exists public.okatri_spots (
  id text primary key, name text not null, address text not null,
  city text not null, lat double precision not null, lng double precision not null
);
insert into public.okatri_spots (id,name,address,city,lat,lng) values
('korakuen','岡山後楽園','岡山県岡山市北区後楽園1-5','岡山市',34.6675,133.9365),
('okayama-castle','岡山城','岡山県岡山市北区丸の内2-3-1','岡山市',34.6657,133.9364),
('kurashiki','倉敷美観地区','岡山県倉敷市中央1丁目','倉敷市',34.5967,133.7717),
('kibitsu','吉備津神社','岡山県岡山市北区吉備津931','岡山市',34.6726,133.8491),
('kinojo','鬼ノ城','岡山県総社市黒尾','総社市',34.7102,133.7564),
('hiruzen','蒜山高原','岡山県真庭市蒜山上福田','真庭市',35.2825,133.6534)
on conflict (id) do nothing;
create table if not exists public.okatri_posts (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
  title text not null check (char_length(title) between 1 and 60),
  address text not null default '' check (char_length(address)<=200),
  city text not null default '' check (char_length(city)<=40),
  description text not null default '' check (char_length(description)<=600),
  tags text[] not null default '{}' check (cardinality(tags)<=8),
  photo_path text not null, author text not null check (char_length(author) between 1 and 40),
  created_at timestamptz not null default now()
);
create table if not exists public.okatri_books (
  id text primary key, title text not null check (char_length(title) between 1 and 40),
  description text not null default '' check (char_length(description)<=180),
  spot_ids text[] not null check (cardinality(spot_ids)>0), created_at timestamptz not null default now()
);
insert into public.okatri_books (id,title,description,spot_ids) values
('starter-okayama','岡山城と後楽園','岡山の歴史と庭園をめぐる、定番の散策コース。',array['okayama-castle','korakuen']),
('starter-kurashiki','倉敷の町並み','白壁の町並みと水辺の景色を楽しむ。',array['kurashiki'])
on conflict (id) do nothing;
create table if not exists public.okatri_checkins (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id text not null references public.okatri_books(id) on delete cascade,
  spot_id text not null references public.okatri_spots(id),
  created_at timestamptz not null default now(), primary key (user_id,book_id,spot_id)
);
alter table public.okatri_spots enable row level security;
alter table public.okatri_posts enable row level security;
alter table public.okatri_books enable row level security;
alter table public.okatri_checkins enable row level security;
revoke all on public.okatri_spots,public.okatri_posts,public.okatri_books,public.okatri_checkins from anon,authenticated;
grant select on public.okatri_spots,public.okatri_posts,public.okatri_books to anon,authenticated;
grant insert on public.okatri_posts to authenticated;
grant insert,delete on public.okatri_books to authenticated;
grant select on public.okatri_checkins to authenticated;
create policy okatri_spots_read on public.okatri_spots for select using (true);
create policy okatri_posts_read on public.okatri_posts for select using (true);
create policy okatri_posts_insert on public.okatri_posts for insert to authenticated
  with check (owner_id=auth.uid() and split_part(photo_path,'/',1)=auth.uid()::text);
create policy okatri_books_read on public.okatri_books for select using (true);
create policy okatri_books_insert on public.okatri_books for insert to authenticated
  with check ((auth.jwt()->'app_metadata'->>'okatri_admin')='true' and
    spot_ids <@ array(select id from public.okatri_spots));
create policy okatri_books_delete on public.okatri_books for delete to authenticated
  using ((auth.jwt()->'app_metadata'->>'okatri_admin')='true');
create policy okatri_checkins_read on public.okatri_checkins for select to authenticated using (user_id=auth.uid());

-- 座標は距離判定にのみ使い、保存しません。
create or replace function public.okatri_check_in(p_book text,p_spot text,p_lat double precision,p_lng double precision)
returns void language plpgsql security definer set search_path='' as $$
declare s public.okatri_spots%rowtype; d double precision;
begin
  if auth.uid() is null or p_lat is null or p_lng is null or not (p_lat between -90 and 90 and p_lng between -180 and 180) then
    raise exception 'Invalid location or session';
  end if;
  select * into s from public.okatri_spots where id=p_spot;
  if not found or not exists(select 1 from public.okatri_books where id=p_book and p_spot=any(spot_ids)) then
    raise exception 'Spot not in book';
  end if;
  d:=6371000*2*asin(sqrt(least(1.0,power(sin(radians(s.lat-p_lat)/2),2)+cos(radians(p_lat))*cos(radians(s.lat))*power(sin(radians(s.lng-p_lng)/2),2))));
  if d>250 then raise exception 'Too far from spot'; end if;
  insert into public.okatri_checkins(user_id,book_id,spot_id) values(auth.uid(),p_book,p_spot) on conflict do nothing;
end $$;
revoke all on function public.okatri_check_in(text,text,double precision,double precision) from public,anon;
grant execute on function public.okatri_check_in(text,text,double precision,double precision) to authenticated;

-- Optional spot codes are stored only as SHA-256 hashes; neither table is readable from the client.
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

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('okatri-photos','okatri-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy okatri_photo_upload on storage.objects for insert to authenticated
  with check (bucket_id='okatri-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy okatri_photo_cleanup on storage.objects for delete to authenticated
  using (bucket_id='okatri-photos' and (storage.foldername(name))[1]=auth.uid()::text);
commit;
