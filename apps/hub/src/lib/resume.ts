// Resume after a reload: what a dashboard was in the middle of, kept in this browser so a reload
// or a crashed tab can pick it up again (components/ResumeBanner.tsx).
//   playback  a replay was playing: OBS may still be on the Replay scene with the live game in the
//             corner, and nothing left to cut back. "Back to Game" finishes it the normal way.
//   record    a Record form with unsaved changes: it's filled back in when that game is opened again.
// The live part, tab, series timer and scores need nothing: they're in the URL, this browser or the database.

import type { HubConfig } from "./cameras";
import { applySceneAudio, sceneLabel } from "./actions";
import type { Obs } from "./obs";
import { SCENE_PREFIX } from "./obs";
import { cutTo, resetPip } from "./replayPip";
import { REPLAY_SCENE } from "./setup";
import { resetPlayers } from "./replayPlayers";
import type { GameCiv, Side } from "./seriesGames";

const PLAY = "los6.resume.playback";
const REC = "los6.resume.record.";
const PLAY_MAX = 30 * 60_000;
const REC_MAX = 6 * 3600_000;

export type Playback = { back: string; label: string; at: number };
export type RecordDraft = { series: string; code: string; game: number; map: string; winner: Side | null; civs: GameCiv[]; at: number };

const get = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
const put = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/** Highlights calls this when a replay goes on air (and with null when it's over). */
export const notePlayback = (p: Omit<Playback, "at"> | null) => put(PLAY, p && { ...p, at: Date.now() });
export function readPlayback() {
  const p = get<Playback>(PLAY);
  return p && Date.now() - p.at < PLAY_MAX ? p : null;
}

/** The Record form keeps its unsaved changes here (cleared when it's saved, cleared or closed). */
export const saveRecordDraft = (d: Omit<RecordDraft, "at">) => put(REC + `${d.series}.${d.game}`, { ...d, at: Date.now() });
export const dropRecordDraft = (series: string, game: number) => put(REC + `${series}.${game}`, null);
export function readRecordDraft(series: string, game: number) {
  const d = get<RecordDraft>(REC + `${series}.${game}`);
  return d && Date.now() - d.at < REC_MAX ? d : null;
}
/** The newest unsaved Record form on this browser, if any. */
export function latestRecordDraft(): RecordDraft | null {
  let best: RecordDraft | null = null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(REC)) continue;
      const d = get<RecordDraft>(k);
      if (!d || Date.now() - d.at > REC_MAX) { localStorage.removeItem(k); continue; }
      if (!best || d.at > best.at) best = d;
    }
  } catch {}
  return best;
}

export const REPLAY_ON_AIR = SCENE_PREFIX + REPLAY_SCENE;

/** Finishes an interrupted replay: cuts back, then stops the clips, puts the live game back, cuts back with the right mics. */
export async function finishPlayback(obs: Obs, config: HubConfig, back: string) {
  const call = obs.obs.call.bind(obs.obs);
  await applySceneAudio(obs, config, sceneLabel(back), "before").catch(() => {});
  await cutTo(obs, back); // out of the Replay scene: a plain cut, like every replay
  await resetPip(obs).catch(() => {});
  await resetPlayers(obs).catch(() => {}); // both players stopped, the first back in place
  setTimeout(() => applySceneAudio(obs, config, sceneLabel(back), "after").catch(() => {}), 700);
  notePlayback(null);
}
