// Best caster vote, in two rounds (lib/casterVote.ts, migrations 0055 and 0100): round 1 the best caster, round 2 a
// separate vote for the runner-up with the best caster taken out. The voting card in the spectator app, and the
// crew's panel (open / close / reveal each round, start round 2, with the live count).

import { ArrowRight, Check, Eye, Lock, Mic, Trophy, Unlock } from "lucide-react";
import { useState } from "react";
import { ask } from "../lib/confirm";
import { setCasterAward, startRunnerUpVote, useCandidates, useCasterResults, useCasterWinners, useMyCasterVote, voteCaster, type AwardStatus, type CasterResult } from "../lib/casterVote";
import { Avatar } from "../pages/Portal";

const votesText = (n: number) => `${n} vote${n === 1 ? "" : "s"}`;

/** In the spectator app: the open round's vote, and the winners as they're revealed. */
export function BestCasterCard({ me }: { me?: string }) {
  const w = useCasterWinners();
  const st = w.state;
  const cands = useCandidates();
  const mine = useMyCasterVote(me, st?.round ?? 1);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!st || !cands?.length) return null;
  const voting = st.status === "open";
  if (!voting && !w.shown) return null;

  // the winners so far: round 1's best caster, then round 2's runner-up (a tie shows as a tie: the crew decides)
  const results: { r: CasterResult; label: string }[] = [
    ...(w.tieFor === 1 ? w.tie.map((r) => ({ r, label: "Tied for best caster" })) : w.first ? [{ r: w.first, label: "Best caster" }] : []),
    ...(w.tieFor === 2 ? w.tie.map((r) => ({ r, label: "Tied for runner-up" })) : w.second ? [{ r: w.second, label: "Runner-up caster" }] : []),
  ];
  const resultList = results.length > 0 && (
    <ol className="bcv-list">
      {results.map(({ r, label }) => (
        <li key={`${label}-${r.user_id}`} className="bcv-row is-result">
          <Avatar url={r.avatar_url} name={r.name} size={36} />
          <span><b>{r.name}</b><small className="muted">{label} · {votesText(r.votes)}</small></span>
        </li>
      ))}
    </ol>
  );
  if (!voting) {
    return (
      <section className="card card-pad bcv">
        <h3 className="bcv-h"><Trophy size={18} /> Best caster of LOS6</h3>
        {resultList}
      </section>
    );
  }

  const runnerUp = st.round === 2;
  const list = cands.filter((c) => !(runnerUp && c.user_id === st.best));
  const vote = async (id: string) => {
    setBusy(id);
    try { await voteCaster(id); setErr(null); } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  };
  return (
    <section className="card card-pad bcv">
      {runnerUp && resultList}
      <h3 className="bcv-h"><Mic size={18} /> Vote: {runnerUp ? "runner-up caster" : "best caster"} of LOS6</h3>
      <p className="muted small">
        {runnerUp ? "A separate vote for second place: the best caster is out of it. " : ""}
        One vote each; you can change it until the vote closes. You can’t vote for yourself.
      </p>
      <ul className="bcv-list">
        {list.map((c) => {
          const self = c.user_id === me;
          const on = mine === c.user_id;
          return (
            <li key={c.user_id}>
              <button className={`bcv-row ${on ? "is-on" : ""}`} disabled={self || busy !== null} aria-pressed={on} onClick={() => vote(c.user_id)}>
                <Avatar url={c.avatar_url} name={c.name} size={36} />
                <span><b>{c.name}</b><small className="muted">{self ? "That’s you" : `Cast ${c.series} series`}</small></span>
                {on && <Check size={18} className="bcv-tick" />}
              </button>
            </li>
          );
        })}
      </ul>
      {err && <p className="error-text small" role="alert">{err}</p>}
    </section>
  );
}

/** The crew's panel: each round opened, closed and revealed, round 2 started from round 1's result, and the live count
 *  of the current round (only the crew see it before the reveal). */
export function BestCasterPanel() {
  const w = useCasterWinners();
  const st = w.state;
  const cands = useCandidates();
  const results = useCasterResults(st?.status ?? null, st?.round, st?.round);
  const [err, setErr] = useState<string | null>(null);
  const total = (results ?? []).reduce((a, r) => a + r.votes, 0);
  const round = st?.round ?? 1;
  const what = round === 2 ? "runner-up caster" : "best caster";
  const go = async (to: AwardStatus, question?: string) => {
    if (!st || (question && !(await ask(question)))) return;
    try { await setCasterAward(to, st.status, round); setErr(null); } catch (e) { setErr((e as Error).message); }
  };
  const start = async (best: CasterResult) => {
    if (!(await ask(`Start the runner-up vote?\n\n${best.name} is the best caster and is left out of it. The vote opens for everyone straight away.`))) return;
    try { await startRunnerUpVote(best); setErr(null); } catch (e) { setErr((e as Error).message); }
  };
  // round 1 revealed: who goes into round 2 as best caster (the crew picks if it's a tie)
  const nextBest = round === 1 && st?.status === "revealed" ? (w.tieFor === 1 ? w.tie : w.first ? [w.first] : []) : [];
  return (
    <div className="card card-pad bcv">
      <h3 className="bcv-h"><Trophy size={18} /> Best caster vote · round {round} of 2: {what}</h3>
      <p className="muted small">
        Two separate votes. <b>Round 1</b> picks the best caster; once you reveal it, start <b>round 2</b>, a vote for the runner-up with the best caster left out.
        Everyone signed in votes once per round (and can change it while it’s open) for whoever cast at least one series on the desk above; nobody can vote for themselves.
        Each count stays hidden until you reveal it; then it shows in the app and on the Champions scene.
      </p>
      {round === 2 && w.first && <p className="small">Best caster (round 1): <b>{w.first.name}</b> · {votesText(w.first.votes)}</p>}
      <p className="small">Now: <b>{st?.status === "open" ? "open for votes" : st?.status === "revealed" ? "revealed" : "closed"}</b> · {cands?.length ?? 0} candidate{cands?.length === 1 ? "" : "s"} · {votesText(total)}</p>
      <div className="row">
        {st?.status !== "open" && <button className="btn btn-sm btn-primary" disabled={!cands?.length} onClick={() => go("open", st?.status === "revealed" ? `Open the ${what} vote again? Its result is hidden again until you reveal it.` : undefined)}><Unlock size={14} /> Open the vote</button>}
        {st?.status === "open" && <button className="btn btn-sm" onClick={() => go("closed")}><Lock size={14} /> Close it</button>}
        {st?.status !== "revealed" && <button className="btn btn-sm" disabled={!total} onClick={() => go("revealed", `Reveal the ${what}? The result shows in the app and on the Champions scene, and voting stops.`)}><Eye size={14} /> Reveal</button>}
        {nextBest.length === 1 && <button className="btn btn-sm btn-primary" onClick={() => start(nextBest[0])}><ArrowRight size={14} /> Start the runner-up vote</button>}
      </div>
      {nextBest.length > 1 && (
        <div className="bcv-tie">
          <p className="small">Round 1 is a tie on {votesText(nextBest[0].votes)}. Pick the best caster; the others go into the runner-up vote:</p>
          <div className="row">{nextBest.map((b) => <button key={b.user_id} className="btn btn-sm" onClick={() => start(b)}><Trophy size={14} /> {b.name} is best caster</button>)}</div>
        </div>
      )}
      {results && results.length > 0 && (
        <ol className="bcv-count">
          {results.map((r, i) => <li key={r.user_id}><b>{r.name}</b> <span className="mono">{r.votes}</span>{i === 0 && r.votes > 0 && <span className="muted xs"> · leading</span>}</li>)}
        </ol>
      )}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}
