// /prize-plan: the prize distribution and the thinking behind it, as A4 pages for the organisers and
// key stakeholders (scripts/print-guides.sh prints it to public/LOS6-Prize-Plan.pdf). The split comes
// live from the prize pools (Dashboard → Prizes → Prize pools), so re-print after changing them.

import { useEffect } from "react";
import { installPaper } from "../components/Paper";
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, START_COINS } from "../lib/coinRules";
import { ticketsFor } from "../lib/prizeCeremony";
import { usePrizePools } from "../lib/prizePools";
import { cad, POOL_NAME, prizeImage, prizeTotals, prizeUnits, type PoolChoice } from "../lib/prizes";
import { Md, Page, Scene, sections, Title } from "./Handbook";
import "../styles/theme.css";
import "./handbook.css";
import "./guides.css";

const POOLS: { pool: PoolChoice; who: string; c: string }[] = [
  { pool: "draft", who: "The 9 players of the top 3 teams, one pick each", c: "#8e1b1b" },
  { pool: "wheel", who: "The other 9 players, weighted draw", c: "#b8893a" },
  { pool: "caster", who: "Voted by players and spectators", c: "#2f6f8f" },
  { pool: "caster2", who: "Second in the same vote", c: "#4f8a9e" },
  { pool: "coin", who: "Top Indy Coin balance at the final whistle", c: "#6b4fa0" },
];

function Cards({ md, cols = 2 }: { md: string; cols?: 1 | 2 }) {
  const all = sections(md).filter((s) => s.title);
  return <div className={`gd-cards c${cols}`}>{all.map((s) => <div key={s.title} className="hb-rule-card"><Md s={s} /></div>)}</div>;
}

const round = (n: number) => cad(n).replace(/\.\d+$/, "");

export function PrizePlanPage() {
  installPaper();
  const ready = usePrizePools();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Prize Plan";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the prize plan…</p>;

  const units = prizeUnits();
  const of = (p: PoolChoice) => units.filter((u) => u.pool === p);
  const sum = (p: PoolChoice) => of(p).reduce((a, u) => a + u.prize.each, 0);
  const t = prizeTotals();
  const donors = t.donors.map((d) => d.name).join(" and ");
  const draftN = of("draft").length, wheelN = of("wheel").length;

  return (
    <div className="hb">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>
      <section className="hb-page hb-cover">
        <Scene />
        <div className="hb-cover-frame" />
        <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
        <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
        <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
        <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
        <div className="hb-cover-text">
          <img className="hb-cover-logo" src="/brand/logo-full-512.webp" alt="League of Shaheens VI" />
          <span className="hb-cover-kicker">For the organisers and donors</span>
          <h1>The Prize Plan</h1>
          <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
          <p className="hb-cover-date">Who wins what, how, and why</p>
        </div>
        <div className="hb-cover-foot">{t.count} donated prizes · {round(t.value)} at launch prices · donated by {donors}</div>
      </section>

      <Page n={2} section="At a glance">
        <Title kicker={`${t.count} prizes, five ways to win`} title="The Plan at a Glance" />
        <p className="hb-lead short">
          Every prize is gear donated by members of the community ({donors}), worth <b>{round(t.value)}</b> at their original prices. No cash changes hands: the money collected from players is the <b>Event fund</b>, and it pays for the
          venue, the seats and the equipment, not for prizes.
        </p>
        <div className="pp-split">
          {POOLS.map(({ pool, who, c }) => (
            <div key={pool} className="pp-pool" style={{ ["--c" as any]: c }}>
              {pool === "coin" && <img className="pp-coin" src="/brand/coin-96.webp" alt="" />}
              <b>{POOL_NAME[pool]}</b>
              <span className="v">{of(pool).length} {of(pool).length === 1 ? "prize" : "prizes"}</span>
              <span className="v">{round(sum(pool))}</span>
              <span>{who}</span>
            </div>
          ))}
        </div>
        <Cards md={`
## The idea in one line
- **Everyone who plays has a real chance at something, and the better you do, the better your chances and your choice.**

## Why not just 1st, 2nd and 3rd?
- With 18 players, a classic podium leaves half the room going home empty-handed after four days.
- The gear is uneven (a ${round(Math.max(...units.map((u) => u.prize.each)))} keyboard next to a ${round(Math.min(...units.map((u) => u.prize.each)))} mouse), so fixed slots would make some places feel worse than others. Letting winners **choose** solves that: the best team takes what it values most.

## Rewarding results first
- The **top 3 teams** (9 players) pick, in order: champions, then runners-up, then 3rd place. ${draftN} prizes for 9 players.
- The **other 9 players** go on a **weighted wheel** for ${wheelN} prizes: a better placing and more games won mean more tickets.

## Rewarding the show
- The casters make the stream; the **best caster** and the **runner-up** each get a prize, voted by the people who watched them.
- Spectators have their own race: the **coin champion** is whoever finishes with the most Indy Coins from predictions.
`} />
      </Page>

      <Page n={3} section="Every prize">
        <Title kicker="Live from the prize pools" title="Every Prize and Where It Goes" />
        <table className="pp-table">
          <thead><tr><th>Prize</th><th>Donor</th><th className="num">Value</th><th>Goes to</th></tr></thead>
          <tbody>
            {[...units].sort((a, b) => b.prize.each - a.prize.each).map((u) => (
              <tr key={u.unit}>
                <td><img src={prizeImage(u.prize.slug)} alt="" />{u.prize.brand} {u.prize.name}{u.prize.qty > 1 ? ` (${u.unit.split("#")[1]} of ${u.prize.qty})` : ""}{u.prize.discontinued ? " *" : ""}</td>
                <td>{u.prize.donor}</td>
                <td className="num">{cad(u.prize.each)}</td>
                <td><span className="pp-tag" style={{ ["--c" as any]: POOLS.find((p) => p.pool === u.pool)?.c ?? "#7a6552" }}>{POOL_NAME[u.pool]}</span></td>
              </tr>
            ))}
            <tr className="sum"><td>Total</td><td /><td className="num">{cad(t.value)}</td><td /></tr>
          </tbody>
        </table>
        <p className="hb-note">
          Canadian dollars, original retail prices (US prices converted). * No longer sold new: the value is its launch price. The pools can
          still be changed in Dashboard → Prizes → Prize pools; this page reads them live.
        </p>
      </Page>

      <Page n={4} section="How it works">
        <Title kicker="The ceremony, step by step" title="How Each Prize Is Won" />
        <Cards md={`
## 1. The prize draft (top 3 teams)
- After the Grand Final, the **champions pick first**: picks 1 to 3, one per player. Then the **runners-up** (4 to 6), then **3rd place** (7 to 9).
- Inside a team, the order comes from the MVP votes: the player with the most MVP votes over the whole event picks first, then the next (ties: more MVP awards). Every MVP vote counts towards it.
- **Why a draft:** winners get first choice of the whole table, which is worth more to them than any fixed prize we could assign; and nobody on a podium team leaves with nothing.

## 2. The weighted wheel (4th to 6th)
- The 9 players of the teams placed 4th, 5th and 6th go on a wheel. Each player has **tickets**: 4th place 3, 5th 2, 6th 1, **plus one per game their team won** across the event.
- The server spins (nobody can steer it), and every spin is recorded. The winner picks one of the wheel prizes and leaves the wheel; spin again until the wheel prizes are gone.
- **Why weighted:** a lucky draw keeps everyone hopeful to the last day, and the tickets mean playing well still counts, even for a team that missed the top 3.

## 3. Best caster and runner-up
- Everyone who casts at least one match is a candidate. Every signed-up player and spectator gets **one vote**, and can't vote for themselves.
- A tie is settled by the admins at the ceremony, never by name order.

## 4. The coin champion
- Everyone starts with ${START_COINS.toLocaleString()} Indy Coins and stakes them on predictions. At the **final whistle** the coins freeze, and the top balance wins.
- Open to signed-up players and spectators; crew and admins can't win it. Ties: more right calls, then who got there first.
`} />
        <div className="pp-example">
          <span className="hb-kicker">Example: tickets on the wheel</span>
          <div className="pp-odds">
          {[[4, 5], [5, 3], [6, 1]].map(([place, gw]) => (
            <div key={place}><b>{place}th place, {gw} {gw === 1 ? "game" : "games"} won</b><span>{ticketsFor(place, gw)} tickets per player</span></div>
          ))}
          </div>
          <p className="hb-note center">With those results the 4th-placed players are about {Math.round(ticketsFor(4, 5) / (3 * (ticketsFor(4, 5) + ticketsFor(5, 3) + ticketsFor(6, 1))) * 100)}% each on the first spin, the 6th-placed about {Math.round(ticketsFor(6, 1) / (3 * (ticketsFor(4, 5) + ticketsFor(5, 3) + ticketsFor(6, 1))) * 100)}%.</p>
        </div>
      </Page>

      <Page n={5} section="Fairness">
        <Title kicker="So nothing spoils the fun" title="Fairness and Safeguards" />
        <Cards md={`
## One prize per player
- A player gets at most one prize from the draft or the wheel (the database refuses a second). The caster and coin awards are separate: they reward a different contribution.

## Indy Coin can't be gamed
- Players can stake on their own matches too. Predictions lock the moment a game starts.
- Winners split the pot by stake, plus ${HOUSE_BONUS} from the house (${FINAL_JACKPOT.toLocaleString()} on Grand Final predictions), capped at their own stake, so a tiny bet can't scoop a huge bonus.
- Anyone who falls below ${COMEBACK} coins is topped back up to ${COMEBACK} once a day, so nobody is knocked out early.
- At the final whistle the coins freeze and the champion is stored; crew and admins can win it too.

## Votes
- One best-caster vote per signed-up person, no voting for yourself. The admins see the totals; ties go to them.

## The ceremony is on stream
- Every draft pick, wheel spin and award is shown live on the **Prizes** scene and saved. The wheel's result comes from the server, and is kept.
- Any mistake can be undone on the spot.

## Flexible until the day
- The organisers can move any prize between the draft, the wheel, the caster awards and the coin champion until the ceremony. Posters, the stream and this document all update from the same list.
`} />
        <div className="hb-seal-row">
          <img src="/brand/seal-oxblood.webp" alt="" />
          <span>Thank you to {donors} for every prize on this list.</span>
        </div>
      </Page>
    </div>
  );
}
