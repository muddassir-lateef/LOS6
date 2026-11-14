// Stream health from OBS: is the PC keeping up, is the encoder keeping up, is the network
// keeping up, and how much disk is left. Read every few seconds (GetStats + GetStreamStatus);
// the change since the last read gives the bitrate and the frames dropped just now (OBS's own
// totals count from the start of the stream, so one bad minute an hour ago doesn't stay red).

import { useEffect, useRef, useState } from "react";
import type { Obs } from "./obs";

export type Level = "ok" | "warn" | "bad";
export type HealthLine = { key: string; label: string; level: Level; note: string };
export type Health = { at: number; streaming: boolean; kbps: number | null; lines: HealthLine[]; level: Level };

type Sample = {
  at: number; cpu: number; fps: number; diskMb: number;
  render: [number, number]; encode: [number, number]; // [skipped, total]
  stream: { active: boolean; bytes: number; skipped: number; total: number; congestion: number; reconnecting: boolean } | null;
};

async function sample(obs: Obs): Promise<Sample> {
  const [st, ss] = await Promise.all([obs.obs.call("GetStats"), obs.obs.call("GetStreamStatus").catch(() => null)]);
  const s = st as Record<string, number>;
  const t = ss as Record<string, number | boolean> | null;
  return {
    at: Date.now(), cpu: s.cpuUsage ?? 0, fps: s.activeFps ?? 0, diskMb: s.availableDiskSpace ?? NaN,
    render: [s.renderSkippedFrames ?? 0, s.renderTotalFrames ?? 0],
    encode: [s.outputSkippedFrames ?? 0, s.outputTotalFrames ?? 0],
    stream: t ? {
      active: !!t.outputActive, bytes: Number(t.outputBytes ?? 0), skipped: Number(t.outputSkippedFrames ?? 0),
      total: Number(t.outputTotalFrames ?? 0), congestion: Number(t.outputCongestion ?? 0), reconnecting: !!t.outputReconnecting,
    } : null,
  };
}

const pct = (d: [number, number]) => (d[1] > 0 ? (d[0] / d[1]) * 100 : 0);
const delta = (a: [number, number], b: [number, number]): [number, number] => [Math.max(0, a[0] - b[0]), Math.max(0, a[1] - b[1])];
const worst = (ls: Level[]): Level => (ls.includes("bad") ? "bad" : ls.includes("warn") ? "warn" : "ok");

/** Health from two samples (prev may be null for the first one). */
export function judge(now: Sample, prev: Sample | null): Health {
  const lines: HealthLine[] = [];
  const secs = prev ? (now.at - prev.at) / 1000 : 0;
  const render = prev ? pct(delta(now.render, prev.render)) : 0;
  const encode = prev ? pct(delta(now.encode, prev.encode)) : 0;
  const lv = (p: number): Level => (p >= 5 ? "bad" : p >= 1 ? "warn" : "ok");

  lines.push({ key: "pc", label: "PC keeping up", level: lv(render),
    note: render >= 1 ? `${render.toFixed(1)}% of frames skipped by OBS just now: the PC is overloaded. Close other programs (browsers, CaptureAge replays), or lower the FPS / canvas.` : `${Math.round(now.fps)} fps.` });
  lines.push({ key: "encoder", label: "Encoder keeping up", level: lv(encode),
    note: encode >= 1 ? `${encode.toFixed(1)}% of frames dropped by the encoder: use the GPU encoder (NVENC) or a faster preset in OBS → Settings → Output.` : "No frames dropped." });
  lines.push({ key: "cpu", label: "CPU", level: now.cpu >= 90 ? "bad" : now.cpu >= 75 ? "warn" : "ok",
    note: `${Math.round(now.cpu)}% used by OBS${now.cpu >= 75 ? ": close what isn't needed on the OBS PC." : "."}` });

  let kbps: number | null = null;
  const s = now.stream, p = prev?.stream;
  if (s?.active) {
    const net = p?.active ? pct(delta([s.skipped, s.total], [p.skipped, p.total])) : 0;
    kbps = p?.active && secs > 0 ? Math.round(((s.bytes - p.bytes) * 8) / 1000 / secs) : null;
    const level: Level = s.reconnecting ? "bad" : worst([lv(net), s.congestion >= 0.5 ? "bad" : s.congestion >= 0.2 ? "warn" : "ok"]);
    lines.push({ key: "net", label: "Network", level,
      note: s.reconnecting ? "OBS lost the connection to the platform and is reconnecting." :
        level === "ok" ? `${kbps !== null ? `${(kbps / 1000).toFixed(1)} Mb/s` : "Sending"}, no frames dropped.` :
          `${net >= 1 ? `${net.toFixed(1)}% of frames dropped on the network. ` : ""}The upload can't keep up: lower the bitrate (OBS → Settings → Output), or get other devices off the internet.` });
  } else {
    lines.push({ key: "net", label: "Network", level: "ok", note: "Not streaming." });
  }
  const gb = now.diskMb / 1024;
  lines.push({ key: "disk", label: "Disk", level: !Number.isFinite(gb) ? "warn" : gb < 10 ? "bad" : gb < 30 ? "warn" : "ok",
    note: Number.isFinite(gb) ? `${gb.toFixed(0)} GB free for the recording and clips${gb < 30 ? ": free some space (keep 30 GB)." : "."}` : "OBS didn't say." });
  return { at: now.at, streaming: !!s?.active, kbps, lines, level: worst(lines.map((l) => l.level)) };
}

/** Reads health every `ms` while OBS is connected. */
export function useStreamHealth(obs: Obs, ms = 4000) {
  const [h, setH] = useState<Health | null>(null);
  const prev = useRef<Sample | null>(null);
  const on = obs.status === "connected";
  useEffect(() => {
    if (!on) { setH(null); prev.current = null; return; }
    let alive = true;
    const tick = async () => {
      try {
        const now = await sample(obs);
        if (!alive) return;
        setH(judge(now, prev.current));
        prev.current = now;
      } catch {}
    };
    tick();
    const t = setInterval(tick, ms);
    return () => { alive = false; clearInterval(t); };
  }, [on, obs, ms]);
  return h;
}

/** Two reads 2 s apart, for Copilot ("is the stream OK?"). */
export async function healthNow(obs: Obs) {
  const a = await sample(obs);
  await new Promise((r) => setTimeout(r, 2000));
  const b = await sample(obs);
  return judge(b, a);
}

export const healthText = (h: Health) =>
  [`Overall: ${h.level === "ok" ? "OK" : h.level === "warn" ? "worth a look" : "PROBLEM"}${h.streaming ? "" : " (not streaming)"}`,
    ...h.lines.map((l) => `${l.label}: ${l.level === "ok" ? "OK" : l.level === "warn" ? "worth a look" : "PROBLEM"}. ${l.note}`)].join("\n");
