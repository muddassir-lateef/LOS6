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
import { BRIEF_PROMPT, cleanBrief, factsText, type IntelRows, type Roster } from "../src/lib/intelFacts.js";
import { buildLadder, type LadderData, type LadderMatch, type RosterTeam } from "../src/lib/ladder.js";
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
/** how far back the ladder looks, and how many pages of 20 games per team at most */
const DAYS = 120, PAGES = 8;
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
    // the teams not built yet (or built longest ago) first; each build carries on where the last one stopped
    const builtAt = (t: number) => (old?.teamBuilt?.[t] ? Date.parse(old.teamBuilt[t]) : 0);
    const queue = [...rosterTeams].sort((a, b) => builtAt(a.team) - builtAt(b.team));
    const matches = new Map<number, LadderMatch[]>();
    const fetchTeam = async (t: RosterTeam) => {
      const acc = [...new Set(t.players.flatMap((p) => p.accounts))].slice(0, 60);
      const list: LadderMatch[] = [];
      for (let page = 1; acc.length && page <= PAGES; page++) {
        if (Date.now() > deadline) return; // unfinished: the next build does it
        const d = await getJson<{ matches: LadderMatch[] }>(`/matches?profile_ids=${acc.join(",")}&page=${page}`, undefined, 1);
        list.push(...d.matches);
        if (d.matches.length < 20 || d.matches.some((m) => Date.parse(m.started) < since)) break;
      }
      matches.set(t.team, list);
    };
    // two teams at a time
    const worker = async () => { for (let t = queue.shift(); t; t = queue.shift()) { if (Date.now() > deadline) return; await fetchTeam(t); } };
    await Promise.all([worker(), worker()]);
    const done = rosterTeams.filter((t) => matches.has(t.team));
    const fresh = buildLadder(done, matches, DAYS, true);
    // keep the last build's numbers for the teams not reached this time
    const now = new Date().toISOString();
    const teamBuilt: Record<number, string> = {};
    const players = { ...fresh.players }, teamsOut = [...fresh.teams];
    for (const t of rosterTeams) {
      if (matches.has(t.team)) { teamBuilt[t.team] = now; continue; }
      if (old?.teamBuilt?.[t.team]) teamBuilt[t.team] = old.teamBuilt[t.team];
      for (const p of t.players) if (old?.players[p.user_id]) players[p.user_id] = { ...old.players[p.user_id], name: p.name, tg: p.tg, solo: p.solo };
      const ot = old?.teams.find((x) => x.team === t.team);
      if (ot) teamsOut.push({ ...ot, name: t.name });
    }
    const complete = rosterTeams.every((t) => teamBuilt[t.team]);
    const data: LadderData = { built: now, days: DAYS, complete, players, teams: teamsOut.sort((a, b) => a.team - b.team), teamBuilt };
    await db.from("ladder_intel").update({ data, built_at: now, running_since: null }).eq("id", 1);
    return json({ ok: true, built_at: now, players: Object.keys(players).length, teams: done.length, complete });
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
  const all = (ser.data ?? []) as Series[];
  const s = all.find((x) => x.id === seriesId);
  if (!s) return json({ error: "No such set" }, 404);
  // the pair must be the set's (the final's teams come from the standings, so any two tournament teams)
  const okPair = s.team_a !== null && s.team_b !== null ? [s.team_a, s.team_b].includes(team) && [s.team_a, s.team_b].includes(opp)
    : s.stage === "show" ? [SHOW_BASE, SHOW_BASE + 1].includes(team) && [SHOW_BASE, SHOW_BASE + 1].includes(opp)
    : team in roster && opp in roster && team < SHOW_BASE && opp < SHOW_BASE;
  if (!okPair) return json({ error: "That team isn't in this set" }, 400);
  const fixed = s.team_a === null || s.team_b === null ? { [s.id]: side === "a" ? { a: team, b: opp } : { a: opp, b: team } } : undefined;
  const rows: IntelRows = { all, games: (games.data ?? []) as SeriesGame[], drafts: (drafts.data ?? []) as SeriesDraft[], roster, ladder: ((lad.data?.data as LadderData | null)?.players ? lad.data!.data as LadderData : null) };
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
