-- Players' AoE2 accounts picked from aoe2companion search (max 2: main + one alt).
-- [{ "profileId": 9352896, "name": "Decade", "country": "pk", "games": 13043,
--    "avatar": "<steam avatar hash>", "teamRating": 1614, "soloRating": 1891 }]
-- aoe_name / aoe_profile_id keep mirroring the first (main) account.
alter table registrations add column if not exists aoe_accounts jsonb not null default '[]'::jsonb;
alter table registrations drop constraint if exists registrations_aoe_accounts_max2;
alter table registrations add constraint registrations_aoe_accounts_max2
    check (jsonb_typeof(aoe_accounts) = 'array' and jsonb_array_length(aoe_accounts) <= 2);
