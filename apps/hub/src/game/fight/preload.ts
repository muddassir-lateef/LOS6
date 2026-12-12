// The loading screen's work: fetch every image and sound the game uses before it starts, so a fight never begins
// with missing fighters, stages or sound. Images go into the renderer's cache; sounds into audioCache (decoded later,
// when the browser allows sound).
import { audioCache, audioUrls } from "./audio";
import { loadSoundConfig } from "./soundConfig";
import { loadSprites, preloadImg, spriteUrl } from "./render";
import { ROSTER } from "./fighters";
import { STAGES } from "./stages";

export interface Progress { done: number; total: number; failed: string[] }

const FIGHTER_IDS = [...ROSTER];

async function fetchAudio(url: string) {
  if (audioCache.has(url)) return true;
  try {
    const r = await fetch(url);
    if (!r.ok || !r.headers.get("content-type")?.includes("audio")) return false;
    audioCache.set(url, await r.arrayBuffer());
    return true;
  } catch { return false; }
}

async function crowdUrls(base: string): Promise<string[]> {
  const r = await fetch(`${base}/fight/sprites/crowd/manifest.json`, { cache: "no-cache" });
  if (!r.ok || !r.headers.get("content-type")?.includes("json")) throw new Error("no crowd");
  const m = await r.json();
  return Object.keys(m.props ?? {}).map((n) => `${base}/fight/sprites/crowd/prop-${n}.webp?v=${m.v ?? 0}`);
}

/** Load everything; onProgress after each file. Resolves with the files that failed (empty when all is well). */
export async function preloadAll(base: string, onProgress: (p: Progress) => void): Promise<string[]> {
  const failed: string[] = [];
  // the sound board's settings first: they can swap which sound files to fetch
  await loadSoundConfig();
  // the manifests say which sprite files there are
  const lists = await Promise.allSettled([...FIGHTER_IDS.map((id) => loadSprites(id, base)), crowdUrls(base)]);
  const images: string[] = [];
  lists.forEach((l, k) => (l.status === "fulfilled" ? images.push(...l.value) : failed.push(k < FIGHTER_IDS.length ? `${FIGHTER_IDS[k]} sprites` : "crowd sprites")));
  images.push(...STAGES.map((s) => `${base}/fight/stages/${s.id}.webp`));
  images.push(...FIGHTER_IDS.map((id) => spriteUrl(id, base, "card")));
  images.push(...["title", "select", "vs"].map((n) => `${base}/fight/menu/bg-${n}.webp`));
  images.push(`${base}/fight/stages/lahore-fg.webp`);
  images.push(...["islamabad", "karachi", "lahore", "multan", "peshawar", "quetta"].map((t) => `${base}/fight/crests/${t}.webp`));
  const jobs: [string, () => Promise<boolean>][] = [
    ...images.map((u) => [u, () => preloadImg(u)] as [string, () => Promise<boolean>]),
    ...audioUrls(base).map((u) => [u, () => fetchAudio(u)] as [string, () => Promise<boolean>]),
  ];
  let done = 0;
  const total = jobs.length;
  onProgress({ done, total, failed });
  // a few at a time, so a slow phone connection isn't flooded
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const [url, job] = jobs[next++];
      if (!(await job())) failed.push(url.split("/").slice(-2).join("/"));
      done++;
      onProgress({ done, total, failed });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return failed;
}
