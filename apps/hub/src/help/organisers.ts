// The organiser's runbook: before, test day, each morning, after.
import { EVENT } from "../lib/event.js";
import type { HelpPage } from "./types.js";

export const ORGANISERS: HelpPage[] = [
  {
    slug: "org-before", audience: "organisers", title: "Two weeks before",
    summary: "Sign-ups, teams, names and photos, schedule, the PCs, OBS and the help links to share.",
    keywords: "prepare setup teams publish lock sign-ups schedule fund food stay obs rebuild keyframe features crew roles",
    body: `
## People
- [ ] Share **{site}** in the WhatsApp groups with [Getting started](/help/start). Watch **Sign-ups** fill up.
- [ ] **Users**: give the crew the **Broadcast crew** role (they sign in once first).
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
Do this about a week before, with the crew, on the real PCs and network. It uses the real features; the **tournament reset** (Setup, admins) puts everything back to before Match 1 afterwards.

## Script (about 2 hours)
- [ ] Everyone signs in; the crew take the **tour**.
- [ ] Morning checklist ([Every morning](/help/crew-morning)) from top to bottom.
- [ ] **Go live** to an unlisted stream. Check sound on a phone with headphones.
- [ ] Put **Match 1** on the scoreboard, run both **drafts** with two people as captains on their phones.
- [ ] Open "who wins" with a 1-minute window; friends vote on their phones (the popup should appear).
- [ ] **Start game 1** (fill in the line-up, **Save line-up and start**), play 10 minutes (or watch a recorded game), save clips with **H**, an instant replay with **R**, one at ½ speed, one with the corner.
- [ ] **End game**, **Record game 1**: pick the winner; game 1's prediction pays out; the score moves.
- [ ] **Loop** the game's clips in a break; check for any black flash.
- [ ] Phone remote on a crew phone: replay from the phone.
- [ ] Pull the network cable on the dashboard laptop for a minute: the **Offline** bar, then "held changes sent".
- [ ] Reload the dashboard during a replay: **Back to Game**.
- [ ] **End series**, MVP vote, **Card**, crown a predictor, copy the **recap**.
- [ ] Venue TVs and the casters' tablet the whole time.
- [ ] Settings → **Export everything** and open the spreadsheets.

## Afterwards
- [ ] Note what went wrong; fix or add it to [When it goes wrong](/help/trouble).
- [ ] **Setup → Tournament reset** (admins): series, game log, drafts, polls and coins back to the start (and the test clips, if you tick that).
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
- **Users**: give whoever runs the casting the **Casting manager** role (the casting desk and the phone remote). The bin button deletes someone for good (not admins).

## Coin champion
1. Settle every prediction (or delete the ones you can't settle: that refunds the stakes).
2. Live → Match → **Coin race** → **Final whistle**. The coins freeze and the coin champion is decided (signed up, not crew or admin, not excluded; ties: right calls, then who got there first). Undo reopens the race.

## Best caster
Casting tab → **Best caster vote**: **Open the vote** after the Grand Final, **Close it**, then **Reveal**. The top two win (best caster, runner-up). The result shows in the app and on the Champions scene.

## Prize ceremony (dashboard → Prizes, admins)
1. Put the **Prizes** scene on air (rebuild the scenes in Setup once so it exists).
2. **Awards**: show "Awards" on stream, then tap **Award to …** for best caster, runner-up caster and coin champion.
3. **Draft board**: champions pick first, then runners-up, then 3rd place. Tap who in the team picks (captain first), then the item they choose. The stream greys it out with their name and announces the pick.
4. **Wheel**: the players of the teams placed 4th to 6th, weighted (4th place 3 tickets, 5th 2, 6th 1, +1 per game won). **Spin** (the server picks and keeps the record), then tap the item the winner chooses. Winners leave the wheel.
Every award can be undone; spins are recorded and can't be redone quietly. Which item goes where (top 9 draft, wheel, best caster, runner-up caster, coin champion, or not handed out) is set at the top of the Prizes tab, under **Prize pools**: the ceremony, the stream and the posters follow it at once. An item already awarded is fixed until you undo that award.
`,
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
