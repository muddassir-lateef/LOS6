// Phone replay remote (pages/Remote.tsx at /remote). The phone writes a command row
// (remote_commands, migration 0046) addressed to one OBS (args.target); only dashboards connected
// to that OBS take it, the first to claim it (update … where claimed_at is null) runs it and writes
// the result back. Each OBS has a permanent id kept inside OBS itself (persistent data), so it's
// the same OBS whichever dashboard or browser connects to it. Dashboards announce themselves through
// realtime presence ("remote-exec") with that id and whether that OBS is streaming; the phone picks
// the streaming one by default, or the one the crew chose.

import { useEffect, useRef, useState } from "react";
import { supabase } from "./auth";
import type { Obs } from "./obs";
import { logActivity } from "./undo";

export type RemoteCmd = "clip" | "replay" | "last" | "stop" | "mute";
export type RemoteRow = {
  id: string; cmd: RemoteCmd; args: Record<string, unknown>; created_by: string | null; created_at: string;
  claimed_by: string | null; claimed_at: string | null; done_at: string | null; ok: boolean | null; result: string | null;
};

/** What the phone can ask for; run by the dashboard connected to OBS. */
export type RemoteRunner = {
  clip: (seconds?: number) => Promise<{ id: string; label: string | null; game: number | null } | null>;
  /** Saves the last N seconds and plays it (returns once it starts; playback carries on). */
  replay: (seconds: number, slow: boolean) => Promise<{ id: string; game: number | null } | null>;
  /** why a clip of this length can't be taken now (a replay on air or just ended), or null */
  replayBlock?: (seconds: number) => string | null;
  playLast: (series?: string | null, game?: number | null, o?: { slow?: boolean }) => string;
  stop: () => void;
  /** Mutes (or unmutes) the caster mics, held through scene cuts; returns how many mics. */
  mute: (on: boolean) => Promise<number>;
};

/** What a listening dashboard announces to phones. */
export type Listener = { obsId: string; obsName: string; streaming: boolean; who: string };

const ID_SLOT = "los6.obsId";
/** This OBS's permanent id (made and stored inside OBS the first time). */
export async function obsIdentity(obs: Obs): Promise<string | null> {
  const call = obs.obs.call.bind(obs.obs) as (r: string, d?: unknown) => Promise<any>;
  const realm = "OBS_WEBSOCKET_DATA_REALM_GLOBAL";
  try {
    const got = (await call("GetPersistentData", { realm, slotName: ID_SLOT }))?.slotValue;
    if (typeof got === "string" && got) return got;
    const id = Math.random().toString(36).slice(2, 10);
    await call("SetPersistentData", { realm, slotName: ID_SLOT, slotValue: id });
    return id;
  } catch { return null; }
}

/** The phone's pick among the listening OBS: the streaming one, else the only one, else the saved choice; null = the crew must choose. */
export function pickTarget(list: Listener[], saved: string | null): string | null {
  const ids = [...new Set(list.map((l) => l.obsId))];
  if (saved && ids.includes(saved)) return saved;
  const live = [...new Set(list.filter((l) => l.streaming).map((l) => l.obsId))];
  if (live.length === 1) return live[0];
  return ids.length === 1 ? ids[0] : null;
}

/** A command older than this is ignored (the phone gave up; replaying it late would surprise). */
export const STALE_MS = 20_000;
export const PRESENCE = "remote-exec";

/** Mounted on every dashboard: while OBS is connected, it listens, claims and runs phone commands. */
export function useRemoteRunner(obs: Obs, runner: RemoteRunner, me: { id: string | null; name: string }, enabled = true) {
  const on = enabled && obs.status === "connected" && !!me.id;
  const latest = useRef(runner);
  latest.current = runner;
  const [obsId, setObsId] = useState<string | null>(null);
  useEffect(() => {
    if (!on) { setObsId(null); return; }
    let alive = true;
    // an OBS that can't keep the id (very old obs-websocket): this tab's own, so it still answers
    obsIdentity(obs).then((id) => alive && setObsId(id ?? "tab" + Math.random().toString(36).slice(2, 8)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const streaming = !!obs.info.streaming;
  const streamingRef = useRef(streaming);
  streamingRef.current = streaming;
  const presRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const announce = () => obsId && presRef.current?.track({ obsId, obsName: obsLabel(obsId), streaming: streamingRef.current, who: me.name } satisfies Listener);
  useEffect(() => { announce(); }, [streaming]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!on || !obsId) return;
    const run = async (row: RemoteRow) => {
      if (row.claimed_at || Date.now() - Date.parse(row.created_at) > STALE_MS) return;
      // addressed to one OBS: only its dashboards take it (an old phone without a target: the streaming one)
      const target = typeof row.args?.target === "string" ? row.args.target : null;
      if (target ? target !== obsId : !streamingRef.current) return;
      const { data: won } = await supabase.from("remote_commands").update({ claimed_by: me.id, claimed_at: new Date().toISOString() })
        .eq("id", row.id).is("claimed_at", null).select("id").maybeSingle();
      if (!won) return; // another dashboard has it
      let ok = true, result = "", args = row.args;
      const r = latest.current;
      const secs = Math.min(120, Math.max(5, Number(row.args.seconds) || 20));
      try {
        if (row.cmd === "clip") {
          const why = r.replayBlock?.(secs);
          if (why) throw new Error(why);
          const h = await r.clip(secs);
          if (!h) throw new Error("couldn't save it (is the replay buffer running?)");
          result = `Saved the last ${secs} s${h.game ? ` (game ${h.game})` : ""}.`;
          args = { ...row.args, clipId: h.id };
        } else if (row.cmd === "replay") {
          const slow = row.args.slow === true;
          const why = r.replayBlock?.(secs);
          if (why) throw new Error(why);
          const h = await r.replay(secs, slow);
          if (!h) throw new Error("couldn't save it (is the replay buffer running?)");
          result = `Replaying the last ${secs} s${slow ? " at half speed" : ""}.`;
          args = { ...row.args, clipId: h.id };
        } else if (row.cmd === "last") {
          result = r.playLast(null, row.args.game ? Number(row.args.game) : null, { slow: row.args.slow === true });
        } else if (row.cmd === "stop") {
          r.stop();
          result = "Stopped the replay.";
        } else if (row.cmd === "mute") {
          const m = row.args.on === true;
          const n = await r.mute(m);
          if (!n) throw new Error("no caster mic found in OBS (Settings → Sound says which input is the casters)");
          result = m ? "Casters muted. They stay muted through scene changes until unmuted." : "Casters back on.";
        }
      } catch (e) {
        ok = false;
        result = (e as Error).message;
      }
      await supabase.from("remote_commands").update({ ok, result: result.slice(0, 300), args, done_at: new Date().toISOString() }).eq("id", row.id);
      if (ok) logActivity(`Phone remote: ${result}`);
    };
    const ch = supabase.channel("remote_commands-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "remote_commands" }, (m) => run(m.new as RemoteRow))
      .subscribe();
    // tell phones which OBS this dashboard runs commands on (one presence entry per browser tab)
    const pres = supabase.channel(PRESENCE, { config: { presence: { key: `${obsId}-${Math.random().toString(36).slice(2, 8)}` } } });
    presRef.current = pres;
    pres.subscribe((s) => { if (s === "SUBSCRIBED") announce(); });
    return () => { presRef.current = null; supabase.removeChannel(ch); supabase.removeChannel(pres); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, obsId, me.id, me.name]);
}

/** A short readable name for an OBS id ("OBS 4f2k"). */
export const obsLabel = (id: string | null) => `OBS ${(id ?? "????").slice(-4)}`;
