// Uploaded photos everywhere (migration 0067, view people_faces): anyone with a photo (Teams → People)
// is shown with it instead of their Discord picture or first letter, on every avatar in the app and
// the overlays. Looked up by their Discord picture's address (exact) or, without one, by name.
// One shared copy per page, refreshed every few minutes and when the tab comes back.

import { useSyncExternalStore } from "react";
import { supabase } from "./auth";

type Face = { id: string; name: string | null; avatar_url: string | null; photo_url: string };
let byAvatar = new Map<string, string>();
let byName = new Map<string, string>();
let byId = new Map<string, string>();
let version = 0;
let started = false;
const listeners = new Set<() => void>();
const norm = (s: string) => s.trim().toLowerCase();
/** Discord's default pictures (and anything not tied to one account) are the same for many people. */
export const isSharedAvatar = (url: string) => /\/embed\/avatars\//.test(url) || !/\/avatars\/\d+\//.test(url);

function load() {
  supabase.from("people_faces").select("id, name, avatar_url, photo_url").then(({ data }) => {
    if (!data) return;
    const rows = data as Face[];
    // only a Discord picture that's that person's own: Discord's default ones (embed/avatars/0.png …)
    // are shared by everyone who never set a picture, so they can't say who it is
    const seen = new Map<string, number>();
    for (const r of rows) if (r.avatar_url) seen.set(r.avatar_url, (seen.get(r.avatar_url) ?? 0) + 1);
    byAvatar = new Map(rows.filter((r) => r.avatar_url && !isSharedAvatar(r.avatar_url) && seen.get(r.avatar_url) === 1).map((r) => [r.avatar_url!, r.photo_url]));
    byName = new Map(rows.filter((r) => r.name).map((r) => [norm(r.name!), r.photo_url]));
    byId = new Map(rows.map((r) => [r.id, r.photo_url]));
    version++;
    listeners.forEach((l) => l());
  });
}
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  load();
  setInterval(load, 5 * 60_000);
  addEventListener("focus", load);
}
const subscribe = (l: () => void) => { start(); listeners.add(l); return () => { listeners.delete(l); }; };

/** The uploaded photo for someone, from their Discord picture's address, their id or their name (null: none). */
export function faceFor(x: { url?: string | null; name?: string | null; id?: string | null }): string | null {
  return (x.id && byId.get(x.id)) || (x.url && byAvatar.get(x.url)) || (x.name && byName.get(norm(x.name))) || null;
}

/** The same, live in a component (re-renders when the photos load or change). */
export function useFace(x: { url?: string | null; name?: string | null; id?: string | null }): string | null {
  useSyncExternalStore(subscribe, () => version, () => version);
  return faceFor(x);
}
