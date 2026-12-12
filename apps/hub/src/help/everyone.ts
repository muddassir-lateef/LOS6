// Help pages for spectators and players. Keep the words plain: most people read this on a phone.
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, MIN_STAKE, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../lib/coinRules.js";
import { EVENT } from "../lib/event.js";
import type { HelpPage } from "./types.js";
import { demote, GUIDE, wikiLink } from "./roleGuides.js";

const days = `${EVENT.days.length} days`;

export const EVERYONE: HelpPage[] = [
  {
    slug: "start", audience: "everyone", title: "Getting started",
    summary: "Sign in, sign up once, and find your way around the app.",
    keywords: "login sign in discord register sign-up account install home screen qr code forgot password can't log in",
    body: `
League of Shaheens VI is ${days} of Age of Empires II in ${EVENT.city} (${EVENT.venue.name}). The LOS6 app at **{site}** follows every match live, and you can predict results with Indy Coins, vote in polls and share photos.

## 1. Sign in
Open **{site}** and press **Continue with Discord**. We only use your Discord name and picture.

Signed up before but can't get back in (new phone, forgot your Discord login)? **Ask an admin for your sign-in QR code.** Scan it with your phone camera and you're in your own account, no Discord needed. Each code works once, for a few minutes.

## 2. Sign up (once)
The first time, a short form asks how you're coming:
- **Player** or **Spectator**.
- **Which days you'll be there.** Tap the outlined days (17–20). Not sure? Pick your best guess: you can change it any time from **Me → Your sign-up → Edit**.
- Optional: casting, a ride, a bed, your WhatsApp number.

Press **Complete sign-up**. If something's missing, the form takes you to it.

## 3. The app
The bar at the bottom:
| Tab | What's there |
|---|---|
| **Home** | The match on now (or next), the next meal, the teams, open predictions and polls |
| **Predict** | Stake Indy Coins on results. See [Predictions & Indy Coins](/help/predictions) |
| **Polls** | Vote and earn ${VOTE_REWARD} coins. See [Polls](/help/polls) |
| **Ranks** | The Indy Coin leaderboard and today's best predictors |
| **Food** | Every meal, where and when |
| **Me** | Your sign-up, the look (light or dark), event info, sign out |

Your coins are always in the top right. **Ask** (bottom right) is Shaheen, an AI guide: ask anything about the event in English or Urdu.

## Tip: put it on your home screen
On Android (Chrome): ⋮ → **Add to Home screen**. On iPhone (Safari): Share → **Add to Home Screen**. It then opens like an app.
`,
  },
  {
    slug: "predictions", audience: "everyone", title: "Predictions & Indy Coins",
    summary: `How Indy Coins work: start with ${START_COINS.toLocaleString()}, stake on results, win a share of the pot.`,
    keywords: "coins bet stake odds pot payout leaderboard wallet predictor of the day bonus win lose",
    body: `
Indy Coins are just for fun: they can't be bought or cashed out.

## The rules
- Everyone starts with **${START_COINS.toLocaleString()}** coins.
- Voting in a **poll** earns **${VOTE_REWARD}** coins (once per poll).
- A **prediction** takes a stake of at least **${MIN_STAKE}** coins. You can't stake more than you have.
- When the result is in, everyone who called it **splits the whole pot** in proportion to what they staked, plus **${HOUSE_BONUS}** coins from the house (each gets at most their stake again from that). Grand Final predictions get a **${FINAL_JACKPOT.toLocaleString()}** jackpot from the house.
- Players can stake on their own series too.
- Down to almost nothing? Once a day you're topped back up to **${COMEBACK}** coins, so you're never out.
- Called it wrong? Your stake is gone.

## How to predict
1. A prediction opens before a game (it also **pops up** on your screen).
2. Pick an amount: 50, 100, 250, 500 or **All in**.
3. Tap your call. "pays 2.0×" next to each option shows what each coin pays back if it's right, as things stand.
4. Until it **locks** you can change your call or your stake. Raising takes more coins, lowering gives them back.
5. Once the crew lock it (usually as the game starts) nothing can change. When they mark the result, winners are paid at once.

## Examples
- 500 coins in the pot, 400 of them on the winner, plus the house's 100: the 400 share 500 + 100. Your 100 comes back as 150.
- 1,000 in the pot, 400 on the winner, plus the house's 100: your 100 comes back as 275.
- Nobody called it: nobody is paid; the stakes are gone.

## Mistakes and changes
If the crew mark the wrong answer, they fix it and the payouts are redone automatically. If they reopen a prediction, payouts are taken back until it's settled again; your stake stays on it.

## Leaderboard and predictor of the day
**Ranks** shows everyone by coins (ties share a place). Each day the person with the most right calls (then the most coins won) can be crowned **predictor of the day**: a bonus of ${PREDICTOR_BONUS} coins and a shout-out on stream. The app shows your streak of right calls.

## Your wallet
The coin count in the top bar is what you can spend. Coins riding on open predictions aren't in it; they come back (or more) when the result is in.
`,
  },
  {
    slug: "polls", audience: "everyone", title: "Polls and the vote popup",
    summary: "Polls pop up on your screen when they open: vote there, or later in the Polls tab.",
    keywords: "vote popup mvp clip of the day locked closed countdown not now fantasy league apni team captain credits",
    body: `
During the show the crew open **polls** (MVP of the series, best moment, clip of the day…) and **predictions** (who wins, game length…).

## The popup
When one opens, it **pops up** on your phone or computer if you have the app open: vote right there. **Not now** puts it away; you can still vote in **Polls** or **Predict** until it locks. If you open the app later while it's still open, it pops up then. It never asks twice.

## Votes
- A poll vote earns **${VOTE_REWARD} coins** (once per poll); you can change your vote until it locks.
- "Open · 1:45" is the time left. When it hits zero, or the crew press **Lock**, voting stops.
- After you vote you see how everyone else voted.

## MVP votes
After each series, its six players are on a poll: pick the one who played best. The series MVP is the most-voted player; the tournament MVP is whoever was series MVP most often. MVP votes also decide the prize draft: in each of the top three teams, the player with the most MVP votes over the event picks a prize first.

## The Crowd Scouting Report
While it's open, a card on your Home screen takes you to it (or go to **/scout**). It's one page, a card per player: tap a player you know and move their **Strategy**, **Economy**, **Army** and **Teamwork** sliders (1 to 10). To keep a sense of scale, each number shows the Elo it stands for in that skill (1 = under 1000, 10 = 2000+), and each slider tells you who else you put at that level ("Same as Tiger", "Between Aqeel (5) and Combo (8)"). Players you don't tap count as not rated (**Skip** takes one back off). You can't rate yourself.

**Send** when you're done. Rate at least 3 players and you get **Indy Coins** once. You can change your answers until the crew locks it. Only the totals are ever shown, never what you answered. The casters show what the crowd thinks, and later how it compares with what really happens.

## The fantasy league (My Team)
Go to **/fantasy** (or **Event → My Team**, or the **My Team** card on your Home screen). Pick **3 players from 3 different teams** within **27 credits**, give your team a name, and tap the star on one of them to make them your **captain** (their points count double).

- **Prices** come from Crowd scouting: the crowd's best-rated player costs 15, the lowest 3, everyone else spread in between by their place in the crowd's order (not rated yet: 9). Prices move with the ratings while Crowd scouting is open and freeze when it locks (Fri 27 Nov, 11:59 pm at the latest). If a price rise pushes your saved team over 27 credits, the page tells you and the leaderboard marks your team: swap a player and save, or it scores nothing.
- **Points:** a player scores **their team's points × their price**. The team gets +3 for every map won, +2 for winning a series, +1 more for a 2–0, and +3 for beating a team the crowd rated higher. So a map won is worth 45 for a 15-credit star and 9 for a 3-credit pick: every credit earns the same, so spend it well.
- **Indy Coins:** 50 for entering (once), and 300 / 200 / 100 for the top 3 at the end.
- Change your team as often as you like **until the first match starts**; then every team is locked for the whole tournament. Every team is public: the **Leaderboard** tab shows everyone's picks and points, live.
- Players can enter too, and can pick themselves.

## Not signed in?
The schedule and recap pages show a bar when a poll is open: **Vote in the app** signs you in and takes you there.
`,
  },
  {
    slug: "photos", audience: "everyone", title: "Sharing a photo",
    summary: "Send your best shots to the venue TVs and the stream's break screen.",
    keywords: "camera picture upload gallery approve crowd photo",
    body: `
Your best shot of the day can go on the venue TVs and the stream's break screen.

1. **Home → Share a photo → Take or choose a photo** (camera or gallery).
2. Add a caption if you like, then **Send photo**.
3. The crew check every photo before it shows anywhere. You'll see yours as *waiting* until then, and you can **Take back** a photo that's still waiting.

Please only send photos of the event that are fine on a big screen, and ask people before you photograph them up close.
`,
  },
  {
    slug: "captains", audience: "everyone", title: "Captain's guide: the draft",
    summary: "How the map and civ drafts work, your link, the turn timer, and what if you're slow.",
    keywords: "captain draft map civ pick ban link turn timer aoe2cm ready search categories filters groups archer cavalry paladin",
    body: `
Each series (a best of 3, or the best of 5 Grand Final) starts with two drafts, done **once per series**, before game 1: a **map draft** and a **civ draft**. Each team's **captain** does them.

## Before it starts
- When the crew start your team's draft, it shows on **Home** in the app for everyone on your team: **Your team's draft is ready**. The captain presses **Open as captain** on their phone or laptop; the others can **Watch**. Don't share the captain's link: it lets whoever has it pick for your team.
- Not signed up in the app? The crew can still send you the link (or show a QR code).
- **Who's Team A?** A **toss fight** before the draft: one player from each team plays a match of Wehle Warriors (the LOS6 fighting game), shown live on stream. The winner chooses to be the **host** (Team A: bans first in both drafts and picks the first civ) or the **guest** (Team B: picks the first map). The draft page tells both captains the result before it starts. If the fight can't happen, the crew use a coin toss. The Grand Final is decided the same way.
- **The map draft** uses all ten maps, Arabia included: there's no admin map. In a best of 3, Team A bans, Team B bans, Team B picks, Team A picks, then Team A bans, Team B bans, Team B bans, Team A bans (three bans and one pick each). In the best of 5 Grand Final: bans A, B, picks B, A, A, B, bans A, B (two bans and two picks each). Then the draft picks **game 1 at random** from the last two maps. After each game, the team that lost picks the next map from your set's maps not played yet.
- The 4v4 show match keeps its old way: Arabia is game 1, then each team bans one map and picks one.
- The civ draft gives your team **a civ for every player in every game**, so nobody plays the same civ twice in the series: **9 picks** in a best of 3 (3 players x 3 games), **15** in the best of 5 Grand Final, **12** in the 4v4 show match. Each team also bans **two** civs first. A civ banned or picked by either team is gone for both: no mirrors.

## How it goes
1. Open your link and press **I'm ready** when your team is set. The draft starts once both captains are ready. It looks like aoe2cm: at the top, every turn of the draft in a row (yours say **You**; the one being played is outlined). Below that, both teams side by side with their picks and bans. Under the teams, next to the clock, a line tells you what to do: **Your turn: BAN** (red), **Your turn: PICK** (gold), or who's choosing and when your next turn is.
2. On your turn, tap a map (or civ) in the grid at the bottom. One tap locks it in, so check the line says Ban or Pick first.
3. The other captain does the same. The draft shows live on stream and on the venue TVs as each turn is played.
4. When the map draft is finished, **the same page moves on to the civ draft** by itself: no new link, no reload. The set's maps show at the top: game 1 (the random map) and each team's picks, so you know what you're drafting for. The **Maps** chip at the start of the turns row opens the finished map draft again.
5. Before the civ draft starts, you get time to **make your categories** (below). Press **I'm ready** when your team is set: the civ draft starts once both captains are.

## Finding a map or civ fast
- In either draft, **just start typing** a name: the matches light up and the rest fade, without moving. **Arrow keys** step through the matches; **Enter** picks the highlighted one, and **Enter again** locks it in. **Esc** clears. In the map draft you can also type a map type: **open**, **closed**, **nomad**.

## Your categories
- Between the map draft and the civ draft, make your own groups of civs, the way your team thinks: **Cavalry**, **Archers**, a map like **Arabia**, anything. Type a name and press **Add**, then click civs (or drag them onto a category) to put them in. Click a civ again to take it out. A civ can be in several categories; its tile shows **×2**, **×3**. Double-click a name to rename it.
- No time? **Start from the tech tree** makes Archers (full Arbalester), Cavalry (full Cavalier) and Paladin for you to change.
- In the civ draft your categories become the **filters** next to the search and a **coloured dot** on each civ. Above each team's picks: how many of their civs are in each of your categories.
- Only you see them. They stay on that device for your team's next set, and the other team and the stream never see them.

## The timer
Each turn has **30 seconds**. The map draft takes about 4 minutes at most (2 in the show match); the civ draft about 11 minutes (best of 3), 14 (show match) or 17 (Grand Final). If a captain doesn't choose in time, the draft **picks at random for them** and carries on, so don't leave your team to chance. Plan with your team **before** the draft starts.

## A pick is final
A wrong click, a random civ or a timed-out turn **stands**: it is not redone, **even if the other team agrees**. Only a technical failure of the draft site itself gets a new draft (the admin decides).

## When
The draft is done **in advance**, during the match before yours, so your team can sit down and play as soon as its setup is done.

## After the draft
Games are played on the drafted maps with the drafted civs. Before each game the crew record who plays which civ and flank or pocket; the stream's **Line-up** shows it.

## Something wrong?
Tell the crew straight away. Only the organiser can reset a draft: that makes a new draft and the old links stop working.

See also: [For players](/help/players) and the [rules](/guide).
`,
  },
  {
    slug: "players", audience: "everyone", title: "For players",
    summary: "Your team, your player card, your name and photo on stream, and where to be when.",
    keywords: "team player card known as nickname photo schedule match time flank pocket",
    body: `
## Your team and matches
**Home → Teams** lists every team (yours first). **Schedule & results** has every match with its time; your team plays every other team once (best of 3), and the top two play the best-of-5 **Grand Final**. All times are Lahore time.

## Your player card
Tap any player's name (in Teams, or on the casters' screen) for their card: games and wins, the civs they've played, flank or pocket, and MVP titles. It fills itself in from the recorded games.

## Your name and photo on stream
The stream and the app use the name everyone knows you by (**Known as**), not necessarily your Discord name. To change it, ask the organiser.

Your **photo** appears on the Versus and Line-up scenes and your player card. Send the organiser a clear photo of your face (phone selfie is fine, facing the camera, good light); they'll turn it into a cut-out.

## Captains
When your team's draft is ready it shows on **Home** in the app. See the [captain's guide](/help/captains) for how the draft works.

## Conduct
- No stream, no casters, no outside help at your station.
- Up to 5 minutes of pauses per team per game, for technical problems only.
- Respect opponents, casters and staff. The admins have the final word.

## Rules to know by heart
- Be at your station **15 minutes before your match**.
- **Sling only in Imperial**: you may send resources to a teammate only once you are in the Imperial Age. An earlier sling: the admin decides with both captains, by how much it changed the game.
- **A drop**: everyone pauses at once, nobody looks around the map, the game is closed together and restored from the save. If it can't be restored, the admin decides who was clearly ahead.
- A game started by mistake (a lobby bug, a drop while loading) is remade with the same civs and positions, no penalty.
- The admins can override any rule in special circumstances. The full rules: [Event info → Rules](/guide).

## Before you come
[Event info](/guide) has what to bring, the rules and the venue.
`,
  },
  {
    slug: "casting", audience: "everyone", title: "Casting manager and casters",
    summary: "Putting casters on every match, the casters' desk, the tablet and the phone remote.",
    keywords: "caster casting manager desk mic commentary commentate remote tablet best caster assign who casts",
    body: `
**Casting manager**: you put casters on every match. The organiser sends you an **invite link**; open it, sign in with Discord, and the app shows a **Casting** button at the top (the casting desk) and **Remote** (the phone remote). The sign-up form is optional for you.

**Casters**: no role or link needed. Once the casting manager puts you on a match, **Home** in the app shows **You're casting** with your matches, and the **Remote** button appears.

## Casting manager
${demote(GUIDE.castingManager(wikiLink))}
## Casters
${demote(GUIDE.casters(wikiLink))}
`,
  },
  {
    slug: "faq", audience: "everyone", title: "FAQ",
    summary: "Can't vote? Coins missing? Wrong name? Quick answers.",
    keywords: "problem help question cant vote coins missing wrong name sign in logout",
    body: `
### I can't vote
The poll may be **locked** (the crew lock it as the game starts) or its time is up ("Open · 0:00"). Predictions also need at least ${MIN_STAKE} free coins.

### Where did my coins go?
Coins you've staked on open predictions aren't counted in your total until the result is in. If you called it wrong, the stake is gone; if right, you get your share of the pot plus the house top-up. See [Predictions & Indy Coins](/help/predictions).

### The popup keeps… / doesn't pop up
It pops up once per poll while the app is open. After **Not now** or voting it won't ask again. It doesn't pop up on the tab where that poll already is.

### My name is wrong on stream
Ask the organiser to set your **Known as** name; it changes everywhere at once.

### I can't sign in
Use the Discord account you signed up with. On a shared phone, sign out from **Me → Sign out** first.

Still stuck? **Ask an admin for your sign-in QR code**: scan it with your phone camera and you're signed in to your own account, no Discord needed. (It's for people who already signed up; new people sign up with Discord.)

### The app looks stuck
Pull down to refresh, or close and reopen it. If a red **Offline** bar shows, your internet dropped; it catches up by itself.

### Can I play in the show match?
The show match (Friday 10:30 pm, 4v4, best of 3) is played by spectators. The organiser picks the teams from everyone **signed up as a spectator** who's at the venue then, so keep your days and hours in **Me → Your sign-up** right. If you're picked, **Home** shows **You're in the show match**.

### Who do I ask?
**Ask** (bottom right) answers most questions. For anything else, the crew at the stream desk or the organiser.
`,
  },
];
