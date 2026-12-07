// The role guides' text, kept once: the printed Show & Role Guides (/guides, pages/Guides.tsx) and the
// help wiki (the casting page, the crew's role guides page, the referee page) both read it from here.
// Each section is "## heading" + bullets. `link` turns a hub path into a link: the PDF prints the public
// address, the wiki a link on this site. Pure (no browser imports): server/assistant.ts reads the wiki.
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../lib/coinRules.js";

export type Link = (path: string) => string;
/** Wiki links: "{site}/casters", linked within the site. */
export const wikiLink: Link = (p) => `[{site}${p}](${p})`;
/** "## x" → "### x", so a guide's sections sit under a heading of their own in a wiki page. */
export const demote = (md: string) => md.replace(/^## /gm, "### ");

/** Who does what: [role, help page, what they do, where they work]. */
export const ROLES: [string, string, string, string][] = [
  ["Admin / referee", "org-referee", "Runs the event. Hosts lobbies, rules on disputes, handles drops and restores. Final word on everything.", "Dashboard (full)"],
  ["Overlay operator", "on-air", "Drives OBS from the dashboard: scenes, graphics, replays, clips, polls, the game log.", "Dashboard → Live"],
  ["Observer", "roles", "Moves the camera in the game (in-game spectating or CaptureAge) so viewers see the action.", "Observer PC"],
  ["Casting manager", "casting", "Decides who casts each match, avoiding clashes with their own games.", "/casting"],
  ["Casters", "casting", "Talk the viewers through the drafts and the games. Mute themselves when needed from the phone remote.", "/casters · /remote"],
  ["Players and captains", "players", "Draft, play, report problems the right way. Captains run their team's draft.", "Your draft shows on Home in the app"],
  ["Spectators", "start", "Follow the scores, vote in polls, share crowd photos, vote for the best caster.", "/public"],
  ["Indy Coin players", "predictions", "Spectators who stake coins on predictions; the top one wins a prize.", "/public → Predictions"],
];

/** One match, start to finish: [when, what, details]. */
export const TIMELINE: [string, string, string][] = [
  ["During the previous match", "Drafts", "The next two teams' captains do the map and civ drafts on their phones (the draft shows on Home in the app for both teams). Strategy is planned before the draft starts: every turn is 30 s; the map draft takes up to 3 minutes and the civ draft up to about 11 (17 in the Grand Final)."],
  ["−15 min", "Setup window", "The previous match is over. Interviews on stream while the next teams sit down, log in and set up."],
  ["0:00", "Versus, then the draft talk", "Versus scene, then the casters talk through the draft for 5 to 15 minutes (Draft scene, then the Line-up for game 1)."],
  ["Game 1", "Live game", "Game scene. Instant replays of big fights; good moments saved as clips."],
  ["After each game", "Replay and highlights", "The best moment as a replay, the casters' recap, then a loop of that game's highlights while the lobby is made for the next game. Line-up for the next game."],
  ["Games 2 and 3", "Same again", "Game 3 only if it's 1–1. The Grand Final is a best of 5."],
  ["After the match", "Result and interviews", "End series, MVP vote, standings. Interview the winning team, then the losing team, while the next teams set up. Then the next draft talk."],
];

export const GUIDE = {
  setup: (link: Link) => `
## Pictures
- The **observer PC** spectates the live game; its screen is the **Game** source in OBS.
- The **stream PC** runs OBS and the dashboard. The overlay operator puts scenes on air; overlays (scoreboard, versus, line-up, replays, polls) sit on top.
- The casters' desk has a **screen with the live program feed** (what viewers see, in real time), so they talk about what is actually on air.

## Sound
- The **casters' mics** go into the stream PC's mixer, and from there to the stream.
- The **crew headphones** (observer, operator, admin) hear the casters, so the observer can follow what they talk about and the operator knows when to cut.
- **Players never hear the casters or see the stream.** Keep the speakers and the casters' screen out of the players' sight and earshot.

## Small screens
- **Casters' tablet**: ${link("/casters")} (no sign-in) shows the match, records and cues from the operator.
- **Phone remote**: ${link("/remote")} for instant replays, clips and muting the casters' mics.
- **Venue TVs**: ${link("/tv")} full screen, for the room.

## Before the first match
- OBS connected (status pill **All good**), replay buffer on, caster mics moving in the mixer.
- Observer signed in to the game and able to join a lobby as a spectator.
- The casters' screen shows the program, the tablet shows the match.
`,

  clips: () => `
## Two kinds of clips
- **Instant replay** (**R**, or the phone remote): the last 10, 20 or 30 seconds, played on stream right away, then back to the game. **Shift**+**R** for slow motion.
- **Save a clip** (**H**): keeps a good moment (a raid, a big fight, a comeback) without showing it. Star the best ones: they make the after-game highlights loop and the end-of-day highlight reel.
- **Good play by…** on a clip: pick the team (a team play) or the player who made it. Their clips build up into a showcase reel over the event, for the Grand Final. A player's clip counts for their team too. Copilot can do it: "tag the last clip as a good play by Nadir".

## Timing
- A best of 3 takes about 2 hours, with a 30-minute break before the next match.
- If the show runs late, the dashboard's **Run of show** bar says how far behind, and **Push back** moves the rest of the day on the schedule.
- The draft is never what makes a match late: it is done during the previous one.
`,

  operator: () => `
## The easy way: Show flow
- **Live → Show flow** walks you through a whole set one button at a time: the big button is the usual next move, with a few other choices under it.
- **Space** presses the big button, **1** to **4** the other choices.
- Before each set, the **Pre-show check** turns green when the mics hear sound, the scoreboard shows the set, its casters are named and its drafts are started.
- **Player card** buttons put a player's card on stream for 12 s; **Head to head** and **Tonight's scenarios** are choices before a set, **What just changed** after one (Graphics → Standings scene and Teams scene have every view and **Rotate views**; Head to head, Team profile and Player leaders are on the **Teams** scene).
- The Replays panel stays on the right; **R** and **H** work there too. **Showcase…** plays a team's or player's good plays, or every clip of a set or one game (once, or on a loop).
- **Automatic** shows the who-wins prediction (opens by itself when a game starts, 60 s) and the payout (its result on stream for 30 s).
- The sections below are the same steps by hand.

## Before each match
- **Live → Match → Series → Put on scoreboard** for the next match.
- **Starting Soon** or **Break** with a countdown, then **Versus** when the teams are ready.
- Game ready to launch: **Start game N** opens the line-up form (map, every player's civ, flank or pocket). **Save line-up and start game N**: the game starts and the **Line-up** scene shows the matchup.
- **Who wins the series?** prediction (pops up on every phone).

## During a game
- Saving the line-up started the game: clips belong to it, and **Who wins game N?** opens by itself for 60 s.
- **Game** scene; **Team A/B · In game** (that team's three faces, its back cam and its comms), **Wall View** and **Full Camera** for moments.
- **R** instant replay, **H** save a clip. Watch the monitors after every switch.

## After a game
- **Record game N** with the winner: it pays out the game prediction, and the result shows on stream for 30 s. The score only changes through the game log.
- Replay the best moment, then the **Casters** scene, then **Loop** that game's clips. **Clip sound** is off by default: the casters talk over the highlights.

## After the match
- **End series**, open the **MVP vote**, then the Standings scene on **What just changed** (Show flow offers it), then the table.
- For the break, **Rotate views** (Graphics → Standings scene) plays the table, the Road, the results grid and more by itself.
- **Full Camera** for the interviews (lower third with the name), winners first.
- **Show flow** always says what to press next, from Doors open to End of day; On air, Match and Graphics are the full controls.

## Look and cues
- The top bar switches the overlay look (**v1** classic, **v2** with the video backgrounds).
- **Graphics → Caster cues** sends a line to the casters' tablet ("30 s to break").
`,

  observer: () => `
## Setting up
- Join each lobby as a **spectator** (a player from either team hosts). With **CaptureAge**, open the live game in it; either way your screen is the **Game** feed.
- Full screen, game UI tidy: the stats bar visible, chat hidden, no personal overlays (Discord, notifications) on this PC.
- **CaptureAge offsets** (Settings → **Casting** tab), so the minimap and the score make room for the stream's cameras. Set these on the observer PC before the first game:

  | Setting | Value |
  |---|---|
  | Overview top offset | 0 |
  | Dashboard offset | 0, 0 |
  | Score offset | 300, 0 |
  | Minimap offset | 115, -464 |
- Headphones on the **casters' audio**, not the game's own sound only: follow what they talk about.

## While the game runs
- Show the **fight**, then the **reason** for it (the raid, the push), then the result. Don't flick between bases every second.
- In the Dark and Feudal Age, rotate between the three matchups (flank vs flank, pocket vs pocket). From Castle Age on, follow the army that moves.
- Use the **player view / score panels** in calm moments, so the casters can talk about the economy.
- When a casters' topic comes up ("look at his eco"), go there.

## Replays and clips
- Shout "**replay!**" to the operator after a big fight, or press **Instant replay** on the phone remote yourself.
- Saw a good moment that's not worth a replay now (a clever raid, a comeback)? **Save a clip**: it goes into that game's highlights.

## When a game pauses
- On a drop or a pause, **look away from the bases**: the stream shows the casters or a break screen until the game is restored. Never show a restored map before the players have it.

## Never
- Talk to players about the game, or let them see your screen.
- Leave the observer seat during a game without someone covering.
`,

  casters: (link: Link) => `
## At the desk
- The **screen** in front of you is the live program: talk about what viewers see.
- The **tablet** (${link("/casters")}, no sign-in) has the match on air, the **scene on air**, what's running now and what's next, the open prediction, **talking points** (what's at stake for the Grand Final, earlier meetings, streaks, best civs), both rosters with their records (tap a name for the player card), civ win rates, the series so far and **cues** from the operator.
- Your **phone**: ${link("/remote")} (sign in). Instant replay, Save a clip, and **Mute casters** for a cough or an off-air word. Unmute when done: the dashboard shows "Casters muted" until you do.

## The flow of a match
- **Draft talk** (5 to 15 minutes): the map picks and bans, the civs, who plays what, what each team is likely to do.
- **The game**: call the action; let the replays breathe; the observer listens to you.
- **After each game**: a short recap over the replay and the highlights loop.
- **After the match**: the interviews, winners then losers.

## The big screens to talk over
- **Tonight's scenarios** (before a set): who goes into the Grand Final or out with which result. Read one line, then ask your co-caster what they expect.
- **What just changed** (after a set): lead with the **biggest swing**, then who went up or down the table.
- **Road to the final**: "In with 2 more wins" is the **clinch number**: win that many of the sets left, any score, and they're in whatever anyone else does. "In if they win out" means every set left.
- **Team profile** and **Player leaders** (the Teams scene) and **Records**: good while a team sets up or during a pause.

## Good casting
- Two casters: one calls the play, the other explains why. Hand over with a question.
- Say team and player names often; viewers join halfway through.

## Best caster award
- Everyone who casts a match is a **caster**, and is up for the **best caster** and **runner-up caster** awards.
- Two separate votes: first for the **best caster**, then for the **runner-up** (the best caster is out of that one). Every signed-up player and spectator votes once in each, never for themselves. Results are shown at the prize ceremony.
`,

  castingManager: (link: Link) => `
## The casting desk
- Open ${link("/casting")} (signed in), or the **Casting** button at the top of the app. Every match is listed in running order, with its time and teams.
- **Add a caster** from everyone who has signed in to the hub. Two per match is ideal; one works.
- Remove one with the cross; **Undo** puts them back.

## Conflicts
- **Plays in this match**: that person is a player in it. Pick someone else.
- **Plays right before / right after**: they would have to run from their station to the desk. Allowed, but avoid it when you can.
- Conflicts update by themselves when teams are published or the schedule moves.

## What it changes
- The casters' names appear on the schedule, the match cards and the **caster names** overlay when the match goes on air.
- Everyone on the desk gets the **phone remote**, sees their matches on Home in the app, and becomes a candidate for the best caster award.

## Checklist
- Every match has casters for the whole day by the morning.
- The Grand Final gets your two strongest casters, and neither of them plays in it.
- Tell each caster to be at the desk 15 minutes before; their matches are on Home in their app.
`,

  admin: () => `
## Lobbies
- Host every lobby with the settings from the rules; check every player's civ against the draft before launching.
- The game starts on the dashboard when its line-up is saved: tell the operator the moment the lobby launches.

## A game started by mistake
- Lobby bug, a drop while loading, a wrong setting: on the dashboard's series clock, **Cancel** removes that game's start, **Restart** starts its timer again from now.
- A game ended by mistake: **Resume game N**.
- Remake the lobby with the same civs and positions. No penalty.

## A drop mid-game
- Everyone pauses at once. Go to the stations; nobody looks around the map while paused.
- Close the game together, under your eye. The stream shows the casters or a break screen.
- **Restore** from the save. Can't be restored? You decide who was clearly ahead (army, economy, score, map control). Neither clearly ahead: replay the game.
- In the first 10 minutes, before any real fight: restart with the same civs and positions.

## Slinging
- Sending resources is only allowed once the **sending player is in the Imperial Age**.
- An earlier sling: pause, then decide with **both captains**, by how much it changed the game (from no action to the game going to the other team).

## Drafts
- A pick is final: a wrong click, a random civ or a timed-out turn is **not redone, even if both teams agree**.
- Restart a draft only for a technical failure of the draft site itself.

## Override
- Any rule can be overridden by the admins in special circumstances; anything the rules don't cover is your call. Write down what you decided and why.
`,

  players: () => `
## Before your match
- Be at your station **15 minutes before your match**: log in, plug in your gear, check your settings.
- Not signed in to the LOS6 app on your phone? Ask an admin for your **sign-in QR code** (scan it, no Discord needed): your draft and matches show on its Home.
- The **draft happens before that**, during the previous match. When it's ready, it shows on **Home** in the app for everyone on both teams: the captain opens it.

## The draft (captains)
- Open **your own** team's draft (not the other captain's). **Map draft** first: all ten maps, bans and picks (three bans and one pick each in a best of 3), then the draft picks game 1 at random from the last two (the show match: Arabia is game 1, one ban and one pick each). Then the **civ draft**: two bans each, then a pick for every player in every game (9 each in a best of 3, 15 in the final, 12 in the 4v4 show match), in a snake.
- **30 seconds a turn.** If time runs out, the site picks at random and it stands.
- **No redo** for a wrong click or a random civ, even if the other team agrees. Plan with your team before you start.
- Before each game, tell the crew who plays which civ and who is pocket.

## In the game
- Sending resources to a teammate only once **you** are in the Imperial Age.
- A drop: **everyone pauses**; hands off, eyes off the map; the admin restores the game.
- Up to 5 minutes of pauses per team per game, for technical problems only.

## Conduct
- No stream, no casters, no outside help at your station.
- Respect opponents, casters and staff. The admins have the final word.
`,

  spectators: (link: Link) => `
## Following
- ${link("/public")}: live score, schedule, standings, teams, the food plan.
- Sign up in the hub to vote, predict and share crowd photos (approved photos go on the venue TVs).
- **Can't get back in?** Ask an admin for your **sign-in QR code**: scan it with your phone camera and you're in your own account, no Discord needed.

## Indy Coin
- Everyone starts with **${START_COINS.toLocaleString()} Indy Coins**: just for fun, never real money.
- **Polls** (MVP, best moment): voting earns ${VOTE_REWARD} coins.
- **Predictions** (who wins): stake coins before the window closes (it locks when the game starts). If you called it, you split the whole pot by stake, plus ${HOUSE_BONUS} from the house (${FINAL_JACKPOT.toLocaleString()} on Grand Final predictions).
- Below ${COMEBACK} coins? You are topped back up to ${COMEBACK} once a day.
- The **predictor of the day** gets ${PREDICTOR_BONUS} bonus coins.
- You can stake on your own matches too.

## Fantasy league (My Team)
- ${link("/fantasy")}: pick **3 players from 3 different teams** within **27 credits**, name your team, and make one player your **captain** (points ×2).
- Prices (3 to 15 credits) come from the crowd's ratings in Crowd scouting and move with them until Crowd scouting locks (Fri 27 Nov at the latest), then freeze; a team pushed over the budget must be fixed or it scores nothing. A player scores **their team's points × their price**: +3 a map won, +2 a series won, +1 more for a 2–0, +3 for beating a team the crowd rated higher.
- **50 Indy Coins** for entering; the top 3 win **300 / 200 / 100**. Change your team as often as you like until the first match, then it locks for the whole tournament. Every team is public.
- Players can enter too, and pick themselves.

## The coin champion
- At the final whistle the coins freeze; the top balance wins the **coin champion** prize. Ties: more right calls, then who got there first.
- Open to everyone signed up: spectators, players, crew and admins.

## Best caster
- Two votes: first the **best caster** of the event, then, once that's revealed, a separate vote for the **runner-up** (the best caster is left out). One vote each time, never yourself. Both win prizes at the ceremony.
`,
};
