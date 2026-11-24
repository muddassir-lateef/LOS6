# Database migrations

The Supabase schema, in order (`supabase/migrations`, applied with `npm run migrate`). Each line is the start of the file's own header; read the file for the details.

| File | What it does |
|---|---|
| `0001_init.sql` | Players, matches and everything we can pull out of a recorded game. Identity is the World's Edge / Relic profile_id (same id aoe2companion, aoe2insights and the in-game API use). Steam ids are… |
| `0002_auth_roles.sql` | App users (Discord login via Supabase Auth) and their role. Two roles only: everyone who signs in is a spectator; admins run the broadcast. Re-runnable: `los6 migrate` applies every migration each… |
| `0003_obs_layouts.sql` | Saved OBS layout calibration: positions, sizes and crops of everything in the LOS6 scenes, captured from OBS after adjusting it by hand. One row per layout (only "default" for now). Deleting the row… |
| `0004_highlights.sql` | Stream highlights: clips saved from OBS's Replay Buffer (i.e. exactly what was on stream), logged with the match context so they can be replayed on air, discussed in post-match interviews, and strung… |
| `0005_registrations.sql` | Event registration: who is coming, as what, on which days and when, plus casting availability and logistics (transport, accommodation). One row per signed-in Discord user; they can edit it until the… |
| `0006_pickup_location.sql` | Transport pickup point picked on a map in the sign-up form. coming_from keeps the human-readable place name for it. |
| `0007_offer_rides.sql` | People who can drive others: free seats, where they set off from, and a description (route, who they can/can't take, luggage, timing). |
| `0008_aoe_accounts.sql` | Players' AoE2 accounts picked from aoe2companion search (max 2: main + one alt). [{ "profileId": 9352896, "name": "Decade", "country": "pk", "games": 13043, "avatar": "<steam avatar hash>",… |
| `0009_donations.sql` | Donations ledger, entered by hand by admins. Totals are shown in PKR at the live rate; rate_to_pkr keeps the rate on the day it was entered, for the record. |
| `0010_donation_status.sql` | Pledged (promised, not in hand yet) vs received. Existing rows were money in hand. |
| `0011_signup_pledges.sql` | Optional event-fund pledge in the sign-up form, mirrored into the admin-only donations ledger as a "pledged" entry. Users never write to donations directly: a security-definer trigger copies their… |
| `0012_admin_edit_signups.sql` | Admins can correct anyone's sign-up and give people a nickname. |
| `0013_pages_checklist.sql` | Editable Rules & Info pages and the organisers' checklist. |
| `0014_shared_broadcast_and_costs.sql` | One shared broadcast for every admin, remote OBS PCs (LOS6 Connector), and the event fund's cost sharing. |
| `0015_player_guide.sql` | A third guide page ("What to bring") and a public guide: the Rules & info pages can be read without signing in at /guide, so the link can be shared anywhere. |
| `0016_highlight_length.sql` | Clips are cut from a long replay buffer: remember how many seconds the person asked for, so playback starts that far before the end of the saved file. |
| `0017_team_builder.sql` | Team builder: per-player ratings (computed locally by services/replays/analysis, plus admin overrides), saved drafts, and the published teams everyone can see. |
| `0018_rating_overrides.sql` | Admins can override any rating number in the team builder. Kept apart from the computed columns so re-running the analysis never wipes an admin's edit. { tg, solo, skill, open_flank, open_pocket,… |
| `0019_event_schedule.sql` | The event's run sheet: who arrives when, matches, meals, ceremonies, broadcast tasks. Admins only for now (not shown to players or linked to anything else). |
| `0020_food_and_stay.sql` | Food & stay: meals (who caters, menu, cost, who pays), accommodation options (the Airbnb), who sleeps where, and a contacts book (venue, caterers, hosts). Admins only, like the rest of the organiser… |
| `0021_venue_layout.sql` | The venue floor plan (rooms, PCs, TVs, cameras, cables…) as one JSON document, edited by admins in the dashboard. Null until someone saves; the hub then starts from its built-in sketch of GG Gaming… |
| `0022_broadcast_extras.sql` | Broadcast extras: the tournament's series (results, standings, bracket), live polls and predictions, and the donor names shown on the break screen. Overlays can't log in, so everything they show is… |
| `0023_player_tiers.sql` | Team builder v2: admins sort players into tiers (A strongest, then B, C) by hand, with an order inside each tier (1 = best). Replaces the computed ratings for team making. |
| `0024_tier_s.sql` | Team builder: a fourth tier, S, above A. |
| `0025_meals_public.sql` | Food guide for players: where and when everyone eats. The meals table stays admin-only (costs, contacts); players read the public columns through a view. |
| `0026_meal_cost.sql` | Food screen, simplified: one agreed total per meal (what we owe the restaurant), instead of headcount × price per head + extras. |
| `0027_schedule_public.sql` | Public event page (/public): the parts of the run sheet everyone should see. schedule_items stays admin-only (crew tasks, owners, notes); this view shows matches, meals, ceremonies, arrivals and when… |
| `0028_team_lock.sql` | Official team lock. An admin locks the published teams once they're final; while locked, the published snapshot can't be changed or unpublished (enforced here, not only in the UI) until an admin… |
| `0029_series_drafts.sql` | Captains' drafts per series (/draft). The drafts themselves run on aoe2cm.net; this records which one counts: one official map draft and one civ draft per set. An admin can reset a draft: the old one… |
| `0030_crew_role.sql` | A third role between spectator and admin: the broadcast crew (hired volunteers who run scenes, replays and overlays). On its own file because a new enum value can't be used in the same transaction… |
| `0031_crew_access.sql` | The broadcast crew: everything admins can do, except account management (users and their roles), the event fund (donations, budget, passes; prizes live there too), food & accommodation (meals, stays,… |
| `0032_indie_coins.sql` | Indy Coin: the just-for-fun currency of LOS6. Can't be bought or cashed out. |
| `0033_assistant.sql` | The AI assistant: "Ask Shaheen" for spectators, "Copilot" for the crew and admins. The model runs behind /api/assistant (Vercel function; the Fireworks key lives only there). This file holds what it… |
| `0034_connector_tunnel_fix.sql` | OBS connector fix: never accept api.trycloudflare.com as a PC's tunnel address. Older connectors could pick it from cloudflared's error output when Cloudflare refused a quick tunnel, so the hub… |
| `0035_poll_timing.sql` | Timed voting: a poll or prediction can close by itself (closes_at), so the crew can open "who wins this game?" with a 2-minute window and not have to remember to lock it. Enforced here: no vote or… |
| `0036_tournament_reset.sql` | Demo-run reset: puts the tournament back to "before Match 1 starts", in one transaction, for admins only (not crew). Typed confirmation required. |
| `0037_assistant_admin.sql` | Three assistants, three levels: spectator  "Ask Shaheen": answers only                       (everyone signed in, 40/day) crew       "Copilot": runs the broadcast                       (crew and… |
| `0038_automations.sql` | Automations: "when this happens → do these steps", made by the crew (or Copilot, after an Allow) and run by the dashboard (apps/hub/src/lib/automations.ts). They only run while a dashboard is open;… |
| `0039_game_log.sql` | The game log, and finished drafts kept for good. series_games          one row per game of a series, filled in by the crew as games end: the map, who won, and the civs each team played (optionally… |
| `0040_game_log_rules.sql` | The game log is the only source of a series' score. series_games_check   a game with a winner must be complete: the map, and each team's three civs, each with who played it and where (one pocket, two… |
| `0041_clock.sql` | The Pakistan-time clock overlay (hub_state.show.clock: which corner, or off) is a crew setting, so the tournament reset keeps it. reset_tournament is redefined for that. |
| `0042_expenses.sql` | Event fund → Expenses: what the fund has actually been spent on, typed in like a spreadsheet (Event fund tab) or added by the admin Copilot after Allow. Amounts are in PKR. `category` is free text;… |
| `0043_bookings_payments.sql` | Agreed amounts ↔ payments, kept in one place. What we agreed to pay lives on the thing itself: meals.cost, a stay's nights × price + fees, or a row in `deals` (anything else: venue, equipment hire,… |
| `0044_series_clock.sql` | When each series and game actually ran, so clips can be grouped by game. series_clock      one row per series (game = 0: from the official draft to the end of the series) and one per game (game 1..7:… |
| `0045_activity_votes_photos.sql` | 1. activity_log: what everyone did on the dashboards ("Ali ended game 2"), shared live, so the crew can see each other's changes. Written by lib/undo.tsx when a change is made. Staff read and add;… |
| `0046_remote_predictors.sql` | 1. Phone replay remote: the phone (/remote) writes a command; the one dashboard connected to OBS claims it (update ... where claimed_at is null) and runs it, then writes the result. 2. Predictor of… |
| `0047_series_clock_clamp.sql` | The series timer mixes two clocks: a game's start is stamped by the dashboard (its PC's clock), its end often by the database (a recorded winner ends the game: now()). A dashboard clock a second fast… |
| `0048_reset_where.sql` | Tournament reset failed with "DELETE requires a WHERE clause": Supabase blocks DELETE/UPDATE without a WHERE through the API (pg-safeupdate), and reset_tournament wiped tables with bare "delete from… |
| `0049_people_aliases_photos.sql` | People: one "Known as" name and a cut-out photo per person, everywhere. |
| `0050_poll_server_time.sql` | Poll windows on the server's clock. |
| `0051_remote_mute.sql` | Phone remote: the casters' mute. |
| `0052_caster_role.sql` | A caster role: a normal signed-in person who also gets the phone remote (/remote) and the casting desk (/casting, who casts which series). |
| `0053_casting.sql` | Casting: who casts each series, set up by the casters themselves at /casting. |
| `0054_coin_fairness.sql` | Indy Coin, fair enough to carry a prize (the coin champion: most Indy Coins at the final whistle). |
| `0055_best_caster.sql` | Best caster: everyone signed in votes once for the best caster of LOS6 (and can change their vote while it's open). |
| `0056_signup_locks.sql` | Sign-ups: two locks (players, spectators) and deleting a user. |
| `0057_prize_ceremony.sql` | The prize ceremony (dashboard → Prizes, overlay /overlay/prizes). |
| `0058_prize_pools.sql` | Prize pools, set by admins (Dashboard → Prizes → Prize pools): which item goes where. |
| `0064_clip_showcase.sql` | Clips can be tagged as a good play by a team or a player (Dashboard → Replays, or Copilot), for a Showcase scene later. |
| `0065_simulator.sql` | The simulator (Live → Simulator): sim_start copies the event, sim_jump moves every timer and poll back in time, sim_end puts results, drafts, timers, polls, votes, coins, the schedule and the broadcast state back exactly. |

Add a line here with each new migration (see `docs/ARCHITECTURE.md` → Working on it).
