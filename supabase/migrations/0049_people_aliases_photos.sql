-- People: one "Known as" name and a cut-out photo per person, everywhere.
--
-- Known as = profiles.nickname (0012), shown instead of the Discord name. Most of the app already
-- reads it live, but some places keep a copy of the name: the published teams (overlays, TVs, the
-- app), the game log (who played each civ) and MVP votes (the options). admin_set_alias changes the
-- name AND those copies in one step, so it really is the same name everywhere. admin_set_nickname
-- (the Sign-ups form, Copilot) now does the same.
--
-- Photo = profiles.photo_url: a cut-out picture (transparent background) in the public storage
-- bucket 'faces', uploaded by staff from the Teams tab (the dashboard removes the green screen and
-- shrinks it first). It's copied into the published teams too, so the overlays show it.

alter table public.profiles add column if not exists photo_url text;

-- ---------- storage: public pictures, staff upload and remove
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('faces', 'faces', true, 2097152, array['image/webp', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/webp', 'image/png'];

drop policy if exists "faces: staff upload" on storage.objects;
create policy "faces: staff upload" on storage.objects for insert to authenticated
    with check (bucket_id = 'faces' and public.is_admin());
drop policy if exists "faces: staff replace" on storage.objects;
create policy "faces: staff replace" on storage.objects for update to authenticated
    using (bucket_id = 'faces' and public.is_admin());
drop policy if exists "faces: staff remove" on storage.objects;
create policy "faces: staff remove" on storage.objects for delete to authenticated
    using (bucket_id = 'faces' and public.is_admin());

-- ---------- the name to show
create or replace function public.known_as(p public.profiles) returns text
language sql immutable set search_path = '' as $$
    select public.coin_name(p);
$$;

-- ---------- locked teams may still get a new name or photo (nothing else)
create or replace function public.published_teams_guard() returns trigger
language plpgsql as $$
begin
    if current_setting('los6.people_edit', true) = 'on' then
        return new;
    end if;
    if old.locked_at is not null and new.locked_at is not null
       and (new.data is distinct from old.data or new.published_at is distinct from old.published_at) then
        raise exception 'The teams are locked. Unlock them first.';
    end if;
    return new;
end $$;

-- one player's name and/or photo inside the published teams (internal)
create or replace function public.people_patch_teams(target uuid, new_name text, new_photo text, set_photo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform set_config('los6.people_edit', 'on', true);
    update public.published_teams pt set data = jsonb_set(pt.data, '{teams}', (
        select coalesce(jsonb_agg(
            case when jsonb_typeof(t->'players') = 'array' then jsonb_set(t, '{players}', (
                select coalesce(jsonb_agg(
                    case when pl->>'user_id' = target::text
                        then pl || jsonb_build_object('name', coalesce(new_name, pl->>'name'))
                                || case when set_photo then jsonb_build_object('photo', new_photo) else '{}'::jsonb end
                        else pl end
                    order by o2), '[]'::jsonb)
                from jsonb_array_elements(t->'players') with ordinality as x2(pl, o2)))
            else t end
            order by o1), '[]'::jsonb)
        from jsonb_array_elements(pt.data->'teams') with ordinality as x1(t, o1)))
    where pt.id = 1 and jsonb_typeof(pt.data->'teams') = 'array';
    perform set_config('los6.people_edit', 'off', true);
end $$;
revoke all on function public.people_patch_teams(uuid, text, text, boolean) from public, anon, authenticated;

-- ---------- Known as: the name, and every stored copy of it
create or replace function public.admin_set_alias(target uuid, alias text) returns text
language plpgsql security definer set search_path = '' as $$
declare
    olds  text[];
    nm    text;
    team  int;
begin
    if not public.is_admin() then
        raise exception 'Only staff can change names' using errcode = '42501';
    end if;
    if alias is not null and char_length(btrim(alias)) > 40 then
        raise exception 'Keep it to 40 characters';
    end if;
    -- the names this person may be stored under now (lower-case, trimmed)
    select array_agg(distinct lower(btrim(n))) into olds from (
        select public.known_as(p) as n from public.profiles p where p.id = target
        union all
        select pl->>'name' from public.published_teams pt,
            jsonb_array_elements(case when jsonb_typeof(pt.data->'teams') = 'array' then pt.data->'teams' else '[]'::jsonb end) t,
            jsonb_array_elements(case when jsonb_typeof(t->'players') = 'array' then t->'players' else '[]'::jsonb end) pl
        where pl->>'user_id' = target::text
    ) s where n is not null and btrim(n) <> '';

    update public.profiles set nickname = nullif(btrim(alias), '') where id = target;
    select public.known_as(p) into nm from public.profiles p where p.id = target;
    if nm is null then
        raise exception 'No such person';
    end if;

    perform public.people_patch_teams(target, nm, null, false);

    -- their team (0-based, as series.team_a / team_b), if they're in the published teams
    select (o - 1)::int into team from public.published_teams pt,
        jsonb_array_elements(case when jsonb_typeof(pt.data->'teams') = 'array' then pt.data->'teams' else '[]'::jsonb end) with ordinality as x(t, o),
        jsonb_array_elements(case when jsonb_typeof(t->'players') = 'array' then t->'players' else '[]'::jsonb end) pl
    where pl->>'user_id' = target::text limit 1;

    if team is not null and olds is not null then
        -- the game log: only their own side of their own team's series
        update public.series_games g set civs = (
            select jsonb_agg(
                case when lower(btrim(c->>'player')) = any(olds)
                          and c->>'side' = case when s.team_a = team then 'a' when s.team_b = team then 'b' end
                     then c || jsonb_build_object('player', nm) else c end
                order by o)
            from jsonb_array_elements(g.civs) with ordinality as x(c, o))
        from public.series s
        where s.id = g.series_id and (s.team_a = team or s.team_b = team)
          and exists (select 1 from jsonb_array_elements(g.civs) c where lower(btrim(c->>'player')) = any(olds));

        -- MVP votes of those series: the option and its reference
        update public.polls p set
            options = (select jsonb_agg(case when lower(btrim(e #>> '{}')) = any(olds) then to_jsonb(nm) else e end order by o) from jsonb_array_elements(p.options) with ordinality as x(e, o)),
            ref = case when jsonb_typeof(p.ref) = 'array'
                       then (select jsonb_agg(case when lower(btrim(e #>> '{}')) = any(olds) then to_jsonb(nm) else e end order by o) from jsonb_array_elements(p.ref) with ordinality as x(e, o))
                       else p.ref end
        from public.series s
        where p.purpose = 'mvp' and s.id = p.series_id and (s.team_a = team or s.team_b = team)
          and exists (select 1 from jsonb_array_elements(p.options) e where lower(btrim(e #>> '{}')) = any(olds));
    end if;
    return nm;
end $$;
revoke all on function public.admin_set_alias(uuid, text) from public, anon;
grant execute on function public.admin_set_alias(uuid, text) to authenticated;

-- the Sign-ups form and Copilot's user.nickname go through the same rename
create or replace function public.admin_set_nickname(target uuid, nick text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform public.admin_set_alias(target, nick);
end $$;

-- ---------- photo
create or replace function public.admin_set_photo(target uuid, url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then
        raise exception 'Only staff can change photos' using errcode = '42501';
    end if;
    update public.profiles set photo_url = nullif(btrim(url), '') where id = target;
    perform public.people_patch_teams(target, null, nullif(btrim(url), ''), true);
end $$;
revoke all on function public.admin_set_photo(uuid, text) from public, anon;
grant execute on function public.admin_set_photo(uuid, text) to authenticated;
