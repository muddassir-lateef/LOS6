// Live → Simulator → Test crowd (lib/simulator.ts, migration 0086): test spectators who do what real ones do
// on their phones, through the same rules, while a simulation runs. Pick how many, then: add them, have them
// fill in Crowd scouting, enter the fantasy league, vote and stake on the open polls and predictions (all of
// them or one, a set answer or random, how much they stake), or vote for the best caster. Each button makes
// the test spectators it's short of first. The line on top says what the test crowd has done so far. End
// (the simulation's) deletes the test crowd and everything it did.

import { ClipboardList, Medal, Mic, UserPlus, Users, Vote } from "lucide-react";
import { useEffect, useState } from "react";
import { coinFmt } from "../lib/coins";
import { pollOpen, usePolls } from "../lib/series";
import { simAddFans, simCaster, simCrowd, simFantasy, simScout, simVote, type SimCrowd as Crowd, type Stake } from "../lib/simulator";

export function SimCrowd({ busy, run }: { busy: string | null; run: (label: string, f: () => Promise<unknown>) => Promise<void> }) {
  const [crowd, setCrowd] = useState<Crowd | null>(null);
  const [n, setN] = useState(6);
  const [poll, setPoll] = useState<string>("");
  const [choice, setChoice] = useState<string>("");
  const [stake, setStake] = useState<Stake>("random");
  const polls = (usePolls() ?? []).filter((p) => pollOpen(p) && p.answer === null);
  const sel = polls.find((p) => p.id === poll) ?? null;
  const reload = () => simCrowd().then(setCrowd, () => setCrowd(null));
  useEffect(() => { void reload(); }, []);
  useEffect(() => { if (poll && !sel) { setPoll(""); setChoice(""); } }, [poll, sel]);
  const go = (label: string, f: () => Promise<string>) => run(label, async () => { try { return await f(); } finally { void reload(); } });
  const k = Math.max(1, Math.min(50, n || 1));

  return (
    <div className="sim-crowd">
      <div className="sim-row">
        <span className="sim-l"><Users size={14} /> Test crowd</span>
        <span className="small">{crowd ? <>{crowd.people} test spectators · {crowd.scouted} scouted · {crowd.fantasy} fantasy teams · {crowd.votes} votes{crowd.staked ? ` (${coinFmt(crowd.staked)} coins riding)` : ""} · {crowd.caster_votes} caster votes · {coinFmt(crowd.coins)} coins between them</> : "…"}</span>
      </div>
      <div className="sim-row">
        <label className="sim-l">How many <input className="input input-sm sim-n" type="number" min={1} max={50} value={n} onChange={(e) => setN(Number(e.target.value))} /></label>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => go("fans", () => simAddFans(k))}><UserPlus size={14} /> Add {k} spectator{k === 1 ? "" : "s"}</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => go("scout", () => simScout(k))} title="Each rates 3 to 8 players, near what the crowd already thinks"><ClipboardList size={14} /> {k} fill in Crowd scouting</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => go("fantasy", () => simFantasy(k))} title="Each picks a random legal team within the budget, with a captain and a name (opens the league if it's closed)"><Medal size={14} /> {k} fantasy team{k === 1 ? "" : "s"}</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => go("caster", () => simCaster(k))} title="Needs the best caster vote open (casting desk)"><Mic size={14} /> {k} best caster vote{k === 1 ? "" : "s"}</button>
      </div>
      <div className="sim-row">
        <span className="sim-l"><Vote size={14} /> Polls & predictions</span>
        {polls.length ? (
          <>
            <select className="input input-sm" value={poll} onChange={(e) => { setPoll(e.target.value); setChoice(""); }} aria-label="Which poll">
              <option value="">Every open one ({polls.length})</option>
              {polls.map((p) => <option key={p.id} value={p.id}>{p.kind === "predict" ? "Prediction" : "Poll"}: {p.question.slice(0, 50)}</option>)}
            </select>
            <select className="input input-sm" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Their answer">
              <option value="">Random answers</option>
              {(sel?.options ?? ["the first option", "the second option"]).map((o, i) => <option key={i} value={i}>All pick {o}</option>)}
            </select>
            <select className="input input-sm" value={stake} onChange={(e) => setStake(e.target.value as Stake)} aria-label="How much they stake">
              <option value="random">Random stakes</option>
              <option value="small">Small stakes (10–50)</option>
              <option value="big">Big stakes (40–80% of their coins)</option>
              <option value="all-in">All in</option>
            </select>
            <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => go("vote", () => simVote(k, { poll: poll || null, choice: choice === "" ? null : Number(choice), stake }))}>{k} vote{k === 1 ? "" : "s"}</button>
          </>
        ) : <span className="muted small">Nothing open: open a poll or a prediction (Next opens the set's prediction) and the test crowd can vote and stake.</span>}
      </div>
    </div>
  );
}
