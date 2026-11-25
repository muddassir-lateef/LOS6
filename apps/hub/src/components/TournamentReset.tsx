// Setup → "Demo run: reset the tournament" (admins only). After a full practice run,
// puts everything back to "before Match 1 starts" in one database transaction
// (supabase/migrations/0036_tournament_reset.sql: reset_tournament).

import { ask } from "../lib/confirm";
import { logActivity } from "../lib/undo";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { supabase } from "../lib/auth";

export function TournamentReset() {
  const [typed, setTyped] = useState("");
  const [clips, setClips] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const reset = async () => {
    if (typed !== "RESET") return;
    if (!(await ask("Reset the whole tournament to before Match 1? Results, polls, predictions, Indy Coins and drafts are wiped for everyone. This can’t be undone."))) return;
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc("reset_tournament", { p_confirm: typed, p_clips: clips });
    if (!error) logActivity(`Reset the tournament${clips ? " (clips too)" : ""}`);
    setBusy(false);
    setTyped("");
    if (error) return setMsg({ ok: false, text: error.message });
    const r = data as { series: number; polls: number; drafts: number; clips: number };
    setMsg({ ok: true, text: `Done. ${r.series} series back to 0–0, ${r.polls} polls and predictions removed (everyone has 1,000 coins again), ${r.drafts} drafts cleared${clips ? `, ${r.clips} clips removed from the list` : ""}. The stream and TVs reset by themselves.` });
  };

  return (
    <section className="card reset-card">
      <div className="card-head"><h2 className="card-title"><RotateCcw size={16} /> Demo run: reset the tournament</h2><span className="pill">Admins only</span></div>
      <div className="card-body stack">
        <p className="small">
          Do a full practice run (drafts, scores, predictions, the Grand Final), then put everything back to <b>before Match 1 starts</b>.
        </p>
        <div className="reset-cols">
          <div>
            <b className="small">Goes back to the start</b>
            <ul className="small">
              <li>Every match (the 15 group matches, the show match and the Grand Final): upcoming, 0–0, the Grand Final back to “1st vs 2nd”</li>
              <li>Polls, predictions and votes; Indy Coins (everyone back to 1,000, plus the Crowd Scouting Report coins: those stay)</li>
              <li>Map and civ drafts (the links stop working) and the game log (maps, civs and who played what)</li>
              <li>What’s on screen: scoreboard, lower third, poll, countdown, TV message and pin, champion</li>
            </ul>
          </div>
          <div>
            <b className="small">Stays as it is</b>
            <ul className="small">
              <li>Teams and the team lock, the show match teams, sign-ups, schedule</li>
              <li>Broadcast settings: timings, cameras, audio, OBS scenes, and every automation</li>
              <li>Users, the Event fund, food &amp; stay</li>
              <li>The Crowd Scouting Report: everyone’s answers and the 100 coins for filling it in (so you can test before the event)</li>
            </ul>
          </div>
        </div>
        <label className="row small"><input type="checkbox" checked={clips} onChange={(e) => setClips(e.target.checked)} /> Also clear the replay clips list (the video files stay on the OBS PC)</label>
        <div className="row">
          <label className="field" style={{ width: 200 }}>Type RESET to confirm
            <input className="input mono" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="RESET" autoComplete="off" />
          </label>
          <button className="btn btn-danger" disabled={typed !== "RESET" || busy} onClick={reset}><RotateCcw size={15} /> {busy ? "Resetting…" : "Reset to before Match 1"}</button>
        </div>
        {msg && <p className={msg.ok ? "small" : "error-text small"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
    </section>
  );
}
