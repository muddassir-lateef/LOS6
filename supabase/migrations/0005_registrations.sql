-- Event registration: who is coming, as what, on which days and when, plus
-- casting availability and logistics (transport, accommodation). One row per
-- signed-in Discord user; they can edit it until the event, admins see all.

create table if not exists registrations (
    user_id             uuid primary key references profiles on delete cascade,
    attend_as           text not null check (attend_as in ('player', 'spectator')),

    -- players: who they are in-game (lets us pull their replays/stats)
    aoe_name            text,
    aoe_profile_id      bigint,
    team_name           text,

    phone               text,                      -- WhatsApp, for coordination

    -- casting
    can_cast            boolean not null default false,
    cast_sets           smallint check (cast_sets between 1 and 10),

    -- attendance: [{ "date": "2026-12-17", "from": "13:00", "to": "23:00" }, ...]
    -- "to" earlier than "from" means past midnight.
    days                jsonb not null default '[]'::jsonb,

    -- logistics
    needs_transport     boolean not null default false,
    coming_from         text,
    transport_notes     text,
    needs_accommodation boolean not null default false,
    stay_from           date,
    stay_to             date,
    accommodation_notes text,

    notes               text,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now()
);

alter table registrations enable row level security;

drop policy if exists "registrations: own row" on registrations;
create policy "registrations: own row" on registrations
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists "registrations: admins read all" on registrations;
create policy "registrations: admins read all" on registrations
    for select to authenticated
    using (public.is_admin());

revoke all on registrations from anon;
grant select, insert, update, delete on registrations to authenticated;
