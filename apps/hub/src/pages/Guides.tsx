// /guides: the show and role guides as A4 pages, printed to PDF (scripts/print-guides.sh, output
// public/LOS6-Guides.pdf). One page per role: casting manager, casters, observer, overlay operator,
// admin / referee, players and captains, spectators and Indy Coin players; plus the setup and the
// run of show. Text lives here (not in the database); the screenshots are in public/guides/.
// Same paper look as the handbook (handbook.css).

import { useEffect } from "react";
import { installPaper } from "../components/Paper";
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../lib/coinRules";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import { Md, Page, Scene, sections, Title, useQr } from "./Handbook";
import "../styles/theme.css";
import "./handbook.css";
import "./guides.css";

const SITE = PUBLIC_SITE;
/** A link that prints as its short address. */
const L = (path: string) => `[${PUBLIC_SITE_HOST}${path}](${SITE}${path})`;

function Cards({ md, cols = 2 }: { md: string; cols?: 1 | 2 }) {
  const all = sections(md).filter((s) => s.title);
  return <div className={`gd-cards c${cols}`}>{all.map((s) => <div key={s.title} className="hb-rule-card"><Md s={s} /></div>)}</div>;
}

function Shot({ src, caption, phone }: { src: string; caption: string; phone?: boolean }) {
  return (
    <figure className={`gd-shot${phone ? " phone" : ""}`}>
      <img src={src} alt="" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Where({ items }: { items: [string, string][] }) {
  return (
    <div className="gd-where">
      <span className="hb-kicker">Where you work</span>
      {items.map(([what, path]) => <div key={what}><b>{what}</b><span>{path.startsWith("/") ? `${PUBLIC_SITE_HOST}${path}` : path}</span></div>)}
    </div>
  );
}

export function GuidesPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Show & Role Guides";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const qrHelp = useQr(`${SITE}/help`);
  const qrPublic = useQr(`${SITE}/public`);
  const ready = !!(qrHelp && qrPublic);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the guides…</p>;

  let n = 1;
  return (
    <div className="hb">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>
      <Cover />
      <Page n={++n} section="Who does what"><Roles qr={qrHelp!} /></Page>
      <Page n={++n} section="The setup"><Setup /></Page>
      <Page n={++n} section="Run of show"><RunOfShow /></Page>
      <Page n={++n} section="Overlay operator"><Operator /></Page>
      <Page n={++n} section="Observer"><Observer /></Page>
      <Page n={++n} section="Casters"><Casters /></Page>
      <Page n={++n} section="Casting manager"><CastingManager /></Page>
      <Page n={++n} section="Admin and referee"><Admin /></Page>
      <Page n={++n} section="Players and captains"><Players /></Page>
      <Page n={++n} section="Spectators"><Spectators qr={qrPublic!} /></Page>
      <Back qr={qrHelp!} />
    </div>
  );
}

// ------------------------------------------------------------------ covers

function Cover() {
  return (
    <section className="hb-page hb-cover">
      <Scene />
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <img className="hb-cover-falcon" src="/brand/falcon-flight.svg" alt="" />
      <div className="hb-cover-text">
        <img className="hb-cover-logo" src="/brand/logo-full-512.webp" alt="League of Shaheens VI" />
        <span className="hb-cover-kicker">Crew, casters, players and spectators</span>
        <h1>Show &amp; Role Guides</h1>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <p className="hb-cover-date">How the show runs, and what you do in it</p>
      </div>
      <div className="hb-cover-foot">Setup · Run of show · Operator · Observer · Casters · Casting · Admin · Players · Spectators</div>
    </section>
  );
}

function Back({ qr }: { qr: string }) {
  return (
    <section className="hb-page hb-cover hb-back">
      <Scene />
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <div className="hb-back-text">
        <img className="hb-back-icon" src="/brand/logo-icon-384.webp" alt="" />
        <h2>Stuck? Ask.</h2>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <a className="hb-back-qr" href={`${SITE}/help`}><img src={qr} alt="" /></a>
        <p>Every button, step by step, in the help pages:</p>
        <p className="hb-back-url">{PUBLIC_SITE_HOST}/help</p>
        <p className="hb-back-small">Signed in, the "Ask Shaheen" assistant answers questions about the event, and crew have Copilot on the dashboard.</p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ who does what

const ROLES: [string, string, string, string][] = [
  ["Admin / referee", "admin", "Runs the event. Hosts lobbies, rules on disputes, handles drops and restores. Final word on everything.", "Dashboard (full)"],
  ["Overlay operator", "live", "Drives OBS from the dashboard: scenes, graphics, replays, clips, polls, the game log.", "Dashboard → Live"],
  ["Observer", "casting", "Moves the camera in the game (in-game spectating or CaptureAge) so viewers see the action.", "Observer PC"],
  ["Casting manager", "polls", "Decides who casts each match, avoiding clashes with their own games.", "/casting"],
  ["Casters", "casting", "Talk the viewers through the drafts and the games. Mute themselves when needed from the phone remote.", "/casters · /remote"],
  ["Players and captains", "teams", "Draft, play, report problems the right way. Captains run their team's draft.", "/draft link from the crew"],
  ["Spectators", "live", "Follow the scores, vote in polls, share crowd photos, vote for the best caster.", "/public"],
  ["Indy Coin players", "leaderboard", "Spectators who stake coins on predictions; the top one wins a prize.", "/public → Predictions"],
];

function Roles({ qr }: { qr: string }) {
  return (
    <>
      <Title kicker="One event, eight jobs" title="Who Does What" />
      <p className="hb-lead short">
        Find your role, then turn to its page. Everything you press is in the event hub at <b>{PUBLIC_SITE_HOST}</b>: sign in with your account
        and the hub shows what your role can use. Crew buttons that change something always offer <b>Undo</b>.
      </p>
      <div className="gd-roles">
        {ROLES.map(([t, , d, w]) => (
          <div key={t} className="gd-role">
            <b>{t}</b>
            <span>{d}</span>
            <i>{w}</i>
          </div>
        ))}
      </div>
      <div className="gd-qr-row">
        <img src={qr} alt="" />
        <div>
          <b>The help pages</b>
          <span>Step by step for every screen, with search: {PUBLIC_SITE_HOST}/help</span>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ setup

function Setup() {
  return (
    <>
      <Title kicker="Who sees and hears what" title="The Setup" />
      <svg className="gd-diagram" viewBox="0 0 760 420" role="img" aria-label="Setup diagram">
        <defs>
          <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8e1b1b" /></marker>
          <marker id="ag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b8893a" /></marker>
        </defs>
        {/* boxes */}
        <g className="gd-box"><rect x="20" y="30" width="190" height="86" rx="10" /><text x="115" y="62">Player PCs</text><text className="s" x="115" y="84">6 players in the game</text><text className="s" x="115" y="102">no stream, no casters</text></g>
        <g className="gd-box"><rect x="20" y="170" width="190" height="86" rx="10" /><text x="115" y="202">Observer PC</text><text className="s" x="115" y="224">spectates the game</text><text className="s" x="115" y="242">(in-game or CaptureAge)</text></g>
        <g className="gd-box"><rect x="20" y="310" width="190" height="80" rx="10" /><text x="115" y="342">Cameras</text><text className="s" x="115" y="364">room cam, casters cam</text></g>
        <g className="gd-box hot"><rect x="285" y="150" width="200" height="126" rx="12" /><text x="385" y="184">Stream PC</text><text className="s" x="385" y="206">OBS + the dashboard</text><text className="s" x="385" y="224">overlay operator</text><text className="s" x="385" y="242">scenes, overlays, replays,</text><text className="s" x="385" y="258">the audio mixer</text></g>
        <g className="gd-box"><rect x="560" y="30" width="180" height="80" rx="10" /><text x="650" y="62">The stream</text><text className="s" x="650" y="84">what viewers watch</text></g>
        <g className="gd-box"><rect x="560" y="170" width="180" height="86" rx="10" /><text x="650" y="202">Casters' desk</text><text className="s" x="650" y="224">screen with the program feed</text><text className="s" x="650" y="242">mics, tablet, phone remote</text></g>
        <g className="gd-box"><rect x="560" y="310" width="180" height="80" rx="10" /><text x="650" y="342">Crew headphones</text><text className="s" x="650" y="364">hear the casters</text></g>
        {/* arrows */}
        <path className="gd-ar" d="M115 116 V170" markerEnd="url(#ar)" /><text className="gd-al" x="122" y="148" textAnchor="start">joins the lobby</text>
        <path className="gd-ar" d="M210 213 H285" markerEnd="url(#ar)" /><text className="gd-al" x="247" y="205">game feed</text>
        <path className="gd-ar" d="M210 350 C250 350 255 290 300 276" markerEnd="url(#ar)" />
        <path className="gd-ar" d="M440 150 C470 80 520 70 560 70" markerEnd="url(#ar)" /><text className="gd-al" x="505" y="92">program</text>
        <path className="gd-ar" d="M485 200 H560" markerEnd="url(#ar)" /><text className="gd-al" x="522" y="192">live feed</text>
        <path className="gd-ag" d="M560 236 H485" markerEnd="url(#ag)" /><text className="gd-al g" x="522" y="252">caster mics</text>
        <path className="gd-ag" d="M440 276 C470 340 520 350 560 350" markerEnd="url(#ag)" /><text className="gd-al g" x="500" y="330">casters' audio</text>
      </svg>
      <div className="gd-legend"><span><i className="r" /> pictures</span><span><i className="g" /> sound</span></div>
      <Cards md={`
## Pictures
- The **observer PC** spectates the live game; its screen is the **Game** source in OBS.
- The **stream PC** runs OBS and the dashboard. The overlay operator puts scenes on air; overlays (scoreboard, versus, line-up, replays, polls) sit on top.
- The casters' desk has a **screen with the live program feed** (what viewers see, in real time), so they talk about what is actually on air.

## Sound
- The **casters' mics** go into the stream PC's mixer, and from there to the stream.
- The **crew headphones** (observer, operator, admin) hear the casters, so the observer can follow what they talk about and the operator knows when to cut.
- **Players never hear the casters or see the stream.** Keep the speakers and the casters' screen out of the players' sight and earshot.

## Small screens
- **Casters' tablet**: ${L("/casters")} (no sign-in) shows the match, records and cues from the operator.
- **Phone remote**: ${L("/remote")} for instant replays, clips and muting the casters' mics.
- **Venue TVs**: ${L("/tv")} full screen, for the room.

## Before the first match
- OBS connected (status pill **All good**), replay buffer on, caster mics moving in the mixer.
- Observer signed in to the game and able to join a lobby as a spectator.
- The casters' screen shows the program, the tablet shows the match.
`} />
    </>
  );
}

// ------------------------------------------------------------------ run of show

const TIMELINE: [string, string, string][] = [
  ["During the previous match", "Drafts", "The next two teams' captains do the map and civ drafts on their phones (links from the crew). Strategy is planned before the draft starts: every turn is 30 s, the whole draft takes up to about 7 minutes."],
  ["−15 min", "Setup window", "The previous match is over. Interviews on stream while the next teams sit down, log in and set up."],
  ["0:00", "Versus, then the draft talk", "Versus scene, then the casters talk through the draft for 5 to 15 minutes (Draft scene, then the Line-up for game 1)."],
  ["Game 1", "Live game", "Game scene. Instant replays of big fights; good moments saved as clips."],
  ["After each game", "Replay and highlights", "The best moment as a replay, the casters' recap, then a loop of that game's highlights while the lobby is made for the next game. Line-up for the next game."],
  ["Games 2 and 3", "Same again", "Game 3 only if it's 1–1. The Grand Final is a best of 5."],
  ["After the match", "Result and interviews", "End series, MVP vote, standings. Interview the winning team, then the losing team, while the next teams set up. Then the next draft talk."],
];

function RunOfShow() {
  return (
    <>
      <Title kicker="One match, start to finish" title="Run of Show" />
      <ol className="gd-tl">
        {TIMELINE.map(([t, h, d]) => (
          <li key={h}>
            <span className="gd-tl-t">{t}</span>
            <span className="gd-tl-dot" />
            <div><b>{h}</b><span>{d}</span></div>
          </li>
        ))}
      </ol>
      <Cards md={`
## Two kinds of clips
- **Instant replay** (**R**, or the phone remote): the last 10, 20 or 30 seconds, played on stream right away, then back to the game. **Shift**+**R** for slow motion.
- **Save a clip** (**H**): keeps a good moment (a raid, a big fight, a comeback) without showing it. Star the best ones: they make the after-game highlights loop and the end-of-day highlight reel.

## Timing
- A best of 3 takes about 2 hours, with a 30-minute break before the next match.
- If the show runs late, the dashboard's **Run of show** bar says how far behind, and **Push back** moves the rest of the day on the schedule.
- The draft is never what makes a match late: it is done during the previous one.
`} />
    </>
  );
}

// ------------------------------------------------------------------ overlay operator

function Operator() {
  return (
    <>
      <Title kicker="The stream PC" title="Overlay Operator" />
      <div className="gd-shots"><Shot src="/guides/versus.webp" caption="Versus scene (new look)" /><Shot src="/guides/draft.webp" caption="Draft scene" /></div>
      <Cards md={`
## Before each match
- **Live → Match → Series → Put on scoreboard** for the next match.
- **Starting Soon** or **Break** with a countdown, then **Versus** when the teams are ready.
- Game ready to launch: **Start game N** opens the line-up form (map, every player's civ, flank or pocket). **Save line-up and start game N**: the game starts and the **Line-up** scene shows the matchup.
- **Who wins the series?** prediction (pops up on every phone).

## During a game
- Saving the line-up started the game: predictions locked, clips belong to it.
- **Game** scene; **Game + PiP**, **Team A/B** comms and **Room Cam** for moments.
- **R** instant replay, **H** save a clip. Watch the monitors after every switch.

## After a game
- **Record game N** with the winner (pays out the game prediction). The score only changes through the game log.
- Replay the best moment, then the **Casters** scene, then **Loop** that game's clips. **Clip sound** is off by default: the casters talk over the highlights.

## After the match
- **End series**, open the **MVP vote**, **Standings**.
- **Room Cam** for the interviews (lower third with the name), winners first.
- The **Next step** card always says what to press next.

## Look and cues
- The top bar switches the overlay look (**v1** classic, **v2** with the video backgrounds).
- **Graphics → Caster cues** sends a line to the casters' tablet ("30 s to break").
`} />
      <Where items={[["Dashboard", "/ (sign in) → Live"], ["Help", "/help/on-air"]]} />
    </>
  );
}

// ------------------------------------------------------------------ observer

function Observer() {
  return (
    <>
      <Title kicker="The camera in the game" title="Observer" />
      <p className="hb-lead short">
        Viewers only see what you look at. Your job is to be where the action is a second before it happens, and to stay there long enough for
        the casters to explain it.
      </p>
      <Cards md={`
## Setting up
- Join each lobby as a **spectator** (the admin hosts). With **CaptureAge**, open the live game in it; either way your screen is the **Game** feed.
- Full screen, game UI tidy: the stats bar visible, chat hidden, no personal overlays (Discord, notifications) on this PC.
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
`} />
      <Where items={[["Game feed", "Observer PC (in-game or CaptureAge)"], ["Phone remote", "/remote"]]} />
    </>
  );
}

// ------------------------------------------------------------------ casters

function Casters() {
  return (
    <>
      <Title kicker="On the mic" title="Casters" />
      <div className="gd-shots one"><Shot src="/guides/casters-tablet.webp" caption={`The casters' tablet: ${PUBLIC_SITE_HOST}/casters`} /></div>
      <Cards md={`
## At the desk
- The **screen** in front of you is the live program: talk about what viewers see.
- The **tablet** (${L("/casters")}, no sign-in) has the match on air, both rosters with their records (tap a name for the player card), civ win rates, the series so far and **cues** from the operator.
- Your **phone**: ${L("/remote")} (sign in). Instant replay, Save a clip, and **Mute casters** for a cough or an off-air word. Unmute when done: the dashboard shows "Casters muted" until you do.

## The flow of a match
- **Draft talk** (5 to 15 minutes): the map picks and bans, the civs, who plays what, what each team is likely to do.
- **The game**: call the action; let the replays breathe; the observer listens to you.
- **After each game**: a short recap over the replay and the highlights loop.
- **After the match**: the interviews, winners then losers.

## Good casting
- Two casters: one calls the play, the other explains why. Hand over with a question.
- Say team and player names often; viewers join halfway through.

## Best caster award
- Everyone who casts a match is a **caster**, and is up for the **best caster** and **runner-up caster** awards.
- Every signed-up player and spectator can vote, once, and not for themselves. Results are shown at the prize ceremony.
`} />
    </>
  );
}

// ------------------------------------------------------------------ casting manager

function CastingManager() {
  return (
    <>
      <Title kicker="Who casts what" title="Casting Manager" />
      <p className="hb-lead short">
        You put casters on every match. In the hub your role is <b>Casting manager</b>: you can open the casting desk and the phone remote.
      </p>
      <Cards md={`
## The casting desk
- Open ${L("/casting")} (signed in). Every match is listed in running order, with its time and teams.
- **Add a caster** from everyone who has signed in to the hub. Two per match is ideal; one works.
- Remove one with the cross; **Undo** puts them back.

## Conflicts
- **Plays in this match**: that person is a player in it. Pick someone else.
- **Plays right before / right after**: they would have to run from their station to the desk. Allowed, but avoid it when you can.
- Conflicts update by themselves when teams are published or the schedule moves.

## What it changes
- The casters' names appear on the schedule, the match cards and the **caster names** overlay when the match goes on air.
- Everyone on the desk gets the **phone remote** and becomes a candidate for the best caster award.

## Checklist
- Every match has casters for the whole day by the morning.
- The Grand Final gets your two strongest casters, and neither of them plays in it.
- Tell each caster their slots, and to be at the desk 15 minutes before.
`} />
      <Where items={[["Casting desk", "/casting"], ["Phone remote", "/remote"], ["Casters' tablet", "/casters"]]} />
    </>
  );
}

// ------------------------------------------------------------------ admin / referee

function Admin() {
  return (
    <>
      <Title kicker="Final word" title="Admin & Referee" />
      <Cards md={`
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
`} />
      <Where items={[["Full rules", "/guide → Rules"], ["Series clock", "Dashboard → Live → Match"]]} />
    </>
  );
}

// ------------------------------------------------------------------ players

function Players() {
  return (
    <>
      <Title kicker="Draft, play, win" title="Players & Captains" />
      <Cards md={`
## Before your match
- Be at your station **15 minutes before your match**: log in, plug in your gear, check your settings.
- The **draft happens before that**, during the previous match. Your captain gets the draft links from the crew.

## The draft (captains)
- Open **your own** link (not the other captain's). **Map draft** first: game 1 is always Arabia; ban, then pick. Then the **civ draft**: two bans each, three picks each, in a snake.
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
`} />
      <div className="gd-shots one"><Shot src="/guides/draft.webp" caption="Your draft, on stream as you make it" /></div>
    </>
  );
}

// ------------------------------------------------------------------ spectators

function Spectators({ qr }: { qr: string }) {
  return (
    <>
      <Title kicker="Follow, vote, predict" title="Spectators & Indy Coin" />
      <div className="gd-spec">
        <Shot src="/guides/public-phone.webp" caption={`${PUBLIC_SITE_HOST}/public`} phone />
        <Cards cols={1} md={`
## Following
- ${L("/public")}: live score, schedule, standings, teams, the food plan.
- Sign up in the hub to vote, predict and share crowd photos (approved photos go on the venue TVs).

## Indy Coin
- Everyone starts with **${START_COINS.toLocaleString()} Indy Coins**: just for fun, never real money.
- **Polls** (MVP, best moment): voting earns ${VOTE_REWARD} coins.
- **Predictions** (who wins): stake coins before the window closes (it locks when the game starts). If you called it, you split the whole pot by stake, plus ${HOUSE_BONUS} from the house (${FINAL_JACKPOT.toLocaleString()} on Grand Final predictions).
- Below ${COMEBACK} coins? You are topped back up to ${COMEBACK} once a day.
- The **predictor of the day** gets ${PREDICTOR_BONUS} bonus coins.
- Players can't stake on their own matches.

## The coin champion
- At the final whistle the coins freeze; the top balance wins the **coin champion** prize. Ties: more right calls, then who got there first.
- Open to signed-up spectators and players; not crew or admins.

## Best caster
- Vote once for the best caster of the event (not yourself). The top two win prizes at the ceremony.
`} />
      </div>
      <div className="gd-qr-row"><img src={qr} alt="" /><div><b>Scan to follow live</b><span>{PUBLIC_SITE_HOST}/public</span></div>
        <img className="gd-coin" src="/brand/coin-512.webp" alt="The Indy Coin" /></div>
    </>
  );
}
