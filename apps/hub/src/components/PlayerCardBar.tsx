// The player card buttons: one per player of the set on air (else the next one up). A click puts that player's
// card on stream, bottom left over any scene, for CARD_SECONDS (lib/players.ts; Undo takes it off).
// Used by the Show flow and, as a sticky bar, by Live → On air (for running the show without the flow).
import { IdCard } from "lucide-react";
import { useEffect, useState } from "react";
import { CARD_SECONDS, hidePlayerCard, showPlayerCard } from "../lib/players";
import { nextSeries, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import type { useHubState } from "../lib/state";

type Hub = ReturnType<typeof useHubState>;

export function PlayerCardBar({ hub, onNote, className = "" }: { hub: Hub; onNote?: (m: string) => void; className?: string }) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  const focus = series?.find((s) => s.status === "live") ?? (series ? nextSeries(series) : null) ?? null;
  const players = focus ? (["a", "b"] as const).flatMap((side) => {
    const t = teamAt(teams, sideTeam(focus, side, series ?? [], teams.length));
    return t ? t.players.map((p) => ({ name: p.name, color: t.color })) : [];
  }) : [];
  const card = hub.state.show.playerCard;
  // re-render when the card runs out, so its button lets go
  const [, tick] = useState(0);
  useEffect(() => {
    if (!card?.until || card.until <= Date.now()) return;
    const t = setTimeout(() => tick((x) => x + 1), card.until - Date.now() + 50);
    return () => clearTimeout(t);
  }, [card?.until]);
  const cardOn = card && card.until && card.until > Date.now() + 100 ? card.name : null;
  if (!players.length) return null;
  return (
    <div className={`flow-row ${className}`} role="group" aria-label="Player cards">
      <span className="flow-row-l" title={`Their card on stream, bottom left, for ${CARD_SECONDS} s (any scene)`}><IdCard size={14} /> Player card</span>
      {players.map((p) => (
        <button key={p.name} className={`btn btn-sm flow-pc${cardOn === p.name ? " btn-primary" : ""}`} style={{ ["--c" as any]: p.color }} aria-pressed={cardOn === p.name}
          title={cardOn === p.name ? `${p.name}'s card is on stream: click to take it off` : `${p.name}'s card on stream for ${CARD_SECONDS} s (click again to take it off)`}
          onClick={() => {
            if (cardOn === p.name) { hidePlayerCard(hub); onNote?.(`${p.name}'s card is off.`); return; }
            showPlayerCard(hub, p.name); onNote?.(`${p.name}'s card is on stream for ${CARD_SECONDS} s.`);
          }}>{p.name}</button>
      ))}
    </div>
  );
}
