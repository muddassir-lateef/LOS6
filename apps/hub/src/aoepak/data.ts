// Shared by the aoepak.com pages (home.ts: the live count on the front page; players.ts: the players page).
// The list comes from the database (community_list); who is in a game is asked of aoe2companion by this
// browser, every minute while the page is visible. Names come from aoe2companion (anyone can set theirs), so
// everything put into a page goes through esc().

import { groupPeople, liveMatches, type CommunityPlayer, type LiveMatch, type Person } from "../lib/community";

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

export type Live = { matches: LiveMatch[]; byId: Map<number, LiveMatch>; playing: number };

/** Checks who is in a game every `everyMs` while the page is visible; calls `onLive` after each check. */
export function watchLive(people: Person[], onLive: (l: Live) => void, everyMs = 60_000, onFail?: () => void) {
  const ids = people.flatMap((p) => p.ids);
  let timer: ReturnType<typeof setTimeout> | undefined, ctrl: AbortController | null = null;
  const tick = async () => {
    clearTimeout(timer);
    if (document.visibilityState === "visible" && ids.length) {
      ctrl?.abort(); ctrl = new AbortController();
      try {
        const matches = await liveMatches(ids, ctrl.signal);
        const byId = new Map(matches.flatMap((m) => m.teams.flatMap((t) => t.players.map((p) => [p.profileId, m] as const))));
        const playing = people.filter((p) => p.ids.some((id) => byId.has(id))).length;
        onLive({ matches, byId, playing });
      } catch { onFail?.(); /* aoe2companion busy: keep what's shown, try again next round */ }
    }
    timer = setTimeout(tick, everyMs);
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") tick(); });
  tick();
}
