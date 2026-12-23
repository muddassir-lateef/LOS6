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
| `0059_poll_game.sql` | A prediction can belong to one game of a series (polls.game, with polls.series_id). |
| `0060_automation_resume.sql` | An automation run survives a reload (or a closed tab). |
| `0061_automation_board.sql` | Automations drawn on a whiteboard (Live → Automations → New / Edit). |
| `0062_invites.sql` | Invite links (Dashboard → Users → Invite someone). |
| `0063_show_match.sql` | The show match. Spectators play it: the organiser (or crew) picks two teams of four from the signed-up spectators in Dashboard → Show match. It's a best of 3 with a captains' draft and the usual Indy… |
| `0064_clip_showcase.sql` | Clips can be tagged as a good play by a team or a player (Dashboard → Replays, or Copilot), for a Showcase scene later. |
| `0065_simulator.sql` | The simulator (Live → Simulator): sim_start copies the event, sim_jump moves every timer and poll back in time, sim_end puts results, drafts, timers, polls, votes, coins, the schedule and the broadcast state back exactly. |
| `0066_checkpoints.sql` | Checkpoints (dashboard → Live → Simulator → Checkpoints): save the whole event as it is now under a name ("End of day 1"), and load it back later. |
| `0067_faces_everywhere.sql` | Uploaded photos everywhere (Teams → People): whoever has a photo is shown with it instead of their Discord picture, in every list, board and overlay. |
| `0068_snap_restore_gone.sql` | Putting a copy back (End simulation, loading a checkpoint) when something it points at was deleted since the copy was taken: a set, a poll or a person (e.g. test rows cleaned up while a simulation… |
| `0069_ready_made_automations.sql` | Ready-made automations (Live → Automations → Ready-made): what the app does by itself on the day (opening the who-wins prediction, showing its result, the victory takeover on the TVs, the TVs… |
| `0070_restore_stops_automations.sql` | Ending a simulation (sim_end) or loading a checkpoint (checkpoint_load) also stops the automation runs still under way. A ready-made one like "Set finished -> What just changed on every TV" waits 5 s… |
| `0071_crowd_scouting.sql` | The Crowd Scouting Report: anyone signed in rates the players (Strategy, Macro, Micro, Teamwork, 1 to 10; "don't know them" skips), drags them into tiers (S to D) and puts the six teams in order. One… |
| `0072_scout_coins_survive_reset.sql` | The Crowd Scouting Report's coins (0071) survive test runs. People fill the form in before the event while the crew is still testing: a tournament reset, loading a checkpoint or ending the simulator… |
| `0073_scout_lines.sql` | The Crowd Scouting Report, simpler (0071 → 0073): no tiers and no team order any more. People pick the players they know, then place them on one line per skill (Strategy, Macro, Micro, Teamwork)… |
| `0074_team_captains.sql` | Each main team's captain (the team's index in the published teams, like series.team_a / team_b). Kept apart from published_teams so a republish from the team builder, or the team lock, never touches… |
| `0075_scout_banter.sql` | Crowd scouting's AI banter (server/banter.ts): one row with the latest jabs the model wrote, and the fingerprint of the numbers they were written for (the ratings, the captains, the real results).… |
| `0076_banter_admin.sql` | Crowd scouting banter, the admin side (0075): scout_state.banter_auto the crew's switch: off = saves and visits no longer rewrite the banter (an admin's "Generate now" still does) scout_banter.report… |
| `0077_banter_triggers.sql` | Crowd scouting banter: what makes it rewrite itself (on top of 0075/0076). scout_banter.pending something worth new jabs happened since the last generation scout_state.banter_on_edits the crew's… |
| `0078_drop_ai_banter.sql` | Crowd scouting's AI banter is gone (0075-0077): the roasts and memes are now a hand-written bank filled in from the live numbers in the browser (src/lib/roastBank.ts). Remove what the AI version… |
| `0079_fantasy.sql` | Fantasy league ("My Team"): pick 3 players from different teams within a budget, one of them captain (points ×2). Prices come from Crowd scouting (0071): 4 credits for the lowest-rated player up to… |
| `0080_guide_tweaks.sql` | Guide content: a player from either team hosts the lobby (not the admin); the What to bring list drops the mousepad and headset. |
| `0081_fantasy_price_points.sql` | Fantasy points scale with price: a player scores their team's points × their price (the captain ×2 on top). Before, every player on a team scored the same, so the smart pick was always a strong… |
| `0082_fantasy_price_spread.sql` | Wider price spread: 3 to 15 credits, spread evenly by the crowd's order (rank), so one very low rating no longer squeezes everyone else into a few prices; unrated players cost 9 (the middle). The… |
| `0083_fantasy_team_names.sql` | Fantasy: every team is public from the start (anyone can see who picked whom, before the lock too), and every team has a name (2 to 30 characters, asked for when you save; kept when you change your… |
| `0084_fantasy_live_prices.sql` | Fantasy prices move with Crowd scouting until a price lock (fantasy_state.prices_lock_at), then freeze. While they move, a team that was within the budget when it was saved can end up over it: the… |
| `0085_one_price_lock.sql` | One lock for the crowd's ratings and the fantasy prices. Fantasy prices move with Crowd scouting while the scouting report is open; locking the report freezes them on the spot (and the crew's Undo… |
| `0086_sim_crowd.sql` | The simulator's test crowd: test spectators who do what real ones do, through the same functions and rules (each action runs as that person, so every check a real phone meets applies to them too)… |
| `0087_login_passes.sql` | QR sign-in: an admin shows a spectator a QR code on their screen; the spectator scans it with their phone and is signed in to their existing account, without going through Discord again. login_passes… |
| `0088_qr_signin_guides.sql` | "What to bring" (site_pages 'players') tells people about the sign-in QR (migration 0087): signed up before but can't get into the app? Ask an admin for your code. |
| `0089_community_players.sql` | The Pakistani community list on the aoepak.com front page: every player with the Pakistani flag on aoe2companion (an admin syncs them from their browser), plus players of Pakistani origin an admin… |
| `0090_players_can_stake.sql` | Players may stake Indy Coins on predictions about their own series (and the show match), like anyone else: the "You play in this series" check from 0054 is gone. Everything else about a stake is… |
| `0091_community_sync_for_all.sql` | The aoepak.com players page: anyone can update the ratings (Sync everything), not just admins. The button calls the server (apps/hub/server/communitySync.ts), which asks aoe2companion and saves… |
| `0092_team_room.sql` | The Team room (/team-room, pages/TeamRoom.tsx): each team's private space in the app before and between matches. The intel on every opponent comes from public data (drafts, the game log); what's here… |
| `0093_cabin_map_pick.sql` | The cabin Action screens (/cabin?team=A&screen=action, pages/Cabin.tsx): after each game the team that lost picks the next game's map on its Action screen, from the set's drafted maps not played yet.… |
| `0094_competitive_intel.sql` | Competitive intelligence (pages/Cabin.tsx, server/intel.ts): what the cabin screens and the team books' QR codes show about the opponent beyond the event's own games. ladder_intel one row: every LOS6… |
| `0095_staff_can_win.sql` | Crew and admins can win too (December 2026): they bet, vote and play like everyone else, and the coin champion prize is open to them as well. Before, coin_standings and coin_standings_staff… |
| `0096_draft_advice.sql` | The AI draft coach (pages/Draft.tsx, server/intel.ts {do: "draft"}): advice for a captain's next ban or pick in the map draft, then in the civ draft (with the maps that draft gave). One row per set… |
| `0098_game_notes.sql` | The broadcast crew's notes on a game: the unique strategy that changed it, or anything exceptional, in up to 4 short lines with a few tags. The crew and admins write them in the Game log (or through… |
| `0099_draft_next.sql` | One captain link for a set's whole draft. Starting a set's draft makes its map draft and its civ draft together; the map draft row points at the civ draft (next_draft, an aoe2cm draft id), so the… |
| `0100_caster_two_rounds.sql` | Best caster in two rounds (0055 had one vote, top two won). Round 1: everyone votes for the best caster. Once the crew has revealed it, they start round 2: a separate vote for the runner-up, with the… |
| `0101_draft_coin_toss.sql` | The draft's sides come from a coin toss at Start draft (not the crowd-scouting seeds): the winner is the host (Team A). Kept on the draft so the draft room can say who won it. Null: no toss (older… |
| `0102_toss_fights.sql` | The toss fight: before a set's draft, one player from each team plays a Wehle Warriors match (/fight); the winner chooses to be the host (Team A: first ban, first civ) or the guest (picks the first… |
| `0103_fight_sounds.sql` | Wehle Warriors sound settings: the sound board (/fight?sounds) lets staff replace any sound with an upload, trim it (start, cut), set its volume, and choose which sound and voice line each fighter's… |
| `0104_pc_setups.sql` | PC setup: which player has their own setup (their account logged in, hotkeys and settings) on which cabin PC, so anyone can play in either cabin. The crew track it on the dashboard's "PC setup" tab… |
| `0105_toss_fight_disputes.sql` | Toss fights: say when the two fighters' results disagree (the fight page then tells them the crew will settle it, instead of offering host/guest), and refuse a choice on a disputed fight with a… |
| `0106_cabin_toss.sql` | The cabin's Action screen plays the toss fight for its team: with its cabin key (cabin_keys, 0093) it gets the toss fight token of its side in its set (Cabin A = side a, the set's Team A when the… |
| `0107_sim_game_notes.sql` | The simulator's instant skip (lib/simInstant.ts) writes made-up crew notes on the games it fills in, so a simulation now keeps a copy of the game notes too, and End puts them back exactly (real notes… |
| `0108_seat_order.sql` | Who sits where in a cabin. Players use the middle three of the cabin's five PCs: the captain (the team's best) in the middle seat (its webcam carries the team's voice), the second best on the… |
| `0109_series_tiebreak.sql` | A one-game decider between group teams level on every rule (points, head-to-head of two, map difference, maps won), kept on the Grand Final's row: { "order": [team numbers, the decider's winner… |
| `0110_playoffs.sql` | Playoffs (20 Dec 2026): the top 5 of the group go on. Tiebreaker 4th v 5th, semi-finals 1st v the tiebreaker's winner and 2nd v 3rd (all best of 3), then the Grand Final (best of 5) between the semi… |
| `0111_coins_bonus_all.sql` | Credit everyone (20 Dec 2026): staff give every profile the same number of bonus Indy Coins in one go (Live → Graphics → Indy Coins for everyone). One 'bonus' ledger row per profile; returns the row… |

Add a line here with each new migration (see `docs/ARCHITECTURE.md` → Working on it).
