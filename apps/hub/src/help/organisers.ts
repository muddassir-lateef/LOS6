// The organiser's runbook: getting people in, before, test day, each morning, the awards, the referee, after.
import { EVENT } from "../lib/event.js";
import type { HelpPage } from "./types.js";
import { GUIDE } from "./roleGuides.js";

export const ORGANISERS: HelpPage[] = [
  {
    slug: "org-people", audience: "organisers", title: "Getting people in: invite links and roles",
    summary: "Send one link: whoever opens it signs in with Discord and gets their role. Who needs which role.",
    keywords: "invite link join onboard new person add crew admin casting manager role users whatsapp promote access qr code sign in login forgot can't sign in sign out logout phone",
    body: `
## Invite links (the easy way)
1. Dashboard → **Users** → **Invite someone**.
2. Pick the role and, if you like, who it's for ("Ali, observer"). Press **Make invite link**.
3. **Copy** it or press **WhatsApp**, and send it to that one person.
4. They open it and press **Continue with Discord**. That's all: no form, no Discord name to send back, no reload. They land on the right screen (crew: the dashboard and its tour; casting manager: the app with the **Casting** button).

Each link works **once**, for **48 hours**. Below the button, **Waiting** links can be cancelled (Undo brings them back), and used ones show who opened them. A link never lowers a role. Copilot can make links too ("make a crew invite for Ali").

## Who needs which role
| Person | Role | How |
|---|---|---|
| Spectators and players | none | They sign in and fill in the sign-up form. Share **{site}** and [Getting started](/help/start). |
| Captains | none | Their team's draft shows on **Home** in their app when you start it. |
| Casters | none | The casting manager puts them on matches; they see **You're casting** on Home. |
| Casting manager | Casting manager | Invite link |
| Broadcast crew | Broadcast crew | Invite link |
| Co-organisers | Admin | Invite link (admins also get Users, the Event fund and Food & stay) |

## Without a link
Someone already signed in? Pick their role next to their name in **Users**. Their open app switches by itself.

## Can't get back in? The sign-in QR
Someone who signed up before but can't sign in again (forgot which Discord, new phone): **Users → QR** next to their name. A big QR code opens on your screen; they scan it with their phone camera and are signed in to their **own** account, no Discord needed. The QR says **Signed in** the moment they've used it.
- Each QR works **once**, for 10 minutes (2 to 30 if you make a new one), and a new one for the same person cancels the old one.
- Only for spectators and players. Crew, casting managers and admins always sign in with Discord, so a QR can never open the dashboard. New people still sign up with Discord.
- **QR sign-in** (above the list) shows every QR of the last two days: open (with time left), used (when, on what phone), ran out, cancelled. Cancel one, or **Cancel every open QR**. The switch turns it **off** completely: no QR works, even one already on a screen.
- The sign-out button next to a name signs that person out on **every** device (each has to sign in again within the hour) and cancels their QRs. Nothing of theirs is deleted.
- Every QR made and every sign-out is in the Activity log. Copilot can read it, switch it, cancel every QR and sign people out, but can't make a QR.

## The Pakistani players list on aoepak.com
**aoepak.com/players** lists Pakistani players as a leaderboard (1v1, team, Empire Wars, unranked), with a small **playing now** button that opens the games in progress. The front page links to it (**Players** in the nav, with how many are in a game). You look after the list in **Users → Pakistani community**:
- **Sync from aoe2companion** pulls every player with the Pakistani flag on any leaderboard (about 240). It runs in your browser and takes a minute or two (it also groups each person's linked accounts). Press it every few days to pick up new players and ratings; it never deletes anyone. **Last game** also updates by itself while the page is open, from the games it sees. **Stop** keeps what was saved.
- **Add**: paste an aoe2companion player link (or the profile ID) for someone of Pakistani origin without the flag, or someone who only plays lobby games and isn't on a leaderboard.
- **Hide** (the eye) takes someone off the list (wrong flag, a smurf); a sync never brings them back. The **Hidden** tab shows them again. Hand-added ones can be removed (the bin). Each has Undo.
- **LOS6 players** who registered with an AoE2 account are on it automatically, with a LOS6 badge.
- **Sync everything** (the big button next to the search on aoepak.com/players) works for **anyone**: our server gets the latest ratings from aoe2companion for every Pakistani player and the LOS6 players (up to a minute), saves them, links new players' accounts, then the page reloads. It runs at most once every 10 minutes: pressing it sooner just reloads (the line under it says when the last sync was). It needs **SUPABASE_SECRET_KEY** in the Vercel settings; until then, an admin or crew signed in to the hub in that browser gets the old sync in their own browser instead.
- **1v1 peak** column: the highest 1v1 rating each player has ever had (the best of their linked accounts; a sync never lowers it). **Sort: highest 1v1 ever** ranks by it. On a phone it shows under the rating on the 1v1 tab.
- Who is in a game is checked by each visitor's own browser once a minute (from aoe2companion, free, no server of ours). If aoe2companion limits someone's connection (too many requests), the page says so and when to try again, and waits until then by itself. A game shows about a minute after it starts. Each game has a **Spectate** button that opens it in the game.
- Clicking a player opens their **card**: ratings with win rate, streak and rank in Pakistan, recent games, favourite civs, all their linked accounts, buttons to copy the name and to open aoe2companion. A card has its own link (aoepak.com/players#profile-id). Ctrl-click still goes straight to aoe2companion. Copilot can read the list, add by link, hide, show and remove.

## Team books
**Control → Printouts → Team Books** (**{site}/teambook**, free for everyone): a 20-page A5 book for each team, to read, print or download as a PDF. A cover with the team's badge, name and players' photos; inside, whose book it is, their sets (day, time, cabin), how the book works and the station rules. Then:
- **The map guide**, a page per map: the labelled map, an at-a-glance strip, what's yours and what's nobody's, how the LOS6 version differs, the exclusive tips with positions, and lines for the team's own strategy.
- **Know your opponents**, one page: all six teams (theirs marked "You"), who to target, what they're strong on, what to push for.
- **A page per set**: what to look out for, one QR code to the set's map and civ drafts with live intel on the opponent ({site}/cabin?series=…&t=…&draft=set), following the map draft and then the civ draft, and the plan (a civ for each player on each map, flank or pocket, what they open with).
The show match's two teams get an 8-page book with their own map pool. To print: start the dev server, then **node scripts/print-teambooks.mjs** (from apps/hub): the PDFs land in printouts/team-books, small copies in public/teambooks (the Download PDF buttons; deployed with the site). The posters: printouts/teambook-poster, **node render.mjs**.

## What each person should read
Send the page for their role (each opens with "Start here"): [spectators](/help/start), [players](/help/players), [captains](/help/captains), [casting manager and casters](/help/casting), [crew](/help/crew-job). Or just **{site}/help**: it asks who you are.
`,
  },
  {
    slug: "org-before", audience: "organisers", title: "Two weeks before",
    summary: "Sign-ups, teams, names and photos, schedule, the PCs, OBS and the help links to share.",
    keywords: "prepare setup teams publish lock sign-ups schedule fund food stay obs rebuild keyframe features crew roles",
    body: `
## People
- [ ] Share **{site}** in the WhatsApp groups with [Getting started](/help/start). Watch **Sign-ups** fill up.
- [ ] **Users → Invite someone**: send each crew member and the casting manager their invite link ([Getting people in](/help/org-people)).
- [ ] **Teams**: rank players into tiers, balance, **Publish**, then **Lock** (official). Players see their team in the app.
- [ ] **Teams → People**: set everyone's **Known as** name; collect face photos and make the cut-outs ([Names and photos](/help/people)).
- [ ] Send captains the [captain's guide](/help/captains), and players [For players](/help/players).

## Plan
- [ ] **Schedule**: every match, break, meal and ceremony with times. Live's Run of show reads it.
- [ ] **Food & stay**: meals, beds, rides.
- [ ] **Event info**: what to bring, rules, venue (shown at {site}/guide).
- [ ] **Event fund**: pledges, payments, the budget.
- [ ] **Settings → Features**: switch off what this event won't use (clip of the day, MVP votes, crowd photos, predictor of the day, the phone remote).

## The stream PC
- [ ] OBS installed; **Setup → Build LOS6 scenes** (or **Rebuild** after updates). It makes every scene, overlay, the two replay players and the audio.
- [ ] OBS → Settings → Output: **Keyframe interval 2 s** (YouTube and Twitch need it; replays jump to the right moment).
- [ ] Replay buffer on, recordings folder with space (Setup shows the disk).
- [ ] Cameras (phones via VDO.Ninja) and the caster mic: **Setup → Camera links**.
- [ ] A Stream Deck or macro pad? Bind its keys on the stream dashboard (**?** → Change keys).

## Screens
- [ ] Venue TVs: a browser on each showing **{site}/tv**, full screen.
- [ ] Casters' tablet: **{site}/casters**.
- [ ] Print the [When it goes wrong](/help/trouble) card for the stream desk.

Then do a [test day](/help/org-test-day).
`,
  },
  {
    slug: "org-test-day", audience: "organisers", title: "Test day (rehearsal)",
    summary: "A full dry run with the real features, a week before, then put everything back.",
    keywords: "rehearsal dry run test practice demo reset",
    body: `
Do this about a week before, with the crew, on the real PCs and network. It uses the real features. Start it with **Live → Simulator → Start simulation** (or save a checkpoint called "Before the test day"): **End and put everything back** returns the event exactly as it was, so the **tournament reset** is only needed if you rehearsed without one.

## Script (about 2 hours)
- [ ] Everyone signs in; the crew take the **tour**.
- [ ] Morning checklist ([Every morning](/help/crew-morning)) from top to bottom.
- [ ] **Go live** to an unlisted stream. Check sound on a phone with headphones.
- [ ] Put **Match 1** on the scoreboard, run both **drafts** with two people as captains on their phones.
- [ ] Open "who wins" with a 1-minute window; friends vote on their phones (the popup should appear).
- [ ] Run a **whole practice set in Live → Show flow**: put it on air, **Random drafts (simulation)** in game 1's form if there are no captains (shown while a simulation runs), start each game, record the winners, End series. Check the who-wins prediction opens by itself (60 s) and its result comes back on stream (30 s) after each result. Undo the random drafts afterwards, or reset.
- [ ] **Start game 1** (fill in the line-up, **Save line-up and start**), play 10 minutes (or watch a recorded game), save clips with **H**, an instant replay with **R**, one at ½ speed, one with the corner.
- [ ] **End game**, **Record game 1**: pick the winner; game 1's prediction pays out; the score moves.
- [ ] **Loop** the game's clips in a break; check for any black flash.
- [ ] Phone remote on a crew phone: replay from the phone.
- [ ] Pull the network cable on the dashboard laptop for a minute: the **Offline** bar, then "held changes sent".
- [ ] Reload the dashboard during a replay: **Back to Game**.
- [ ] **End series**, MVP vote, **Card**, crown a predictor, copy the **recap**.
- [ ] Venue TVs and the casters' tablet the whole time.

## Rehearse the timing and the big screens (simulator, about 30 minutes)
The event is weeks away, so nothing is "due" yet: the [simulator](/help/simulator) makes it so.
- [ ] **Schedule: was due 15 min ago** for the next set: the Run of show bar and the **Timing** card say **Overdue**; the Break screen's "Later today" moves the times.
- [ ] **Time passes +1 h** during a game: "past the usual length", and the casters' tablet talking points about the longest game.
- [ ] **Play 3 sets**, then the Standings scene: **Road to the final**, **Tonight's scenarios**, **What just changed**, **The race**, **Results grid**, **Player leaders**, **Records** ([The Standings screens](/help/standings-views)).
- [ ] **Rotate views** on for a break, then off.
- [ ] **Save a checkpoint** ("Test day · after 3 sets"), play another set, then **Load into simulation** to jump back ([Checkpoints](/help/checkpoints)).
- [ ] **End and put everything back**: the results and schedule are as they were before the test day.
- [ ] Settings → **Export everything** and open the spreadsheets.

## Afterwards
- [ ] Note what went wrong; fix or add it to [When it goes wrong](/help/trouble).
- [ ] If the test day ran in a simulation: **End and put everything back** is all it takes (the clips saved during it go too). Delete the test day's checkpoints.
- [ ] Otherwise **Setup → Tournament reset** (admins): series, game log, drafts, polls and coins back to the start (and the test clips, if you tick that). Automations, teams and settings stay.
`,
  },
  {
    slug: "org-morning", audience: "organisers", title: "Each event morning",
    summary: "What the organiser checks before doors open, on top of the crew's list.",
    keywords: "morning event day doors open briefing",
    body: `
- [ ] The crew have done [Every morning](/help/crew-morning); the status pill says **All good**.
- [ ] **Schedule**: today's times still right; **Run of show** says On time.
- [ ] **Sign-ups / Food & stay**: today's numbers for food and seats.
- [ ] **Teams → People**: last-minute name changes or photos.
- [ ] Captains of today's sets know when their draft starts and have the [captain's guide](/help/captains).
- [ ] Brief the crew: who's at the stream PC, who shoots, when you swap.
- [ ] Post the day's schedule link (**{site}/public**) in the WhatsApp groups.
- [ ] Day ${EVENT.days.length > 1 ? "1" : ""}: say hello on stream at the opening; remind people to open the app for predictions.
`,
  },
  {
    slug: "org-awards", audience: "organisers", title: "Final day: coin champion, best caster, prize ceremony",
    summary: "Final whistle, the best caster vote, and running the prize draft and wheel on stream.",
    keywords: "prize ceremony draft wheel spin award coin champion final whistle best caster vote reveal casting desk sign-up lock delete user",
    body: `
## Before the event
- **[The Prize Plan (PDF)](/LOS6-Prize-Plan.pdf)**: the split, every prize with its donor and value, how each is won and why, and the safeguards. For the other admins and the donors. It reads the prize pools live: after changing them, re-print it (\`sh scripts/print-guides.sh\` with the dev server running) or open {site}/prize-plan and print from the browser.
- **Casting desk** (dashboard → Casting, or /casting for the casting manager): put casters on each series. Anyone can be a caster; everyone put on a series is a candidate in the best caster vote and can use the phone remote (Mute casters). Red = they play in it; amber = they play right before or after.
- **Sign-ups**: lock **player** sign-ups once the teams are final (Sign-ups tab, admins). Spectator sign-ups can stay open. Someone who tries to sign up as a closed kind is told to ask you.
- **Users**: whoever runs the casting needs the **Casting manager** role (the casting desk and the phone remote): send them an invite link, or pick the role next to their name. The bin button deletes someone for good (not admins).

## Coin champion
1. Settle every prediction (or delete the ones you can't settle: that refunds the stakes).
2. Live → Match → **Coin race** → **Final whistle**. The coins freeze and the coin champion is decided (signed up, crew and admins included, not excluded; ties: right calls, then who got there first). Undo reopens the race.

## Best caster
Two separate votes, on the Casting tab → **Best caster vote**:
1. **Round 1, best caster**: **Open the vote** after the Grand Final, **Close it**, then **Reveal**.
2. **Round 2, runner-up caster**: press **Start the runner-up vote**. It opens straight away with the best caster left out (if round 1 was a tie, pick the best caster from the tied names). **Close it**, then **Reveal**.

Each result shows in the app and on the Champions scene once it's revealed. Starting round 2 can be undone (back to round 1's result); round 2's votes are kept.

## Prize ceremony (dashboard → Prizes, admins)
1. Put the **Prizes** scene on air (rebuild the scenes in Setup once so it exists).
2. **Awards**: show "Awards" on stream, then tap **Award to …** for best caster, runner-up caster and coin champion.
3. **Draft board**: champions pick first, then runners-up, then 3rd place. Inside a team, the player with the most MVP votes over the event picks first (ties: more MVP awards), and is picked for you: tap the item they choose. The stream greys it out with their name and announces the pick.
4. **Wheel**: the players of the teams placed 4th to 6th, weighted (4th place 3 tickets, 5th 2, 6th 1, +1 per game won). **Spin** (the server picks and keeps the record), then tap the item the winner chooses. Winners leave the wheel.
Every award can be undone; spins are recorded and can't be redone quietly. Which item goes where (top 9 draft, wheel, best caster, runner-up caster, coin champion, or not handed out) is set at the top of the Prizes tab, under **Prize pools**: the ceremony, the stream and the posters follow it at once. An item already awarded is fixed until you undo that award.
`,
  },
  {
    slug: "org-showmatch", audience: "organisers", title: "The show match: picking the spectator teams",
    summary: "Two teams of four signed-up spectators, a best of 3 with a captains' draft, Friday 10:30 pm.",
    keywords: "show match showmatch spectators 4v4 pick teams captain exhibition fun match friday",
    body: `
Spectators play the show match: **4v4, best of 3**, with a captains' map and civ draft and the usual Indy Coin predictions. It's on the schedule for **Friday at 10:30 pm**, after dinner at Yasir Broast.

## Picking the teams (Dashboard → Show match)
1. **Spectators to pick from** lists everyone signed up as a spectator (tournament players aren't listed). Leave **Only those at the venue** ticked: it uses the days and hours from their sign-up. Anyone who might miss part of it says so.
2. Press **+ Show team 1** or **+ Show team 2** next to a name. Four each.
3. Name each team and pick its colour (the scoreboard, versus and line-up use them).
4. **Make captain** on one player per team: the captain opens the draft.
5. Every change saves at once; **Undo** takes it back. Copilot can do it too ("put Ali, Sara, Bilal and Omar on show team 1, Ali captain").

The players see **You're in the show match** on Home in their app, with their team, the captain and the time. **Tell the players** has a ready message for the WhatsApp group.

## Before it starts
- [ ] Both teams have four players and a captain (the checklist at the top of the tab turns green).
- [ ] Casters on it: the Casting tab, or the casting manager at /casting. A show player can't cast it.
- [ ] During Match 6, start the draft for SHOW at /draft (map draft, then civ draft on the same links; 12 civ picks a team: four players x three games). The captains get **Open as captain** on Home.

## On the day
It runs like any match: **Live → Match → Put on scoreboard**, then **Start game 1**: the line-up form has four civs a team (two flanks, two pockets). Predictions, the MVP vote, replays and the game log work as usual. Show players can stake Indy Coins on it like anyone. The show match doesn't count in the standings.
`,
  },
  {
    slug: "org-referee", audience: "organisers", title: "Referee: lobbies, drops, slinging and drafts",
    summary: "Hosting lobbies, a game started by mistake, drops and restores, early slings, and draft rulings.",
    keywords: "referee admin lobby host drop restore pause sling rule dispute draft redo override",
    body: GUIDE.admin(),
  },
  {
    slug: "org-after", audience: "organisers", title: "After the event",
    summary: "Recap, export, clips, results cards, thank-yous.",
    keywords: "after end finish export recap clips backup results card thank you vod chapters",
    body: `
- [ ] Post the **whole-event recap**: **{site}/recap?day=all** (champions, table, MVP, Indy Coin champion, each day's picks).
- [ ] **Settings → Export everything**: one .zip of spreadsheets (results, every game, standings, teams, player/civ/map stats, MVPs, clips, predictors, coins) plus the recap text. Keep it for next year.
- [ ] Copy the clips listed in **clips.csv** off the OBS PC (the after-movie).
- [ ] **Card** for the Grand Final and any series you haven't posted.
- [ ] YouTube: paste each day's **chapters** (Match → YouTube chapters) into the VOD descriptions.
- [ ] Camera cards backed up (two copies) before wiping.
- [ ] Event fund: final payments; thank the donors.
- [ ] Note what to change for next time.
`,
  },
];
