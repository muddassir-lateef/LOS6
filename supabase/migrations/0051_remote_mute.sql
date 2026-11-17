-- Phone remote: the casters' mute.
--
-- The phone remote (/remote) gets a "Mute casters" button: it sends cmd 'mute' (args.on), and the
-- dashboard connected to that OBS mutes every caster mic and holds them muted through scene cuts
-- (hub_state.show.castersMuted) until unmuted. Commands are also addressed to one OBS now
-- (args.target), which needs no schema change.

alter table public.remote_commands drop constraint if exists remote_commands_cmd_check;
alter table public.remote_commands add constraint remote_commands_cmd_check check (cmd in ('clip', 'replay', 'last', 'stop', 'mute'));
