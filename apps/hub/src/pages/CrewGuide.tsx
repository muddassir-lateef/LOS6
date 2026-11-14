// Dashboard → Crew guide: the onboarding guide for the broadcast & media crew.
// Written for someone with basic computer skills on their first day; admins
// read it too when training them. Printable (Print button → A4).
// Keep it in step with the dashboard: labels here are the labels on screen.

import { AlertTriangle, Camera, CheckCircle2, Clapperboard, Coins, HardHat, Keyboard, ListChecks, Printer, Radio, ShieldCheck, Sparkles, Tv, Wrench } from "lucide-react";
import { useState } from "react";
import { MIN_ODDS, START_COINS, VOTE_REWARD } from "../lib/coins";
import { EVENT } from "../lib/event";
import { AUTO, TEMPLATES } from "../lib/automations";

const SECTIONS = [
  { id: "job", label: "Your job" },
  { id: "first", label: "First sign-in" },
  { id: "daily", label: "Every morning" },
  { id: "live", label: "The dashboard" },
  { id: "match", label: "Running a match" },
  { id: "polls", label: "Polls & coins" },
  { id: "copilot", label: "Copilot & automations" },
  { id: "media", label: "Photos & video" },
  { id: "tv", label: "Venue TVs" },
  { id: "trouble", label: "When it goes wrong" },
  { id: "rules", label: "Golden rules" },
] as const;

export function CrewGuide() {
  const [done, setDone] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("los6.crew.daily." + new Date().toDateString()) ?? "{}"); } catch { return {}; }
  });
  const tick = (k: string) => {
    const next = { ...done, [k]: !done[k] };
    setDone(next);
    try { localStorage.setItem("los6.crew.daily." + new Date().toDateString(), JSON.stringify(next)); } catch {}
  };

  return (
    <div className="crew">
      <section className="card crew-hero">
        <img src="/brand/logo-icon-192.webp" alt="" width={72} height={72} />
        <div>
          <h2 className="display">Welcome to the LOS6 crew</h2>
          <p className="muted">
            You run what the world sees of League of Shaheens VI: the stream, the replays, the screens at the venue and the photos and videos.
            {" "}{EVENT.days.length} days, {EVENT.venue.name}, {EVENT.city}. Read this once before day 1; keep it open on the day.
          </p>
        </div>
        <button className="btn crew-print" onClick={() => print()}><Printer size={15} /> Print</button>
      </section>

      <nav className="crew-toc" aria-label="Guide sections">
        {SECTIONS.map((s, i) => <a key={s.id} href={`#crew-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`crew-${s.id}`)?.scrollIntoView({ behavior: "smooth" }); }}><span>{i + 1}</span>{s.label}</a>)}
      </nav>

      <Section id="job" icon={HardHat} n={1} title="Your job">
        <p>There are two of you, and you both do everything. Swap every few hours so nobody burns out.</p>
        <ul>
          <li><b>Observer:</b> moving the in-game camera so viewers see the action.</li>
          <li><b>Stream operator:</b> switching scenes, running replays, keeping the scoreboard right, opening polls.</li>
          <li><b>Photos & video:</b> capturing the event for the stream and the after-movie.</li>
        </ul>
        <p>Usually one of you sits at the streaming PC (observer + scenes) while the other runs this dashboard from a laptop and shoots photos between games.</p>
        <div className="crew-two">
          <div className="crew-box ok"><b><CheckCircle2 size={15} /> You can</b> run the whole broadcast: scenes, replays, overlays, scores, drafts, polls, the venue TVs, OBS setup, teams, schedule, sign-ups and the checklist.</div>
          <div className="crew-box"><b><ShieldCheck size={15} /> Admins only</b> Users (who has which role), the Event fund and prizes, Food &amp; stay, and the demo-run reset in Setup (puts the whole tournament back to before Match 1). You won’t see those.</div>
        </div>
      </Section>

      <Section id="first" icon={ShieldCheck} n={2} title="First sign-in (once, before the event)">
        <ol>
          <li>Open <b>{location.host}</b> on your laptop and sign in with <b>Discord</b>.</li>
          <li>Fill in the short sign-up form if it asks (pick <i>Spectator</i>), so you’re counted for food and seats.</li>
          <li>Send your Discord name to the organiser. They set your role to <b>Broadcast crew</b>.</li>
          <li>Reload the page. You land on this dashboard with a green <b>Broadcast crew</b> badge in the sidebar.</li>
        </ol>
        <p className="muted small">Use a laptop or a PC with a big screen. The dashboard works on a phone, but it’s cramped.</p>
      </Section>

      <Section id="daily" icon={ListChecks} n={3} title="Every morning, before the first match">
        <p className="muted small">Tick as you go. The ticks reset tomorrow. Start with the <b>status pill</b> in the top bar (“All good” / “2 to check”): click it and it checks most of this for you (OBS, overlay sync, stream health, scenes, replay buffer, disk space, cameras, audio, teams, the data check, next series) and says what to fix.</p>
        <ul className="crew-check">
          {[
            ["pc", "Streaming PC on, game and OBS open, LOS6 Connector window open (don’t close it)."],
            ["obs", "Live tab: the top bar says OBS connected. If not, click Connect next to the OBS PC."],
            ["sync", "Top bar says Overlays synced (not offline or read-only)."],
            ["rb", "Replays: the replay buffer says it’s on. If it’s off, click Start."],
            ["cams", "Cameras: every camera shows a picture. Phones on chargers, Wi-Fi on."],
            ["mics", "Mixer: talk into each caster mic and watch it move. Team comms on the Team A/B scenes. LOS6 Game Sound moves on the Game scene; Desktop Audio stays muted."],
            ["clock", "The small Pakistan-time clock shows in a corner of every scene and isn’t covering anything important (Graphics → Clock to move it or turn it off)."],
            ["plan", "Schedule tab: today’s times are right. The Run of show bar on Live reads them to say if you’re on time."],
            ["keys", "Using a Stream Deck or macro pad? Press each of its buttons once and check it does the right thing (? → Change keys)."],
            ["score", "Live → Match: the right series is on air (Put on scoreboard), score 0 – 0, and the game log for it is empty."],
            ["auto", "Automations tab: only the ones you want today are On (the pill says how many). Press Test on any you haven’t seen run."],
            ["tv", "Each venue TV shows /tv full screen (F11), and the clock on it is right."],
            ["casters", "The casters’ tablet shows /casters (no sign-in) with the match on air."],
            ["eventday", "On event days, Settings (bottom of the sidebar) → Event-day mode: the setup-only tabs hide."],
            ["data", "Setup → Data check says All good (Check pictures once)."],
            ["people", "Teams → People: every player has the name we call them by, and a photo if they sent one."],
            ["stinger", "Cut between two scenes once to check the transition plays."],
            ["kit", "Camera batteries charged, memory cards empty, yesterday’s files backed up."],
          ].map(([k, text]) => (
            <li key={k}><label><input type="checkbox" checked={!!done[k]} onChange={() => tick(k)} /> <span>{text}</span></label></li>
          ))}
        </ul>
      </Section>

      <Section id="live" icon={Radio} n={4} title="The dashboard">
        <dl className="crew-dl">
          <dt>Top bar</dt>
          <dd><b>On air</b> with a timer means you’re streaming. One <b>status pill</b> says how things are: <b>All good</b> (with the bitrate while streaming), <b>2 to check</b> or <b>1 problem</b>; click it for everything: the connections (OBS, overlay sync), stream health (PC, encoder, network, disk) and the Ready for show list (green fine, amber check it, red fix it). Only real problems get their own red pill next to it: <b>Overlays offline</b>, a struggling stream, or a blinking <b>Caster mics silent 40 s</b> / <b>muted</b> (a mic the scene on air needs isn’t heard: check it straight away). The <b>bell</b> is <b>Waiting for you</b>: crowd photos to approve, a game to record, an MVP vote to open, a prediction to pay out, the predictor of the day to crown; each has a button that takes you there. <b>Go live</b> and <b>End stream</b> are here too: only press them when the organiser says so. <b>Ctrl K</b> opens the command box; <b>?</b> lists every keyboard shortcut. <b>Activity</b> shows who changed what on every dashboard, live (you can undo your own recent ones there). <b>Copilot</b> opens the assistant.</dd>
          <dt>Run of show</dt>
          <dd>The bar at the top of Live reads the <b>Schedule</b> tab against what’s really happening: <b>On time</b> or <b>12 min behind</b> (how late the set on air started or is running over, or how late the next set is), what’s on <b>now</b> and <b>next</b> (with the new expected time when you’re late), and a heads-up when a break is about to end (“Break ends in 4 min: M2 at 4:30 pm”). Running late? <b>Push back 12 min</b> moves that set and everything after it today on the Schedule (it asks first, and Undo puts the times back; nothing changes on stream). <b>Schedule</b> opens the tab. It hides when nothing is scheduled in the next few hours. Next step and the bell mention it too when you’re behind.</dd>
          <dt>Next step</dt>
          <dd>The bar at the top of Live says what to press next (“Start game 2”, “Record game 1”, “End series”, “Open the MVP vote for M3”, “Put M4 on the scoreboard”), with why, plus up to two handy extras (replay the game’s last clip, Casters, Line-up). The buttons do exactly what the normal ones do: big things ask first, and Undo works.</dd>
          <dt>Phone replay remote</dt>
          <dd>Open <b>{location.host}/remote</b> on your phone (crew sign-in): big buttons for instant replay 10/20/30 s (tick <b>½ speed</b> for slow motion), save a clip without playing it, replay the last clip, Stop, and stars for the latest clips. The phone doesn’t need OBS: the dashboard connected to OBS on the stream PC does the work, so keep it open (the phone says which dashboard it’s using). A saved clip or a star can be undone from the phone.</dd>
          <dt>Names and photos</dt>
          <dd><b>Teams → People</b> lists everyone. <b>Known as</b> is the name we all use for them (their Discord name can be anything): change it there and it changes <b>everywhere</b> at once, including the published teams, the game log and MVP votes, even while the teams are locked. A <b>photo</b> is a cut-out of their head and shoulders that stands on the Versus and Line-up scenes, the player cards and MVP votes (without one, their Discord picture or first letter shows). To make one: get a clear photo of their face, open it in Gemini with the prompt under <b>How to make a photo</b> (it puts them on a flat green background), save the result and press <b>Photo</b> next to them. The green comes off by itself; a transparent PNG works too. Both can be undone, and Copilot can change a name (“call Ali’s account Shaheen”).</dd>
          <dt>Handy pages</dt>
          <dd><b>{location.host}/overlays</b>: every overlay with a live preview and its address (check the look without OBS; Setup → Overlay URLs → Overlay gallery). <b>Setup → Data check</b>: what would look wrong on stream (team names, colours, crests, players, series, game-log civs and maps, missing pictures). <b>Player cards</b>: tap a player’s name in the app or on /casters for their record, civs and MVPs; Copilot can put one on stream (“show Ali’s card”).</dd>
          <dt>Command box (Ctrl K)</dt>
          <dd>Press <span className="kbd">Ctrl</span>+<span className="kbd">K</span> anywhere and type: “start game”, “end game”, “clip 30”, “loop 2”, “undo”, “scoreboard M3”, a tab name, or words from a checklist or schedule item. Enter runs it (no AI, instant); anything big asks first, and it can be undone like a button. Arrow keys pick another line.</dd>
          <dt>Settings</dt>
          <dd><b>Settings</b> at the bottom of the sidebar has every switch in one place. <b>This dashboard</b>: Event-day mode (hides Setup, Sign-ups, Teams, Venue plan and Event info), ½ speed replays, the look, and <b>Keyboard shortcuts</b> (change the keys). <b>Everyone</b>: Mics follow scenes, Live game in the corner, the clock on stream, where the caster mic comes from, and <b>Features</b>: switch off what this event doesn’t use (clip of the day, MVP votes, crowd photos, predictor of the day, the phone remote) and its cards, buttons, reminders, Copilot tools and screens disappear everywhere, the app and TVs included. Nothing is deleted. All can be undone. <b>Event data</b>: <b>Export everything</b> (one .zip of spreadsheets: results, every game with civs and players, standings, teams, player, civ and map stats, MVPs, the list of saved clips, predictors, Indie Coins, and the whole-event recap; opens in Excel or Google Sheets) and the <b>Results card</b> for the last finished series.</dd>
          <dt>Connection lost</dt>
          <dd>If the dashboard can’t reach the server (venue Wi-Fi drops), a red <b>Offline</b> bar says so at the top. Keep working: what you change is <b>held</b> (“2 waiting”) and sent as soon as it’s back, when a green <b>Back online: 2 held changes sent</b> shows. OBS and the stream keep running meanwhile; only the overlays, TVs and other dashboards wait. Held for more than 3 minutes, a change gives up with a message (so a lower third doesn’t pop up late): press it again once you’re back. The phone remote shows the same bar.</dd>
          <dt>After a reload</dt>
          <dd>The page reloaded or the tab crashed mid-show? Your tab, Live part and the series timer are kept as they were. If it happened <b>during a replay</b>, a bar offers <b>Back to Game</b> (OBS would otherwise sit on the Replay scene): it stops the clip, puts the live game back and cuts back with the right mics. If you were <b>recording a game</b>, what you’d filled in is kept: <b>Continue</b> reopens the form with it (marked “not saved yet”), or <b>Throw it away</b>.</dd>
          <dt>The tour</dt>
          <dd>New on the dashboard? A short tour points out the status pill, Waiting for you, Next step, Replays, the series timer, Undo, Settings and the shortcuts. It shows once; start it again from Settings or the <b>?</b> sheet.</dd>
          <dt>Are you sure?</dt>
          <dd>Big or permanent things ask first in a box that says plainly what will happen; the red button names the action (“Delete”, “End stream”). <span className="kbd">Esc</span> or Cancel backs out.</dd>
          <dt>Live → On air</dt>
          <dd>Everything OBS: <b>Monitors</b> (what’s on air; glance after every switch), <b>Scenes</b> (one click puts a scene on air; with <b>Mics follow scenes</b> on, each scene sets the right mics), <b>Replays</b> (everything replay in one card: <b>Instant replay</b> last 10/20/30 s then cuts back, with <b>½ speed</b> and <b>Live game in the corner</b>; <b>Save a clip</b> without playing it; the series timer; star clips for the reel; clips grouped by game, and <b>Loop</b> plays a game’s clips over and over until <b>Stop</b>), <b>Cameras</b> and the <b>Mixer</b> (each channel has a live level bar: talk and watch it move). Without OBS connected it shows how to connect.</dd>
          <dt>Live → Match</dt>
          <dd>The result and everything around it. <b>Series</b>: put a set on the scoreboard; then one set of buttons on its timer: <b>Start game N</b> → <b>End game N</b> → <b>Record game N</b> → … → <b>End series</b>. <b>Drafts</b>: where the set’s map and civ drafts stand, and a link to /draft. <b>Polls &amp; predictions</b>. <b>MVP votes</b> (after each series) and <b>YouTube chapters</b> (copy them into each day’s VOD description). The <b>Game log</b>: one row per game, the only place a score comes from. Works on a phone without OBS.</dd>
          <dt>Live → Graphics</dt>
          <dd>Three groups that open and close (your dashboard remembers which), each saying in its header if something waits. <b>On stream</b>: the <b>Scoreboard</b> look (the score itself comes from the game log), <b>Lower third</b>, <b>Caster names</b>, <b>Countdown</b>, the <b>Versus</b> intro, the <b>Standings</b> screen, the <b>Champions</b> reveal and the <b>Clock</b>. <b>Audience</b>: <b>Crowd photos</b> (“3 photos waiting”) and <b>Predictor of the day</b> with the day’s recap link. <b>Venue &amp; casters</b>: the <b>Venue TV</b> and <b>Caster cues</b>. Things that come and go have a time box with a safe range; 0 means “until I hide it”.</dd>
          <dt>Automations</dt>
          <dd>Its own tab in the sidebar: “when this happens → do these steps”. While one runs, a strip under the top bar shows it on every tab, with <b>Cancel</b> and <b>Stop all automations</b>. See <Jump to="copilot">Copilot &amp; automations</Jump>.</dd>
          <dt>Undo</dt>
          <dd>Pressed something by mistake? Every button that changes something shows <b>Undo</b> at the bottom of the screen for a few seconds, and <span className="kbd">Ctrl</span>+<span className="kbd">Z</span> (when you’re not typing in a box) undoes the latest one. Missed it? <b>Recent</b> in the top bar (next to Activity) lists the last 8, and each can still be undone; things go back exactly as they were (a deleted task or clip comes back with everything on it). Or ask Copilot: “undo that”. This works on every tab: Live (series, games and the timer, the game log, polls, clips), Automations, Setup (cameras, password, saved layout, removing the LOS6 scenes), Sign-ups, Teams (tiers, moves, pins, balance, drafts, publish, lock), Schedule (add, edit, delete, done, delays), the Checklist and Event info. Only two things can’t be undone: deleting a poll (its votes go with it) and the tournament reset. Undo lives on the dashboard you’re using: a reload or another person’s dashboard starts with an empty list.</dd>
          <dt>Copilot</dt>
          <dd>The assistant on the right, on any tab. Tell it what you want in plain words; it presses the same buttons you would. Routine things happen straight away; anything big (going live, recording a game, finishing a series) shows an <b>Allow</b> card first. It can’t delete anything. More in <Jump to="copilot">Copilot &amp; automations</Jump>.</dd>
        </dl>
        <div className="crew-keys">
          <b><Keyboard size={15} /> Keys</b> (when you’re not typing in a box; the usual ones)
          <span><span className="kbd">1</span>–<span className="kbd">9</span> the first nine scenes</span>
          <span><span className="kbd">R</span> instant replay (<span className="kbd">Shift</span>+<span className="kbd">R</span> slow motion)</span>
          <span><span className="kbd">H</span> save a highlight</span>
          <span><span className="kbd">Ctrl</span>+<span className="kbd">Z</span> undo the last thing you did</span>
          <span><span className="kbd">?</span> every key</span>
        </div>
        <p className="muted small"><b>Your own keys, or a Stream Deck:</b> press <span className="kbd">?</span> → <b>Change keys</b> (or Settings → Keyboard shortcuts). Click a key, press the new one (Backspace = no key). Extra things can get a key too: <b>Do the next step</b> (presses the Next step button), <b>Stop the replay</b>, <b>Live game in the corner on/off</b>. For a Stream Deck or a cheap macro pad, set each of its buttons to send a key nobody types (<b>F13</b>–<b>F24</b>) and bind that key here. The keys are kept on that dashboard only; <b>Usual keys</b> puts them back.</p>
      </Section>

      <Section id="match" icon={Clapperboard} n={5} title="Running a match (one set)">
        <p>A set is a <b>Bo3</b> in the round robin (15 of them) or the <b>Bo5</b> Grand Final. The map draft and the civ draft happen <b>once per set</b>, before game 1. Arabia is always game 1.</p>
        <h4>Before game 1</h4>
        <ol>
          <li><b>Live → Match → Series:</b> click <b>Put on scoreboard</b> next to the set. The scoreboard fills in the teams, colours and best-of. (This doesn’t start the stream; <b>Go live</b> in the top bar does.)</li>
          <li><b>Starting Soon</b> scene + <b>Countdown</b> (Graphics, e.g. 10 minutes).</li>
          <li><b>Versus</b> scene: the intro plays when you cut to it.</li>
          <li><b>Match → Drafts → Open /draft</b>: pick the set and <b>Map draft</b>, and send each captain <b>their own</b> link or QR code. Then the <b>Civ draft</b> the same way. Cut to the <b>Draft</b> scene: it follows the set on air by itself and shows <b>both</b> drafts side by side, whose turn it is, and the games so far. Finished drafts are kept. Starting the official draft also starts the <b>series timer</b> (no draft? <b>Start series</b> on the Series card).</li>
          <li><b>Polls &amp; predictions → Who wins the series?</b> opens a prediction and puts it on stream.</li>
          <li><b>Casters</b> scene for the build-up, then <b>Map Pool</b> if the casters want it.</li>
        </ol>
        <h4>Before each game</h4>
        <ol>
          <li><b>Record game N</b> and fill in the <b>map</b> and each player’s <b>civ</b> and <b>flank/pocket</b>, with the winner left on <b>Not played yet</b>. Save the setup: the <b>Versus</b> scene then shows each player’s civ and “Game 2 · Lombardia”, and the <b>Line-up</b> scene shows both teams’ civs big, with who plays each, flank or pocket, and their record on that civ. Show the Line-up for 15–20 seconds before cutting to Game.</li>
          <li><b>Who wins this game?</b> prediction, then <b>Lock votes</b> as the game starts.</li>
        </ol>
        <h4>During a game</h4>
        <ol>
          <li>As the game starts: <b>Start game N</b> (Match → Series, or On air → Replays). Clips saved from now on belong to this game. From game 2 on, <b>Start game N</b> only appears once the game before it is recorded: until then the timer shows <b>Record game N first</b>.</li>
          <li><b>Game</b> scene. Use <b>Game + PiP</b>, <b>Team A</b> / <b>Team B</b> (their comms), <b>Room Cam</b> for moments.</li>
          <li>Big fight? <span className="kbd">H</span> right after it, or <span className="kbd">R</span> to replay it straight away. The clip fills the screen and the live game shrinks into the top-right corner (tagged LIVE), then grows back before cutting back. Don’t want it? Untick <b>Live game in the corner</b> in Highlights (it changes at once, even mid-replay).</li>
        </ol>
        <h4>After each game</h4>
        <ol>
          <li><b>End game N</b> when it’s over (saving the winner also ends it). Ended it too early? <b>Resume game N</b>. Started it by mistake? <b>Cancel</b>. Clips from a minute after the end still count for that game; one in the wrong game can be moved with its <b>Game</b> menu.</li>
          <li><b>Record game N</b> (Match → Series, or the row in the Game log). From game 2 on it’s <b>filled in from the last game</b>: who played each slot and flank/pocket, plus drafted civs not played yet. Check it and change whatever is different (every field is a normal menu; <b>Clear players &amp; positions</b> empties them). Pick who <b>won</b>. The score only changes with the whole game filled in: the <b>map</b>, and for both teams <b>three civs</b>, each with <b>who played it</b> and <b>flank or pocket</b> (one pocket, two flanks). Missing fields turn red and it won’t save.</li>
          <li>Leave <b>Also pay out “Who wins this game?”</b> ticked: the same save pays the prediction. The scoreboard, standings, the Draft scene’s “played” marks and the stats all follow.</li>
          <li><b>Replay</b> of the best moment, then <b>Casters</b> or <b>Break</b>. Need the casters to wrap up? <b>Graphics → Caster cues</b> (“30 seconds to break”). In the break, <b>Highlights → Game N → Loop</b> plays that game’s clips on repeat until you press <b>Stop</b> or cut to another scene.</li>
        </ol>
        <h4>After the set</h4>
        <ol>
          <li><b>End series</b> on the timer (the Next step bar shows it as soon as a team has won): it ends a running game and the timer, and finishes the series, so the standings move. Ending early (a forfeit at 1–0) works too: it asks first and finishes it at that score. Undo takes it back.</li>
          <li><b>Match → MVP votes → Open MVP vote</b> for that series (or let the “Series finished → MVP vote” automation do it). The winner shows on the break screen.</li>
          <li><b>Standings</b> scene (Table), then switch the standings to <b>Indie Coins</b> or <b>Civ &amp; map stats</b>.</li>
          <li>For social media: <b>Card</b> on the series row (Match → Series) makes a picture of the result (crests, score, each game, the MVP) to post; on a phone it opens the share sheet. The recap page has a <b>Picture</b> button on each result too.</li>
          <li><b>Break</b> or <b>BRB</b> until the next set. Set the countdown for it.</li>
        </ol>
        <h4>End of the day</h4>
        <ol>
          <li><b>Graphics → Predictor of the day:</b> check the list (most right calls on today’s predictions, then coins won) and <b>Crown</b> the top one. It pays them a bonus of Indie Coins (250 unless you change it) and shows a lower third on stream; Undo takes the crown and the bonus back. The break screen and the app show it too, and the app shows everyone’s streak of right calls.</li>
          <li><b>Day recap:</b> in the same card, <b>Copy link</b> and post it in the WhatsApp groups. After the final, the page’s <b>Whole event</b> tab is the tournament recap: champions, the group table, tournament MVP, the Indie Coin champion, each day’s predictor and clip of the day, and every result. The page (<b>{location.host}/recap</b>) shows the day’s results with games and MVPs, the longest game, the clip and predictor of the day, and the approved crowd photos; its <b>Share</b> button sends a short text version. It fills itself in from what you recorded.</li>
          <li><b>After the last day:</b> Settings → <b>Export everything</b> downloads the whole event as spreadsheets plus the recap text, for the after-movie, social posts and next year. Then copy the clips listed in <code>clips.csv</code> off the OBS PC.</li>
        </ol>
        <p className="muted small">With automations switched on, some of these steps happen by themselves (e.g. the winner’s lower third when a game is saved). Watch the strip under the top bar: it says what’s running, and <b>Cancel</b> stops it. Don’t do a step by hand that an automation is about to do.</p>
        <p className="muted small">Something wrong in a draft? Ask the organiser before you press <b>Reset draft</b>: it makes a new draft and the old links stop working.</p>
      </Section>

      <Section id="polls" icon={Coins} n={6} title="Polls, predictions and Indie Coin">
        <ul>
          <li>Everyone starts with <b>{START_COINS.toLocaleString()}</b> Indie Coins. They’re just for fun, never real money.</li>
          <li><b>Poll</b> (e.g. MVP, best moment): voting earns {VOTE_REWARD} coins. No right answer needed.</li>
          <li><b>Prediction</b> (e.g. who wins): viewers stake coins. When it’s settled, the people who called it split the whole pot by stake (at least {MIN_ODDS}× back). A “who wins” prediction between the two teams is paid out when you save the game’s result; others you settle by clicking the right option.</li>
          <li>Clicked the wrong option? Click it again to undo, then click the right one: payouts are redone. <b>Reopen</b> takes the payouts back and lets people vote again.</li>
          <li><b>Show on stream</b> puts a poll in the corner of <b>whatever scene is on air</b> (it stays when you switch scenes), and it jumps onto the venue TVs. Hide it when you’re done. The lower third works the same way: on every scene.</li>
          <li><b>Lock votes</b> before the outcome is obvious (at the start of a game, not halfway through).</li>
          <li>When you open a poll or prediction it <b>pops up on everyone’s phone and PC</b> that has the app open (within a second or two), with the countdown: they vote right there, or tap <b>Not now</b>. It doesn’t pop up again for them, and people who open the app later and haven’t voted get it too. Pages without sign-in (schedule, recap) show a bar: “Poll open: vote in the app”.</li>
          <li>The voting window (“closes after 2 min”) runs on the server’s clock, so it’s the same on every phone even if a crew PC’s clock is wrong.</li>
        </ul>
      </Section>

      <Section id="copilot" icon={Sparkles} n={7} title="Copilot and automations">
        <h4>Copilot: tell it what to do</h4>
        <p>The <b>Copilot</b> button in the top bar opens it on the right, on any tab. Write in plain words, one request at a time. It uses the same buttons you do, and lists every step it took with a tick (done), a cross (failed or denied) or a shield (waiting for you).</p>
        <ul>
          <li><b>Happens straight away:</b> scenes, replays, the scoreboard, lower thirds, countdowns, opening and showing polls, the standings screen, the venue TVs, timings.</li>
          <li><b>Asks you first (Allow / Deny):</b> going live, ending the stream, stopping the recording, paying out a prediction, finishing a series, recording a game, starting or ending a game on the timer, undoing something, creating, changing or switching on an automation. Read the card before you press Allow: it shows exactly what will happen.</li>
          <li><b>Never:</b> deleting anything, or touching teams, users, the Event fund or food &amp; stay.</li>
          <li><b>Game timer and highlights:</b> “game 2 started”, “game over” (it asks Allow, then offers to record the result), “resume game 2”, “loop game 1 highlights”, “loop the whole series”, “stop the replay”. “How long did game 1 take?” works too.</li>
          <li><b>Undo:</b> “undo that”, “I clicked the wrong thing”, “what can I undo?”. It lists the recent changes (yours, other buttons on this dashboard, and its own) and asks Allow before undoing one. Everything Copilot changes can be undone the same way, from the bar at the bottom or <span className="kbd">Ctrl</span>+<span className="kbd">Z</span>.</li>
          <li><b>Recording a game:</b> “game 2 was Lombardia, Lions won. Lions: Ali Huns pocket, Zain Mayans flank, Omar Byzantines flank. Falcons: …”. It needs every player’s civ and position and asks if something’s missing. The <b>Allow</b> card shows the whole result, the new score and the prediction it pays out. It can’t remove a game: use <b>Clear</b> in the Game log. “Write today’s results for WhatsApp” gives you a recap to copy.</li>
          <li>And: “show Ali’s card” (a player card as a lower third), “check the data” (the data check), “recap of the whole event”.</li>
          <li>Schedule and sharing: “are we on time?” (the run of show), “we’re running late, push the schedule back” (asks first), “make a results card for M3”, “export everything”.</li>
          <li>Also: “what now?” (the next step), “is the stream OK?” / “are the mics working?”, “slow-motion replay of the last 15 seconds”, “who’s the predictor of the day?”, “crown the predictor of the day” (asks first), “give me today’s recap for WhatsApp”.</li>
          <li>More it can do: “are we ready?” (the Ready check), “tell the casters 30 seconds to break”, “open the MVP vote for M3”, “who’s the tournament MVP so far?”, “open the clip of the day vote”, “play the clip of the day”, “YouTube chapters for today”, “any crowd photos waiting?”, “what did the crew change in the last hour?”. It can approve or reject a crowd photo (asks first) but can’t see pictures, so look at it yourself first.</li>
          <li>Good requests: “start game 1”, “loop game 2 highlights”, “undo that”, “put M3 on the scoreboard and open a who-wins prediction”, “replay the last 20 seconds”, “keep polls on screen for 2 minutes”, “tell the TVs food is here”, “what’s on air?”.</li>
          <li>It knows what’s on the dashboard right now, not what’s happening in the game. If it gets something wrong, tell it.</li>
          <li>Scene, replay and stream requests only work while <b>OBS is connected</b> on your dashboard.</li>
          <li>Each person gets 400 messages a day. The bin icon clears the conversation and starts fresh.</li>
        </ul>
        <div className="crew-two">
          <div className="crew-box ok"><b><CheckCircle2 size={15} /> Crew</b> Copilot runs the broadcast.</div>
          <div className="crew-box"><b><ShieldCheck size={15} /> Admins</b> <span>get <b>Copilot · Admin</b>: it can also look up sign-ups, the schedule, the fund, food &amp; stay, users and the checklist, and make edits there, each one only after Allow. It never deletes and can’t make anyone an admin.</span></div>
        </div>
        <p className="muted small">Spectators have their own helper, <b>Ask Shaheen</b> (the Ask button in the spectator app). It only answers questions about the event; it can’t change anything.</p>

        <h4>Automations: “when this happens → do these steps”</h4>
        <p>The <b>Automations</b> tab in the sidebar. An automation waits for something to happen, then does its steps in order, with waits in between. Each card shows its <b>When…</b> line, its numbered steps, and when it last ran.</p>
        <table className="crew-table">
          <tbody>
            <tr><th>What can start one</th><td>A game starts or ends (Start game / End game on the series timer), a game is won (the score goes up by one), a series goes on air or is finished, a draft is finished, the scene changes to a given scene, a poll opens, voting closes, a prediction is paid out, or every few minutes (optionally only while a given scene is on air). Any of these can be limited to one match, e.g. only the Grand Final.</td></tr>
            <tr><th>What it can do</th><td>Anything Copilot can do on the broadcast, step by step. Text can fill in names as it runs: <code>{"{winner}"}</code>, <code>{"{loser}"}</code>, <code>{"{teamA}"}</code>, <code>{"{score}"}</code>, <code>{"{game}"}</code>, <code>{"{series}"}</code>. A step that needs something that isn’t there right now (e.g. pay out the poll when no poll is on stream) is skipped.</td></tr>
            <tr><th>Steps that need an OK</th><td>Paying out, going live, finishing a series: the automation pauses and an <b>Automation needs your OK</b> card pops up under the top bar on the dashboard running it. Press <b>Allow</b> or <b>Skip this step</b>. No answer in {AUTO.askSecs / 60} minutes = skipped.</td></tr>
          </tbody>
        </table>
        <h4>Ready-made ones</h4>
        <p>Pick from <b>+ Add a ready-made one…</b>. They’re added switched <b>Off</b>.</p>
        <ul>
          {TEMPLATES.map((t) => <li key={t.key}><b>{t.name}</b>: {t.why}</li>)}
        </ul>
        <h4>Using them safely</h4>
        <ol>
          <li><b>Test</b> runs it once now, for real, with Team A as the “winner”. Do it before the doors open, with OBS connected, and watch Program.</li>
          <li>Happy with it? Press <b>Off</b> to switch it <b>On</b>.</li>
          <li>Want a different one? Ask Copilot: “when we cut to Break, start a 5 minute countdown and pin the standings on the TVs”. It shows the recipe in plain words before saving (Allow / Deny). To change one: “make the celebrate automation show the lower third for 12 seconds”.</li>
          <li>Something going wrong? <b>Stop all automations</b> (under the top bar while one runs, or <b>Stop all</b> at the top of the Automations panel), or tell Copilot “stop all automations”. Everything switches off and anything running is cancelled, on every dashboard. Then switch back on only the ones you trust.</li>
          <li><b>Delete</b> (the bin on a card) is for people only; Copilot can’t delete automations. Deleted one by mistake? <b>Undo</b> brings it back as it was (switched off or on, same steps).</li>
        </ol>
        <h4>Good to know</h4>
        <ul>
          <li>They only run while a dashboard is open. Close every dashboard and nothing happens, and nothing piles up to fire later.</li>
          <li>With several dashboards open, each automation still fires <b>once</b>. The dashboard connected to OBS gets it first, because scene and replay steps only work there. Keep that dashboard open all day.</li>
          <li>Scene triggers (“when we cut to Break”) only notice cuts on the dashboard connected to OBS.</li>
          <li>“A draft is finished” watches the drafts of the set on air.</li>
          <li>What an automation changes never sets off another automation, so they can’t loop. After running, an automation waits a little (10 s unless set otherwise) before it can run again, so correcting a result straight away doesn’t fire it twice.</li>
          <li>Limits: {AUTO.max} automations, {AUTO.maxSteps} steps each, {AUTO.maxTotalWait} s of waiting per run. Every step goes into the activity log with the automation’s name.</li>
          <li>Saved the wrong winner and the celebration fired? <b>Cancel</b> it in the strip, open the game and fix it (or <b>Take back the result</b>), and hide the lower third. A score going down never fires anything.</li>
        </ul>
      </Section>

      <Section id="media" icon={Camera} n={8} title="Photos and video">
        <p>Shoot between games and during breaks, never while you’re the only one at the stream.</p>
        <ul>
          <li><b>Every set:</b> both teams at their PCs, the handshake, the winning team’s reaction, the casters.</li>
          <li><b>Every day:</b> the venue filling up, the crowd watching the big screen, food time, the TVs, the setup.</li>
          <li><b>Grand Final:</b> everything. Trophy, prize hand-over, the team photo, the crowd.</li>
          <li><b>Video:</b> short clips (10–30 s), steady, landscape. Reactions are gold.</li>
          <li>Ask before photographing someone up close. If someone says no, delete it.</li>
          <li><b>Crowd photos:</b> spectators can share photos from the app (Home → Share a photo). Nothing shows until someone approves it in <b>Live → Graphics → Audience → Crowd photos</b> (the bell says when some are waiting): only approve photos of the event that are fine for a big screen. <b>Take off the wall</b> removes one at once (and can be undone).</li>
          <li><b>Clip of the day:</b> star the best clips during the day, then <b>Replays → Clip of the day vote</b> (today’s starred clips, up to 6, become a poll on stream; voters earn Indie Coins). When voting is done, <b>Play the clip of the day</b>.</li>
          <li>End of each day: copy everything off the cards into the shared folder the organiser gives you, in a folder per day (<code>Day 1</code>, <code>Day 2</code>…), then check the copy before you wipe a card.</li>
        </ul>
      </Section>

      <Section id="tv" icon={Tv} n={9} title="Venue TVs">
        <p>Each TV opens <b>{location.host}/tv</b> full screen (F11). It rotates by itself: the live score and what’s next, today’s matches, standings, the Indie Coin leaderboard, the poll on stream, the next meal, the countdown, <b>crowd photos</b> (approved ones) and a QR code to join.</p>
        <ul>
          <li><b>Live → Graphics → Venue &amp; casters → Venue TV:</b> type an <b>announcement</b> to scroll it along the bottom of every TV (“Food is here!”). Clear it after.</li>
          <li>Untick a panel to take it out of the rotation. <b>Pin</b> holds one panel on every TV (e.g. the score during the final).</li>
          <li><b>Draft</b> shows the map or civ draft while one runs; <b>Civ &amp; map stats</b> appears once a game is recorded (with game lengths once games are timed with Start game / End game).</li>
          <li>The <b>break screen</b> takes turns in its corner: the standings, a crowd photo and the last series’ MVP.</li>
        </ul>
      </Section>

      <Section id="trouble" icon={Wrench} n={10} title="When it goes wrong">
        <table className="crew-table">
          <tbody>
            <tr><th>OBS says disconnected</th><td>Check the LOS6 Connector window on the streaming PC is still open. Then Live → <b>Connect</b> next to the OBS PC.</td></tr>
            <tr><th>Overlays say offline</th><td>The laptop lost internet. Reconnect Wi-Fi; it catches up by itself. The stream keeps running meanwhile.</td></tr>
            <tr><th>A scene is silent / mics wrong</th><td>Click the scene again (it re-applies the mics). Still wrong: unmute in the <b>Mixer</b> and tell the organiser. No game sound: <b>LOS6 Game Sound</b> needs CaptureAge open (OBS → its Properties to pick it). Discord or Windows sounds on stream: mute <b>Desktop Audio</b>.</td></tr>
            <tr><th>No “Start game N” button</th><td>The game before it isn’t recorded yet: <b>Record game N first</b> (who won, map, civs, players). The button appears as soon as it’s saved.</td></tr>
            <tr><th>Phone remote says “No dashboard with OBS”</th><td>The dashboard on the stream PC isn’t open, or isn’t connected to OBS. Open it and connect; the phone picks it up within seconds.</td></tr>
            <tr><th>“Stream: Network” or “Encoder” turns red</th><td>Click it: it says what to do (lower the bitrate, use the GPU encoder, close programs). Tell the organiser if it stays red.</td></tr>
            <tr><th>Replay buttons greyed out</th><td>The replay buffer is off: <b>Replays → Start</b>. Replays only cover what happened after it started.</td></tr>
            <tr><th>A camera is black</th><td>The phone went to sleep or lost Wi-Fi. Wake it, reopen its camera link (Setup → Camera links).</td></tr>
            <tr><th>Wrong score on screen</th><td>The score is counted from the game log: open the wrong game in <b>Match → Game log</b> and fix the winner, or <b>Take back the result</b>. The scoreboard and standings follow.</td></tr>
            <tr><th>Finished a series by mistake</th><td>Match → Series → <b>Reopen</b> on that row, then <b>Put on scoreboard</b> again. Its games stay as recorded.</td></tr>
            <tr><th>A captain isn’t drafting</th><td>Nothing to do: after 30 s the draft picks at random for them and keeps going.</td></tr>
            <tr><th>An automation is doing something wrong</th><td><b>Stop all automations</b> (strip under the top bar, or tell Copilot). Fix what’s on screen by hand, and tell the organiser which one it was.</td></tr>
            <tr><th>An automation didn’t fire</th><td>Is it <b>On</b>? Is a dashboard open, and for scene and replay steps, the one with OBS connected? Did it run seconds ago (it waits before running again)? The card’s “Last ran” line says what happened, including skipped steps.</td></tr>
            <tr><th>Copilot says it can’t do something</th><td>Scene, replay and stream requests need OBS connected on <b>your</b> dashboard. Deleting, and teams, users, the fund and food, aren’t Copilot’s job: do it by hand or ask an admin. “Today’s limit” resets at midnight; use the buttons meanwhile.</td></tr>
            <tr><th>Draft scene empty or wrong</th><td>It shows the drafts of the series that’s on the scoreboard: check <b>Live → Match → Series</b> has the right set on air. To see what the scene looks like without a real draft, open <code>/overlay/draft?demo</code> in a browser.</td></tr>
            <tr><th>“It won’t save the game”</th><td>A result needs the map and, for both teams, three civs each with the player and flank/pocket (one pocket, two flanks). The red fields and the list under them say what’s missing.</td></tr>
            <tr><th>Red “Offline” bar</th><td>The internet dropped. Keep going: changes are held and sent when it’s back (the bar turns green). Check the venue Wi-Fi or switch the laptop to a phone hotspot. The stream itself doesn’t need it.</td></tr>
            <tr><th>Dashboard reloaded mid-replay, stuck on Replay</th><td>Press <b>Back to Game</b> in the bar at the top (or just click the Game scene).</td></tr>
            <tr><th>Running late</th><td>The Run of show bar says by how much: <b>Push back</b> moves the rest of today on the Schedule, so the TVs, Next step and the times you tell people stay right. Tell the organiser.</td></tr>
            <tr><th>A shortcut key does the wrong thing</th><td>Someone changed the keys on this dashboard: <span className="kbd">?</span> shows them; <b>Change keys → Usual keys</b> puts them back.</td></tr>
            <tr><th>A venue TV froze</th><td>Press F5 on it.</td></tr>
            <tr><th>“You only have N coins” and similar</th><td>Normal: that’s a viewer’s problem, not yours.</td></tr>
            <tr><th>Anything else</th><td>Cut to <b>BRB</b>, breathe, call the organiser. A calm BRB beats a broken scene.</td></tr>
          </tbody>
        </table>
      </Section>

      <Section id="rules" icon={AlertTriangle} n={11} title="Golden rules">
        <ul className="crew-rules">
          <li>Look at Program after every switch.</li>
          <li>Never press <b>End stream</b>, <b>Reset draft</b>, <b>Delete all LOS6 scenes</b> or <b>Build LOS6 scenes</b> during a show without the organiser’s OK.</li>
          <li>Don’t change things in <b>Setup</b> mid-show. Setup is for before the doors open.</li>
          <li>Spoilers: don’t show a team’s screen to the other team’s area, and keep team comms (Team A/B scenes) to short moments.</li>
          <li>Test an automation before you switch it on, and never switch a new one on mid-match.</li>
          <li>Read every <b>Allow</b> card before you press it.</li>
          <li>When unsure, <b>BRB</b> scene, then ask. If automations might be the problem, <b>Stop all automations</b> first.</li>
        </ul>
      </Section>
    </div>
  );
}

function Section({ id, icon: Icon, n, title, children }: { id: string; icon: typeof Radio; n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={`crew-${id}`} className="card crew-sec">
      <div className="card-head"><h2 className="card-title"><span className="crew-n">{n}</span> <Icon size={16} /> {title}</h2></div>
      <div className="card-body crew-body">{children}</div>
    </section>
  );
}

/** A link to another section of this guide (scrolls; the URL hash belongs to the dashboard's tabs). */
function Jump({ to, children }: { to: string; children: React.ReactNode }) {
  return <a href={`#crew-${to}`} onClick={(e) => { e.preventDefault(); document.getElementById(`crew-${to}`)?.scrollIntoView({ behavior: "smooth" }); }}>{children}</a>;
}
