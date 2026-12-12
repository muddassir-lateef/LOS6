-- Wehle Warriors sound settings: the sound board (/fight?sounds) lets staff replace any sound with an upload, trim
-- it (start, cut), set its volume, and choose which sound and voice line each fighter's move plays. One JSON row,
-- read by every game when it loads, so a change is live for everyone (players, spectators, OBS) without a deploy.
--
-- fight_config row 'sounds', data:
--   files:  { "sfx/guitar-riff": url, "audio/malik-goat": url, "music/menu": url }   replacement files
--   starts: { key: seconds }   skip the start      cuts: { key: seconds }   stop (with a short fade)
--   gains:  { key: multiplier }
--   custom: { id: { url, label } }   new uploads, usable as "custom/<id>"
--   moves:  { "malik.goat": { sfx?: key | "", line?: key | "" } }   "" = silent; missing = the default
-- Uploaded files go in the public bucket 'fight-sounds'.

create table if not exists public.fight_config (
    id text primary key,
    data jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);
alter table public.fight_config enable row level security;

drop policy if exists "fight_config: anyone reads" on public.fight_config;
create policy "fight_config: anyone reads" on public.fight_config for select to anon, authenticated using (true);
drop policy if exists "fight_config: staff write" on public.fight_config;
create policy "fight_config: staff write" on public.fight_config for insert to authenticated with check (public.is_admin());
drop policy if exists "fight_config: staff update" on public.fight_config;
create policy "fight_config: staff update" on public.fight_config for update to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.fight_config (id, data) values ('sounds', '{}'::jsonb) on conflict (id) do nothing;

-- ---------- storage: public sound files, staff upload and remove
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fight-sounds', 'fight-sounds', true, 10485760,
        array['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac'])
on conflict (id) do update set public = true, file_size_limit = 10485760,
    allowed_mime_types = array['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac'];

drop policy if exists "fight-sounds: staff upload" on storage.objects;
create policy "fight-sounds: staff upload" on storage.objects for insert to authenticated
    with check (bucket_id = 'fight-sounds' and public.is_admin());
drop policy if exists "fight-sounds: staff replace" on storage.objects;
create policy "fight-sounds: staff replace" on storage.objects for update to authenticated
    using (bucket_id = 'fight-sounds' and public.is_admin());
drop policy if exists "fight-sounds: staff remove" on storage.objects;
create policy "fight-sounds: staff remove" on storage.objects for delete to authenticated
    using (bucket_id = 'fight-sounds' and public.is_admin());
