// Help pages for the broadcast crew (also the dashboard's Help tab, in this order).
// Keep labels the same as on screen.
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../lib/coinRules.js";
import { EVENT } from "../lib/event.js";
import type { HelpPage } from "./types.js";
import { demote, GUIDE, TIMELINE, wikiLink } from "./roleGuides.js";

export const CREW: HelpPage[] = [
  {
    slug: "crew-job", audience: "crew", title: "Your job and first sign-in",
    summary: "What the crew does, who can do what, and signing in for the first time.",
    keywords: "role observer stream operator photographer crew admin sign in first time badge invite link join",
    body: `
You run what the world sees of League of Shaheens VI: the stream, the replays, the screens at the venue, and the photos and videos. ${EVENT.days.length} days at ${EVENT.venue.name}, ${EVENT.city}.

## Your job
There are two of you, and you both do everything. Swap every few hours so nobody burns out.
- **Observer:** moving the in-game camera so viewers see the action.
- **Stream operator:** switching scenes, running replays, keeping the scoreboard right, opening polls.
- **Photos & video:** capturing the event for the stream and the after-movie.

Usually one of you sits at the streaming PC (observer + scenes) while the other runs the dashboard from a laptop and shoots photos between games.

**You can** run the whole broadcast: scenes, replays, overlays, scores, drafts, polls, the venue TVs, OBS setup, teams, names and photos, schedule, sign-ups and the checklist. **Admins only:** Users (roles), the Event fund and prizes, Food & stay, and the tournament reset.

## First sign-in (once, before the event)
1. The organiser sends you an **invite link** (on WhatsApp). Open it on your laptop.
2. Press **Continue with Discord**. You land on the dashboard straight away with a green **Broadcast crew** badge, and a short **tour** shows you around (start it again from Settings or **?**).
3. Coming to the venue? Fill in your sign-up from the menu (**My sign-up**), so you're counted for food and seats. Not attending? **Not attending, hide this** removes the reminder.

No link? Sign in at **{site}**, fill in the short form (pick *Spectator*) and send your Discord name to the organiser. When they set your role to **Broadcast crew**, the dashboard opens by itself: no need to reload.

Use a laptop or PC. The dashboard works on a phone (Match and Graphics especially), but it's cramped.
`,
  },
  {
    slug: "crew-morning", audience: "crew", title: "Every morning, before the first match",
    summary: "The daily checklist. Ticks reset tomorrow.",
    keywords: "checklist morning daily ready check before show",
    body: `
Start with the **status pill** in the top bar ("All good" / "2 to check"): click it and it checks most of this for you (OBS, overlay sync, stream health, scenes, replay buffer, disk space, cameras, audio, teams, the data check, next series) and says what to fix. Tick as you go; the ticks reset tomorrow.

- [ ] Streaming PC on, game and OBS open, LOS6 Connector window open (don't close it).
- [ ] Live tab: the top bar says OBS connected. If not, click Connect next to the OBS PC.
- [ ] Overlays synced (the status pill doesn't say Overlays offline).
- [ ] Replays: the replay buffer is on. If it's off, click Start.
- [ ] Cameras: every camera shows a picture. Phones on chargers, Wi-Fi on.
- [ ] Mixer: talk into each caster mic and watch it move. Team comms on the Team A/B scenes. LOS6 Game Sound moves on the Game scene; Desktop Audio stays muted.
- [ ] The small Pakistan-time clock shows in a corner of every scene and isn't covering anything (Graphics → Clock).
- [ ] Schedule tab: today's times are right. The Run of show bar on Live reads them.
- [ ] Live → Match: the right series is on air (Put on scoreboard), score 0 – 0, and its game log is empty.
- [ ] Automations: only the ones you want today are On. Press Test on any you haven't seen run.
- [ ] Each venue TV shows its own link full screen (F11): /tv?screen=1, /tv?screen=2 (Graphics → Venue TVs → Copy link), with the right time and the list you want today.
- [ ] The casters' tablet shows /casters (no sign-in) with the match on air or up next.
- [ ] Settings → Event-day mode on (hides the setup-only tabs).
- [ ] Teams → People: every player has the name we call them by, and a photo if they sent one.
- [ ] Setup → Data check says All good.
- [ ] No **Simulation running** in the Ready check (red) and the Live row doesn't say **Simulation on**. If it does, someone left a rehearsal on: Live → Simulator → **End and put everything back**.
- [ ] Graphics → Standings scene: **Rotate views** is the way you want it (off, or the views for today's breaks).
- [ ] Yesterday's last checkpoint is there (Live → Simulator → Checkpoints, e.g. "End of day 1"). If not, an admin saves one now, before the first match.
- [ ] Using a Stream Deck or macro pad? Press each button once and check it does the right thing (? → Change keys).
- [ ] Cut between two scenes once to check the transition plays.
- [ ] Camera batteries charged, memory cards empty, yesterday's files backed up.
`,
  },
  {
    slug: "dashboard", audience: "crew", title: "The dashboard",
    summary: "Top bar, status pill, Waiting for you, Run of show, Show flow and Full controls, Settings, Undo, Offline and Resume.",
    keywords: "top bar status pill bell waiting show flow guided steps next step run of show settings undo recent activity offline resume reload command box ctrl k features event day",
    body: `
## Top bar
- **On air** with a timer = you're streaming. **Go live** / **End stream** are only for when the organiser says so.
- The **status pill**: **All good**, **2 to check** or **1 problem**. Click it for the connections (OBS, overlays), stream health (PC, encoder, network, disk) and the Ready for show list. Real problems get a red pill of their own: Overlays offline, a struggling stream, or a blinking **Caster mics silent / muted** (check it straight away).
- The **bell** (Waiting for you): a game to record, crowd photos to approve, an MVP vote to open, a prediction to pay out, a set that's late, the predictor of the day to crown. Each has a button that takes you there.
- **Ctrl K** is the command box: type "start game", "clip 30", "export", a tab or a schedule item, and Enter.
- **?** lists every keyboard shortcut (and lets you change them). **Recent** lists the changes you can still undo. **Activity** shows who changed what on every dashboard. **Copilot** opens the assistant.

## Run of show
The bar at the top of Live reads the **Schedule** tab: **On time** or **12 min behind**, what's on now and next, and a heads-up before a break runs over. **Push back 12 min** moves that set and the rest of today on the Schedule (asks first; Undo works; nothing changes on stream).

## Show flow
**Live → Show flow** runs a set as one guided path (its tab is off by default: turn it on in **Settings → Show flow tab**; without it Live opens on **On air**): one big button for the usual next move, a few other choices, the scenes that fit, and the Replays panel on the right. The whole walk-through: [Running a set with Show flow](/help/show-flow).

## Sound: every scene in one grid
**Live → Sound** has one row per scene and one column per OBS audio input, so you can set every scene's sound without opening each one:
- **Transition**: how the scene comes on air: **LOS6 Stinger** (the default), **Fade** or **Cut**. To and from **Replay** it's always a plain cut, whatever is set (replays need it).
- **Fade**: how long its sounds take to come up and go down on a cut to it (none, 0.5 to 3 s).
- **Caster mics / Game sound / Music**: each role live or off on that scene (the same as the scene's own settings).
- **Each input**: a faint icon follows its role; click to make it **always live** or **always muted** on that scene (click again to go back). The box next to it is its **level** in dB on that scene (e.g. music at -8 on Starting Soon, -22 on Break); empty leaves the fader alone.
- Column headers: the input's role, its live level, and **Every scene…** to set it everywhere at once. The **All…** menus set every scene's transition or fade.
- Each row: ▶ puts it on air, **?** says exactly what would change if it went on air now, ↺ puts it back to the defaults. The scene on air is highlighted; a change to it applies at once.
- **Worth a look** at the top warns about things like no caster mic on Casters, music under a game scene, or Desktop Audio set live (Discord on stream).
Every change has Undo and is shared with every dashboard. Copilot can do it too ("music at -20 on Break", "fade 1 s on every scene", "cut into Standings").

## Show flow and Full controls
Everything usual happens in **Live → Show flow**: from **Doors open** to **End of day**, one big button for what's next. **On air**, **Match** and **Graphics** are the **Full controls**, for special needs (a scene the flow doesn't offer, the mixer, fixing a result, a TV list); each has a **Show flow** button back.

## Undo
Every button that changes something shows **Undo** at the bottom for a few seconds; \`Ctrl\`+\`Z\` (when you're not typing) undoes the latest. **Recent** in the top bar keeps the last 8. Only two things can't be undone: deleting a poll and the tournament reset. Undo lives on the dashboard you're using.

## Settings
Bottom of the sidebar. **This dashboard**: Event-day mode, ½ speed replays, the look, keyboard shortcuts. **Everyone**: Mics follow scenes, Live game in the corner, the clock, the caster mic, and **Features** (switch off what this event doesn't use; it disappears everywhere, nothing is deleted). **Event data**: Export everything, Results card.

## Offline and reloads
- A red **Offline** bar: the internet dropped. Keep working; changes are **held** and sent when it's back (green "Back online: 2 held changes sent"). OBS and the stream keep running. A change held over 3 minutes gives up with a message.
- Page reloaded mid-replay? A bar offers **Back to Game**. Half-filled Record form? **Continue** reopens it.

## Help
Every card has a **?** that opens its help page here. The whole wiki is at **{site}/help**.
`,
  },
  {
    slug: "on-air", audience: "crew", title: "Live → On air: scenes, replays, audio",
    summary: "Scenes, instant replays (½ speed, the corner), clips and loops, cameras, the mixer, the phone remote.",
    keywords: "scene obs replay instant clip highlight loop slow motion corner pip mixer audio mic cameras phone remote keys scene settings panel pane per scene mute preset",
    body: `
Everything OBS. Without OBS connected it shows how to connect.

## Scenes
One click puts a scene on air. With **Mics follow scenes** on, each scene sets the right mics. Keys \`1\`–\`9\` are the first nine scenes. Look at the **Monitors** after every switch.

**Each scene's settings, on the right.** Putting a scene on air also opens its panel on the right (switch that off with **Settings open with the scene**); the gear on a scene opens it without going on air, and **⚙ <scene>: settings** in the Live bar opens the one on air from any part (Show flow too). In it:
- **On screen**: that scene's own settings, the same cards as in Graphics: Standings and Teams their views and rotation, Versus the teams and **Replay intro**, Draft the drafts, Starting Soon / BRB / Break the countdown, Casters the names, Game the scoreboard, lower third and clock, Champions the reveal. **Preview the graphic** shows what's on that screen.
- **Audio on this scene**: caster mics, game sound and music live or muted when it's on air, and any single input set to **Always live here** or **Always muted here** (e.g. the crowd mic only on Champions). Saved for every dashboard at once and used on every cut to that scene; **Back to the default** undoes it.
- **Mixer now**: mute and levels, on the spot.

## Replays
- **Instant replay** 10 / 20 / 30 s (\`R\`): saves the last seconds and plays them on the Replay scene, then cuts back. \`Shift\`+\`R\` = slow motion.
- **½ speed**: replays run in slow motion. **Live game in the corner**: the live game shrinks into the top-right corner (tagged LIVE) while the clip plays, then grows back. **Casters camera in the corner**: the casters' camera takes that same corner instead (tagged CASTERS); turning one on turns the other off.
- **Save a clip** (\`H\`): keeps the moment without playing it. Clips are grouped by game; star the best ones.
- **Loop** plays a game's clips over and over until **Stop** or someone cuts away. Clips follow each other without black frames.
- **Good play by…** on a clip tags the team or the player who made the play (**Good plays** lists them). The tags build each team's and each player's showcase reel for the Grand Final. Undo takes a tag back.
- The replay buffer must be on (Replays → Start). Replays only cover what happened after it started.

## Cameras and audio
**Cameras** shows each camera's picture, grouped by room: Cabin A, Cabin B, Room 3, the Casting room and the Lounge. Each spot (Desk, Team A Cam, Warm-up…) lists the cameras by room: tap one to put it there. The **Mixer** has a level bar per channel: talk and watch it move. Discord or Windows sounds on stream? Mute **Desktop Audio**.

**The kit: 12 cameras.** Each cabin has four: the **wall cam** (its one room camera) and a webcam on each player's monitor (A1–A3, B1–B3, on the middle three PCs). Then the Room 3 cam, the casters cam, and in the lounge the crowd Insta360 and the roaming cam. Their names start with the room ("Cabin A · Wall cam", "Cabin B · Seat B2"), so OBS lists each room's cameras together as **LOS6 Cam · Cabin A · …**. Where each one stands, and which way it looks: **Venue plan**. Setup → **Load LOS6 camera kit**, then **Rebuild**.
- **Wall cams and Wall View**: one camera in each cabin at the door end of the glass, against it and looking along it, both at the same height and zoom; turn each so the glass sits on the edge of its picture (Cabin A: the right edge, Cabin B: the left). The camera **Both cabins · Wall cams joined** puts the two side by side at full size, one wide picture (3840 x 1080, nothing cut) with a soft warm glow where they meet, and a thin gold frame round it. It's the picture in **Wall View**. The glow: Setup → Cameras → that camera → **Glow width** (0 to 15%, in quarter steps), **Glow strength** and **Glow colour**. **Wall View** frames it in gold with each team's crest and name above its side, the LOS6 mark on the join and the series score below (from the scoreboard). The wall cams are also the default on **Team A Cam / Team B Cam** (Casters + Teams).
- **Sample pictures**: every camera shows a drawn, gently moving picture of what it should see from its spot on the Venue plan until its VDO.Ninja feed arrives (and stops moving once the feed is live). A camera set to **Sample picture** in Setup shows only that, so the whole show, Wall View included, can be tried with no hardware at all. A small "Sample view" tag says it isn't the real feed.
- **Wall cams**: one per cabin, at the far end of the glass looking back along it toward the door: the whole team side-on. It's also the cabin's camera for a quick interview (there's no separate back cam). Video only (the comms webcam hears the room).
- **Team A · Room / Team B · Room**: a team's room when they're not playing, for a quick question after a win or a loss: that team's wall cam big (the whole room, the team's name on the frame), the three players' faces beside it, the scoreboard, and the room's voices (their comms webcam). The lower third (Graphics) names whoever is talking.
- **Names on the cameras**: the big camera scenes (Casters + Teams, Wall View) name what you see, and the seat webcams in the Team A/B scenes carry the player's name. The small cameras along the bottom of the game scenes carry no team name, so they keep all their room for the picture.
- The player webcams are **light** (720p, 2 Mbps): they're only shown small, and it keeps OBS's load down. Only the **A2 and B2** webcams send sound: they carry each team's comms. The others send video only, so the voices don't double.
- **Team A · In game / Team B · In game** scenes: the game with that team's three webcams stacked bottom left, the player's name under each, its wall cam bottom right, the middle camera as in Game, and that team's comms. The names come from the line-up (flank, pocket, flank), or from the roster before the line-up is in. Someone sitting elsewhere? **Cameras → Player cams**: pick who sits at that seat (for this series only).
- **Room 3** (behind the counter, next to the casting room): the team playing next warms up there. Its camera is on the **Break** scene. The draft isn't done there: it happens beforehand, each captain in their own cabin so the other team can't overhear, and the **Draft** scene shows both cabins along the bottom (the two wall cams side by side). A best of 5 (the Grand Final) has its own **Draft · Bo5** scene: the five-game list takes that room, so each team's wall cam sits in its own bottom corner, under its bans. Show flow picks the right one by itself; the show match (best of 3) uses **Draft**.

## The phone remote
Open **{site}/remote** on your phone (crew sign-in): big buttons for instant replay, save a clip, replay the last clip, Stop. The phone doesn't need OBS; the dashboard on the stream PC does the work, so keep it open.
`,
  },
  {
    slug: "show-flow", audience: "crew", title: "Running a set with Show flow",
    summary: "The easy way to run a set: Live → Show flow, step by step, with the replays beside it.",
    keywords: "show flow guided steps rail next button choices automatic prediction payout replays pane random drafts rehearsal keyboard space pre-show check player card road head to head",
    body: `
**Live → Show flow** is the easiest way to run a set. Its tab is hidden until you turn on **Settings → Show flow tab** (per dashboard); without it, Live opens on **On air**, which has the scenes, replays, player cards and the same keys. It shows only what's needed right now: one big button for the usual next move, a few other choices, the scenes that fit, and the replays on the right. Everything else is one click away in **On air**, **Match** and **Graphics** (**Full controls**).

It reads where the set really is (drafts, game timer, game log, the scene on air). A reload, a second laptop, or someone pressing buttons in On air or Match never confuses it: it just moves to the right step.

## The screen
- **Rail** across the top: Before · Drafts · Game 1 · Game 2 · Game 3 · Wrap-up. Green tick = done, red = now, crossed out = a game that won't be played (the set is already decided).
- **The step card**: the set and score, what's happening, one sentence on what to do, and the **big button**. Under it, up to four **other choices** for this moment, each with a short hint.
- **Keys**: **Space** presses the big button and **1** to **4** the other choices (the key is shown on each). Change them in Settings → Keyboard shortcuts ("Do the next step", "scene 1-4"), or set a Stream Deck button to send them. Space does nothing while you type in a box or have a button selected.
- **Pre-show check** (in the Before step): the things that must be right before the set goes on air, each green, amber or red with what to do: OBS connected, the scenes built, the overlays in sync, the **casters' mics actually hearing sound** (say something into them), the team cameras in OBS, the **scoreboard shows this set**, its **casters are named** (/casting), its **drafts are started**, and it's the set the **schedule says is due**. It folds up once all are green.
- **Player card**: a button per player of the set on air (also pinned at the top of **Live → On air**, for running the show without the flow). It puts their card on stream for 12 s, bottom left over any scene: photo (if they gave one), team, flank or pocket, record and win rate, the civs they've played with their results, series MVPs. Undo takes it off.
- **Timing**: the set against the schedule, live to the second:
  - **What's running now** (the drafts, game N or the changeover) with its clock and the usual length for this event; it turns red when it runs past it. Before a set: **Starts in** a countdown to its slot (red **Overdue** once it's late).
  - **Set clock**: how long the set has been going, and whether it started on time.
  - **Against the usual pace**: minutes **saved** or **lost** on the parts already finished (each part is also listed underneath with its own saved / lost).
  - **Likely finish**: a range (the soonest if one team wins every game from here, the latest if the set goes the distance) against the slot's end, with a verdict at the top: **Should end on time**, **Runs over only if it goes the distance**, or **Will run over**.
  - The knock-on: the **next set** that day and when it's likely to start, and when **today ends**. Running late? **Push back** in the Run of show bar moves the rest of the day on the schedule.
  - The usual pace comes from the other sets timed so far this event (typical numbers until then), so it gets better as the event goes on.
- **Automatic**: the automations that fire from this step (tick or untick to switch one on or off; Undo works), and the game's **Who wins game N?** prediction with its votes and time left.
- **Scenes**: only the 3 to 5 that make sense now; the one on air is highlighted.
- **Replays** (the pane on the right, always there): instant replay, ½ speed, clip sound, the live game or casters camera in the corner, save a clip, the reel, the clips list with Loop, Play on air, Star and **Good play by…**. **R**, **Shift+R**, **H** work here too.
- Without OBS connected the scene and replay buttons hide, but every match step (line-ups, results, End series) still works.

## A set, step by step
| Step | Big button | Other choices |
|---|---|---|
| **Before** | **Put M3 on air** (scoreboard, teams, colours) | Starting Soon, Break with a countdown, Head to head, Tonight's scenarios (Road to the Grand Final before the final) |
| **Drafts** | **Show the draft** (and **Open /draft** to start them) | Versus intro, Who wins the set? prediction, Head to head, fill in game 1's line-up early |
| **Game N next** | **Start game N** (opens the line-up) | Versus (game 1), loop the last game's clips, Line-up scene, Casters |
| **Game N live** | **Game N over: record the winner** | Back to Game, Team A cams, Team B cams |
| **Game N ended** (not recorded) | **Record game N** | Replay its last clip, Casters |
| **Wrap-up** | **End M3** (finishes the set, the standings move) | Casters, loop the whole set's clips, Road to the Grand Final |
| **After the set** | **Open the MVP vote** | What just changed (after a group set), Break with a countdown, skip the vote and put the next set on air, Standings |

1. **Before:** when the teams are at their PCs, **Put M3 on air**. Starting Soon or a Break with the countdown while you wait.
2. **Drafts:** start both drafts at **/draft** and send the captains their links ([captain's guide](/help/captains)). **Show the draft** puts the Draft scene on air. Game 1 can't start until both drafts are finished; the step says where each one is.
3. **Start game N:** the line-up form opens under the card. Game 1 is dealt at random from the drafts (civs, who plays them, one pocket and two flanks; **Deal again** for another deal). From game 2 it copies the last game's players and positions with the drafted civs not played yet. Check it and **Save line-up and start game N**: the game starts.
4. **Game live:** replays and clips from the pane on the right. The **Who wins game N?** line counts the votes down.
5. **Game over: record the winner:** the same form, pick who **won**, save. The score moves, the prediction pays out, and the next step appears.
6. **Wrap-up:** once a team has won the set, **End M3**, then the MVP vote, Standings and a break.

## The story screens (Standings scene)
**Road to the Grand Final**, **Tonight's scenarios** and **What just changed** are views of the Standings scene, **Head to head** of the Teams scene: the flow's choice switches the view and cuts to that scene in one go (or Graphics → Standings scene / Teams scene: [every view and the rotations](/help/standings-views)).
- **Head to head**: the set on air (or next): each team's place and points, sets and maps won, form, average game length, Grand Final chance and what it needs, their most played civs, best civ, each player's record and civ, their records on the same maps, and every earlier meeting map by map.
- **Road to the Grand Final**: for every team its chance of the top 2, a line showing how that chance moved after each set, the places it can still finish, and **what it needs** in plain words ("Win M7 → into the Grand Final", "Lose M9 0–2 → out", "Win out, and needs Hawks to beat Lions (M12)", "Done on 9 pts · needs Hawks to win M14"). **In** and **Out** are certain. Beside it, **what's at stake** in the next set: each of the four results (2–0, 2–1, 1–2, 0–2) and what it does: who goes through, who's out, whose chance jumps.
- How the chances work: every game is a coin flip, so each set ends 2–0, 2–1, 1–2 or 0–2 equally often (a set already under way starts from its score). With 8 sets or fewer left, every way the rest can go is counted, so "into the Grand Final" and "out" are certain. Earlier it uses 12,000 simulated ways (the footer says which).
- The **Break** scene's corner also shows the sets **later today** with the time each is now likely to start (the set on air, or one that's overdue, pushes the rest back), and **Up next** shows the likely start when a set is running late.

## Showcase reels
In the Replays pane, **Showcase…** lists every team and player with clips tagged **Good play by…** (with how many), and every set and game with clips (**M3 · whole set**, **M3 · game 2**: all of their clips, tagged or not). **Play** plays them all once, oldest first, with the name and "3 of 7" on the Replay badge; **Loop** plays them until Stop. Tag good plays all event and the reels build up to the Grand Final.

## The day, start to end
- **Doors open** (nothing played today, the stream not live yet): the **Ready list** right on the page (OBS, scenes, replay buffer, disk, audio, cameras, teams, the data, yesterday saved as a checkpoint, no simulation left on), and the big button **Go live**. Starting Soon with the countdown first.
- Then each set, as below.
- **End of day** (the day's last set is over): **Save the checkpoint "End of day N"**, then **End the stream**; on the side, **Crown the predictor of the day**, **Copy the day's recap link** and the **Ending** scene. On the last day, Champions and Prizes too.

## What happens by itself
Everything the app does by itself is a **ready-made automation** in **Live → Automations** (switch any off there, or from the flow's **Automatic** row): the who-wins prediction when a game starts, its result on stream after the payout, the victory takeover on the TVs when a set is won, the TVs following the show (Break list, Match on list, What just changed), the Standings views rotating on Break. So don't open a game prediction by hand while one is on (the flow doesn't offer it then).

## Rehearsals: Random drafts
While a [simulation](/help/simulator) runs, game 1's drafts notice has **Random drafts (simulation)**: it finishes the set's drafts with random bans and picks, so you can practise without captains (the simulator's Next does it too). It isn't shown outside a simulation.
`,
  },
  {
    slug: "checkpoints", audience: "crew", title: "Checkpoints: save the event, load it back",
    summary: "Live → Simulator → Checkpoints: save everything under a name (End of day 1), then rehearse from it or, for admins, load it for real.",
    keywords: "checkpoint save load restore snapshot backup day state rehearse rewind undo",
    body: `
**Live → Simulator → Checkpoints** saves the whole event as it is now under a name, and loads it back later. It's the same copy the [simulator](/help/simulator) takes: every series result, the game log, the drafts, the series timers, polls with their votes and Indy Coins, predictor crowns, the coin race, the run sheet's times and the broadcast state. Teams, players, automations' rules and clip files are never touched.

## Save
- Type a name (or keep the suggested one, like "After M6 · Fri 18 Dec, 4:10 pm") and **Save checkpoint**. Saving changes nothing. **Undo** deletes it.
- Good moments: the end of each day, before the Grand Final, before you try something risky, and during a rehearsal at a point you'll want to come back to.
- A checkpoint saved while a simulation runs is marked **simulated**: its results are made up.

## Load
- **Rehearse from here**: starts a simulation and loads the checkpoint into it. Everyone watching sees it, as with any simulation; **End and put everything back** returns today's event. With a simulation already running the button is **Load into simulation**: the simulation jumps to that checkpoint, and End still returns today's event.
- **Load for real** (admins, only with no simulation running): the event becomes the checkpoint. The event as it was is saved first as **Before loading …** (marked *undo point*), so **Undo**, or loading that one, puts it back. Use it to recover from a mistake on the day, e.g. a set ended by accident and recorded wrongly beyond fixing by hand.
- Clips saved after the checkpoint stay in the list after a load.

## Tidy up
The bin deletes a checkpoint (the event isn't changed). Copilot can list, save, load and delete them too ("save a checkpoint called End of day 1", "rehearse from End of day 1").
`,
  },
  {
    slug: "simulator", audience: "crew", title: "Rehearsing with the simulator",
    summary: "Live → Simulator: play whole sets on the real system (drafts, results, timing, predictions), then put the event back exactly.",
    keywords: "simulator simulation rehearsal test practice next play out jump time schedule fake results restore",
    body: `
**Live → Simulator** (the button at the end of the Live row) lets you rehearse on the real system: Show flow, the overlays, predictions on phones, the Timing card, the Road to the Grand Final. It plays sets for you, one step at a time, and afterwards puts the event back exactly as it was.

## Start and End
- **Start simulation** saves a copy of the event as it is now: every series result, the game log, the drafts, the series timers, polls with their votes and Indy Coins, predictor crowns, the run sheet's times and the broadcast state (scoreboard, countdown...).
- From then on everything is **real for everyone watching**: the overlays show it, the who-wins predictions go to phones. So never during the real event, and tell anyone watching the stream that it's a rehearsal.
- While it runs, the Live row says **Simulation on**, the bar stays at the top of Live for every crew member, and the Ready check shows a red **Simulation running**.
- **End and put everything back** restores the copy: results, drafts, timers, predictions and their coins, schedule times and the broadcast state are back to the moment you pressed Start. Clips saved during the simulation are taken off the list (their files stay on the OBS PC). The Crowd scouting and fantasy league switches go back too, and the **test crowd** is deleted with everything it did. Teams, players, automations, settings and real people's scouting answers and fantasy teams are never touched.

## Next, step by step
**Next** does the next thing for the set on air (or puts the next set on air), the way the crew would:
1. Put the next set on air.
2. Drafts: finished with random bans and picks.
3. Game N: a valid line-up (game 1 on the map draft's random map, then drafted maps; drafted civs not played yet; game 1's players and positions dealt at random, then kept) is saved and the game starts. The who-wins prediction opens by itself, as in the real show.
4. The game is over (the flow asks for the winner).
5. The winner is saved: the score moves, the prediction pays out and its result goes on stream.
6. Once a team has won: End series. Then Next puts the next set on air.

Watch Show flow, the overlays and phones between steps. **Play out this set** runs every step until the set is finished; **Play 3 sets** plays three whole sets (good for the Road to the Grand Final).

## Skip to (instant)
**Skip to** jumps straight to any set on the schedule in a second or two, with every unfinished set before it already played: drafts (each team picks by its style), the game log (maps, civs, players, flank/pocket, the loser's map picks), results and made-up crew notes.
- Pick the set and where to stop: **On air, before the drafts**, **Civ draft half way**, **Drafts done, game 1 next** or **Game 1 played**.
- **Who wins the N sets before** opens a list: pick the winner of each set, or leave it Random. **How close** above sets the scores.
- **Crew notes**: each game gets 0–2 notes from templates, written around who won (the winners' strat, the losers' mistake). Each team keeps coming back to its own signature plan, so the cabin screens' intelligence has patterns to find.
- The times are made up back to back, ending now, and the set's schedule slot lines up with them.
- Left out: predictions, polls and the test crowd (use Next for those). End puts everything back, the notes included.

## The controls
- **Who wins the set**: Team A, Team B or Random. **How close**: 2–0 (3–0 in the Grand Final), **Goes the distance** (2–1 / 3–2, in a random order), or Random (every game a coin flip).
- **Game length**, **Changeover**, **Drafts**: how long each part takes.
- **Realistic time** (on by default): each step moves the clock by its length, so a 40-minute game passes in a second and the Timing card, the schedule and the Break screen see real durations. Off: the steps happen in real time.
- **Predictions and polls** (on by default): untick it and the automations stop opening who-wins predictions and polls while the simulation runs, so **Play them** (5 sets, every set left…) goes straight through. Tick it again at any point to try the predictions; ending the simulation turns it back on. Only the simulation: the real show is never affected.

## Time and the schedule
- **Time passes** (+5 min to +2 h): every series timer, prediction and countdown moves that far into the past, as if that much time had gone by. Try a game running past its usual length, a break countdown running out, a prediction closing.
- **Schedule: the set's slot starts now / was due 15 min ago / 45 min ago / in 20 min**: moves that set's whole day on the run sheet so its slot sits around now (the event is weeks away, so otherwise nothing is due). Then the Run of show bar, Timing (**Overdue**, **Will run over**), the next set's likely start and the Break screen's "Later today" all have something real to measure. End puts the schedule back.

Copilot can run it too ("simulate the next step", "play out two sets", "jump 30 minutes"); starting and ending ask first.

## The test crowd
While a simulation runs, **Test crowd** fills the event with test spectators ("Test fan Ali 1") who do what real spectators do on their phones, through exactly the same rules. Pick **How many**, then:
- **Add spectators**: new test spectators, signed up for the event, each starting on 1,000 Indy Coins like everyone.
- **Fill in Crowd scouting**: each rates 3 to 8 players, close to what the crowd already thinks (Crowd scouting must be open). Their 100 coins are paid as for anyone, and the ratings move the fantasy prices.
- **Fantasy teams**: each enters a random legal team (3 players from different teams within the budget, a captain, a team name) and gets the 50 coins. If the league is closed it's opened. Ask for 6 and you get 6.
- **Best caster votes** (the vote must be open on the casting desk; in round 2 they vote for the runner-up, never the best caster).
- **Polls & predictions**: every open one or just one, random answers or all picking the same one, and how much they stake (random, small, big, all in). The coins really move: the pots, the odds and, when the set is settled, the payouts and the coin race. Someone the rules turn away (too few coins, plays in that set) is skipped and counted.

Each button makes the test spectators it's short of first. The line on top says what the test crowd has done so far. Copilot can do all of it too ("add 20 test fans and have them all stake big on team A").

## Checkpoints
Under the controls, **Checkpoints** saves the event (or the simulation) at a moment under a name and loads it back: rehearse the Grand Final from "End of day 2" without playing two days again. See [Checkpoints](/help/checkpoints).
`,
  },
  {
    slug: "match", audience: "crew", title: "Running a match",
    summary: "Before game 1, each game, after the set and end of day: the order of buttons.",
    keywords: "series match scoreboard draft start game end game record game log result civs players flank pocket end series mvp recap crew note notes strat",
    body: `
A set is a **Bo3** in the round robin (15 of them) or the **Bo5** Grand Final. The map and civ drafts happen **once per set**, before game 1. All ten maps are drafted (no admin map): each team bans and picks, then the draft picks **game 1 at random** from the last two maps; after each game the loser picks the next map. The 4v4 show match keeps Arabia as its game 1.

The easy way is **Live → Show flow**, which walks you through these steps one button at a time ([Running a set with Show flow](/help/show-flow)). This page is the same set done by hand, in On air and Match.

## Before game 1
1. **Live → Match → Series → Put on scoreboard** next to the set (fills teams, colours, best-of; doesn't start the stream).
2. **Starting Soon** scene + a **Countdown** (Graphics).
   On the opening day (and whenever the stream needs a hype moment), cut to the **Trailer** scene: the LOS6 trailer plays from the top with its own sound (about 3 minutes, ending on the credits), then cut back.
3. **Versus** scene: the intro plays when you cut to it.
4. **Match → Drafts → Open /draft**: start the **Map draft**, send each captain **their own** link or QR code, then the **Civ draft** the same way (see the [captain's guide](/help/captains)). Cut to the **Draft** scene. Starting the official draft starts the series timer. **Game 1 can't start until both drafts are finished**: until then the series timer shows where each draft is (Map draft: done, Civ draft: turn 12 of 22) instead of Start game 1. You can still fill in and save game 1's line-up. If aoe2cm is down and the drafts were done some other way, game 1's form has **Start without drafts** (it asks first).
5. **Polls & predictions → Who wins the series?** (Show flow offers it during the drafts.)
6. **Casters** scene for the build-up.

## Starting each game: the line-up is the start
1. As the game launches, press **Start game N** (Show flow, or the series timer). It opens game N's form: the map and each player's civ and flank/pocket. Only the civs that team drafted are offered, and one a team already played in this set is marked "(played)". Game 1 is dealt at random from the drafts (**Deal again** for another); from game 2 it's filled in from the last game. Fix what's different. Winner stays on **Not played yet**.
2. **Save line-up and start game N**. That one save starts the game: its timer runs, clips belong to it, open predictions lock, and the "game starts" automations run. The Versus and **Line-up** scenes show the matchup (15–20 s).
3. **Who wins game N?** opens by itself (the automation: 60 s to vote, 60 s on stream, tied to this game). Only open one by hand if that automation is switched off.
- Know the line-up early? **Save, start later** keeps it without starting; press Start game N when it really begins and save again. Game 1's Start appears once both drafts are finished; from game 2, Start game only appears once the game before is recorded.
- Lobby redone? **Restart** on the timer times it from now; **Cancel** removes a start made by mistake.

## During a game
1. **Game** scene: the game with Team A side-on from its wall cam bottom left (the whole team), Team B's bottom right, and a big one in the middle rotating between the crowd and the casters every 20 s (On air → Cameras → **Center**: Rotating / Held, how often, which cameras; tap a camera there to hold it). **Team A/B · In game**: the same middle camera, that team's three players stacked bottom left, its wall cam bottom right, and their comms. **Wall View** and **Full Camera** for moments.
3. Big fight? \`H\` to keep it, \`R\` to replay it now.

## After each game
1. **End game N** (saving the winner also ends it). Ended too early? **Resume game N**.
2. **Record game N**: the line-up is already there; pick who **won** (fix anything that changed). A result needs the map and, for both teams, three civs, each with who played it and flank or pocket (one pocket, two flanks). The [show match](/help/org-showmatch) is 4v4: four civs a team, two pockets and two flanks.
3. Leave **Also pay out "Who wins game N?"** ticked: the same save pays out that game's prediction (the one opened for it; otherwise the newest who-wins between the two teams), and its result shows on stream for 30 s (the payout automation).
4. **Replay** the best moment, then **Casters** or **Break**. In the break, **Loop** that game's clips.
5. **Crew note** (under the game in the Game log): if something stood out, write it in up to 4 lines: the unique strat that changed the game, a comeback, a stand-out play or a big mistake, with names. Tap a tag or two. It shows on both cabin screens under **What the crew saw** and goes into the AI scouting briefs from the next break on. Undo takes it back. Copilot can write it too ("note for M3 G2: Aqeel's tower rush on both flanks won it").

## After the set
1. **End series** (Show flow shows it as soon as a team has won). Ending early (a forfeit) works too; it asks first. Undo takes it back.
2. **MVP votes → Open MVP vote** for that series.
3. **Standings** scene: **What just changed** first (the result and every team's chance moving), then the table. For the break, switch **Rotate views** on (Graphics → Standings scene; e.g. Table, Road to the final, Results grid, Player leaders) and cut to Standings: it changes by itself. See [The Standings screens](/help/standings-views).
4. **Card** on the series row makes a picture of the result to post.
5. **Break** or **BRB** until the next set, with a countdown.

## End of the day
1. **Graphics → Predictor of the day**: check the list and **Crown** the top one (${PREDICTOR_BONUS} bonus coins and a lower third; Undo takes it back).
2. **Day recap**: **Copy link** and post it in the WhatsApp groups ({site}/recap).
3. **Live → Simulator → Checkpoints**: save one called "End of day N". If something goes badly wrong tomorrow, an admin can load it back ([Checkpoints](/help/checkpoints)).

With automations on, some steps happen by themselves; watch the strip under the top bar and don't do a step by hand that an automation is about to do.
`,
  },
  {
    slug: "polls-crew", audience: "crew", title: "Polls, predictions and Indy Coin (crew)",
    summary: "Opening, locking, settling and fixing polls and predictions.",
    keywords: "poll prediction open lock settle pay out reopen answer show on stream coins popup",
    body: `
- Everyone starts with **${START_COINS.toLocaleString()}** Indy Coins. Just for fun, never real money.
- **Poll** (MVP, best moment): voting earns ${VOTE_REWARD} coins. No right answer needed.
- **Prediction** (who wins): viewers stake coins; when settled, the people who called it split the whole pot by stake, plus ${HOUSE_BONUS} from the house (${FINAL_JACKPOT.toLocaleString()} on Grand Final predictions). A "who wins" between the two teams is paid out when you save the game's result; others you settle by clicking the right option.
- When you open one it **pops up on everyone's phone and PC** with the countdown. The window ("closes after 2 min") runs on the server's clock, so it's the same everywhere.
- Every prediction has a window (3 min if you don't set one), and the ones about the live series **lock by themselves when a game starts** (its line-up is saved). You can still lock earlier.
- **Players can stake** on predictions about their own series too, like anyone else.
- Clicked the wrong answer? Click it again to undo, then the right one: payouts are redone. **Reopen** takes the payouts back and lets people vote again.
- **Show on stream** puts a poll in the corner of whatever scene is on air, and on the venue TVs. Hide it when you're done.
- Deleting a prediction gives everyone their stake back (and can't be undone). A **settled** one can't be deleted: Reopen it first (takes the payouts back), then delete.
- **Final whistle** (Live → Match → Coin race): once every prediction is settled, it freezes the coins and names the coin champion. Prize rules: signed up for LOS6 (crew and admins too), not excluded. Ties: more right calls, then who got there first.
- Anyone under ${COMEBACK} coins gets topped back up to ${COMEBACK} once a day (comeback coins). The predictor of the day bonus is a fixed ${PREDICTOR_BONUS}.

Viewers' side: [Predictions & Indy Coins](/help/predictions).
`,
  },
  {
    slug: "standings-views", audience: "crew", title: "The Standings, Teams, Coins, Scouting and Fantasy screens",
    summary: "Live → Graphics: five scenes with several views each (Standings, Teams, Coins, Scouting, Fantasy), each with a rotation you can switch on.",
    keywords: "standings views road race scenarios what changed results grid team profile player leaders draft meta records today rotate rotation cycle background coins indy pot predictions scouting crowd ratings fantasy my team leaderboard rate list",
    body: `
**Live → Graphics → Standings scene** picks what the Standings scene shows, **Teams scene** what the **Teams** scene shows (its own OBS scene: **Setup → rebuild scenes** adds it once), and likewise **Coins**, **Scouting** and **Fantasy**. The same cards are in each scene's panel on the right in Live (open a scene's settings from the deck). Switching animates on stream. Hover a view for a one-line description. Every view sits on a still, darkened background (in the v2 look) so the numbers read well; the moving video stays on Break, Draft and the Map Pool. Preview any view at **/overlay/standings?view=…** (Overlay gallery).

## The race
- **Table**: points, sets, maps, form.
- **Road to the final**: each team's chance of the Grand Final, what it needs, what the next set decides. Under the chance, the **clinch number** when there is one: "In with 2 more wins" (that many set wins, any score, and it's in whatever else happens) or "In if they win out".
- **Scenarios** (Tonight's scenarios): the next three sets in plain sentences: "If Lahore win M7, they're into the Grand Final", "If Quetta lose M8 0–2, they're out", how far a win or a loss moves each team, and the team watching that has most riding on it. Beside it, where every team stands. Before a group set, Show flow offers it.
- **What changed** (What just changed): the last result, its maps, who went through or out, and every team's chance moving from before to after, with the biggest swing marked. After a group set, Show flow offers it.
- **The race**: a chart of every team's chance after each set, from the start.
- **Results grid**: every pairing: scores (green won, red lost, read across), the set live now, and the match number and time of the ones still to play.

## The Teams scene
- **Head to head**: the set on air (or next), side by side. Show flow offers it before a set and cuts to Teams.
- **Team profile**: one team: chance and what it needs, players (record, main civ, pocket or flank), their civs, results, sets still to play, maps, average game. **Team profile shows** picks the team; by default it's team A of the set on air (or the next set).
- **Player leaders**: most wins, best win rate (with a minimum of games), best pocket and best flank, and set MVPs from the MVP votes.

## Numbers
- **Today**: every set of the day: results, the one on air, up next, and the day's games and lengths.
- **Draft meta**: most picked civs (and how they did), most banned (and how often picked or banned), the most common first ban, and the maps: picked, banned, played.
- **Records**: longest game, fastest win, comebacks from 0–1, sets that went the distance, the longest set, winning runs (team and player), a civ specialist, the slowest map.
- **3D towers**. (The old Civ & map stats view is now spread over Draft meta, Player leaders and Records; the venue TVs still have their own civ & map panel.)

## The Coins scene (Indy Coins)
- **Leaderboard**: the coin leaderboard and the last prediction's winners.
- **The pot**: the open prediction (or the last one): the coins on each answer, what each pays, how many staked.
- **Right calls**: who called the most results right, with their coins.
- **How it works**: earning and staking, the coin champion prize, and a QR code to the app.

## The Scouting scene (the Crowd Scouting Report)
- **Top players**: the crowd's best-rated players with Strategy, Economy, Army and Teamwork, where the crowd is split, players vs crowd.
- **Crowd vs table**: the crowd's team order against the real table.
- **Team ratings**: every team's crowd rating with its spider chart (dashed: the average team).
- **Best at each skill**: the top five at each of the four skills.
- **Rate the players**: how it works, the QR code to the form while it's open, how many answered.

## The Fantasy scene (My Team)
- **Leaderboard**: the top fantasy teams, their three players (captain marked) and points.
- **Most picked**: who the managers picked most, and the favourite captains.
- **Top scorers**: the players scoring the most fantasy points, and the best value per credit.
- **Rate list**: every player's price, team by team.
- **How to play**: the rules in four lines, the QR code to /fantasy and when picks lock.

Coins, Scouting and Fantasy are their own OBS scenes (**Setup → rebuild scenes** adds them once), in the Scenes deck under **Between games**. Each one's views are also on the venue TVs.

## Rotate views
Each scene has its own. Switch **Rotate views** on and tick the views to play in turn (at least two), and how long each stays (12 to 60 seconds). Every screen shows the same view at the same moment. A dot marks the ticked views. Picking a view while it rotates stops the rotation on that view; **Undo** starts it again. Switch it off to stay on one view. Copilot can do it too ("rotate the table, road and results grid every 20 seconds").
`,
  },
  {
    slug: "venue-tvs", audience: "crew", title: "The venue TVs",
    summary: "Live → Graphics → Venue TVs: each TV set up on its own: its slides (TV panels, any stream scene, big text, QR codes), rotate / hold a page / mirror the stream, takeovers, saved lists.",
    keywords: "tv tvs venue screen screens slides playlist rotate hold mirror takeover preset list ticker announcement qr text overlay scene permanent page cabin cabins players area civ reference message ready up",
    body: `
**Live → Graphics → Venue TVs** has a tab per TV ("1. Main hall", "2. Players' area"; **+ TV** adds one). Each TV opens its own link full screen (F11): **{site}/tv?screen=1**, **{site}/tv?screen=2** (**Copy link** on its tab). Everything you change shows on that TV straight away.

## What a TV does
- **Rotate**: plays its list of slides in turn. Slides with nothing to show are skipped (no poll on stream, no meal soon, no draft running). Each slide can have its own seconds (the box next to it; empty = the TV's time).
- **Hold one page**: a permanent page. Tick the slide to hold (e.g. the score during the Grand Final, or the Results grid all day in the players' area).
- **Mirror the stream**: shows the scene on air: Standings (whichever view is on), Break, Draft, Versus, Line-up, Map Pool, Starting Soon, BRB, Ending, Champions, Prizes. While the stream shows the game or cameras, the TV shows the score.

## Slides
- **TV panels**: score and up next, the draft, today's matches, standings, civ and map stats, Indy Coin ranks, the poll on stream, the next meal, the countdown, crowd photos, the join QR code.
- **Stream scenes**: any overlay of the stream as a full page: every [Standings and Teams view](/help/standings-views) (Road, Results grid, Team profile, Records…) and Break, Draft, Versus, Line-up, Map Pool, Champions, Prizes, Starting Soon, BRB, Ending (with the moving background where the stream has it).
- **Your own**: **Big text** (a title and a second line: "Food is served · Upstairs") or a **QR code** to any link (a vote, a form, a sponsor).
- Order them with the arrows; the bin takes one off (Undo puts it back).

## Cabin screens (the players' area)
Each cabin has two spare screens, one at each end. Open their links from the dashboard's **Cabin screens** tab, which has every link with a Copy button (or the sidebar: Cabin A / B screen), full screen (F11) on the cabin PC. Cabin A always holds the set's Team A. By default they follow the set on air (else the next one); **Follow** points them at another set (e.g. the next teams drafting early).
- **Intel screen**: competitive intelligence all set long, during games too. On the left their team (record, each player's civs, who plays pocket); then by phase: the maps (map draft), their civ habits and what their picks lack (civ draft), the maps left with both records (map pick), their civs left and the next map (before and during a game). The set's draft runs along the bottom.
- **Beyond the event's own games** (before and between games, never during one): each opponent's ratings and most played civs in recent online team games, the team book's read on them, **The read** (an AI scouting brief: the key points, maps to push or avoid, a read on each of their players), **ban suggestions** in the civ draft and **what beats** each civ they pick. The AI rewrites the brief by itself after every draft and every game, and the ladder data refreshes every few hours. Copilot: "what does the intel say for M3?" (intel.read).
- **Action screen**: the captain drafts here with the mouse (the map draft, then the civ draft). After each game the team that **lost picks the next map** here: tap a map, then confirm. The other cabin's Action screen shows them picking, then the map. If the pick takes longer than the crew's time (**A map pick flashes after**, 2 min by default), the picking screen pulses red. Otherwise it shows the next game and its map ("tell the crew your line-up"), the game in progress, or the result. **Action:** Auto, hold on Welcome, or Off.
- A team that can't pick on its screen: the card shows "Map pick for game N" with a button per map, to set it for them. The last map left needs no pick.
- **Messages**: type one for a cabin, or a quick one for both; it shows big on both screens until cleared.
- **PC setup**: every player sets up on one PC in Cabin A and one in Cabin B (their account, hotkeys and settings, headset), so they can play in either cabin. Track it on the dashboard's **PC setup** tab: click a box when someone's done (click again for a problem, with a note). **Still to set up** lists who needs a cabin, soonest set first, with when they're expected and a free PC to send them to. Copilot can read and mark it too.
- **Civ categories timer**: between the map and civ drafts the captains make their civ categories. They get the time set in the dashboard's **Draft** card (**Civ draft: time for categories**, 4 minutes to start with, 0 = no limit); the countdown shows on the draft page, and at zero anyone not ready is made ready, so the civ draft starts by itself.
- **Draft sides: the toss fight.** Pick the set and press **Start the toss fight**. You get a link for each team (one player each opens it, picks a fighter and plays a Wehle Warriors match) and a **Watch** link for the stream (add it to OBS as a browser source; it plays about 1.5 s behind live, with sound). The winner chooses **host** (Team A: bans first, first civ) or **guest** (picks the first map); the draft page shows it live, then press **Start draft**. If the fight can't happen (a no-show, a technical problem) or the two fighters report different winners, use **Settle by hand**, **Cancel it**, or **Coin toss instead**. The set's sides switch to match, so the scoreboard, stream, cabins and intel follow; for the toss, seat the teams by the schedule (first-listed team in Cabin A): the Action screens play the toss fight there. If the toss swaps the sides, both cabin screens say **Swap cabins** (the host goes to Cabin A) and the Action screen waits until someone taps that the right team is there; the scoreboard, score, hand-set seat names and anything saved for the set swap by themselves. The captains draft on their cabin's **Action screen** (it takes its team's captain seat by itself); the two fighters are taken to the draft to watch, so their browsers don't take the seat. A captain seat can be open on one device only: if the Action screen says it's open elsewhere, close the draft on that phone or PC. The Grand Final gets a toss fight too. Practice drafts get one as well but change nothing. Resetting a draft keeps the sides.
- The Action links carry each cabin's key, so only that screen can pick its map. **New keys** makes old links stop working.

Never the stream, the game or a line-up not played yet. To try it: **Live → Simulator**, Start, **Play them** (a few sets), then **Next**: the civ draft stops half way, then the drafts finish, then after each game the loser's pick is its own step. End puts everything back. Settings → Features → **Simulator button** hides the simulator once the tournament starts.

## Victory takeover
The moment a set is won (its winning result is saved), every TV jumps to a 30-second celebration: white flashes, light rays and shockwaves in the winning team's colour, the crest crashing in, **VICTORY** (**CHAMPIONS** after the Grand Final), the score, the players rising up with their photos, gold sparks, and what it means ("Into the Grand Final!", or the points, the place and the Grand Final chance). Then each TV carries on. Each TV does it by itself, so it works with no dashboard open. **Celebrate wins** (a TV's settings) switches it off for that TV; **Test the celebration** plays the last win on every TV. Try it with the [simulator](/help/simulator): every set it plays to the end sets it off.

## Takeover
One slide on every TV (or one TV) for 30 seconds up to 15 minutes, or until you end it; then each TV carries on where it was. Good for "Food is served", the Grand Final score, the champions, or What just changed right after a set. **Two at once?** There is one takeover at a time. A victory showcase is never cut short by an automation: a takeover an automation starts during it (e.g. What just changed after End series) waits and begins the moment it ends. A takeover you start by hand replaces whatever is on.

## Saved lists
One click switches a TV to a whole list: **Match on**, **Break**, **Lunch**, **Day end** to start with. **Save list** keeps the TV's current list under a name; the bin next to a list deletes it.

## This TV's settings
Seconds per slide, the **ticker** (the shared announcement, this TV's own line, or none), the look (as the stream, v1 or v2), **Between slides** (the stinger, but a quiet fade while a game is being played, so it doesn't pull eyes off the game; or the stinger always; or a quiet fade always), the header with the day and clock, and **Fit** for a TV that cuts off its edges (90 to 97 %).

## Automations and Copilot
Automations can drive the TVs with the **tv.control** step, and these are **ready-made** (Live → Automations, switch any off): a set won plays the victory takeover on every TV; End series puts What just changed on every TV for 90 s; cutting to Break switches the TVs to the Break list, back to Game to Match on (all on); and, off until you switch it on, TV 2 holding the score while a game runs. Copilot does the same in words ("TV 2 holds the results grid", "take over every TV with Food is served for 2 minutes"). The older **Pin** (every TV holds one panel) still works; the card shows it with an **Unpin** button.

To check a slide on any screen: **{site}/tv?slide=standings:grid** (or food, records, text:Hello|World).
`,
  },
  {
    slug: "graphics", audience: "crew", title: "Live → Graphics and the venue TVs",
    summary: "Scoreboard, lower third, countdown, standings, crowd photos, predictor of the day, venue TVs, caster cues.",
    keywords: "graphics overlay scoreboard lower third countdown versus standings champions clock crowd photos approve tv announcement pin caster cue",
    body: `
Groups that open and close (your dashboard remembers which), each saying in its header if something waits.

## Before the event
On top until the first match starts, then folded away at the bottom with a one-line summary.
- **Crowd scouting**: the switch for the Crowd Scouting Report (**Open: taking answers** / **Locked**; Undo works) and **Copy link** ({site}/scout) to share. Anyone signed in taps the players they know and rates each from 1 to 10 on Strategy, Economy, Army and Teamwork, for Indy Coins (once). **Locking it is also the fantasy price lock**: the fantasy prices move with the crowd's ratings while it's open and freeze the moment it locks. It locks itself at the date shown (Fri 27 Nov, 11:59 pm) if you haven't; **Move the date** changes that (Undo works), and it can't be reopened after the date until you move the date later. The card shows the totals so far: the crowd's team order (each team's average rating), the top-rated players, who the crowd is split on, players vs crowd. On stream: Standings → **Crowd vs table** and Teams → **Crowd ratings**. Test as much as you like: a tournament reset, loading a checkpoint or ending the simulator never takes away anyone's answers or their scouting coins.
- **Fantasy league (My Team)**: the switch (**Open: taking teams** / **Closed**), when picks lock (the first match's scheduled start), whether prices still move, the entries, how many teams a price rise pushed over the budget (they score nothing until their owner fixes them), the most-picked players and the top 3. **Pay the top 3** (300 / 200 / 100 Indy Coins) after the Grand Final; if you forget, the coin race's **final whistle** pays them first. Undo works for both. The page is {site}/fantasy.

## On stream
The **Scoreboard** look (the score itself comes from the game log), **Lower third**, **Caster names**, **Countdown**, the **Versus** intro, the **Standings** and **Teams** scenes (every view and a rotation: [The Standings screens](/help/standings-views)), the **Champions** reveal and the **Clock**. Things that come and go have a time box; 0 means "until I hide it".

## Audience
- **Crowd photos** ("3 photos waiting"): spectators share photos from the app. Approve only event photos that are fine on a big screen; **Take off the wall** removes one (Undo works).
- **Predictor of the day**, with the day's recap link.
- **Coin race** and its **final whistle** (it pays the fantasy top 3 first if nobody has).

## Venue & casters
- **Venue TVs**: each TV has its own tab and link ({site}/tv?screen=1, 2, …): a list of slides (TV panels, any stream scene, big text, QR codes) to rotate, one page to hold, or the stream to mirror; a **Takeover** puts one slide on every TV for a while; **Saved lists** switch a TV in one click. Type an **announcement** to scroll along the bottom of every TV. See [The venue TVs](/help/venue-tvs).
- **Caster cues**: a one-line message to the casters' tablet ("30 seconds to break").

## The casters' tablet
**{site}/casters** (no sign-in): the match on air (or up next), a strip with the **scene on air**, what's running **now** (game clock against its usual length, or the break countdown), what's **next** and when it's likely to start, and the **prediction** that's open; **talking points** (what's at stake in the Grand Final race, earlier meetings, records on this map, streaks, best civs, long games); the series so far, both rosters with records (tap a name for their card), civ stats and cues.
`,
  },
  {
    slug: "copilot", audience: "crew", title: "Copilot and automations",
    summary: "Tell Copilot what to do in plain words; automations do steps by themselves when something happens.",
    keywords: "copilot ai assistant allow deny automation when then template test stop all",
    body: `
## Copilot
The **Copilot** button opens it on the right, on any tab. Write in plain words, one request at a time. It uses the same buttons you do and lists every step it took.
- **Straight away:** scenes, replays, the scoreboard, lower thirds, countdowns, polls, standings, the venue TVs.
- **Asks first (Allow / Deny):** going live, ending the stream, paying out, finishing a series, recording a game, the game timer, undoing, automations, pushing the schedule back. Read the card before you press Allow.
- **Never:** deleting anything, or teams, users, the fund, food & stay.
- Try: "what now?", "are we on time?", "is the stream OK?", "are the mics working?", "game 2 line-up: ... and start it", "loop game 1 highlights", "undo that", "show Ali's card", "make a results card for M3", "export everything", "today's recap for WhatsApp".
- Scene, replay and stream requests need **OBS connected on your dashboard**.

## Automations: "when this happens → do these steps"
The **Automations** tab. Something starts one and it does its steps in order. Each trigger means one thing:

| Trigger | Fires when |
|---|---|
| Game started | Game N's line-up is saved with **Save line-up and start** (or Restart) |
| Game over | End game, or its result saved while it was running (once per game) |
| Game won | A game's winner is saved |
| Match started | Game 1 of a match starts |
| Match won | The result that wins the match is saved (before End series) |
| Series on air / finished | Put on the scoreboard / **End series** |
| Draft done, scene changed, poll opened / closed / paid out, every few minutes | As it says |

- Each one carries the game it's about: its number, the teams, the map, the winner, the score. A prediction opened by an automation is **tied to that game**, so saving that game's result pays out exactly that prediction, and a second one for the same game is never opened.
- **Draw your own** (the **Draw your own** button, or **Edit** on any of your own) on the whiteboard. **When** cards (what starts it), **Do** cards (an action) and **Check** cards (e.g. {winner} is Falcons, {game} is more than 2) with a **yes** and a **no** way out. Drag from a card's dot to the next card to link them, or let go on empty board for a new card there. Click a link's label to put a wait on it. Several When cards on the same card: any one starts it; on different cards: each does its own. One card linked to several: each way in turn, top first. The top bar says what's missing and the card it's on lights up. A new one is saved **off** until you test it; editing one keeps its switch as it was.
- **Ready-made** (marked *Ready-made*, dashed outline): everything the app does by itself, grouped (the core of a set, the venue TVs, the stream), each with what it does and why. The app keeps them as defined: switch them on or off and **Test** them; to change one, **Copy to change** makes **your own** copy (off) to edit on the whiteboard, then switch the ready-made one off. They can't be deleted and don't count toward the limit.
- **Your own** (marked *Your own*): drawn on the whiteboard, copied, or described to Copilot; up to 20; Edit and Delete as you like.
- **Test** runs it once for real; watch Program. Happy? Switch it **On**.
- Ask Copilot for new ones: "when we cut to Break, start a 5 minute countdown".
- Going wrong? **Stop all automations** (strip under the top bar, or tell Copilot).
- They only run while a dashboard is open; with several open, each still fires once (the one with OBS gets it first).
- Reloading mid-run is fine: the tab carries on from the step it was on (a wait only for what's left; a step that asks, asks again). Closed the tab? Another open dashboard takes it over after about 15 seconds.
`,
  },
  {
    slug: "people", audience: "crew", title: "Names and photos",
    summary: "Known as names and cut-out photos: change once, shown everywhere.",
    keywords: "known as nickname alias name photo cutout green screen gemini people teams",
    body: `
**Teams → People** lists everyone.

## Known as
The name we all use for someone (their Discord name can be anything). Change it there and it changes **everywhere at once**: overlays, Versus, Line-up, player cards, the game log, MVP votes, casters, TVs, the app, recap and export, even while the teams are locked. Undo puts the old name back. Copilot can do it too ("call Ali's account Shaheen").

## Photos
A cut-out of their head and shoulders stands on the Versus and Line-up scenes, player cards and MVP votes. Without one, their Discord picture or first letter shows.
1. Get a clear photo of their face.
2. Open it in **Gemini** with the prompt under **How to make a photo** (Copy button); it puts them on a flat green background.
3. Save the result and press **Photo** next to them. The green comes off by itself (a transparent PNG works too). A normal photo is refused with a message.
`,
  },
  {
    slug: "media", audience: "crew", title: "Photos and video",
    summary: "What to shoot, when, and how to keep the files safe.",
    keywords: "camera photography video footage memory card backup after movie",
    body: `
Shoot between games and during breaks, never while you're the only one at the stream.
- **Every set:** both teams at their PCs, the handshake, the winning team's reaction, the casters.
- **Every day:** the venue filling up, the crowd watching, food time, the TVs, the setup.
- **Grand Final:** everything. Trophy, the hand-over, the team photo, the crowd.
- **Video:** short clips (10–30 s), steady, landscape. Reactions are gold.
- Ask before photographing someone up close. If someone says no, delete it.
- End of each day: copy everything off the cards into the shared folder (a folder per day), check the copy, then wipe the card.
`,
  },
  {
    slug: "trouble", audience: "crew", title: "When it goes wrong",
    summary: "The one-page card for the stream desk: symptom → what to do. Printable.",
    keywords: "problem fix broken disconnected offline black silent wrong score stuck troubleshooting emergency",
    body: `
> When unsure: cut to **BRB**, breathe, then fix it or call the organiser. A calm BRB beats a broken scene.

| What you see | What to do |
|---|---|
| OBS says disconnected | Is the LOS6 Connector window still open on the stream PC? Then Live → **Connect**. |
| Red **Offline** bar | The internet dropped. Keep going: changes are held and sent when it's back. Check the Wi-Fi or use a phone hotspot. The stream doesn't need it. |
| Overlays offline | That PC lost internet. Reconnect; it catches up by itself. |
| The Standings scene keeps changing by itself | **Rotate views** is on (Graphics → Standings scene). Pick the view you want: that stops the rotation on it. |
| Results, times or predictions look made up; the Live row says **Simulation on** | A rehearsal was left running. Live → Simulator → **End and put everything back**. |
| A set was ended, recorded or reset by mistake and Undo is gone | An admin loads the last good checkpoint for real (Live → Simulator → Checkpoints); the state before is saved first, so it can be undone. Anything played since that checkpoint has to be recorded again. |
| Silent scene / wrong mics | Click the scene again. Still wrong: unmute in the Mixer. No game sound: **LOS6 Game Sound** needs the game/CaptureAge open. |
| "Caster mics silent" blinking | Check the mic is on and unmuted, now. |
| No "Start game N" | Record the game before it first. |
| Saved the line-up but the game didn't start | It was saved with **Save, start later**: press Start game N and save again. |
| Replay buttons greyed out | Replays → **Start** the replay buffer. |
| Stuck on the Replay scene after a reload | **Back to Game** in the bar at the top, or click the Game scene. |
| A camera is black | The phone slept or lost Wi-Fi. Wake it; reopen its camera link (Setup → Camera links). |
| Wrong score | Fix the game in **Match → Game log** (or Take back the result). Everything follows. |
| Finished a series by mistake | **Reopen** on that row, then Put on scoreboard again. |
| "It won't save the game" | A result needs the map and, for both teams, three civs with player and flank/pocket (one pocket). The red fields say what's missing. |
| A captain isn't drafting | Nothing to do: after 30 s it picks at random for them. |
| Running late | **Push back** on the Run of show bar; tell the organiser. |
| An automation misbehaves | **Stop all automations**, fix the screen by hand, tell the organiser which one. |
| A key does the wrong thing | **?** shows the keys; Change keys → **Usual keys**. |
| Copilot can't do it | Scene/replay requests need OBS connected on your dashboard. Use the buttons meanwhile. |
| A venue TV froze | Press F5 on it. |
`,
  },
  {
    slug: "roles", audience: "crew", title: "Run of show, observer and the printed guides",
    summary: "One match start to finish, the observer's job, the operator's flow, and the Show & Role Guides PDF.",
    keywords: "guide pdf print role observer caster casting manager operator admin referee setup run of show interview draft talk camera captureage",
    body: `
**[Download the Show & Role Guides (PDF)](/LOS6-Guides.pdf)**: the same text as these help pages, laid out as one A4 page per role (also on screen at {site}/guides). Casters and the casting manager: [Casting manager and casters](/help/casting). Referee: [Referee](/help/org-referee).

## The run of show
${TIMELINE.map(([when, what, d], n) => `${n + 1}. **${when}: ${what}.** ${d}`).join("\n")}

${demote(GUIDE.clips())}
## The setup
${demote(GUIDE.setup(wikiLink))}
## Observer
${demote(GUIDE.observer())}
## Overlay operator, in short
${demote(GUIDE.operator())}
`,
  },
  {
    slug: "rules", audience: "crew", title: "Golden rules",
    summary: "Seven rules for a calm show.",
    keywords: "rules dont never always",
    body: `
1. Look at Program after every switch.
2. Never press **End stream**, **Reset draft**, **Delete all LOS6 scenes** or **Rebuild** during a show without the organiser's OK.
3. Don't change things in **Setup** mid-show. Setup is for before the doors open.
4. Spoilers: don't show a team's screen to the other team's area; keep team comms to short moments.
5. Test an automation before you switch it on, and never switch a new one on mid-match.
6. Read every **Allow** card before you press it.
7. When unsure: **BRB**, then ask. If automations might be the problem, **Stop all automations** first.
`,
  },
];
