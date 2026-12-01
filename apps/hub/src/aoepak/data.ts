// Shared by the aoepak.com pages (home.ts: the live count on the front page; players.ts: the players page).
// The list comes from the database (community_list); who is in a game is asked of aoe2companion by this
// browser, every minute while the page is visible. Names come from aoe2companion (anyone can set theirs), so
// everything put into a page goes through esc().

import { groupPeople, isLive, limitedFor, recentMatches, type CommunityPlayer, type LiveMatch, type Person } from "../lib/community";

const URL_ = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** a flag picture (Windows can't draw flag emoji) */
export const flag = (cc: string | null | undefined) => (cc && /^[a-z]{2}$/i.test(cc) ? `<img class="flag" src="https://flagcdn.com/w40/${cc.toLowerCase()}.png" alt="${esc(cc.toUpperCase())}" title="${esc(cc.toUpperCase())}" width="18" height="12" loading="lazy" />` : "");
export const ago = (iso: string | null | undefined) => {
  if (!iso) return "";
  const m = (Date.now() - Date.parse(iso)) / 60_000;
  return m < 60 ? `${Math.max(1, Math.round(m))} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? "yesterday" : m < 60 * 24 * 60 ? `${Math.round(m / 1440)} days ago` : "a while ago";
};
export const minsSince = (iso: string) => Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));

export async function loadPeople(): Promise<Person[]> {
  const r = await fetch(`${URL_}/rest/v1/rpc/community_list`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: "{}" });
  if (!r.ok) throw new Error(`list ${r.status}`);
  return groupPeople((await r.json()) as CommunityPlayer[]);
}

export type Live = {
  matches: LiveMatch[]; byId: Map<number, LiveMatch>; playing: number;
  /** newest game start seen per account (finished games too), fresher than the list's last sync */
  lastSeen: Map<number, string>;
  /** games seen per account while the page is open: matchId -> started (epoch s), for "games in 7 days" */
  seen: Map<number, Map<number, number>>;
  checkedAt: number;
};

/**
 * Checks who is in a game every `everyMs` while the page is visible; calls `onLive` after each check.
 * Returns `refresh()` to check right now, and `stop()`.
 */
export function watchLive(people: Person[], onLive: (l: Live) => void, everyMs = 60_000, onFail?: (e: Error) => void) {
  const ids = people.flatMap((p) => p.ids);
  const mine = new Set(ids);
  const lastSeen = new Map<number, string>(), seen = new Map<number, Map<number, number>>();
  let timer: ReturnType<typeof setTimeout> | undefined, ctrl: AbortController | null = null;
  const tick = async () => {
    clearTimeout(timer);
    if (document.visibilityState === "visible" && ids.length) {
      ctrl?.abort(); const my = (ctrl = new AbortController());
      try {
        const recent = await recentMatches(ids, my.signal, 1);   // quick: a busy check just waits for the next round
        for (const m of recent) for (const t of m.teams ?? []) for (const p of t.players ?? []) {
          if (!mine.has(p.profileId)) continue;
          if ((lastSeen.get(p.profileId) ?? "") < m.started) lastSeen.set(p.profileId, m.started);
          if (!seen.has(p.profileId)) seen.set(p.profileId, new Map());
          seen.get(p.profileId)!.set(m.matchId, Math.round(Date.parse(m.started) / 1000));
        }
        const matches = recent.filter(isLive);
        const byId = new Map(matches.flatMap((m) => m.teams.flatMap((t) => t.players.map((p) => [p.profileId, m] as const))));
        const playing = people.filter((p) => p.ids.some((id) => byId.has(id))).length;
        if (my !== ctrl) return;   // stopped meanwhile
        onLive({ matches, byId, playing, lastSeen, seen, checkedAt: Date.now() });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;   // a newer check (Refresh) took over; it schedules the next one
        onFail?.(e as Error);   // keep what's shown, try again next round
      }
    }
    // limited by aoe2companion: don't ask again before it takes requests again
    timer = setTimeout(tick, Math.max(everyMs, limitedFor() * 1000 + 2000));
  };
  const onVis = () => { if (document.visibilityState === "visible") tick(); };
  document.addEventListener("visibilitychange", onVis);
  tick();
  return { refresh: tick, stop: () => { clearTimeout(timer); ctrl?.abort(); document.removeEventListener("visibilitychange", onVis); } };
}

/** When the list's stats were last synced from aoe2companion (anyone can read it). */
export async function lastSync(): Promise<string | null> {
  try {
    const r = await fetch(`${URL_}/rest/v1/community_state?id=eq.1&select=synced_at`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
    return ((await r.json()) as { synced_at: string | null }[])[0]?.synced_at ?? null;
  } catch { return null; }
}

/** Is someone signed in to the hub in this browser? (the session is kept in localStorage; nothing is loaded otherwise) */
export const maybeSignedIn = () => {
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; }
};
