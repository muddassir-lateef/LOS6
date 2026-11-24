-- Ending a simulation (sim_end) or loading a checkpoint (checkpoint_load) also stops the automation
-- runs still under way. A ready-made one like "Set finished -> What just changed on every TV" waits 5 s
-- after End series; started inside a rehearsal, its takeover could land after the event was put back.
-- (The dashboards running them see cancel_at and stop before their next step.)

create or replace function public.sim_end() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    st public.sim_state;
    n_clips int;
begin
    if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then raise exception 'Only crew and admins can run the simulator' using errcode = '42501'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into st from public.sim_state where id = 1;
    if st.started_at is null or st.snapshot is null then raise exception 'No simulation is running' using errcode = '22023'; end if;
    perform public.snap_restore(st.snapshot);
    -- clips saved during the simulation go (their files stay on the OBS PC)
    delete from public.highlights h where h.created_at >= st.started_at
        and not (to_jsonb(h.id) <@ coalesce(st.snapshot -> 'highlights', '[]'::jsonb));
    get diagnostics n_clips = row_count;
    -- automation runs still going (a 'wait 5 s' after End series…) stop here: nothing from before lands after
    update public.automations set cancel_at = now() where run_status in ('running', 'asking');
    update public.sim_state set started_at = null, started_by = null, shifted_min = 0, snapshot = null where id = 1;
    return jsonb_build_object('restored', true, 'clips_removed', n_clips, 'minutes_simulated', st.shifted_min);
end $$;

create or replace function public.checkpoint_load(p_id uuid, p_mode text default 'sim') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    cp public.checkpoints;
    running boolean;
    started boolean := false;
    backup uuid;
begin
    if not public.is_admin() then raise exception 'Only crew and admins can load checkpoints' using errcode = '42501'; end if;
    if p_mode not in ('sim', 'real') then raise exception 'Load as sim (a rehearsal) or real' using errcode = '22023'; end if;
    perform pg_advisory_xact_lock(hashtext('los6_sim'));
    select * into cp from public.checkpoints where id = p_id;
    if cp.id is null then raise exception 'No such checkpoint' using errcode = '22023'; end if;
    running := (select started_at is not null from public.sim_state where id = 1);
    if p_mode = 'real' then
        if not public.is_full_admin() then raise exception 'Only admins can load a checkpoint for real (crew can load it as a rehearsal)' using errcode = '42501'; end if;
        if running then raise exception 'A simulation is running: end it first, or load the checkpoint into the simulation' using errcode = '22023'; end if;
        -- the event as it is now, so this load can be undone
        insert into public.checkpoints (name, note, created_by, during_sim, auto, summary, snapshot)
        select left('Before loading ' || cp.name, 60), 'Saved by itself when a checkpoint was loaded for real: load it to undo that.', auth.uid(), false, true, public.snap_summary(s), s
        from (select public.snap_take() as s) x
        returning id into backup;
    elsif not running then
        -- a rehearsal: start a simulation so End puts today's event back
        update public.sim_state set started_at = now(), started_by = auth.uid(), shifted_min = 0, snapshot = public.snap_take() where id = 1;
        started := true;
    end if;
    perform public.snap_restore(cp.snapshot);
    -- automation runs still going (a 'wait 5 s' after End series…) stop here: nothing from before lands after
    update public.automations set cancel_at = now() where run_status in ('running', 'asking');
    return jsonb_build_object('mode', p_mode, 'name', cp.name, 'started_sim', started, 'backup', backup);
end $$;
