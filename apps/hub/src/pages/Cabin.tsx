// /cabin?team=A (or B): the extra screen in a team's cabin. Cabin A always holds the set's Team A (aoe2cm's host),
// Cabin B its Team B, so the screen follows the set on air (else the next one) by itself:
//   · our civs from the civ draft (live while it runs), each marked once it's been played (game, player,
//     flank / pocket, won or lost), theirs below, and both teams' bans
//   · the maps in order: Arabia (game 1), then the drafted ones, who picked each, played ones with the result;
//     the next game's map lit up
//   · a civ reference that turns through our civs not played yet: bonuses, unique units and techs, team
//     bonus, and what the civ doesn't have (lib/civRef.json, from the game's data)
//   · a message from the crew to this cabin (Live → Graphics → Venue TVs → Cabin screens): "Ready up"…
// Never the stream, the game or a line-up not played yet: nothing here helps a team look at the other's game.
// Options: ?series=M4 a set by code · ?ref=0 no civ reference · ?secs=12 seconds per civ in the reference

import { useEffect, useMemo, useState } from "react";
import { civEmblem } from "../lib/cmPresets";
import { findMap, KIND_LABEL, mapIcon } from "../lib/maps";
import { nextSeries, sideTeam, teamAt, useSeries, useTeamsOrPlaceholders, lahoreTime, type Series } from "../lib/series";
import { useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { useHubState } from "../lib/state";
import { TeamCrest } from "../lib/teamLogos";
import { civInfo, seriesSheet, type SeriesSheet, type SheetCiv } from "../lib/teamSheets";
import { BrandStage, Stage } from "./overlays/Overlays";
import "./overlays/overlays.css";
import "./cabin.css";

type Team = "A" | "B";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}
const lahoreNow = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" });

export function CabinScreen() {
  const q = new URLSearchParams(location.search);
  const team: Team = q.get("team")?.toUpperCase() === "B" ? "B" : "A";
  const side = team === "A" ? "a" : "b";
  const wantCode = q.get("series")?.toUpperCase() ?? null;
  const showRef = q.get("ref") !== "0";
  const refSecs = Math.max(6, Math.min(60, Number(q.get("secs")) || 14));

  const { state } = useHubState();
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const s: Series | null = (wantCode ? series.find((x) => x.code.toUpperCase() === wantCode) : null)
    ?? series.find((x) => x.status === "live") ?? nextSeries(series) ?? null;
  const pair = useSeriesDraftPair(s?.id ?? null);
  const games = useSeriesGames(s?.id ?? null) ?? [];
  const now = useClock();
  useEffect(() => { document.title = `LOS6 · Cabin ${team}`; }, [team]);

  const nameOf = (x: Series, sd: "a" | "b") => teamAt(teams, sideTeam(x, sd, series, teams.length)) ?? { name: (sd === "a" ? x.seed_a : x.seed_b) ?? "To be decided", color: "#6b5a45", players: [] };
  const sheet = s ? seriesSheet(s, side, pair.maps, pair.civs, games) : null;
  const us = s ? nameOf(s, side) : null, them = s ? nameOf(s, side === "a" ? "b" : "a") : null;
  const msg = state.show.cabinMsg?.[team];

  return (
    <Stage solid>
      <BrandStage corners={false} />
      <div className="cb">
        <header className="cb-head" style={{ ["--us" as string]: us?.color ?? "#b8893a" }}>
          <div className="cb-who">
            <span className="cb-kicker">Cabin {team}</span>
            {us && <div className="cb-team"><TeamCrest name={us.name} className="cb-crest" /><b>{us.name}</b></div>}
          </div>
          {s && sheet && them && (
            <div className="cb-set">
              <span className="cb-kicker">{s.label} · best of {s.best_of}{s.status === "upcoming" && s.starts_at ? ` · ${lahoreTime(s.starts_at)}` : ""}</span>
              <div className="cb-score"><b>{sheet.score[side]}</b><i>–</i><b>{sheet.score[side === "a" ? "b" : "a"]}</b><span>vs {them.name}</span></div>
            </div>
          )}
          <div className="cb-clock">
            <b>{lahoreNow(now)}</b>
            {sheet?.nextGame && <span>Game {sheet.nextGame}{sheet.nextMap ? ` · ${sheet.nextMap}` : ""}</span>}
            {sheet?.over && <span>Set over</span>}
          </div>
        </header>

        {msg?.text?.trim() && <div className="cb-msg" key={msg.at ?? 0}><span>From the admins</span>{msg.text}</div>}

        {!s && <div className="cb-empty"><b>No set right now.</b><span>This screen fills in by itself when your next set starts.</span></div>}
        {s && sheet && (
          <div className={`cb-body${showRef ? "" : " no-ref"}`}>
            <Civs sheet={sheet} />
            <Maps sheet={sheet} />
            {showRef && <Reference civs={sheet.ours} secs={refSecs} />}
          </div>
        )}
      </div>
    </Stage>
  );
}

function CivTile({ c, small }: { c: SheetCiv; small?: boolean }) {
  return (
    <div className={`cb-civ${c.game ? " is-played" : ""}${small ? " sm" : ""}`}>
      <img src={civEmblem(c.civ)} alt="" />
      <span className="cb-civ-name">{c.civ}</span>
      {c.game && (
        <span className={`cb-civ-used${c.won === true ? " won" : c.won === false ? " lost" : ""}`}>
          G{c.game}{c.player ? ` · ${c.player}` : ""}{c.position ? ` · ${c.position}` : ""}{c.won === true ? " · W" : c.won === false ? " · L" : ""}
        </span>
      )}
    </div>
  );
}

function Civs({ sheet }: { sheet: SeriesSheet }) {
  const left = sheet.ours.filter((c) => !c.game).length;
  return (
    <section className="cb-civs">
      <h2 className="cb-h">Our civs <small>{sheet.civDraft === "running" ? "the draft is running" : sheet.ours.length ? `${left} not played yet` : ""}</small></h2>
      {sheet.ours.length ? (
        <div className={`cb-grid n${sheet.ours.length}`}>{sheet.ours.map((c) => <CivTile key={c.civ} c={c} />)}</div>
      ) : (
        <p className="cb-wait">{sheet.civDraft === "none" ? "Your civs show here as soon as the civ draft starts." : "Waiting for the first pick…"}</p>
      )}
      {sheet.theirs.length > 0 && (
        <>
          <h2 className="cb-h cb-h2">Their civs <small>{sheet.theirs.filter((c) => !c.game).length} not played yet</small></h2>
          <div className="cb-grid-sm">{sheet.theirs.map((c) => <CivTile key={c.civ} c={c} small />)}</div>
        </>
      )}
      {(sheet.bans.ours.length > 0 || sheet.bans.theirs.length > 0) && (
        <p className="cb-bans"><b>Banned</b> by us: {sheet.bans.ours.join(", ") || "–"} · by them: {sheet.bans.theirs.join(", ") || "–"}</p>
      )}
    </section>
  );
}

function Maps({ sheet }: { sheet: SeriesSheet }) {
  return (
    <section className="cb-maps">
      <h2 className="cb-h">Maps</h2>
      <ol className="cb-maplist">
        {sheet.maps.map((m) => {
          const pool = findMap(m.map);
          const next = sheet.nextMap && m.map.toLowerCase() === sheet.nextMap.toLowerCase() && !m.winner;
          return (
            <li key={m.map} className={`${m.winner ? "is-played" : ""}${next ? " is-next" : ""}`}>
              {pool ? <img src={mapIcon(pool.slug)} alt="" /> : <i />}
              <span className="cb-map-t">
                <b>{m.map}</b>
                <small>{pool ? KIND_LABEL[pool.kind] : ""}{m.by === "admin" ? " · game 1" : m.by === sheet.side ? " · our pick" : " · their pick"}</small>
              </span>
              <span className={`cb-map-r${m.winner ? (m.winner === sheet.side ? " won" : " lost") : ""}`}>
                {m.winner ? `G${m.game} · ${m.winner === sheet.side ? "Won" : "Lost"}` : next ? "Next" : ""}
              </span>
            </li>
          );
        })}
      </ol>
      {sheet.mapDraft === "none" && <p className="cb-wait">The drafted maps show here after the map draft.</p>}
      {(() => {
        const nm = sheet.nextMap ? findMap(sheet.nextMap) : null;
        return nm ? (
          <div className="cb-next">
            <span className="cb-kicker">Next map · {nm.name}</span>
            <p>{nm.hook}</p>
            <ul>{nm.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        ) : null;
      })()}
    </section>
  );
}

/** Turns through our civs (the ones not played yet first): what each one has and lacks. */
function Reference({ civs, secs }: { civs: SheetCiv[]; secs: number }) {
  const list = useMemo(() => {
    const open = civs.filter((c) => !c.game).map((c) => c.civ);
    return (open.length ? open : civs.map((c) => c.civ)).filter((c) => civInfo(c));
  }, [civs.map((c) => c.civ + c.game).join("|")]);
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => x + 1), secs * 1000); return () => clearInterval(t); }, [secs]);
  if (!list.length) return <section className="cb-ref cb-ref-empty"><h2 className="cb-h">Civ reference</h2><p className="cb-wait">Each of your civs, what it has and lacks, once the civ draft is done.</p></section>;
  const civ = list[i % list.length];
  const info = civInfo(civ)!;
  return (
    <section className="cb-ref" key={civ}>
      <h2 className="cb-h">Civ reference <small>{(i % list.length) + 1} of {list.length}</small></h2>
      <div className="cb-ref-head"><img src={civEmblem(civ)} alt="" /><div><b>{civ}</b><span>{info.type.replace(/ civilization$/i, "")}</span></div></div>
      <ul className="cb-ref-bon">{info.bonuses.map((b) => <li key={b}>{b}</li>)}</ul>
      <dl className="cb-ref-dl">
        <dt>Unique unit</dt><dd>{info.units || "–"}</dd>
        <dt>Unique techs</dt><dd>{info.techs.map((t) => <span key={t}>{t}</span>)}</dd>
        <dt>Team bonus</dt><dd>{info.team || "–"}</dd>
      </dl>
      {info.lacks.length > 0 && <div className="cb-ref-lacks"><b>Doesn't have</b>{info.lacks.map((l) => <span key={l}>{l}</span>)}</div>}
      <div className="cb-ref-dots">{list.map((c, k) => <i key={c} className={k === i % list.length ? "on" : ""} />)}</div>
    </section>
  );
}
