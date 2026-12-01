// The admin side of the Pakistani community list (migration 0089; the list itself is on the aoepak.com front
// page, the card is on Users). Writes go through admin-only database functions; the aoe2companion calls run in
// the admin's own browser (lib/community.ts).
//   useCommunity()        every row (hidden ones too, for admins) + the LOS6 accounts, live
//   syncCommunity()       pull every Pakistani-flag player from aoe2companion, then their linked accounts,
//                         then everyone's games in the last 7 days
//   addCommunity(link)    add an account by aoe2companion link / ID (un-hides it if hidden)
//   setCommunityHidden(), removeCommunity()
//   communityActions()    Copilot: status / search / add / hide / show / remove (admins)

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./auth";
import { offerUndo } from "./undo";
import { fetchAccount, fetchLinks, fetchPkPlayers, fetchWeek, profileIdFrom, splitClan, type CommunityPlayer } from "./community";

export type CommunityRow = CommunityPlayer & { hidden: boolean; linked_at?: string | null };
export type CommunityState = { synced_at: string | null; found: number | null };

/** The table (admins see hidden rows too) plus LOS6 accounts that aren't in it, live. */
export function useCommunity() {
  const [rows, setRows] = useState<CommunityRow[] | null>(null);
  const [state, setState] = useState<CommunityState | null>(null);
  const load = useCallback(async () => {
    const [{ data: t }, { data: l }, { data: s }] = await Promise.all([
      supabase.from("community_players").select("profile_id, name, country, avatar, person_id, ratings, games, last_match, source, hidden, linked_at"),
      supabase.rpc("community_list"),
      supabase.from("community_state").select("synced_at, found").eq("id", 1).maybeSingle(),
    ]);
    const table = (t ?? []) as CommunityRow[];
    const list = ((l ?? []) as CommunityPlayer[]);
    const los6 = new Set(list.filter((x) => x.los6).map((x) => x.profile_id));
    const inTable = new Set(table.map((x) => x.profile_id));
    setRows([
      ...table.map((r) => ({ ...r, los6: los6.has(r.profile_id) })),
      ...list.filter((x) => !inTable.has(x.profile_id)).map((x) => ({ ...x, hidden: false })),
    ]);
    setState((s as CommunityState | null) ?? { synced_at: null, found: null });
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(load, 400); };   // a sync changes hundreds of rows
    const ch = supabase.channel("community-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "community_players" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_state" }, soon)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    return () => { clearTimeout(timer); supabase.removeChannel(ch); };
  }, [load]);
  return { rows, state, reload: load };
}

const rpc = async <T,>(fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/**
 * Pull every Pakistani-flag player from aoe2companion into the list, then look up linked accounts for the
 * ones never checked (all of them with `relinkAll`). Undo takes out the accounts this sync added.
 */
export async function syncCommunity(opts: { onProgress?: (t: string) => void; signal?: AbortSignal; relinkAll?: boolean } = {}) {
  const { onProgress, signal } = opts;
  const { data: before } = await supabase.from("community_players").select("profile_id, linked_at");
  const had = new Map(((before ?? []) as { profile_id: number; linked_at: string | null }[]).map((r) => [r.profile_id, r.linked_at]));
  const found = await fetchPkPlayers(onProgress, signal);
  if (!found.length) throw new Error("aoe2companion returned no Pakistani players. Try again in a minute.");
  // LOS6 players' accounts that aren't on a Pakistani leaderboard (another flag, or unrated): look them up
  // too, so the list has their ratings
  const { data: l } = await supabase.rpc("community_list");
  const extra = ((l ?? []) as CommunityPlayer[]).filter((r) => r.los6 && !found.some((f) => f.profile_id === r.profile_id)).map((r) => r.profile_id);
  let n = 0, missed = 0;
  for (const id of extra) {
    onProgress?.(`Looking up LOS6 players' accounts ${++n} of ${extra.length}…`);
    try { const { linked: _l, avatar: _a, ...acc } = await fetchAccount(id, signal); found.push(acc); }
    catch (e) { if ((e as Error).name === "AbortError") throw e; missed++; }
  }
  onProgress?.(`Saving ${found.length} players…`);
  const res = await rpc<{ found: number; new: number }>("community_sync", { p_rows: found });
  const added = found.map((f) => f.profile_id).filter((id) => !had.has(id));
  if (added.length) offerUndo(`Community sync added ${added.length} player${added.length === 1 ? "" : "s"}`, async () => { for (const id of added) await rpc("community_remove", { p_id: id }); });
  // linked accounts: the new ones (or everyone), plus any never checked
  const toLink = opts.relinkAll ? found.map((f) => f.profile_id) : found.map((f) => f.profile_id).filter((id) => !had.get(id));
  // in batches of 25, saved as it goes (Stop or a closed tab keeps what's done; the next sync does the rest)
  let linked = 0;
  for (let i = 0; i < toLink.length; i += 25) {
    const links = await fetchLinks(toLink.slice(i, i + 25), (t) => onProgress?.(`${t.replace(/(\d+) of \d+/, (_m, k) => `${i + Number(k)} of ${toLink.length}`)}`), signal);
    linked += await rpc<number>("community_link", { p_rows: links });
  }
  // games in the last 7 days (and the true last game, unranked lobbies included), 60 accounts at a time,
  // saved as it goes
  const { data: shown } = await supabase.from("community_players").select("profile_id").eq("hidden", false);
  const all = ((shown ?? []) as { profile_id: number }[]).map((r) => r.profile_id);
  let counted = 0;
  for (let i = 0; i < all.length; i += 60) {
    const wk = await fetchWeek(all.slice(i, i + 60), (t) => onProgress?.(t.replace(/players (\d+)–(\d+) of \d+/, (_m, a, b) => `players ${i + Number(a)}–${i + Number(b)} of ${all.length}`)), signal);
    const rows = [...wk].map(([profile_id, week]) => ({ profile_id, week, last_match: week.length ? new Date(1000 * Math.max(...week.map((g) => g[1]))).toISOString() : null }));
    await rpc("community_week", { p_rows: rows });
    counted += rows.filter((r) => r.week.length).length;
  }
  return { ...res, linked, missed, counted };
}

/** Add someone by aoe2companion link or profile ID. Returns the account added. */
export async function addCommunity(text: string) {
  const id = profileIdFrom(text);
  if (!id) throw new Error("Paste an aoe2companion player link (aoe2companion.com/players/…) or the profile ID.");
  const acc = await fetchAccount(id);
  // group with their linked accounts already in the list (main = the one with the most games)
  const { data: known } = await supabase.from("community_players").select("profile_id, person_id, games").in("profile_id", acc.linked.length ? acc.linked : [-1]);
  const k = (known ?? []) as { profile_id: number; person_id: number | null; games: number | null }[];
  const main = k.length ? (k[0].person_id ?? k.reduce((m, x) => ((x.games ?? 0) > (m.games ?? 0) ? x : m), k[0]).profile_id) : id;
  const mainGames = k.find((x) => x.profile_id === main)?.games ?? 0;
  const person = (acc.games ?? 0) > (mainGames ?? 0) && main !== id ? id : main;
  const { linked: _l, ...row } = acc;
  const old = await rpc<CommunityRow | null>("community_add", { p_row: { ...row, person_id: person, source: "manual" } });
  if (person === id && k.length) await rpc("community_link", { p_rows: k.map((x) => ({ profile_id: x.profile_id, person_id: id })) });
  offerUndo(`Added ${splitClan(acc.name).name} to the community list`, async () => {
    if (old) await rpc("community_add", { p_row: old }); else await rpc("community_remove", { p_id: id });
    if (person === id && k.length) await rpc("community_link", { p_rows: k.map((x) => ({ profile_id: x.profile_id, person_id: x.person_id ?? x.profile_id })) });
  });
  return acc;
}

export async function setCommunityHidden(row: Pick<CommunityRow, "profile_id" | "name">, hidden: boolean, undo = true) {
  await rpc("community_set_hidden", { p_id: row.profile_id, p_hidden: hidden });
  if (undo) offerUndo(`${hidden ? "Hid" : "Showed"} ${splitClan(row.name).name} ${hidden ? "from" : "on"} the community list`, () => rpc("community_set_hidden", { p_id: row.profile_id, p_hidden: !hidden }));
}

export async function removeCommunity(row: Pick<CommunityRow, "profile_id" | "name">) {
  const old = await rpc<CommunityRow | null>("community_remove", { p_id: row.profile_id });
  if (old) offerUndo(`Removed ${splitClan(row.name).name} from the community list`, () => rpc("community_add", { p_row: old }));
}

const ago = (iso: string | null | undefined) => {
  if (!iso) return "never";
  const d = (Date.now() - Date.parse(iso)) / 86400_000;
  return d < 1 ? "today" : d < 2 ? "yesterday" : `${Math.floor(d)} days ago`;
};

/** Copilot: the community list (admins). */
export function communityActions(admin: boolean): import("./actions").BroadcastAction[] {
  if (!admin) return [];
  return [{
    id: "community.list", label: "Community players", risk: "sensitive",
    description: "The Pakistani community list on the aoepak.com front page (Users → Pakistani community): every player with the Pakistani flag on aoe2companion, players added by hand, and the LOS6 players. The front page shows who is in a game right now. do=status: counts and last sync; search: find players by name (who); add: add an account (who = an aoe2companion link or profile ID); hide / show: take someone off the list or put them back (who = name or profile ID; a sync never brings a hidden one back); remove: delete a hand-added account. Syncing from aoe2companion is a button on the card (it takes a minute).",
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["status", "search", "add", "hide", "show", "remove"] },
      { name: "who", type: "string", description: "A name, an aoe2companion link or a profile ID", optional: true },
    ],
    preview: (a) => (a?.do === "add" ? `Add ${a?.who} to the community list` : a?.do === "hide" ? `Hide ${a?.who} from the community list` : a?.do === "show" ? `Show ${a?.who} on the community list again` : a?.do === "remove" ? `Remove ${a?.who} from the community list` : "Read the community list"),
    run: async (a) => {
      const what = String(a?.do ?? "status"), q = String(a?.who ?? "").trim();
      if (what === "add") { const acc = await addCommunity(q); return `${acc.name} is on the community list.`; }
      const { data } = await supabase.from("community_players").select("profile_id, name, source, hidden, ratings, last_match");
      const rows = (data ?? []) as CommunityRow[];
      if (what === "status") {
        const { data: s } = await supabase.from("community_state").select("synced_at, found").eq("id", 1).maybeSingle();
        const st = s as CommunityState | null;
        return `${rows.filter((r) => !r.hidden).length} players shown (${rows.filter((r) => r.source === "manual" && !r.hidden).length} added by hand), ${rows.filter((r) => r.hidden).length} hidden, plus the LOS6 players. Last sync from aoe2companion: ${ago(st?.synced_at)}${st?.found ? ` (${st.found} found)` : ""}.`;
      }
      if (!q) throw new Error("Say who.");
      const id = profileIdFrom(q);
      const hits = id ? rows.filter((r) => r.profile_id === id) : rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
      if (what === "search") return hits.length ? hits.slice(0, 15).map((r) => `${r.name} (${r.profile_id}) · ${r.source === "manual" ? "added by hand" : "synced"}${r.hidden ? " · HIDDEN" : ""} · last game ${ago(r.last_match)}`).join("\n") : `Nobody on the list matches "${q}".`;
      if (hits.length !== 1) throw new Error(hits.length ? `${hits.length} players match "${q}": ${hits.slice(0, 6).map((r) => `${r.name} (${r.profile_id})`).join(", ")}. Use the profile ID.` : `Nobody on the list matches "${q}".`);
      const r = hits[0];
      if (what === "hide" || what === "show") { await setCommunityHidden(r, what === "hide"); return `${r.name} is ${what === "hide" ? "hidden from" : "back on"} the list.`; }
      if (what === "remove") {
        if (r.source !== "manual") { await setCommunityHidden(r, true); return `${r.name} came from the aoe2companion sync, so they're hidden instead (a sync would add them back).`; }
        await removeCommunity(r); return `${r.name} is removed.`;
      }
      throw new Error("Unknown action.");
    },
  } as import("./actions").BroadcastAction];
}
