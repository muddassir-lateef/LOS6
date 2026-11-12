// Dashboard → Crew guide: the onboarding guide for the broadcast & media crew.
// Written for someone with basic computer skills on their first day; admins
// read it too when training them. Printable (Print button → A4).
// Keep it in step with the Live tab: labels here are the labels on screen.

import { AlertTriangle, Camera, CheckCircle2, Clapperboard, Coins, HardHat, Keyboard, ListChecks, Printer, Radio, ShieldCheck, Tv, Wrench } from "lucide-react";
import { useState } from "react";
import { MIN_ODDS, START_COINS, VOTE_REWARD } from "../lib/coins";
import { EVENT } from "../lib/event";

const SECTIONS = [
  { id: "job", label: "Your job" },
  { id: "first", label: "First sign-in" },
  { id: "daily", label: "Every morning" },
  { id: "live", label: "The Live tab" },
  { id: "match", label: "Running a match" },
  { id: "polls", label: "Polls & coins" },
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
          <div className="crew-box"><b><ShieldCheck size={15} /> Admins only</b> Users (who has which role), the Event fund and prizes, and Food &amp; stay. You won’t see those tabs.</div>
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
        <p className="muted small">Tick as you go. The ticks reset tomorrow.</p>
        <ul className="crew-check">
          {[
            ["pc", "Streaming PC on, game and OBS open, LOS6 Connector window open (don’t close it)."],
            ["obs", "Live tab: the top bar says OBS connected. If not, click Connect next to the OBS PC."],
            ["sync", "Top bar says Overlays synced (not offline or read-only)."],
            ["rb", "Highlights: the replay buffer says it’s on. If it’s off, click Start."],
            ["cams", "Cameras: every camera shows a picture. Phones on chargers, Wi-Fi on."],
            ["mics", "Mixer: talk into each caster mic and watch it move. Team comms on the Team A/B scenes."],
            ["score", "Show → the right series is Live, the scoreboard shows today’s first match, score 0 : 0."],
            ["tv", "Each venue TV shows /tv full screen (F11), and the clock on it is right."],
            ["stinger", "Cut between two scenes once to check the transition plays."],
            ["kit", "Camera batteries charged, memory cards empty, yesterday’s files backed up."],
          ].map(([k, text]) => (
            <li key={k}><label><input type="checkbox" checked={!!done[k]} onChange={() => tick(k)} /> <span>{text}</span></label></li>
          ))}
        </ul>
      </Section>

      <Section id="live" icon={Radio} n={4} title="The Live tab, top to bottom">
        <dl className="crew-dl">
          <dt>Top bar</dt>
          <dd><b>On air</b> with a timer means you’re streaming. <b>OBS connected</b> and <b>Overlays synced</b> should both be green. <b>Go live</b> and <b>End stream</b> are here too: only press them when the organiser says so.</dd>
          <dt>Monitors</dt>
          <dd>What’s on air now. Glance at it after every switch. Without OBS connected (e.g. on your phone) you still get the Overlays and Show panels, so you can keep scores and run polls from anywhere in the venue.</dd>
          <dt>Scenes</dt>
          <dd>Grouped in show order: <i>Before the match</i>, <i>Game</i>, <i>Desk &amp; cameras</i>, <i>Between games</i>, <i>Wrap-up</i>. <b>One click puts a scene on air</b>, no second step. With <b>Mics follow scenes</b> on (leave it on), each scene unmutes and mutes the right mics by itself; the little icons on each button show which.</dd>
          <dt>Instant replay</dt>
          <dd><b>Last 10s / 20s / 30s</b> plays that much of what was just on stream, then cuts back by itself. <b>Reel</b> plays every starred clip. <b>Stop replay</b> cuts back early.</dd>
          <dt>Highlights</dt>
          <dd>Saves a clip of the last few seconds without playing it. Give it a name (e.g. “Castle drop, M4 game 2”) and a star if it’s good. Starred clips make the end-of-day reel.</dd>
          <dt>Cameras</dt>
          <dd>Live previews of each camera and which slot it feeds.</dd>
          <dt>Overlays</dt>
          <dd><b>Scoreboard</b> (teams, colours, score, best-of), <b>Lower third</b> (a name strip), <b>Casters</b> (names on the desk scene), <b>Countdown</b> (Starting Soon timer) and <b>Venue TV</b>. Things that come and go have a time box next to them: how long the lower third stays, how long a poll stays on stream, when prediction voting closes, how long each TV panel shows. Each box only accepts a safe range (it tells you which), and 0 means “until I hide it”. Copilot can change them too (“keep polls on screen for 2 minutes”).</dd>
          <dt>Show</dt>
          <dd>The series on air, the versus intro, the draft, the standings screen, the champions reveal, and <b>Polls &amp; predictions</b>.</dd>
          <dt>Copilot</dt>
          <dd>The <b>Copilot</b> button in the top bar opens an assistant on the right, on any tab. Type what you want in plain words (“put M3 on the scoreboard and open a who-wins prediction”, “replay the last 20 seconds”, “tell the TVs food is here”). It presses the same buttons you would: routine things happen straight away; going live, paying out a prediction or finishing a series ask you to <b>Allow</b> or <b>Deny</b> first. It can’t delete anything. Check what it did in the list it shows.</dd>
          <dt>Automations</dt>
          <dd>At the bottom of the Live tab: “when this happens → do these steps”, e.g. <i>when a game is won → winner’s lower third → instant replay</i>, or <i>when we cut to Break → 10-minute countdown</i>. Add a ready-made one from the list (they start <b>off</b>: press <b>Test</b> to see it run, then switch it <b>On</b>), or ask Copilot to make one. They run while a dashboard is open and fire once however many are open. Whatever’s running shows in a strip under the top bar with <b>Cancel</b>; <b>Stop all automations</b> switches everything off at once (or tell Copilot “stop all automations”). If a step needs an OK (paying out a prediction, going live), a card pops up on the dashboard running it; no answer in 2 minutes and that step is skipped.</dd>
          <dt>Mixer</dt>
          <dd>Volume and mute for every audio input, if a mic needs a quick fix.</dd>
        </dl>
        <div className="crew-keys">
          <b><Keyboard size={15} /> Keys</b> (when you’re not typing in a box)
          <span><span className="kbd">1</span>–<span className="kbd">9</span> the first nine scenes</span>
          <span><span className="kbd">R</span> instant replay</span>
          <span><span className="kbd">H</span> save a highlight</span>
        </div>
      </Section>

      <Section id="match" icon={Clapperboard} n={5} title="Running a match (one set)">
        <p>A set is a <b>Bo3</b> in the round robin (15 of them) or the <b>Bo5</b> Grand Final. The map draft and the civ draft happen <b>once per set</b>, before game 1. Arabia is always game 1.</p>
        <h4>Before game 1</h4>
        <ol>
          <li><b>Show → Series:</b> click <b>Put on scoreboard</b> next to the set. The scoreboard fills in the teams, colours and best-of. (This doesn’t start the stream; <b>Go live</b> in the top bar does.)</li>
          <li><b>Starting Soon</b> scene + <b>Countdown</b> (e.g. 10 minutes).</li>
          <li><b>Versus</b> scene: the intro plays when you cut to it.</li>
          <li>Open <b>/draft</b> (Show → Draft → Start a draft), pick the set and <b>Map draft</b>, and send each captain <b>their own</b> link or QR code. Then the <b>Civ draft</b> the same way. They go on stream by themselves; cut to the <b>Draft</b> scene.</li>
          <li><b>Polls &amp; predictions → Who wins the series?</b> opens a prediction and puts it on stream.</li>
          <li><b>Casters</b> scene for the build-up, then <b>Map Pool</b> if the casters want it.</li>
        </ol>
        <h4>During a game</h4>
        <ol>
          <li><b>Who wins this game?</b> prediction, then <b>Lock votes</b> as the game starts.</li>
          <li><b>Game</b> scene. Use <b>Game + PiP</b>, <b>Team A</b> / <b>Team B</b> (their comms), <b>Room Cam</b> for moments.</li>
          <li>Big fight? <span className="kbd">H</span> right after it, or <span className="kbd">R</span> to replay it straight away.</li>
        </ol>
        <h4>After each game</h4>
        <ol>
          <li><b>Scoreboard:</b> + on the winner. The series and standings follow by themselves.</li>
          <li><b>Polls:</b> click the option that was right to pay out the prediction.</li>
          <li><b>Replay</b> of the best moment, then <b>Casters</b> or <b>Break</b>.</li>
        </ol>
        <h4>After the set</h4>
        <ol>
          <li><b>Show → Series:</b> click <b>Finish series</b> (it lights up once a team has won).</li>
          <li><b>Standings</b> scene (Table), then switch the standings to <b>Indie Coins</b> for the coin leaderboard and the prediction winners.</li>
          <li><b>Break</b> or <b>BRB</b> until the next set. Set the countdown for it.</li>
        </ol>
        <p className="muted small">Something wrong in a draft? Ask the organiser before you press <b>Reset draft</b>: it makes a new draft and the old links stop working.</p>
      </Section>

      <Section id="polls" icon={Coins} n={6} title="Polls, predictions and Indie Coin">
        <ul>
          <li>Everyone starts with <b>{START_COINS.toLocaleString()}</b> Indie Coins. They’re just for fun, never real money.</li>
          <li><b>Poll</b> (e.g. MVP, best moment): voting earns {VOTE_REWARD} coins. No right answer needed.</li>
          <li><b>Prediction</b> (e.g. who wins): viewers stake coins. When you click the right option, the people who called it split the whole pot by stake (at least {MIN_ODDS}× back).</li>
          <li>Clicked the wrong option? Click it again to undo, then click the right one: payouts are redone. <b>Reopen</b> takes the payouts back and lets people vote again.</li>
          <li><b>Show on stream</b> puts a poll in the corner of the Game and Casters scenes, and it jumps onto the venue TVs. Hide it when you’re done.</li>
          <li><b>Lock votes</b> before the outcome is obvious (at the start of a game, not halfway through).</li>
        </ul>
      </Section>

      <Section id="media" icon={Camera} n={7} title="Photos and video">
        <p>Shoot between games and during breaks, never while you’re the only one at the stream.</p>
        <ul>
          <li><b>Every set:</b> both teams at their PCs, the handshake, the winning team’s reaction, the casters.</li>
          <li><b>Every day:</b> the venue filling up, the crowd watching the big screen, food time, the TVs, the setup.</li>
          <li><b>Grand Final:</b> everything. Trophy, prize hand-over, the team photo, the crowd.</li>
          <li><b>Video:</b> short clips (10–30 s), steady, landscape. Reactions are gold.</li>
          <li>Ask before photographing someone up close. If someone says no, delete it.</li>
          <li>End of each day: copy everything off the cards into the shared folder the organiser gives you, in a folder per day (<code>Day 1</code>, <code>Day 2</code>…), then check the copy before you wipe a card.</li>
        </ul>
      </Section>

      <Section id="tv" icon={Tv} n={8} title="Venue TVs">
        <p>Each TV opens <b>{location.host}/tv</b> full screen (F11). It rotates by itself: the live score and what’s next, today’s matches, standings, the Indie Coin leaderboard, the poll on stream, the next meal, the countdown and a QR code to join.</p>
        <ul>
          <li><b>Live → Overlays → Venue TV:</b> type an <b>announcement</b> to scroll it along the bottom of every TV (“Food is here!”). Clear it after.</li>
          <li>Untick a panel to take it out of the rotation. <b>Pin</b> holds one panel on every TV (e.g. the score during the final).</li>
        </ul>
      </Section>

      <Section id="trouble" icon={Wrench} n={9} title="When it goes wrong">
        <table className="crew-table">
          <tbody>
            <tr><th>OBS says disconnected</th><td>Check the LOS6 Connector window on the streaming PC is still open. Then Live → <b>Connect</b> next to the OBS PC.</td></tr>
            <tr><th>Overlays say offline</th><td>The laptop lost internet. Reconnect Wi-Fi; it catches up by itself. The stream keeps running meanwhile.</td></tr>
            <tr><th>A scene is silent / mics wrong</th><td>Click the scene again (it re-applies the mics). Still wrong: unmute in the <b>Mixer</b> and tell the organiser.</td></tr>
            <tr><th>Replay buttons greyed out</th><td>The replay buffer is off: <b>Highlights → Start</b>. Replays only cover what happened after it started.</td></tr>
            <tr><th>A camera is black</th><td>The phone went to sleep or lost Wi-Fi. Wake it, reopen its camera link (Setup → Camera links).</td></tr>
            <tr><th>Wrong score on screen</th><td>Fix it with − / + on the scoreboard. The series and standings follow. (<b>Swap sides</b> is off while a series is on air, so it can’t flip a result.)</td></tr>
            <tr><th>Finished a series by mistake</th><td>Show → Series → <b>Reset</b> on that row undoes the result (score back to 0–0). Then <b>Put on scoreboard</b> again and set the score with − / +.</td></tr>
            <tr><th>A captain isn’t drafting</th><td>Nothing to do: after 30 s the draft picks at random for them and keeps going.</td></tr>
            <tr><th>A venue TV froze</th><td>Press F5 on it.</td></tr>
            <tr><th>“You only have N coins” and similar</th><td>Normal: that’s a viewer’s problem, not yours.</td></tr>
            <tr><th>Anything else</th><td>Cut to <b>BRB</b>, breathe, call the organiser. A calm BRB beats a broken scene.</td></tr>
          </tbody>
        </table>
      </Section>

      <Section id="rules" icon={AlertTriangle} n={10} title="Golden rules">
        <ul className="crew-rules">
          <li>Look at Program after every switch.</li>
          <li>Never press <b>End stream</b>, <b>Reset draft</b>, <b>Delete all LOS6 scenes</b> or <b>Build LOS6 scenes</b> during a show without the organiser’s OK.</li>
          <li>Don’t change things in <b>Setup</b> mid-show. Setup is for before the doors open.</li>
          <li>Spoilers: don’t show a team’s screen to the other team’s area, and keep team comms (Team A/B scenes) to short moments.</li>
          <li>When unsure, <b>BRB</b> scene, then ask.</li>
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
