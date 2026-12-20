// Dashboard → Prizes: the prize ceremony, run on stream by an admin (lib/prizeCeremony.ts).
//   1. On stream: what the Prizes scene shows (awards, the draft board, the wheel).
//   2. Fixed awards: best caster, runner-up caster, coin champion: one tap once the result is in.
//   3. Prize draft: the top 3 teams pick in order; in a team, the most MVP votes picks first. Tap the item.
//   4. Weighted wheel: spin (the server picks, weighted by tickets), then the winner picks an item.
// Every award can be undone; spins are recorded and can't be quietly redone.

import { Crown, Disc3, Gift, Mic, RotateCw, Trophy, Tv } from "lucide-react";
import { useState } from "react";
import { coinFmt } from "../lib/coins";
import { useCasterWinners, useCoinChampion } from "../lib/casterVote";
import { award, draftTurn, mvpOf, mvpVotes, useMvpPolls, placements, poolUnits, spinWheel, useAwards, useLatestSpin, wheelEntries, type Award } from "../lib/prizeCeremony";
import { cad, POOL_NAME, prizeImage, prizeUnits, type PoolChoice, type PrizePool } from "../lib/prizes";
import { setUnitPool, usePrizePools } from "../lib/prizePools";
import { useSeries, useTeamsOrPlaceholders } from "../lib/series";
import type { useHubState } from "../lib/state";
import "./prizes.css";

type Hub = ReturnType<typeof useHubState>;

export function PrizeCeremony({ hub }: { hub: Hub }) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const awards = useAwards();
  const spin = useLatestSpin();
  const [err, setErr] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => p.then(() => setErr(null), (e) => setErr((e as Error).message));
  const poolsReady = usePrizePools();
  if (!series || !awards || !poolsReady) return <p className="muted">Loading…</p>;
  const { list, final } = placements(series, teams);
  const stage = hub.state.show.prizeStage ?? "awards";
  const byUnit = new Map(awards.map((a) => [a.unit, a]));
  return (
    <div className="pz">
      <section className="card card-pad">
        <h2 className="display pz-h"><Gift size={18} /> Prize ceremony</h2>
        <p className="muted small">Put the <b>Prizes</b> scene on air, then choose what it shows. Every award can be undone; wheel spins are picked by the server and recorded.</p>
        <div className="seg" role="group" aria-label="The Prizes scene shows">
          {(["awards", "draft", "wheel"] as const).map((s) => (
            <button key={s} aria-pressed={stage === s} onClick={() => hub.patch({ show: { prizeStage: s } })}><Tv size={14} /> {s === "awards" ? "Awards" : s === "draft" ? "Draft board" : "Wheel"}</button>
          ))}
        </div>
        {!final && <p className="pz-warn small">The Grand Final isn’t done yet: these places are provisional (teams still in the playoffs first, in group order).</p>}
        <ol className="pz-places">
          {list.map((t) => <li key={t.team} style={{ ["--c" as any]: t.color }}><b>{t.place}.</b> {t.name} <span className="muted xs">· {t.gamesWon} game{t.gamesWon === 1 ? "" : "s"} won</span></li>)}
        </ol>
        {err && <p className="error-text small" role="alert">{err}</p>}
      </section>

      <PoolEditor byUnit={byUnit} draftSlots={list.slice(0, 3).reduce((a, t) => a + t.players.length, 0) || 9} wheelPlayers={list.slice(3).reduce((a, t) => a + t.players.length, 0) || 9} run={run} />
      <FixedAwards byUnit={byUnit} run={run} />
      <DraftBoard list={list} awards={awards} byUnit={byUnit} run={run} />
      <Wheel list={list} awards={awards} byUnit={byUnit} spin={spin} run={run} />
    </div>
  );
}

function ItemPick({ pool, byUnit, onPick, disabled }: { pool: PrizePool; byUnit: Map<string, Award>; onPick?: (unit: string) => void; disabled?: boolean }) {
  return (
    <div className="pz-items">
      {poolUnits(pool).map(({ unit, prize }) => {
        const got = byUnit.get(unit);
        return (
          <button key={unit} className={`pz-item ${got ? "is-taken" : ""}`} disabled={!!got || disabled || !onPick} onClick={() => onPick?.(unit)}>
            <img src={prizeImage(prize.slug)} alt="" />
            <span><b>{prize.brand} {prize.name}</b><small className="muted">{got ? `→ ${got.winner}` : `worth about ${cad(prize.now)}${prize.discontinued ? " (discontinued)" : ""}`}</small></span>
          </button>
        );
      })}
    </div>
  );
}

function FixedAwards({ byUnit, run }: { byUnit: Map<string, Award>; run: (p: Promise<unknown>) => void }) {
  const { champ, final } = useCoinChampion();
  // the two caster awards come from two separate votes (lib/casterVote): round 1 best, round 2 runner-up
  const pl = useCasterWinners();
  const revealed = pl.shown;
  const revealed2 = pl.state?.round === 2 && pl.state.status === "revealed";
  // a tie for a caster award: the admin picks among the tied (never decided by name)
  const casterAwarded = new Set([...byUnit.values()].filter((a) => a.category === "caster" || a.category === "caster2").map((a) => a.user_id));
  const tiedFor = (place: 1 | 2) => (revealed && pl.tieFor === place ? pl.tie.filter((t) => !casterAwarded.has(t.user_id)) : []);
  const tieText = pl.tie.length ? `tie: ${pl.tie.map((t) => t.name).join(", ")} on ${pl.tie[0].votes} votes, you decide` : "";
  const rows: { pool: PrizePool; title: string; icon: typeof Mic; who: { user_id: string | null; name: string } | null; choose: { user_id: string; name: string }[]; why: string }[] = [
    { pool: "caster", title: "Best caster", icon: Mic, who: revealed && pl.first ? pl.first : null, choose: tiedFor(1), why: !revealed ? "reveal the best caster vote first (Casting tab)" : pl.first ? `${pl.first.votes} votes` : pl.tieFor === 1 ? tieText : "no votes" },
    { pool: "caster2", title: "Runner-up caster", icon: Mic, who: revealed2 && pl.second ? pl.second : null, choose: tiedFor(2), why: !revealed2 ? "reveal the runner-up caster vote first (round 2, Casting tab)" : pl.second ? `${pl.second.votes} votes` : pl.tieFor === 2 ? tieText : "no runner-up" },
    { pool: "coin", title: "Coin champion", icon: Crown, who: final && champ ? { user_id: champ.user_id, name: champ.name } : null, choose: [], why: final ? (champ ? `${coinFmt(champ.coins)} Indy Coins` : "nobody eligible") : "blow the final whistle first (Live → Match → Coin race)" },
  ];
  return (
    <section className="card card-pad">
      <h3 className="pz-h"><Trophy size={16} /> Fixed awards</h3>
      <ul className="pz-awards">
        {rows.map((r) => {
          const { unit, prize } = poolUnits(r.pool)[0] ?? {};
          if (!unit || !prize) return null;
          const got = byUnit.get(unit);
          return (
            <li key={r.pool}>
              <img src={prizeImage(prize.slug)} alt="" />
              <span><b><r.icon size={14} /> {r.title}</b><small className="muted">{prize.brand} {prize.name} · {got ? `awarded to ${got.winner}` : r.who ? `${r.who.name} · ${r.why}` : r.why}</small></span>
              {!got && r.who && <button className="btn btn-sm btn-primary" onClick={() => run(award(unit, r.who!, r.pool))}>Award to {r.who.name}</button>}
              {!got && !r.who && r.choose.map((c) => <button key={c.user_id} className="btn btn-sm" onClick={() => run(award(unit, c, r.pool))}>Award to {c.name}</button>)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DraftBoard({ list, awards, byUnit, run }: { list: ReturnType<typeof placements>["list"]; awards: Award[]; byUnit: Map<string, Award>; run: (p: Promise<unknown>) => void }) {
  const polls = useMvpPolls() ?? [];
  const mvp = mvpVotes(polls);
  const turn = draftTurn(list, awards, mvp);
  const [who, setWho] = useState<string | null>(null);
  // the most MVP votes picks first (the crew can still tap someone else, e.g. a player who isn't there)
  const picker = turn.waiting.find((p) => p.user_id === who) ?? turn.waiting[0] ?? null;
  const votes = (name: string) => { const m = mvpOf(mvp, name); return `${m.votes} MVP vote${m.votes === 1 ? "" : "s"}${m.wins ? ` · MVP ×${m.wins}` : ""}`; };
  return (
    <section className="card card-pad">
      <h3 className="pz-h"><Gift size={16} /> Prize draft · top 3 teams</h3>
      <p className="muted small">Champions pick first, then the runners-up, then 3rd place. Inside a team, the player with the most MVP votes over the event picks first (ties: more MVP awards). They're picked for you: tap the item they choose. Someone else picking? Tap their name first.</p>
      {turn.team ? (
        <div className="pz-turn" style={{ ["--c" as any]: turn.team.color }}>
          <span className="pz-turn-k">Pick {turn.pick} · {turn.team.place === 1 ? "Champions" : turn.team.place === 2 ? "Runners-up" : "3rd place"} · {turn.team.name}</span>
          <div className="row">
            {turn.waiting.map((p) => <button key={p.user_id} className={`btn btn-sm ${picker?.user_id === p.user_id ? "btn-on" : ""}`} aria-pressed={picker?.user_id === p.user_id} onClick={() => setWho(p.user_id)} title={votes(p.name)}>{p.name} <span className="muted xs">{votes(p.name)}</span></button>)}
          </div>
        </div>
      ) : <p className="small"><b>The draft is done.</b></p>}
      <ItemPick pool="draft" byUnit={byUnit} disabled={!picker} onPick={(unit) => picker && run(award(unit, { user_id: picker.user_id, name: picker.name }, "draft", turn.pick).then(() => setWho(null)))} />
      {turn.team && !picker && <p className="muted xs">Pick who’s choosing first.</p>}
    </section>
  );
}

function Wheel({ list, awards, byUnit, spin, run }: { list: ReturnType<typeof placements>["list"]; awards: Award[]; byUnit: Map<string, Award>; spin: ReturnType<typeof useLatestSpin>; run: (p: Promise<unknown>) => void }) {
  const entries = wheelEntries(list, awards);
  const left = poolUnits("wheel").filter((u) => !byUnit.has(u.unit));
  // the last spin's winner still has to choose an item
  const waiting = spin && spin.winner_user && !awards.some((a) => a.user_id === spin.winner_user && (a.category === "wheel" || a.category === "draft")) ? spin : null;
  const total = entries.reduce((a, e) => a + e.tickets, 0);
  return (
    <section className="card card-pad">
      <h3 className="pz-h"><Disc3 size={16} /> Weighted wheel · the other players</h3>
      <p className="muted small">Players of the teams placed 4th to 6th. Tickets: 4th place 3, 5th 2, 6th 1, plus one per game their team won. A winner picks one of the wheel items and leaves the wheel.</p>
      <ul className="pz-entries">
        {entries.map((e) => <li key={e.user_id}><b>{e.name}</b> <span className="mono">{e.tickets}</span> <span className="muted xs">({Math.round((e.tickets / Math.max(1, total)) * 100)}%)</span></li>)}
        {!entries.length && <li className="muted small">Nobody left on the wheel.</li>}
      </ul>
      <div className="row">
        <button className="btn btn-primary" disabled={!entries.length || !left.length || !!waiting} onClick={() => run(spinWheel(entries))}><RotateCw size={15} /> Spin the wheel</button>
        {waiting && <span className="small">The wheel picked <b>{waiting.winner}</b>: tap the item they choose.</span>}
      </div>
      <ItemPick pool="wheel" byUnit={byUnit} disabled={!waiting} onPick={(unit) => waiting && run(award(unit, { user_id: waiting.winner_user, name: waiting.winner }, "wheel"))} />
      {spin && <p className="muted xs">Last spin: {spin.winner} ({new Date(spin.created_at).toLocaleTimeString()}). Every spin is recorded.</p>}
    </section>
  );
}

const CHOICES: PoolChoice[] = ["draft", "wheel", "caster", "caster2", "coin", "none"];

/**
 * Which item goes where (saved for everyone: the ceremony, the stream and the posters follow it).
 * Items already awarded are fixed (undo the award first). Counts show what each pool should hold.
 */
function PoolEditor({ byUnit, draftSlots, wheelPlayers, run }: { byUnit: Map<string, Award>; draftSlots: number; wheelPlayers: number; run: (p: Promise<unknown>) => void }) {
  const units = prizeUnits();
  const count = (p: PoolChoice) => units.filter((u) => u.pool === p).length;
  const want: Partial<Record<PoolChoice, { n: number; exact: boolean }>> = {
    draft: { n: draftSlots, exact: true }, caster: { n: 1, exact: true }, caster2: { n: 1, exact: true }, coin: { n: 1, exact: true }, wheel: { n: wheelPlayers, exact: false },
  };
  const warn = (p: PoolChoice) => {
    const w = want[p], n = count(p);
    if (!w) return null;
    if (w.exact && n !== w.n) return `should be ${w.n}`;
    if (!w.exact && n > w.n) return `more than the ${w.n} players on the wheel`;
    if (!w.exact && n === 0) return "empty";
    return null;
  };
  return (
    <section className="card card-pad">
      <h3 className="pz-h"><Gift size={16} /> Prize pools</h3>
      <p className="muted small">Choose where each item goes. Saved for everyone at once: the draft board, the wheel, the awards, the stream and the posters all follow it.</p>
      <div className="pz-counts">
        {CHOICES.map((p) => {
          const w = warn(p);
          return <span key={p} className={`pill ${w ? "pill-warn" : ""}`}>{POOL_NAME[p]}: <b>{count(p)}</b>{w ? ` (${w})` : ""}</span>;
        })}
      </div>
      <ul className="pz-pools">
        {units.map((u) => {
          const got = byUnit.get(u.unit);
          const n = u.prize.qty > 1 ? ` (${u.unit.split("#")[1]} of ${u.prize.qty})` : "";
          return (
            <li key={u.unit}>
              <img src={prizeImage(u.prize.slug)} alt="" />
              <span><b>{u.prize.brand} {u.prize.name}{n}</b><small className="muted">worth about {cad(u.prize.now)}{u.prize.discontinued ? " (discontinued)" : ""} · by {u.prize.donor}{got ? ` · awarded to ${got.winner}` : ""}</small></span>
              <select className="select" value={u.pool} disabled={!!got} aria-label={`Where ${u.prize.name} goes`}
                onChange={(e) => run(setUnitPool(u.unit, e.target.value as PoolChoice, u.pool, `${u.prize.brand} ${u.prize.name}`))}>
                {CHOICES.map((p) => <option key={p} value={p}>{POOL_NAME[p]}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

