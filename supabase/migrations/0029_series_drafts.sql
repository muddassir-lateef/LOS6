-- Captains' drafts per series (/draft). The drafts themselves run on aoe2cm.net;
-- this records which one counts: one official map draft and one civ draft per set.
-- An admin can reset a draft: the old one is voided and points at its replacement,
-- so captains still on the old link are sent to the new one. Practice drafts never count.
-- Everyone can read (captain and watch pages are public); only admins write.

create table if not exists series_drafts (
    id           uuid primary key default gen_random_uuid(),
    series_id    uuid not null references series on delete cascade,
    kind         text not null check (kind in ('maps', 'civs')),
    game         int  not null default 0,          -- unused: one map and one civ draft per set
    draft_id     text not null unique,             -- aoe2cm.net draft id
    host         text not null,                    -- team A (aoe2cm host)
    guest        text not null,                    -- team B
    practice     boolean not null default false,
    voided_at    timestamptz,
    replaced_by  text,                             -- draft_id of the redraft
    created_by   uuid references profiles on delete set null,
    created_at   timestamptz not null default now()
);

create unique index if not exists series_drafts_official
    on series_drafts (series_id, kind, game) where not practice and voided_at is null;

alter table series_drafts enable row level security;
drop policy if exists "series drafts: everyone reads" on series_drafts;
create policy "series drafts: everyone reads" on series_drafts for select to anon, authenticated using (true);
drop policy if exists "series drafts: admins write" on series_drafts;
create policy "series drafts: admins write" on series_drafts for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on series_drafts to anon, authenticated;
grant insert, update on series_drafts to authenticated;

do $$ begin
    alter publication supabase_realtime add table series_drafts;
exception when duplicate_object then null; end $$;
