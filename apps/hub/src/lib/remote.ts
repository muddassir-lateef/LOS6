// Phone replay remote (pages/Remote.tsx at /remote). The phone writes a command row
// (remote_commands, migration 0046); every dashboard connected to OBS hears it, and the first
// to claim it (update … where claimed_at is null) runs it and writes the result back. Phones
// see which dashboard is listening through realtime presence ("remote-exec").

import { useEffect, useRef } from "react";
import { supabase } from "./auth";
import type { Obs } from "./obs";
import { logActivity } from "./undo";

export type RemoteCmd = "clip" | "replay" | "last" | "stop";
export type RemoteRow = {
  id: string; cmd: RemoteCmd; args: Record<string, unknown>; created_by: string | null; created_at: string;
  claimed_by: string | null; claimed_at: string | null; done_at: string | null; ok: boolean | null; result: string | null;
};

/** What the phone can ask for; run by the dashboard connected to OBS. */
export type RemoteRunner = {
  clip: (seconds?: number) => Promise<{ id: string; label: string | null; game: number | null } | null>;
  /** Saves the last N seconds and plays it (returns once it starts; playback carries on). */
  replay: (seconds: number, slow: boolean) => Promise<{ id: string; game: number | null } | null>;
  playLast: (series?: string | null, game?: number | null, o?: { slow?: boolean }) => string;
  stop: () => void;
};

/** A command older than this is ignored (the phone gave up; replaying it late would surprise). */
export const STALE_MS = 20_000;
export const PRESENCE = "remote-exec";

/** Mounted on every dashboard: while OBS is connected, it listens, claims and runs phone commands. */
export function useRemoteRunner(obs: Obs, runner: RemoteRunner, me: { id: string | null; name: string }, enabled = true) {
  const on = enabled && obs.status === "connected" && !!me.id;
  const latest = useRef(runner);
  latest.current = runner;
  useEffect(() => {
    if (!on) return;
    const run = async (row: RemoteRow) => {
      if (row.claimed_at || Date.now() - Date.parse(row.created_at) > STALE_MS) return;
      const { data: won } = await supabase.from("remote_commands").update({ claimed_by: me.id, claimed_at: new Date().toISOString() })
        .eq("id", row.id).is("claimed_at", null).select("id").maybeSingle();
      if (!won) return; // another dashboard has it
      let ok = true, result = "", args = row.args;
      const r = latest.current;
      const secs = Math.min(120, Math.max(5, Number(row.args.seconds) || 20));
      try {
        if (row.cmd === "clip") {
          const h = await r.clip(secs);
          if (!h) throw new Error("couldn't save it (is the replay buffer running?)");
          result = `Saved the last ${secs} s${h.game ? ` (game ${h.game})` : ""}.`;
          args = { ...row.args, clipId: h.id };
        } else if (row.cmd === "replay") {
          const slow = row.args.slow === true;
          const h = await r.replay(secs, slow);
          if (!h) throw new Error("couldn't save it (is the replay buffer running?)");
          result = `Replaying the last ${secs} s${slow ? " at half speed" : ""}.`;
          args = { ...row.args, clipId: h.id };
        } else if (row.cmd === "last") {
          result = r.playLast(null, row.args.game ? Number(row.args.game) : null, { slow: row.args.slow === true });
        } else if (row.cmd === "stop") {
          r.stop();
          result = "Stopped the replay.";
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
    // tell phones a dashboard with OBS is listening
    const pres = supabase.channel(PRESENCE, { config: { presence: { key: me.id! } } });
    pres.subscribe((s) => { if (s === "SUBSCRIBED") pres.track({ name: me.name, at: Date.now() }); });
    return () => { supabase.removeChannel(ch); supabase.removeChannel(pres); };
  }, [on, me.id, me.name]);
}
