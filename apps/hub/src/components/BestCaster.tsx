// Best caster vote: the voting card in the spectator app, and the crew's panel (open / close /
// reveal, with the live count). Rules in lib/casterVote.ts and migration 0055.

import { Check, Eye, Lock, Mic, Trophy, Unlock } from "lucide-react";
import { useState } from "react";
import { ask } from "../lib/confirm";
import { casterPlaces, setCasterAward, useCandidates, useCasterAward, useCasterResults, useMyCasterVote, voteCaster, type AwardStatus } from "../lib/casterVote";
import { Avatar } from "../pages/Portal";

/** In the spectator app: shown while the vote is open (and with the winners once revealed). */
export function BestCasterCard({ me }: { me?: string }) {
  const status = useCasterAward();
  const cands = useCandidates();
  const mine = useMyCasterVote(me);
  const results = useCasterResults(status);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!status || status === "closed" || !cands?.length) return null;
  if (status === "revealed") {
    const pl = casterPlaces(results);
    // a tie shows as a tie (the crew decides); otherwise best and runner-up
    const top = pl.tieFor === 1 ? pl.tie : [pl.first, ...(pl.tieFor === 2 ? pl.tie : [pl.second])].filter((x): x is NonNullable<typeof x> => !!x);
    if (!top.length) return null;
    return (
      <section className="card card-pad bcv">
        <h3 className="bcv-h"><Trophy size={18} /> Best caster of LOS6</h3>
        <ol className="bcv-list">
          {top.map((r, i) => (
            <li key={r.user_id} className="bcv-row is-result">
              <Avatar url={r.avatar_url} name={r.name} size={36} />
              <span><b>{r.name}</b><small className="muted">{pl.tieFor === 1 ? "Tied for best caster" : i === 0 ? "Best caster" : pl.tieFor === 2 ? "Tied for runner-up" : "Runner-up"} · {r.votes} vote{r.votes === 1 ? "" : "s"}</small></span>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  const vote = async (id: string) => {
    setBusy(id);
    try { await voteCaster(id); setErr(null); } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  };
  return (
    <section className="card card-pad bcv">
      <h3 className="bcv-h"><Mic size={18} /> Vote: best caster of LOS6</h3>
      <p className="muted small">One vote each; you can change it until the vote closes. You can’t vote for yourself.</p>
      <ul className="bcv-list">
        {cands.map((c) => {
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

/** The crew's panel: open, close, reveal, and the live count (only the crew see it before the reveal). */
export function BestCasterPanel() {
  const status = useCasterAward();
  const cands = useCandidates();
  const results = useCasterResults(status);
  const [err, setErr] = useState<string | null>(null);
  const total = (results ?? []).reduce((a, r) => a + r.votes, 0);
  const go = async (to: AwardStatus, question?: string) => {
    if (!status || (question && !(await ask(question)))) return;
    try { await setCasterAward(to, status); setErr(null); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="card card-pad bcv">
      <h3 className="bcv-h"><Trophy size={18} /> Best caster vote</h3>
      <p className="muted small">
        Everyone signed in votes once (and can change it while it’s open) for whoever cast at least one series on the desk above; nobody can vote for themselves.
        The top two win: best caster and runner-up. The count stays hidden until you reveal it; then it shows in the app and on the Champions scene.
      </p>
      <p className="small">Now: <b>{status === "open" ? "open for votes" : status === "revealed" ? "revealed" : "closed"}</b> · {cands?.length ?? 0} candidate{cands?.length === 1 ? "" : "s"} · {total} vote{total === 1 ? "" : "s"}</p>
      <div className="row">
        {status !== "open" && <button className="btn btn-sm btn-primary" disabled={!cands?.length} onClick={() => go("open", status === "revealed" ? "Open the vote again? The result is hidden again until you reveal it." : undefined)}><Unlock size={14} /> Open the vote</button>}
        {status === "open" && <button className="btn btn-sm" onClick={() => go("closed")}><Lock size={14} /> Close it</button>}
        {status !== "revealed" && <button className="btn btn-sm" disabled={!total} onClick={() => go("revealed", "Reveal the best caster? The result shows in the app and on the Champions scene, and voting stops.")}><Eye size={14} /> Reveal</button>}
      </div>
      {results && results.length > 0 && (
        <ol className="bcv-count">
          {results.map((r, i) => <li key={r.user_id}><b>{r.name}</b> <span className="mono">{r.votes}</span>{i < 2 && r.votes > 0 && <span className="muted xs"> · {i === 0 ? "best caster" : "runner-up"}</span>}</li>)}
        </ol>
      )}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}
