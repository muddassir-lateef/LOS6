// POST /api/community-sync: "Sync everything" on aoepak.com/players, for anyone. The server asks aoe2companion
// for every Pakistani-flag player's ratings (and the LOS6 players' accounts), saves them, then links accounts
// that were never checked, as far as its time allows (the next sync carries on). Writes go through
// service-role-only database functions (migration 0091), so a browser can't put made-up ratings in the list.
// At most one sync every GAP_S seconds: a press soon after one just gets {fresh, synced_at}.
// Needs SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SECRET_KEY in the server's environment.
import { createClient } from "@supabase/supabase-js";
import { fetchAccount, fetchLinks, fetchPkBoards, identifyAs, RateLimited, type CommunityPlayer } from "../src/lib/community.js";

// aoe2companion refuses nameless requests; say plainly who we are
identifyAs("aoepak-community-sync/1.0 (+https://aoepak.com/players)");

type Env = Record<string, string | undefined>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** how long after a sync the next one may start */
export const GAP_S = 600;
/** the work stops after this long (the function may run 60 s; saving needs a moment) */
const BUDGET_MS = 45_000;

export async function handleCommunitySync(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, key = env.SUPABASE_SECRET_KEY;
  if (!url || !key) return json({ error: "Syncing isn't set up on the server yet (SUPABASE_SECRET_KEY missing).", setup: true }, 503);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const claim = await db.rpc("community_sync_claim", { p_gap_s: GAP_S });
  if (claim.error) return json({ error: "Couldn't start the sync: " + claim.error.message }, 500);
  const c = claim.data as { ok: boolean; running?: boolean; synced_at?: string | null };
  if (!c.ok) return json(c.running ? { running: true } : { fresh: true, synced_at: c.synced_at ?? null });

  const deadline = Date.now() + BUDGET_MS;
  try {
    // 1. ratings from the leaderboards (1v1 first); retries 1: a slow-down from aoe2companion isn't waited out here
    const { rows, complete } = await fetchPkBoards({ deadline, retries: 1 });
    if (!rows.length) throw new Error("aoe2companion returned no Pakistani players. Try again in a few minutes.");
    // 2. LOS6 players' accounts that aren't on a Pakistani leaderboard (another flag, or unrated)
    const { data: list } = await db.rpc("community_list");
    const extra = ((list ?? []) as CommunityPlayer[]).filter((r) => r.los6 && !rows.some((f) => f.profile_id === r.profile_id)).map((r) => r.profile_id);
    for (const id of extra) {
      if (Date.now() > deadline) break;
      try { const { linked: _l, avatar: _a, ...acc } = await fetchAccount(id, undefined); rows.push(acc); }
      catch (e) { if (e instanceof RateLimited) break; }
    }
    const saved = await db.rpc("community_sync_server", { p_rows: rows });
    if (saved.error) throw new Error("Couldn't save: " + saved.error.message);
    const res = saved.data as { found: number; new: number };
    // 3. linked accounts for the ones never checked (new players), as many as time allows
    let linked = 0;
    const { data: todo } = await db.from("community_players").select("profile_id").is("linked_at", null).eq("hidden", false).limit(40);
    const ids = ((todo ?? []) as { profile_id: number }[]).map((r) => r.profile_id);
    if (ids.length && Date.now() < deadline) {
      try {
        const links = await fetchLinks(ids, undefined, undefined, deadline);
        if (links.length) { const l = await db.rpc("community_link_server", { p_rows: links }); linked = (l.data as number) ?? 0; }
      } catch { /* the next sync does them */ }
    }
    return json({ ok: true, found: res.found, new: res.new, linked, complete });
  } catch (e) {
    await db.rpc("community_sync_release");
    if (e instanceof RateLimited) return json({ error: "aoe2companion is limiting requests right now. Try again in a few minutes.", limited: true }, 503);
    return json({ error: (e as Error).message }, 500);
  }
}
