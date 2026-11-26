// The Scouting scene's newer views (the Crowd Scouting Report on stream; Top players and Crowd vs table are
// ScoutBoards.tsx):
//   ScTeams    Team ratings        every team's crowd rating and spider chart, best first
//   ScSkills   Best at each skill  the top five at Strategy, Economy, Army and Teamwork
//   ScHow      Rate the players    how it works, the QR code to /scout and how many answered
// Open layout like every board: thin gold rules, no boxes.

import { motion } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useFace } from "../../lib/faces";
import type { PublishedTeam } from "../../lib/publishedTeams";
import { useRoastInput } from "../../lib/roastInput";
import { crowdRanking, SKILLS, useScoutResults, type ScoutPlayer } from "../../lib/scout";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../../lib/site";
import { TeamCrest } from "../../lib/teamLogos";
import { ScoutRadar } from "./ScoutViz";
import "./scoutViews.css";

const rise = (i: number, d = 0.12) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: d + i * 0.06, duration: 0.45 } });
const Empty = ({ title, sub }: { title: string; sub: string }) => <div className="bd-empty"><b>{title}</b><span>{sub}</span></div>;
const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

function Face({ p, teams, size = 56 }: { p: ScoutPlayer; teams: PublishedTeam[]; size?: number }) {
  const pl = teams[p.team]?.players.find((x) => x.user_id === p.id);
  const url = useFace({ id: p.id, url: pl?.photo ?? pl?.avatar, name: p.name });
  return <span className="sv-face" style={{ width: size, height: size, ["--c" as any]: teams[p.team]?.color ?? "#d4ac5a" }}>{url ? <img src={url} alt="" /> : <i>{p.name.slice(0, 1).toUpperCase()}</i>}</span>;
}

export function ScTeams({ teams }: { teams: PublishedTeam[] }) {
  const x = useRoastInput();
  if (!x) return null;
  const rated = x.teams.map((t, i) => ({ t, i })).filter((o) => o.t.players.length).sort((a, b) => b.t.overall - a.t.overall);
  if (!rated.length) return <Empty title="No ratings yet" sub={`Rate the players you know at ${PUBLIC_SITE_HOST}/scout`} />;
  return (
    <div className="sv-ov sv-teams">
      {rated.map(({ t }, k) => {
        const i = teams.findIndex((pt) => pt.name === t.name);
        const color = teams[i]?.color ?? "#d4ac5a";
        return (
          <motion.section key={t.name} className="sv-team" {...rise(k)}>
            <ScoutRadar shapes={[{ key: t.name, values: t.sk, color }]} avg={t.fieldSk} size={230} delay={0.4 + k * 0.12} lo={5} />
            <h3 style={{ ["--c" as any]: color }}><TeamCrest name={t.name} className="bd-crest-xs" />{t.name}</h3>
            <p><b>{t.overall.toFixed(1)}</b> · the crowd's {t.crowdPlace ? ord(t.crowdPlace) : "–"}</p>
          </motion.section>
        );
      })}
      <p className="sv-foot">Dashed: the average team. Strategy up, Economy right, Army down, Teamwork left.</p>
    </div>
  );
}

export function ScSkills({ teams }: { teams: PublishedTeam[] }) {
  const r = useScoutResults();
  if (!r) return null;
  const shown = crowdRanking(r);
  if (!shown.length) return <Empty title="No ratings yet" sub={`Rate the players you know at ${PUBLIC_SITE_HOST}/scout`} />;
  return (
    <div className="sv-ov sv-skills">
      {SKILLS.map((s, k) => {
        const top = [...shown].sort((a, b) => Number(b[s.key] ?? 0) - Number(a[s.key] ?? 0)).slice(0, 5);
        return (
          <motion.section key={s.key} {...rise(k)}>
            <div className="bd-h">{s.label}</div>
            <p className="sv-hint">{s.hint}</p>
            {top.map((p, i) => (
              <div key={p.id} className={`sv-skill-row${i === 0 ? " is-first" : ""}`}>
                <Face p={p} teams={teams} size={i === 0 ? 72 : 52} />
                <span className="sv-who"><b>{p.name}</b><small>{teams[p.team]?.name}</small></span>
                <span className="sv-n">{Number(p[s.key] ?? 0).toFixed(1)}</span>
              </div>
            ))}
          </motion.section>
        );
      })}
    </div>
  );
}

export function ScHow() {
  const r = useScoutResults();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { QRCode.toDataURL(`${PUBLIC_SITE}/scout`, { margin: 1, width: 360, color: { dark: "#1a120c", light: "#f6ecd8" } }).then(setQr, () => setQr(null)); }, []);
  const open = !!r?.open;
  return (
    <div className="sv-ov sv-how">
      <section>
        <ol className="sv-steps">
          {([
            ["Tap the players you know", "skip anyone you don't"],
            ["Rate each from 1 to 10", "Strategy, Economy, Army and Teamwork"],
            [open ? `${r?.coins ?? 100} Indy Coins` : "The crowd has spoken", open ? "for rating at least 3 players" : "Crowd scouting is locked: these are the final ratings"],
            ["The crowd's ratings", "set the fantasy league's prices and the casters' talking points"],
          ] as [string, string][]).map(([a, b], i) => <motion.li key={i} {...rise(i)}><b>{a}</b><span>{b}</span></motion.li>)}
        </ol>
      </section>
      <section className="sv-qr">
        {open && qr && <img src={qr} alt="" />}
        <b>{open ? `${PUBLIC_SITE_HOST}/scout` : `${PUBLIC_SITE_HOST}/scouting`}</b>
        <span>{r ? `${r.respondents} ${r.respondents === 1 ? "person has" : "people have"} rated` : ""}</span>
      </section>
    </div>
  );
}
