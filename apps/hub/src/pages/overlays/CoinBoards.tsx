// The Coins scene's views besides the leaderboard (CoinBoard, Broadcast.tsx): Indy Coins on stream.
//   CoPot     The pot          the open prediction (or the last one): coins on each answer, odds, stakers
//   CoCalls   Right calls      who called the most results right, with their coins
//   CoHow     How it works     earning and staking, the coin champion prize, the QR code to the app
// Open layout like every board: thin gold rules, no boxes.

import { motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { COMEBACK, FINAL_JACKPOT, HOUSE_BONUS, PREDICTOR_BONUS, START_COINS, VOTE_REWARD } from "../../lib/coinRules";
import { coinFmt, oddsFor, oddsLabel, pot, useLeaderboard } from "../../lib/coins";
import { useFace } from "../../lib/faces";
import { pollOpen, usePolls, type Poll } from "../../lib/series";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../../lib/site";
import "./coinBoards.css";

const rise = (i: number, d = 0.12) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: d + i * 0.06, duration: 0.45 } });
const Empty = ({ title, sub }: { title: string; sub: string }) => <div className="bd-empty"><b>{title}</b><span>{sub}</span></div>;

function Face({ url, name, size = 52 }: { url: string | null; name: string; size?: number }) {
  const face = useFace({ url, name });
  return <span className="co-face" style={{ width: size, height: size }}>{face ? <img src={face} alt="" /> : <i>{name.slice(0, 1).toUpperCase()}</i>}</span>;
}

const COLORS = ["#e2bb67", "#7fb2ff", "#ff8a7a", "#8fe0a8", "#d7a6ff"];

export function CoPot() {
  const polls = usePolls() ?? [];
  const preds = polls.filter((p) => p.kind === "predict");
  const p: Poll | null = preds.find((x) => pollOpen(x) && x.answer === null) ?? preds.find((x) => x.status === "locked" && x.answer === null) ?? preds.find((x) => x.answer !== null) ?? null;
  if (!p) return <Empty title="No prediction yet" sub={`When a set goes on air, stake your Indy Coins on who wins at ${PUBLIC_SITE_HOST}/spectator`} />;
  const { total, per } = pot(p);
  const stakers = Object.values(p.counts ?? {}).reduce((a, b) => a + Number(b), 0);
  const open = pollOpen(p) && p.answer === null;
  return (
    <div className="co-ov">
      <div className="bd-h">{open ? "Open now: stake before it locks" : p.answer !== null ? "Settled" : "Locked: the game is on"} <b>{stakers} {stakers === 1 ? "person" : "people"} · {coinFmt(total)} coins{p.house_bonus ? ` + ${coinFmt(p.house_bonus)} from the house` : ""}</b></div>
      <motion.h2 className="co-q" {...rise(0)}>{p.question}</motion.h2>
      <div className="co-opts">
        {p.options.map((o, i) => {
          const share = total ? per[i] / total : 0;
          const won = p.answer === i;
          return (
            <motion.div key={i} className={`co-opt${won ? " is-won" : p.answer !== null ? " is-lost" : ""}`} style={{ ["--c" as any]: COLORS[i % COLORS.length] }} {...rise(i + 1)}>
              <span className="co-opt-name">{won ? "✓ " : ""}{o}</span>
              <span className="co-track"><motion.i initial={{ width: 0 }} animate={{ width: `${share * 100}%` }} transition={{ delay: 0.4 + i * 0.1, duration: 0.8 }} /></span>
              <span className="co-opt-n mono"><img src="/brand/coin-96.webp" alt="" />{coinFmt(per[i])}</span>
              <span className="co-opt-odds">{p.answer === null ? <>pays <b>{oddsLabel(oddsFor(p, i))}</b></> : won ? "paid out" : ""}</span>
            </motion.div>
          );
        })}
      </div>
      <p className="co-note">{open ? `Stake at ${PUBLIC_SITE_HOST}/spectator. Called it right? You split the whole pot by stake, plus up to ${HOUSE_BONUS} from the house.` : "The odds froze when voting closed."}</p>
    </div>
  );
}

export function CoCalls() {
  const rows = useLeaderboard(40);
  const best = (rows ?? []).filter((r) => r.right_calls > 0).sort((a, b) => b.right_calls - a.right_calls || b.coins - a.coins).slice(0, 8);
  if (!rows) return null;
  if (!best.length) return <Empty title="Nobody has called one yet" sub={`The first prediction that settles puts its winners here. Predict at ${PUBLIC_SITE_HOST}/spectator`} />;
  const top = best[0].right_calls;
  return (
    <div className="co-ov">
      <div className="bd-h">Right calls <b>with their Indy Coins</b></div>
      {best.map((r, i) => (
        <motion.div key={r.name + i} className="co-row" {...rise(i)}>
          <span className="bd-ld-rank">{i + 1}</span>
          <Face url={r.avatar_url} name={r.name} />
          <span className="co-name">{r.name}</span>
          <span className="co-track"><motion.i initial={{ width: 0 }} animate={{ width: `${(r.right_calls / top) * 100}%` }} transition={{ delay: 0.3 + i * 0.06, duration: 0.7 }} /></span>
          <span className="co-calls"><b>{r.right_calls}</b> right</span>
          <span className="co-opt-n mono"><img src="/brand/coin-96.webp" alt="" />{coinFmt(r.coins)}</span>
        </motion.div>
      ))}
    </div>
  );
}

export function CoHow() {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(`${PUBLIC_SITE}/spectator`, { margin: 1, width: 360, color: { dark: "#1a120c", light: "#f6ecd8" } }).then(setQr, () => setQr(null)); }, []);
  const lines: [string, string][] = [
    [`Start with ${coinFmt(START_COINS)}`, "everyone who signs up, just for fun, never real money"],
    [`+${VOTE_REWARD} for every poll`, "MVP, best moment: just vote"],
    ["Stake on who wins", `called it? split the whole pot by stake, plus up to ${HOUSE_BONUS} from the house (${coinFmt(FINAL_JACKPOT)} on the Grand Final)`],
    ["Never out", `below ${COMEBACK}? topped back up once a day · predictor of the day +${PREDICTOR_BONUS}`],
  ];
  return (
    <div className="co-ov co-how">
      <section>
        <ol className="co-steps">{lines.map(([a, b], i) => <motion.li key={i} {...rise(i)}><b>{a}</b><span>{b}</span></motion.li>)}</ol>
        <p className="co-note">The most coins at the final whistle wins the <b>coin champion</b> prize.</p>
      </section>
      <section className="co-qr">
        {qr && <img src={qr} alt="" />}
        <b>{PUBLIC_SITE_HOST}/spectator</b>
        <span>Sign in, sign up, play</span>
      </section>
    </div>
  );
}
