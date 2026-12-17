// "Ready for show?": one look at everything that has to be right before going live.
// A pill in the top bar ("Ready 7/9") opens the list; each line is green, amber or red
// with what to do about it. Checks again every 30 s while open (and once a minute shut).

import { CheckCircle2, CircleAlert, ClipboardCheck, RefreshCw, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/auth";
import { camInputName, type HubConfig } from "../lib/cameras";
import { roleOf } from "../lib/sceneProfiles";
import { checkData } from "../lib/dataCheck";
import { usePublishedTeams } from "../lib/publishedTeams";
import { useSeriesGames } from "../lib/seriesGames";
import type { Obs } from "../lib/obs";
import { useSeries } from "../lib/series";
import { useSim } from "../lib/simulator";
import { useCheckpoints } from "../lib/checkpoints";
import { useTvsOnline } from "../lib/tvPresence";
import { screensOf } from "../lib/tvScreens";
import type { useHubState } from "../lib/state";

type Hub = ReturnType<typeof useHubState>;
type Level = "ok" | "warn" | "bad";
export type Check = { key: string; label: string; level: Level; note: string };

const GB = 1024; // OBS reports disk space in MB

export function useReadyChecks(obs: Obs, hub: Hub, config: HubConfig, every: number) {
  const series = useSeries();
  const sim = useSim();
  const published = usePublishedTeams();
  const loggedGames = useSeriesGames();
  const checkpoints = useCheckpoints();
  const tvsOn = useTvsOnline();
  const [extra, setExtra] = useState<{ diskMb: number | null; inputs: string[] | null; published: boolean | null }>({ diskMb: null, inputs: null, published: null });
  const on = obs.status === "connected";
  const refresh = useCallback(async () => {
    const pub = await supabase.from("published_teams").select("published_at").eq("id", 1).maybeSingle();
    let diskMb: number | null = null, inputs: string[] | null = null;
    if (on) {
      diskMb = await obs.obs.call("GetStats").then((s) => Number((s as { availableDiskSpace?: number }).availableDiskSpace ?? NaN)).catch(() => null);
      inputs = await obs.obs.call("GetInputList").then((r) => (r.inputs as { inputName: string }[]).map((i) => i.inputName)).catch(() => null);
    }
    setExtra({ diskMb: diskMb !== null && Number.isFinite(diskMb) ? diskMb : null, inputs, published: pub.data ? !!pub.data.published_at : null });
  }, [obs.obs, on]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, every);
    return () => clearInterval(t);
  }, [refresh, every]);

  const i = obs.info;
  const live = series?.find((s) => s.status === "live") ?? null;
  const next = series?.find((s) => s.status === "upcoming") ?? null;
  const cams = config.cameras ?? [];
  const missingCams = extra.inputs ? cams.filter((c) => !extra.inputs!.includes(camInputName(c))) : [];
  // audio by role (Live → scene presets): caster mics and the game's sound must exist;
  // Desktop Audio stays muted (it would put Discord and Windows sounds on stream)
  const mics = i.audio.filter((a) => roleOf(config, a) === "casters");
  const gameSound = i.audio.filter((a) => roleOf(config, a) === "game");
  const desktopOn = i.audio.filter((a) => /wasapi_output_capture|pulse_output_capture|pipewire_audio_output_capture|coreaudio_output_capture/.test(a.kind) && !a.muted);
  const audioProblems = [
    !mics.length && `No caster mic: ${config.casterMic?.source === "vdo" ? "Setup → Add caster mic to OBS (VDO.Ninja caster mic)" : "add the desk mic in OBS (or use the VDO.Ninja caster mic, Setup)"}.`,
    !gameSound.length && "No game sound: Setup → Rebuild adds LOS6 Game Sound (CaptureAge only).",
    desktopOn.length && `${desktopOn.map((a) => a.name).join(", ")} is on: mute it (Discord and Windows sounds would go on stream).`,
  ].filter(Boolean) as string[];
  const disk = extra.diskMb;

  const checks: Check[] = [
    ...(sim?.started_at ? [{ key: "sim", label: "Simulation running", level: "bad" as Level, note: "Results, polls and timers are simulated: Live → Simulator → End and put everything back before the real show." }] : []),
    { key: "obs", label: "OBS connected", level: on ? "ok" : "bad", note: on ? "This dashboard controls OBS." : "Live → On air → connect to the OBS PC." },
    { key: "scenes", label: "LOS6 scenes built", level: !on ? "warn" : i.slots.length ? "ok" : "bad", note: !on ? "Needs OBS." : i.slots.length ? `${i.scenes.length} scenes in OBS.` : "Setup → Build the LOS6 scenes." },
    { key: "buffer", label: "Replay buffer running", level: !on ? "warn" : i.replayBuffer ? "ok" : "bad", note: !on ? "Needs OBS." : i.replayBuffer ? "Clips and instant replays work." : i.replayBuffer === null ? "Enable it in OBS: Settings → Output → Replay Buffer." : "Live → On air → Replays → Start." },
    { key: "disk", label: "Disk space for clips", level: disk === null ? "warn" : disk >= 30 * GB ? "ok" : disk >= 10 * GB ? "warn" : "bad",
      note: disk === null ? (on ? "OBS didn’t say." : "Needs OBS.") : `${(disk / GB).toFixed(0)} GB free on the OBS PC${disk < 30 * GB ? ": keep 30 GB free (each clip can be ~50–90 MB)" : "."}` },
    { key: "overlays", label: "Overlays synced", level: hub.canEdit ? "ok" : hub.connected ? "warn" : "bad", note: hub.canEdit ? "Overlays follow the dashboard." : hub.connected ? "Read-only: sign in again." : "No connection to the overlay sync: check the internet." },
    { key: "cams", label: "Camera sources in OBS", level: !on || !extra.inputs ? "warn" : !cams.length ? "warn" : missingCams.length ? "bad" : "ok",
      note: !on ? "Needs OBS." : !cams.length ? "No cameras set up (Setup → Cameras)." : missingCams.length ? `Not in OBS: ${missingCams.map((c) => c.name).join(", ")}. Setup → Rebuild.` : `All ${cams.length} cameras are in OBS (check the Monitors show a picture).` },
    { key: "mics", label: "Audio", level: !on ? "warn" : !mics.length ? "bad" : audioProblems.length ? "warn" : "ok",
      note: !on ? "Needs OBS." : audioProblems.length ? audioProblems.join(" ") : `Caster mic${mics.length === 1 ? "" : "s"} (${mics.map((m) => m.name).join(", ")}) and game sound found; Desktop Audio muted. Scenes switch them on and off.` },
    (() => {
      const want = screensOf(hub.state.tv);
      const on = want.filter((w) => tvsOn?.some((t) => t.screen === w.id));
      const off = want.filter((w) => !on.includes(w));
      return { key: "tvs", label: "Venue TVs on", level: (tvsOn === null ? "warn" : off.length ? "warn" : "ok") as Level,
        note: tvsOn === null ? "Checking…" : off.length ? `Not showing: ${off.map((w) => `${w.name} (/tv?screen=${want.indexOf(w) + 1})`).join(", ")}. Open its link full screen on that TV.` : `${on.length} TV${on.length === 1 ? "" : "s"} on: ${on.map((w) => w.name).join(", ")}.` };
    })(),
    { key: "teams", label: "Teams published", level: extra.published === null ? "warn" : extra.published ? "ok" : "bad", note: extra.published ? "Players and overlays see the teams." : "Teams → Publish." },
    (() => {
      const issues = series ? checkData({ teams: published, series, games: loggedGames ?? [] }) : [];
      const bad = issues.filter((x) => x.level === "bad");
      return { key: "data", label: "Data check", level: (bad.length ? "bad" : issues.length ? "warn" : "ok") as Level,
        note: issues.length ? `${issues.slice(0, 3).map((x) => x.text).join("; ")}${issues.length > 3 ? ` (+${issues.length - 3} more: Setup → Data check)` : ""}.` : "Teams, players, series and the game log look right." };
    })(),
    (() => {
      // the last finished set should be inside a checkpoint (End of day N) before a new day starts
      const lastDone = (series ?? []).filter((s) => s.status === "done").sort((a, b) => b.position - a.position)[0] ?? null;
      const cpAfter = !!lastDone && (checkpoints ?? []).some((c) => !c.during_sim && !c.auto);
      return { key: "checkpoint", label: "Yesterday saved", level: (!lastDone || cpAfter ? "ok" : "warn") as Level,
        note: !lastDone ? "Nothing played yet." : cpAfter ? `Latest checkpoint: “${(checkpoints ?? []).find((c) => !c.during_sim && !c.auto)?.name}”.` : "No checkpoint of the real event yet: Live → Simulator → Checkpoints → Save (Show flow offers it at the end of each day)." };
    })(),
    { key: "series", label: "Next series set", level: live ? "ok" : next ? "warn" : "bad",
      note: live ? `${live.label} is on the scoreboard.` : next ? `${next.label} is next: Live → Match → Put on scoreboard.` : "No series left to play." },
  ];
  return { checks, refresh };
}

export function ReadyCheck({ obs, hub, config }: { obs: Obs; hub: Hub; config: HubConfig }) {
  const [open, setOpen] = useState(false);
  const { checks, refresh } = useReadyChecks(obs, hub, config, open ? 30_000 : 60_000);
  const good = checks.filter((c) => c.level === "ok").length;
  const bad = checks.some((c) => c.level === "bad");
  return (
    <div className="ready">
      <button className={`pill ready-pill ${bad ? "pill-live" : good === checks.length ? "pill-ok" : "pill-warn"}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Ready for show? Everything that has to be right before going live">
        <ClipboardCheck size={13} /> Ready {good}/{checks.length}
      </button>
      {open && (
        <div className="ready-pop" role="dialog" aria-label="Ready for show?">
          <div className="ready-head">
            <b>Ready for show?</b>
            <span className="spacer" />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label="Check again" onClick={refresh}><RefreshCw size={14} /></button>
            <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setOpen(false)}><X size={14} /></button>
          </div>
          <ul className="ready-list">
            {checks.map((c) => (
              <li key={c.key} className={`is-${c.level}`}>
                {c.level === "ok" ? <CheckCircle2 size={16} /> : c.level === "warn" ? <CircleAlert size={16} /> : <XCircle size={16} />}
                <span><b>{c.label}</b><small>{c.note}</small></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}


/** The same checks as a list on the page (Show flow → Doors open): the one "are we ready?" for the day. */
export function ReadyList({ obs, hub, config }: { obs: Obs; hub: Hub; config: HubConfig }) {
  const { checks, refresh } = useReadyChecks(obs, hub, config, 30_000);
  const good = checks.filter((c) => c.level === "ok").length;
  return (
    <section className="flow-ready" aria-label="Ready for show?">
      <div className="ready-head">
        <b>Ready for show? {good}/{checks.length}</b>
        <span className="spacer" />
        <button className="btn btn-ghost btn-icon btn-sm" aria-label="Check again" onClick={refresh}><RefreshCw size={14} /></button>
      </div>
      <ul className="ready-list">
        {checks.map((c) => (
          <li key={c.key} className={`is-${c.level}`}>
            {c.level === "ok" ? <CheckCircle2 size={16} /> : c.level === "warn" ? <CircleAlert size={16} /> : <XCircle size={16} />}
            <span><b>{c.label}</b><small>{c.note}</small></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
