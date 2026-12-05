// Live → Graphics → Venue TVs → Cabin screens: the screens in the teams' cabins (/cabin?team=A and B,
// pages/Cabin.tsx) and a message to one cabin ("Ready up", "Pause approved"…), shown big until cleared.
// Cabin A always holds the set's Team A, so the screens follow the set on air by themselves.

import { Copy, ExternalLink, MonitorSmartphone, Send, X } from "lucide-react";
import { useState } from "react";
import { fit } from "../lib/limits";
import { SITE_URL } from "../lib/site";
import type { useHubState } from "../lib/state";
import { offerUndo } from "../lib/undo";

type Hub = ReturnType<typeof useHubState>;
type Team = "A" | "B";
const QUICK = ["Ready up: the lobby is open", "Pause approved", "Rehost in progress: stay at your station", "Game starts in 2 minutes", "Captain to the admin desk, please", "Well played! Next game soon"];
const MAX = 80;

export function CabinScreens({ hub }: { hub: Hub }) {
  const msgs = hub.state.show.cabinMsg ?? {};
  const [draft, setDraft] = useState<Record<Team, string>>({ A: "", B: "" });
  const send = (teams: Team[], text: string) => {
    const was = hub.state.show.cabinMsg ?? null;
    const next = { ...msgs };
    for (const t of teams) next[t] = { text: fit(text, MAX), at: Date.now() };
    hub.patch({ show: { cabinMsg: next } }); // one level deep: both cabins go together
    offerUndo(text ? `Message on Cabin ${teams.join(" and ")}` : `Cabin ${teams.join(" and ")} message cleared`, () => hub.patch({ show: { cabinMsg: was ?? {} } }));
  };
  const link = (t: Team) => `${SITE_URL}/cabin?team=${t}`;
  return (
    <div className="ov-card tvs">
      <header><MonitorSmartphone size={16} /> Cabin screens</header>
      <p className="muted xs">The extra screen in each cabin: that team's drafted civs (each marked once played) and maps, the next map, and a civ reference turning through their civs not played yet (bonuses, unique units and techs, what the civ doesn't have). Never the stream or the game. Cabin A shows the set's Team A, Cabin B its Team B, by themselves.</p>
      {(["A", "B"] as Team[]).map((t) => (
        <div key={t} className="tvs-l" style={{ marginTop: 8 }}>
          <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <b>Cabin {t}</b>
            <a className="btn btn-sm btn-ghost" href={link(t)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open</a>
            <button className="btn btn-sm btn-ghost" onClick={() => navigator.clipboard?.writeText(link(t))}><Copy size={13} /> Copy link</button>
            {msgs[t]?.text ? <span className="small">On screen: <b>{msgs[t]!.text}</b> <button className="btn btn-sm btn-ghost" onClick={() => send([t], "")}><X size={13} /> Clear</button></span> : <span className="muted small">No message</span>}
          </span>
          <span className="row" style={{ gap: 6, marginTop: 4 }}>
            <input className="input input-sm" value={draft[t]} maxLength={MAX} placeholder={`Message to Cabin ${t}`} onChange={(e) => setDraft({ ...draft, [t]: e.target.value })}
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
    </div>
  );
}
