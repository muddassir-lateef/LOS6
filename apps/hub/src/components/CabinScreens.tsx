// Live → Graphics → Cabin screens: the two spare screens in each cabin (pages/Cabin.tsx, lib/cabin.ts).
//   Intel screen   competitive intelligence, always (plus the set's draft along the bottom)
//   Action screen  the captain drafts there; after a game the team that lost picks the next map there
// Here: their links (the Action ones carry the cabin's key), which set they follow, each Action screen's mode, how
// long a map pick takes before it flashes, picking a map for a team that can't, messages, and the draft sides from
// the crowd scouting seeds.

import { Copy, ExternalLink, KeyRound, Map as MapIcon, MonitorSmartphone, Send, Shuffle, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ask } from "../lib/confirm";
import { applySeedSides, cabinSetOf, crewMapPick, DEFAULT_PICK_FLASH, sidesFromSeeds, useCabinKeys, type CabinTeam } from "../lib/cabin";
import { fit } from "../lib/limits";
import { crowdTeamOrder, useScoutResults } from "../lib/scout";
import { sideName, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { useSeriesDrafts } from "../lib/seriesDrafts";
import { clearGame, useSeriesDraftPair, useSeriesGames } from "../lib/seriesGames";
import { SITE_URL } from "../lib/site";
import type { useHubState } from "../lib/state";
import { seriesSheet } from "../lib/teamSheets";
import { offerUndo } from "../lib/undo";

type Hub = ReturnType<typeof useHubState>;
const QUICK = ["Ready up: the lobby is open", "Pause approved", "Rehost in progress: stay at your station", "Game starts in 2 minutes", "Captain to the admin desk, please", "Well played! Next game soon"];
const MAX = 80;
const FLASH = [[60, "1 min"], [90, "1:30"], [120, "2 min"], [180, "3 min"], [300, "5 min"]] as const;

export function CabinScreens({ hub }: { hub: Hub }) {
  const show = hub.state.show;
  const msgs = show.cabinMsg ?? {};
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const games = useSeriesGames() ?? [];
  const drafts = useSeriesDrafts() ?? [];
  const scout = useScoutResults();
  const { keys, error: keyErr, reset } = useCabinKeys(true);
  const s = cabinSetOf(series, show.cabinSet);
  const pair = useSeriesDraftPair(s?.id ?? null);
  const sheet = s ? seriesSheet(s, "a", pair.maps, pair.civs, games) : null;
  const [draft, setDraft] = useState<Record<CabinTeam, string>>({ A: "", B: "" });
  const [note, setNote] = useState<string | null>(null);

  const patchShow = (p: Record<string, unknown>, undoText: string, was: Record<string, unknown>) => {
    hub.patch({ show: p });
    offerUndo(undoText, () => hub.patch({ show: was }));
  };
  const send = (cabins: CabinTeam[], text: string) => {
    const next = { ...msgs };
    for (const t of cabins) next[t] = { text: fit(text, MAX), at: Date.now() };
    patchShow({ cabinMsg: next }, text ? `Message on Cabin ${cabins.join(" and ")}` : `Cabin ${cabins.join(" and ")} message cleared`, { cabinMsg: show.cabinMsg ?? {} });
  };
  const link = (t: CabinTeam, action: boolean) => `${SITE_URL}/cabin?team=${t}${action ? `&screen=action${keys?.[t] ? `&key=${keys[t]}` : ""}` : ""}`;

  // sides from the crowd scouting seeds: the lower seed is Team A (bans first, first civ)
  const started = useMemo(() => new Set([...drafts.filter((d) => !d.voided_at && !d.practice).map((d) => d.series_id), ...games.map((g) => g.series_id)]), [drafts, games]);
  const order = scout ? crowdTeamOrder(scout).map((t) => t.team) : [];
  const flips = order.length ? sidesFromSeeds(series, order, started) : [];

  // the map pick going on now (and how long it's taken)
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const pick = sheet?.pick ?? null;
  const picker = pick && s ? sideName(s, pick.side, series, teams) : "";

  return (
    <div className="ov-card tvs">
      <header><MonitorSmartphone size={16} /> Cabin screens</header>
      <p className="muted xs">Two spare screens per cabin. <b>Intel</b>: competitive intelligence all set long (the opponent, the maps, their civ habits, their civs left, the next map), with the set's draft along the bottom. <b>Action</b>: the captain drafts on it; after each game the team that lost picks the next map on it (it flashes if it takes too long); otherwise the next game, the score, the result. Cabin A holds the set's Team A.</p>

      <div className="row" style={{ gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <label className="small">Follow
          <select className="select select-sm" value={show.cabinSet ?? ""} onChange={(e) => patchShow({ cabinSet: e.target.value || null }, "Cabin screens follow another set", { cabinSet: show.cabinSet ?? null })}>
            <option value="">The set on air (else the next)</option>
            {series.filter((x) => x.status !== "done").map((x) => <option key={x.id} value={x.code}>{x.code} · {sideName(x, "a", series, teams)} vs {sideName(x, "b", series, teams)}</option>)}
          </select>
        </label>
        <label className="small">A map pick flashes after
          <select className="select select-sm" value={show.cabinPickFlash ?? DEFAULT_PICK_FLASH} onChange={(e) => patchShow({ cabinPickFlash: Number(e.target.value) }, "Map pick flash time changed", { cabinPickFlash: show.cabinPickFlash ?? DEFAULT_PICK_FLASH })}>
            {FLASH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {pick && s && (
        <div className="tvs-take on" style={{ marginTop: 8 }}>
          <span className="tvs-sub"><MapIcon size={14} /> Map pick for game {pick.game}</span>
          <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <b>{picker}</b><span className="muted small">picking ({Math.round((Date.now() - Date.parse(pick.since)) / 60000)} min). For them:</span>
            {pick.options.map((m) => <button key={m} className="btn btn-sm" onClick={async () => { if (await ask(`Set game ${pick.game} of ${s.code} on ${m} for ${picker}?`)) crewMapPick(s.id, pick.game, m).then(() => { setNote(`Game ${pick.game} on ${m}.`); offerUndo(`${s.code} game ${pick.game} set on ${m}`, () => clearGame(s.id, pick.game)); }, (e) => setNote((e as Error).message)); }}>{m}</button>)}
          </span>
        </div>
      )}

      {(["A", "B"] as CabinTeam[]).map((t) => (
        <div key={t} className="tvs-l" style={{ marginTop: 8 }}>
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <b>Cabin {t}</b>
            <a className="btn btn-sm btn-ghost" href={link(t, false)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Intel</a>
            <a className="btn btn-sm btn-ghost" href={link(t, true)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Action</a>
            <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard?.writeText(`${link(t, false)}\n${link(t, true)}`)}><Copy size={13} /> Copy both links</button>
            <select className="select select-sm" aria-label={`Cabin ${t} Action screen`} value={show.cabinAction?.[t] ?? "auto"} onChange={(e) => patchShow({ cabinAction: { ...(show.cabinAction ?? {}), [t]: e.target.value } }, `Cabin ${t} Action screen: ${e.target.value}`, { cabinAction: show.cabinAction ?? {} })}>
              <option value="auto">Action: Auto (follows the set)</option>
              <option value="welcome">Action: hold on Welcome</option>
              <option value="off">Action: Off (black)</option>
            </select>
            {msgs[t]?.text ? <span className="small">On screen: <b>{msgs[t]!.text}</b> <button className="btn btn-sm btn-ghost" onClick={() => send([t], "")}><X size={13} /> Clear</button></span> : null}
          </span>
          <span className="row" style={{ gap: 6, marginTop: 4 }}>
            <input className="input input-sm" value={draft[t]} maxLength={MAX} placeholder={`Message to Cabin ${t} (both screens)`} onChange={(e) => setDraft({ ...draft, [t]: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && draft[t].trim()) { send([t], draft[t].trim()); setDraft({ ...draft, [t]: "" }); } }} />
            <button className="btn btn-sm" disabled={!draft[t].trim()} onClick={() => { send([t], draft[t].trim()); setDraft({ ...draft, [t]: "" }); }}><Send size={13} /> Send</button>
          </span>
        </div>
      ))}
      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <span className="muted xs">To both cabins:</span>
        {QUICK.map((m) => <button key={m} className="btn btn-sm btn-ghost" onClick={() => send(["A", "B"], m)}>{m}</button>)}
        {(msgs.A?.text || msgs.B?.text) && <button className="btn btn-sm btn-ghost" onClick={() => send(["A", "B"], "")}><X size={13} /> Clear both</button>}
      </div>

      <details className="tvs-more" style={{ marginTop: 8 }}>
        <summary className="small"><Shuffle size={13} /> Draft sides from the crowd scouting seeds</summary>
        <p className="muted xs">In each set the lower crowd-scouting seed is Team A: it bans first in both drafts and takes the first civ; Team B picks the first map. A small edge for the underdog. Sets already drafting or played keep their sides. The Grand Final follows by itself: as soon as the group stage is over, the lower seed of the two finalists becomes Team A.</p>
        {!order.length ? <p className="muted xs">No crowd scouting results yet.</p> : (
          <>
            <p className="small">Seeds: {order.map((t, i) => `${i + 1}. ${teams[t]?.name ?? "?"}`).join(" · ")}</p>
            {flips.length ? (
              <button className="btn btn-sm" onClick={async () => {
                if (!(await ask(`Swap sides in ${flips.length} set${flips.length === 1 ? "" : "s"} (${flips.map((f) => f.code).join(", ")}) so the lower seed is Team A?`))) return;
                const undo = await applySeedSides(flips);
                offerUndo(`Sides swapped in ${flips.map((f) => f.code).join(", ")}`, undo);
                setNote(`Done: ${flips.map((f) => f.code).join(", ")} swapped.`);
              }}><Shuffle size={13} /> Swap sides in {flips.map((f) => f.code).join(", ")}</button>
            ) : <p className="muted xs">Every set to come already has the lower seed as Team A.</p>}
          </>
        )}
      </details>
      <details className="tvs-more">
        <summary className="small"><KeyRound size={13} /> The Action screens' keys</summary>
        <p className="muted xs">Each Action link carries its cabin's key, so only that screen can pick its map. Lost a link or a PC? New keys make the old links stop working.</p>
        {keyErr ? <p className="muted xs">{keyErr}</p> : <button className="btn btn-sm btn-ghost" onClick={async () => { if (await ask("Make new keys? The Action screens' old links stop working; open the new ones on the cabin PCs.")) reset().then(() => setNote("New keys: open the new Action links on the cabin PCs."), (e) => setNote((e as Error).message)); }}>New keys</button>}
      </details>
      {note && <p className="small" role="status">{note}</p>}
    </div>
  );
}
