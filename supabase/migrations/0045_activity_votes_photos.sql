-- 1. activity_log: what everyone did on the dashboards ("Ali ended game 2"), shared live, so
--    the crew can see each other's changes. Written by lib/undo.tsx when a change is made.
--    Staff read and add; the only edit is marking your own entry undone.
-- 2. polls.purpose / series_id / ref: an MVP vote for a series ('mvp', ref = the players) and
--    the clip of the day vote ('clip', ref = the highlight ids, in option order).
-- 3. crowd_photos + storage bucket 'crowd': spectators upload photos, staff approve them,
--    approved ones rotate on the venue TVs and the break screen.

-- ---------------------------------------------------------------- 1. activity
create table if not exists activity_log (
    id          bigint generated always as identity primary key,
    at          timestamptz not null default now(),
    by          uuid default auth.uid() references profiles on delete set null,
    by_name     text check (char_length(by_name) <= 60),
    text        text not null check (char_length(text) between 1 and 300),
    source      text not null default 'button' check (source in ('button', 'copilot', 'automation')),
    undone_at   timestamptz
);
create index if not exists activity_log_at_idx on activity_log (at desc);
alter table activity_log enable row level security;
drop policy if exists "activity: staff read" on activity_log;
create policy "activity: staff read" on activity_log for select to authenticated using (public.is_admin());
drop policy if exists "activity: staff add own" on activity_log;
create policy "activity: staff add own" on activity_log for insert to authenticated with check (public.is_admin() and by = auth.uid() and undone_at is null);
drop policy if exists "activity: mark own undone" on activity_log;
create policy "activity: mark own undone" on activity_log for update to authenticated using (public.is_admin() and by = auth.uid()) with check (public.is_admin() and by = auth.uid());
revoke all on activity_log from anon, authenticated;
grant select, insert on activity_log to authenticated;
grant update (undone_at) on activity_log to authenticated;
do $$ begin
    alter publication supabase_realtime add table activity_log;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- 2. MVP and clip votes
alter table polls add column if not exists purpose text check (purpose is null or purpose in ('mvp', 'clip'));
alter table polls add column if not exists series_id uuid references series on delete set null;
alter table polls add column if not exists ref jsonb check (ref is null or jsonb_typeof(ref) = 'array');
create unique index if not exists polls_one_mvp_per_series on polls (series_id) where purpose = 'mvp';

-- ---------------------------------------------------------------- 3. crowd photos
create table if not exists crowd_photos (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null default auth.uid() references profiles on delete cascade,
    path        text not null unique check (char_length(path) <= 200),
    caption     text check (char_length(caption) <= 80),
    status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at  timestamptz not null default now(),
    reviewed_by uuid references profiles on delete set null,
    reviewed_at timestamptz
);
create index if not exists crowd_photos_status_idx on crowd_photos (status, created_at desc);
alter table crowd_photos enable row level security;
drop policy if exists "photos: approved are public" on crowd_photos;
create policy "photos: approved are public" on crowd_photos for select to anon, authenticated
    using (status = 'approved' or user_id = auth.uid() or public.is_admin());
drop policy if exists "photos: upload your own" on crowd_photos;
create policy "photos: upload your own" on crowd_photos for insert to authenticated
    with check (user_id = auth.uid() and status = 'pending' and reviewed_by is null and path like auth.uid()::text || '/%');
drop policy if exists "photos: staff review" on crowd_photos;
create policy "photos: staff review" on crowd_photos for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "photos: take back your pending one" on crowd_photos;
create policy "photos: take back your pending one" on crowd_photos for delete to authenticated using (user_id = auth.uid() and status = 'pending');
revoke all on crowd_photos from anon, authenticated;
grant select on crowd_photos to anon, authenticated;
grant insert (path, caption) on crowd_photos to authenticated;
grant update (status, reviewed_by, reviewed_at, caption) on crowd_photos to authenticated;
grant delete on crowd_photos to authenticated;
do $$ begin
    alter publication supabase_realtime add table crowd_photos;
exception when duplicate_object then null; end $$;

-- at most 15 photos per person, and 1 every 20 seconds
create or replace function public.crowd_photos_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if (select count(*) from public.crowd_photos where user_id = new.user_id) >= 15 then
        raise exception 'You''ve shared 15 photos already: thank you!' using errcode = '22023';
    end if;
    if exists (select 1 from public.crowd_photos where user_id = new.user_id and created_at > now() - interval '20 seconds') then
        raise exception 'One photo every 20 seconds, please' using errcode = '22023';
    end if;
    return new;
end $$;
drop trigger if exists crowd_photos_limit on crowd_photos;
create trigger crowd_photos_limit before insert on crowd_photos for each row execute function public.crowd_photos_limit();

-- the files: a public bucket (approved photos are shown by URL on the TVs and overlays;
-- names are random, and only approved rows are ever listed), images only, up to 6 MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crowd', 'crowd', true, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 6291456, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "crowd: upload into your folder" on storage.objects;
create policy "crowd: upload into your folder" on storage.objects for insert to authenticated
    with check (bucket_id = 'crowd' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "crowd: remove your own or staff" on storage.objects;
create policy "crowd: remove your own or staff" on storage.objects for delete to authenticated
    using (bucket_id = 'crowd' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
