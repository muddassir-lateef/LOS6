// POST /api/intel: the server half of the competitive intelligence (pages/Cabin.tsx), for anyone (the cabin screens
// and the team books' QR codes run without signing in). Writes go to tables only the service role can write
// (migration 0094), so a browser can't put made-up intel on a team's screen.
//   {do: "ladder", force?}   rebuild every LOS6 player's recent games from aoe2companion (lib/ladder.ts) into
//                            ladder_intel. At most once every LADDER_GAP_S (FORCE_GAP_S when forced by staff).
//   {do: "brief", series, team, opp, side}
//                            the AI scouting brief for `team` in that set (lib/intelFacts.ts). Rewritten only when
//                            its facts change (a draft finished, a game recorded, a set ended, new ladder data), so
//                            screens can ask as often as they like: it costs a model call only after real news.
// Needs SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SECRET_KEY and FIREWORKS_API_KEY. The model is the chat's
// (server/assistant.ts MODEL).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getJson, identifyAs, RateLimited } from "../src/lib/community.js";
import { BRIEF_PROMPT, cleanBrief, factsText, type IntelNote, type IntelRows, type Roster } from "../src/lib/intelFacts.js";
import { playerLadder, teamLadder, type LadderData, type LadderMatch, type LadderPlayer, type LadderTeam, type RosterTeam } from "../src/lib/ladder.js";
import type { Series } from "../src/lib/series.js";
import type { SeriesDraft } from "../src/lib/seriesDrafts.js";
import type { SeriesGame } from "../src/lib/seriesGames.js";
import { MODEL } from "./assistant.js";

identifyAs("aoepak-los6-intel/1.0 (+https://aoepak.com/los6)");

type Env = Record<string, string | undefined>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const FIREWORKS = "https://api.fireworks.ai/inference/v1/chat/completions";

export const LADDER_GAP_S = 6 * 3600;
const FORCE_GAP_S = 300;
/** how far back the ladder looks, and how many pages of 20 games per player at most */
const DAYS = 120, PAGES = 6;
const BUDGET_MS = 45_000;
const SHOW_BASE = 100;

export async function handleIntel(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, key = env.SUPABASE_SECRET_KEY;
  if (!url || !key) return json({ error: "Intel isn't set up on the server yet (SUPABASE_SECRET_KEY missing).", setup: true }, 503);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (body.do === "ladder") return await ladder(db, body.force === true);
    if (body.do === "brief") return await brief(db, env, body);
    return json({ error: "Unknown request" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

// ---------------------------------------------------------------- who plays for whom

type PubTeam = { name: string; players: { user_id: string; name: string }[] };
async function teams(db: SupabaseClient): Promise<Roster> {
  const [pub, show] = await Promise.all([
    db.from("published_teams").select("data").eq("id", 1).maybeSingle(),
    db.from("show_teams").select("data").eq("id", 1).maybeSingle(),
  ]);
  const roster: Roster = {};
  ((pub.data?.data as { teams?: PubTeam[] } | null)?.teams ?? []).forEach((t, i) => { roster[i] = { name: t.name, players: (t.players ?? []).map((p) => ({ user_id: p.user_id, name: p.name })) }; });
  ((show.data?.data as { teams?: PubTeam[] } | null)?.teams ?? []).forEach((t, i) => { roster[SHOW_BASE + i] = { name: t.name, players: (t.players ?? []).map((p) => ({ user_id: p.user_id, name: p.name })) }; });
  return roster;
}

// ---------------------------------------------------------------- ladder

type Reg = { user_id: string; aoe_profile_id: number | null; aoe_accounts: { profileId: number; teamRating?: number; soloRating?: number }[] | null };
type Comm = { profile_id: number; person_id: number | null; ratings: Record<string, { r?: number }> | null };

async function ladder(db: SupabaseClient, force: boolean) {
  const { data: row } = await db.from("ladder_intel").select("data, built_at, running_since").eq("id", 1).maybeSingle();
  const old = (row?.data as LadderData | null)?.players ? (row!.data as LadderData) : null;
  const age = row?.built_at ? (Date.now() - Date.parse(row.built_at)) / 1000 : Infinity;
  // a build that ran out of time carries on a minute later
  const gap = old && !old.complete ? 60 : force ? FORCE_GAP_S : LADDER_GAP_S;
  if (age < gap) return json({ fresh: true, built_at: row?.built_at, complete: old?.complete ?? false });
  if (row?.running_since && Date.now() - Date.parse(row.running_since) < 120_000) return json({ running: true });
  await db.from("ladder_intel").update({ running_since: new Date().toISOString() }).eq("id", 1);
  try {
    const roster = await teams(db);
    const ids = Object.values(roster).flatMap((t) => t.players.map((p) => p.user_id));
    const { data: regs } = await db.from("registrations").select("user_id, aoe_profile_id, aoe_accounts").in("user_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byUser = new Map(((regs ?? []) as Reg[]).map((r) => [r.user_id, r]));
    const base = [...byUser.values()].flatMap((r) => [r.aoe_profile_id, ...(r.aoe_accounts ?? []).map((a) => a.profileId)]).filter((x): x is number => !!x);
    // linked accounts (the same person's alts) and ratings, from the community list
    const { data: comm } = await db.from("community_players").select("profile_id, person_id, ratings").or(`profile_id.in.(${base.join(",") || 0}),person_id.in.(${base.join(",") || 0})`);
    const commRows = (comm ?? []) as Comm[];
    const rosterTeams: RosterTeam[] = Object.entries(roster).map(([i, t]) => ({
      team: Number(i), name: t.name,
      players: t.players.map((p) => {
        const r = byUser.get(p.user_id);
        const own = new Set([r?.aoe_profile_id, ...(r?.aoe_accounts ?? []).map((a) => a.profileId)].filter((x): x is number => !!x));
        for (const c of commRows) if (own.has(c.profile_id) && c.person_id) own.add(c.person_id);
        for (const c of commRows) if (c.person_id && own.has(c.person_id)) own.add(c.profile_id);
        const best = (board: string, fallback: (a: NonNullable<Reg["aoe_accounts"]>[number]) => number | undefined) => {
          const vals = commRows.filter((c) => own.has(c.profile_id)).map((c) => c.ratings?.[board]?.r ?? 0);
          vals.push(...(r?.aoe_accounts ?? []).map((a) => fallback(a) ?? 0));
          const m = Math.max(0, ...vals);
          return m || null;
        };
        return { user_id: p.user_id, name: p.name, accounts: [...own], tg: best("rm_team", (a) => a.teamRating), solo: best("rm_1v1", (a) => a.soloRating) };
      }),
    }));
    const deadline = Date.now() + BUDGET_MS;
    const since = Date.now() - DAYS * 86_400_000;
    // each player's own accounts, the players not built yet (or built longest ago) first; a build that runs out of
    // time carries on where it stopped. (Fetching a team's accounts together let the busiest players crowd out the rest.)
    const builtAt = (u: string) => (old?.playerBuilt?.[u] ? Date.parse(old.playerBuilt[u]) : 0);
    const everyone = rosterTeams.flatMap((t) => t.players);
    const queue = [...everyone].filter((p) => p.accounts.length).sort((a, b) => builtAt(a.user_id) - builtAt(b.user_id));
    const matches = new Map<string, LadderMatch[]>();
    const fetchPlayer = async (p: RosterTeam["players"][number]) => {
      const list: LadderMatch[] = [];
      for (let page = 1; page <= PAGES; page++) {
        if (Date.now() > deadline) return; // unfinished: the next build does it
        const d = await getJson<{ matches: LadderMatch[] }>(`/matches?profile_ids=${p.accounts.join(",")}&page=${page}`, undefined, 1);
        list.push(...d.matches);
        if (d.matches.length < 20 || d.matches.some((m) => Date.parse(m.started) < since)) break;
      }
      matches.set(p.user_id, list);
    };
    // three players at a time
    const worker = async () => { for (let p = queue.shift(); p; p = queue.shift()) { if (Date.now() > deadline) return; await fetchPlayer(p); } };
    await Promise.all([worker(), worker(), worker()]);
    const now = new Date().toISOString();
    const playerBuilt: Record<string, string> = {};
    const players: Record<string, LadderPlayer> = {};
    for (const p of everyone) {
      if (matches.has(p.user_id) || !p.accounts.length) { players[p.user_id] = playerLadder(p, matches.get(p.user_id) ?? [], DAYS); playerBuilt[p.user_id] = now; }
      else if (old?.players[p.user_id]) { players[p.user_id] = { ...old.players[p.user_id], name: p.name, tg: p.tg, solo: p.solo }; if (old.playerBuilt?.[p.user_id]) playerBuilt[p.user_id] = old.playerBuilt[p.user_id]; }
    }
    // games together: any fetched player's games show the teammates beside them
    const teamsOut: LadderTeam[] = rosterTeams.map((t) => {
      const got = t.players.filter((p) => matches.has(p.user_id));
      const ot = old?.teams.find((x) => x.team === t.team);
      return !got.length && ot ? { ...ot, name: t.name } : teamLadder(t, got.flatMap((p) => matches.get(p.user_id)!), DAYS);
    });
    const complete = everyone.every((p) => playerBuilt[p.user_id]);
    const data: LadderData = { built: now, days: DAYS, complete, players, teams: teamsOut, playerBuilt };
    await db.from("ladder_intel").update({ data, built_at: now, running_since: null }).eq("id", 1);
    return json({ ok: true, built_at: now, players: Object.keys(players).length, fetched: matches.size, complete });
  } catch (e) {
    await db.from("ladder_intel").update({ running_since: null }).eq("id", 1);
    if (e instanceof RateLimited) return json({ error: "aoe2companion is limiting requests right now. Try again in a few minutes.", limited: true }, 503);
    throw e;
  }
}

// ---------------------------------------------------------------- the AI brief

async function sha(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** the crew's notes the AI may use: only of games with a result (never one being played) */
const finishedNotes = (notes: IntelNote[], games: SeriesGame[]) =>
  notes.filter((n) => games.some((g) => g.series_id === n.series_id && g.game === n.game && g.winner));

async function brief(db: SupabaseClient, env: Env, body: Record<string, unknown>) {
  const seriesId = String(body.series ?? ""), team = Number(body.team), opp = Number(body.opp), side = body.side === "b" ? "b" : "a";
  if (!seriesId || !Number.isInteger(team) || !Number.isInteger(opp) || team === opp) return json({ error: "Which set and team?" }, 400);
  const [ser, games, drafts, lad, roster] = await Promise.all([
    db.from("series").select("*"),
    db.from("series_games").select("*"),
    db.from("series_drafts").select("*").eq("practice", false).is("voided_at", null),
    db.from("ladder_intel").select("data").eq("id", 1).maybeSingle(),
    teams(db),
  ]);
  const notesRes = await db.from("game_notes").select("series_id, game, body, tags");
  const all = (ser.data ?? []) as Series[];
  const s = all.find((x) => x.id === seriesId);
  if (!s) return json({ error: "No such set" }, 404);
  // the pair must be the set's (the final's teams come from the standings, so any two tournament teams)
  const okPair = s.team_a !== null && s.team_b !== null ? [s.team_a, s.team_b].includes(team) && [s.team_a, s.team_b].includes(opp)
    : s.stage === "show" ? [SHOW_BASE, SHOW_BASE + 1].includes(team) && [SHOW_BASE, SHOW_BASE + 1].includes(opp)
    : team in roster && opp in roster && team < SHOW_BASE && opp < SHOW_BASE;
  if (!okPair) return json({ error: "That team isn't in this set" }, 400);
  const fixed = s.team_a === null || s.team_b === null ? { [s.id]: side === "a" ? { a: team, b: opp } : { a: opp, b: team } } : undefined;
  const rows: IntelRows = { all, games: (games.data ?? []) as SeriesGame[], drafts: (drafts.data ?? []) as SeriesDraft[], roster, ladder: ((lad.data?.data as LadderData | null)?.players ? lad.data!.data as LadderData : null) , notes: finishedNotes((notesRes.data ?? []) as IntelNote[], (games.data ?? []) as SeriesGame[]) };
  const size = s.stage === "show" ? 4 : 3;
  const facts = factsText(s, team, opp, rows, size, fixed);
  const hash = await sha(BRIEF_PROMPT + facts.text);

  const { data: cur } = await db.from("intel_briefs").select("*").eq("series_id", s.id).eq("team", team).maybeSingle();
  if (cur?.facts_hash === hash && cur.brief) return json({ brief: cur.brief, built_at: cur.built_at, fresh: true });
  if (cur?.building_at && Date.now() - Date.parse(cur.building_at) < 90_000) return json({ building: true, brief: cur.brief ?? null, built_at: cur.built_at ?? null });
  if (!env.FIREWORKS_API_KEY) return json({ error: "The AI isn't set up yet (FIREWORKS_API_KEY missing on the server).", setup: true }, 503);
  await db.from("intel_briefs").upsert({ series_id: s.id, team, opp, building_at: new Date().toISOString(), facts_hash: cur?.facts_hash ?? null, brief: cur?.brief ?? null, built_at: cur?.built_at ?? null });

  try {
    const fw = await fetch(FIREWORKS, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL, reasoning_effort: "none", temperature: 0.4, max_tokens: 1400,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: BRIEF_PROMPT }, { role: "user", content: facts.text }],
      }),
    });
    if (!fw.ok) throw new Error(`The AI didn't answer (${fw.status}). Try again in a moment.`);
    const out = (await fw.json()) as { choices?: { message?: { content?: string | null } }[] };
    const text = (out.choices?.[0]?.message?.content ?? "").replace(/^```(?:json)?\s*|\s*```$/g, "");
    let parsed: unknown = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const b = cleanBrief(parsed, facts.pool, facts.themPlayers);
    if (!b) throw new Error("The AI's answer couldn't be read. Try again in a moment.");
    const built_at = new Date().toISOString();
    await db.from("intel_briefs").upsert({ series_id: s.id, team, opp, facts_hash: hash, brief: b, model: MODEL, built_at, building_at: null });
    return json({ brief: b, built_at });
  } catch (e) {
    await db.from("intel_briefs").update({ building_at: null }).eq("series_id", s.id).eq("team", team);
    throw e;
  }
}
