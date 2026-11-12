-- OBS connector fix: never accept api.trycloudflare.com as a PC's tunnel address.
-- Older connectors could pick it from cloudflared's error output when Cloudflare refused
-- a quick tunnel, so the hub showed the PC online but Connect could never work.
-- (Same function as 0014, plus that one check.)

create or replace function public.obs_announce(p_secret text, p_name text, p_url text, p_password text, p_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    h text;
    row public.obs_hosts;
begin
    if p_secret is null or length(p_secret) < 32 then
        raise exception 'bad device secret';
    end if;
    if p_url is not null and p_url !~ '^https://[a-z0-9-]+\.trycloudflare\.com/?$' then
        raise exception 'unexpected tunnel address';
    end if;
    -- Cloudflare's tunnel-request address, seen only in its error lines: never a tunnel
    if p_url ~* '^https://api\.trycloudflare\.com' then
        raise exception 'not a tunnel address (the tunnel failed to open)';
    end if;
    h := encode(extensions.digest(p_secret, 'sha256'), 'hex');
    -- forget pairing attempts nobody claimed
    delete from public.obs_hosts where not approved and last_seen < now() - interval '1 day';
    insert into public.obs_hosts (secret_hash, name, pair_code, url, password, last_seen)
    values (h, left(coalesce(nullif(btrim(p_name), ''), 'OBS PC'), 40), left(p_code, 12), p_url, left(p_password, 200), now())
    on conflict (secret_hash) do update set
        name = excluded.name,
        url = excluded.url,
        password = excluded.password,
        last_seen = now(),
        pair_code = case when public.obs_hosts.approved then null else excluded.pair_code end
    returning * into row;
    return jsonb_build_object('approved', row.approved, 'name', row.name);
end $$;
revoke all on function public.obs_announce(text, text, text, text, text) from public;
grant execute on function public.obs_announce(text, text, text, text, text) to anon, authenticated;

-- forget any such address already stored (that PC shows offline until its connector reconnects)
update obs_hosts set url = null where url ~* '^https://api\.trycloudflare\.com';
