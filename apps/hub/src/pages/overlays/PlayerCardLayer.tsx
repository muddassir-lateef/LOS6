// The player card on stream (lib/players.ts showPlayerCard, Show flow → Player card, Copilot player.card):
// bottom left, over any scene, for a few seconds. Their cut-out photo (Teams → People, only when they
// gave one), name and team, record, flank or pocket, the civs they've played with their results, and
// series MVPs. Open layout: a soft shade behind the text, no box.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { civEmblem } from "../../lib/cmPresets";
import { playerCard } from "../../lib/players";
import { usePublishedTeams } from "../../lib/publishedTeams";
import { usePolls, useSeries } from "../../lib/series";
import type { HubState } from "../../lib/state";
import { useStats } from "../../lib/stats";
import { TeamCrest } from "../../lib/teamLogos";
import { useRoastInput } from "../../lib/roastInput";
import { PlayerScout } from "./ScoutViz";

export function PlayerCardLayer({ card }: { card: HubState["show"]["playerCard"] }) {
  const teams = usePublishedTeams() ?? [];
  const stats = useStats();
  const polls = usePolls() ?? [];
  const series = useSeries() ?? [];
  const scout = useRoastInput(); // the crowd's ratings for this player
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!card?.until) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [card?.until]);
  const on = !!card && (!card.until || now < card.until);
  const c = card ? playerCard(card.name, { stats, teams, polls, series }) : null;
  const rate = c && c.games ? Math.round((c.wins / c.games) * 100) : null;
  const role = c && (c.pocket || c.flank) ? (c.pocket >= c.flank ? "Pocket" : "Flank") : null;
  return (
    <AnimatePresence>
      {on && c && (
        <motion.div key={card!.at} className={`ov-pc${c.photo ? " has-photo" : ""}`} style={{ ["--c" as any]: c.color ?? "var(--gold)" }}
          initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40, transition: { duration: 0.25 } }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
          <div className="ov-pc-shade" />
          {c.photo && <motion.img className="ov-pc-photo" src={c.photo} alt="" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.5 }} />}
          <div className="ov-pc-body">
            <div className="ov-pc-team">{c.team && <TeamCrest name={c.team} className="ov-pc-crest" />}<span>{c.team ?? "Player"}</span>{role && <em>{role}</em>}</div>
            <div className="ov-pc-name">{c.name}</div>
            <div className="ov-pc-stats">
              <span><b>{c.games ? `${c.wins}–${c.games - c.wins}` : "–"}</b><small>Games</small></span>
              <span><b>{rate !== null ? `${rate}%` : "–"}</b><small>Win rate</small></span>
              {c.mvp.length > 0 && <span><b>{c.mvp.length}×</b><small>Series MVP</small></span>}
            </div>
            {c.civs.length > 0 ? (
              <div className="ov-pc-civs">
                {c.civs.slice(0, 5).map((x, i) => (
                  <motion.span key={x.civ} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 + i * 0.07 }}>
                    <img src={civEmblem(x.civ)} alt="" /><b>{x.civ}</b><small>{x.wins}–{x.games - x.wins}</small>
                  </motion.span>
                ))}
              </div>
            ) : <div className="ov-pc-first">First games at LOS6</div>}
          </div>
          <PlayerScout x={scout} name={c.name} color={c.color ?? "#d4ac5a"} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
