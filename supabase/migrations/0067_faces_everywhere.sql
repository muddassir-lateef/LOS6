-- Uploaded photos everywhere (Teams → People): whoever has a photo is shown with it instead of their
-- Discord picture, in every list, board and overlay.
--
--   people_faces:      the photo of everyone who has one, with their Discord picture and the name
--                      they go by, so any screen can swap the Discord picture (or the first letter)
--                      for the photo. Public, like the photos themselves (the 'faces' bucket).
--   people_patch_teams now also patches the show match's teams (show_teams, migration 0063), so a
--                      photo or a new name reaches the show players too; and the show teams get the
--                      photos already uploaded.

create or replace view public.people_faces as
    select p.id, public.known_as(p) as name, p.avatar_url, p.photo_url
    from public.profiles p
    where p.photo_url is not null and btrim(p.photo_url) <> '';
grant select on public.people_faces to anon, authenticated;

-- the same change to a player in a { teams: [ { players: [...] } ] } document
create or replace function public.people_patch_doc(doc jsonb, target uuid, new_name text, new_photo text, set_photo boolean) returns jsonb
language sql immutable set search_path = '' as $$
    select jsonb_set(doc, '{teams}', (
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
        from jsonb_array_elements(doc->'teams') with ordinality as x1(t, o1)));
$$;

create or replace function public.people_patch_teams(target uuid, new_name text, new_photo text, set_photo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform set_config('los6.people_edit', 'on', true);
    update public.published_teams pt set data = public.people_patch_doc(pt.data, target, new_name, new_photo, set_photo)
    where pt.id = 1 and jsonb_typeof(pt.data->'teams') = 'array';
    update public.show_teams st set data = public.people_patch_doc(st.data, target, new_name, new_photo, set_photo), updated_at = now()
    where st.id = 1 and jsonb_typeof(st.data->'teams') = 'array'
      and exists (select 1 from jsonb_array_elements(st.data->'teams') t, jsonb_array_elements(case when jsonb_typeof(t->'players') = 'array' then t->'players' else '[]'::jsonb end) pl where pl->>'user_id' = target::text);
    perform set_config('los6.people_edit', 'off', true);
end $$;
revoke all on function public.people_patch_teams(uuid, text, text, boolean) from public, anon, authenticated;

-- the photos already uploaded, into the show teams
do $$
declare r record;
begin
    for r in
        select distinct p.id, p.photo_url from public.profiles p, public.show_teams st,
            jsonb_array_elements(case when jsonb_typeof(st.data->'teams') = 'array' then st.data->'teams' else '[]'::jsonb end) t,
            jsonb_array_elements(case when jsonb_typeof(t->'players') = 'array' then t->'players' else '[]'::jsonb end) pl
        where st.id = 1 and pl->>'user_id' = p.id::text and p.photo_url is not null and coalesce(pl->>'photo', '') <> p.photo_url
    loop
        update public.show_teams st set data = public.people_patch_doc(st.data, r.id, null, r.photo_url, true) where st.id = 1;
    end loop;
end $$;
