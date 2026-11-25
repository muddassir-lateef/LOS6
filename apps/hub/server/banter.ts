// POST /api/banter: writes Crowd scouting's AI banter (migrations 0075-0077).
//
// Body {mode}:
//   "auto"   (default; anyone: the form after Save, the results page) does nothing unless something asked
//            for new jabs (scout_banter.pending: a first submission, an edit when the crew allows edits, a
//            new captain, a finished series) and the crew's auto switch is on. One generation at a time
//            (scout_banter_claim); it finishes even if the caller has gone, and one that died half-way is
//            taken over after 3 minutes by the next caller.
//   "force"  (crew) rewrites the jabs now, switches or not.
//   "report" (crew) the full report: every team-vs-team matchup and a report card per player.
// Every model call's cost is added to scout_banter.cost_usd. DeepSeek on Fireworks, like the assistant.
// Env: FIREWORKS_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY (writes the banter) and
// SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY; checks a caller is crew).

import { MODEL } from "./assistant.js";

type Env = Record<string, string | undefined>;
const FIREWORKS = "https://api.fireworks.ai/inference/v1/chat/completions";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const SKILLS = ["strategy", "macro", "micro", "teamwork"] as const;
// USD per million tokens (input, output)
const PRICE = { in: 0.22, out: 0.66 };

type Player = { id: string; team: number; name: string; n: number; shown: boolean; overall: number | null; split: number | null; crowd: number | null; by_players: number | null } & Record<(typeof SKILLS)[number], number | null>;
type Results = { respondents: number; players: Player[]; teams: { team: number; n: number; rating: number }[] };
type Series = { id: string; stage: string; status: string; team_a: number | null; team_b: number | null; score_a: number; score_b: number };
export type Banter = { teams: Record<string, string[]>; players: Record<string, string[]>; field: string[] };
export type Report = { matchups: { a: string; b: string; lines: string[] }[]; cards: Record<string, { grade: string; verdict: string }> };

function db(env: Env) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_SECRET_KEY || "";
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  return {
    ok: !!url && !!key,
    rpc: async <T>(fn: string, args: object = {}) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      const t = await r.text();
      return (t ? JSON.parse(t) : null) as T;
    },
    get: async <T>(path: string) => {
      const r = await fetch(`${url}/rest/v1/${path}`, { headers: h });
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return (await r.json()) as T;
    },
  };
}
type Db = ReturnType<typeof db>;

/** The group table: points 3 for 2–0, 2 for 2–1, 1 for 1–2; then map difference. */
function table(series: Series[], teams: number) {
  const rows = Array.from({ length: teams }, (_, team) => ({ team, wins: 0, losses: 0, points: 0, md: 0 }));
  for (const s of series) {
    if (s.stage !== "group" || s.status !== "done" || s.team_a === null || s.team_b === null || !rows[s.team_a] || !rows[s.team_b]) continue;
    const aWon = s.score_a > s.score_b, w = rows[aWon ? s.team_a : s.team_b], l = rows[aWon ? s.team_b : s.team_a];
    const lost = Math.min(s.score_a, s.score_b);
    w.wins++; l.losses++; w.points += lost === 0 ? 3 : 2; l.points += lost === 0 ? 0 : 1;
    w.md += Math.abs(s.score_a - s.score_b); l.md -= Math.abs(s.score_a - s.score_b);
  }
  return [...rows].sort((a, b) => b.points - a.points || b.md - a.md);
}

const r1 = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(Number(v) * 10) / 10);

/** What the model gets: compact facts, nothing personal beyond names and ratings. */
function facts(res: Results, teamNames: string[], captains: Map<number, string>, series: Series[]) {
  const shown = res.players.filter((p) => p.shown && p.overall !== null);
  const field = Object.fromEntries(SKILLS.map((k) => [k, r1(shown.reduce((a, p) => a + Number(p[k]), 0) / Math.max(1, shown.length))]));
  const crowdOrder = [...res.teams].sort((a, b) => Number(b.rating) - Number(a.rating)).map((t) => t.team);
  const tbl = table(series, teamNames.length);
  const played = series.some((s) => s.stage === "group" && s.status === "done");
  return {
    respondents: res.respondents,
    scale: "1 to 10 per skill; 1 = under 1000 Elo, 10 = 2000+ Elo",
    field_average: field,
    teams: teamNames.map((name, t) => {
      const ps = shown.filter((p) => p.team === t);
      const row = tbl.find((x) => x.team === t);
      return {
        name,
        captain: res.players.find((p) => p.id === captains.get(t))?.name ?? null,
        crowd_rank: crowdOrder.includes(t) ? crowdOrder.indexOf(t) + 1 : null,
        team_rating: r1(res.teams.find((x) => x.team === t)?.rating),
        skills: Object.fromEntries(SKILLS.map((k) => [k, r1(ps.reduce((a, p) => a + Number(p[k]), 0) / Math.max(1, ps.length))])),
        ...(played && row ? { table_place: tbl.indexOf(row) + 1, record: `${row.wins}-${row.losses}` } : {}),
        players: ps.map((p) => ({ name: p.name, overall: r1(p.overall), ...Object.fromEntries(SKILLS.map((k) => [k, r1(p[k])])), ratings: p.n, spread: r1(p.split), ...(p.by_players !== null ? { players_rate_them: r1(p.by_players), crowd_rates_them: r1(p.crowd) } : {}) })),
      };
    }),
    results_played_so_far: played,
  };
}

const STYLE = `You write the banter for "Crowd scouting" at League of Shaheens VI, an Age of Empires II 3v3 LAN in Lahore, Pakistan. Spectators rated every player on Strategy, Macro, Micro and Teamwork (1-10). You get the crowd's numbers; you write short roasts that people screenshot and send to the WhatsApp group.

Style:
- Ruthless and funny, like friends roasting each other: sharp, specific, a bit savage. Never bland, never polite filler.
- Mostly Roman Urdu mixed with English (how Pakistani gamers actually text). Pakistani everyday references welcome: chai, doodh patti, biryani, load shedding, rickshaw, rishta aunty, ammi ki chappal, shaadi ka khana, cousin ki shaadi, traffic on Mall Road, generator, nazar, matric results, petrol prices, cricket.
- Every line must be built on the actual numbers: a skill, a gap, a rank, a captain, a record. Use the names and numbers you're given.
- Spread the roasts: don't keep hitting the same person.
- Roast the gameplay and the ratings only. Never religion, politics, ethnicity or provinces as insults, families, appearance, bodies, money, jobs, or anything sexual. No slurs, no swearing (Urdu or English). Nothing about real people other than the players named.
- One or two sentences per line, under 180 characters. No emojis. No hashtags.`;

const SYSTEM = `${STYLE}
- Each player at most twice in the whole output (their own section counts once).

Return only JSON:
{"teams": {"<team name>": [5 lines about that team]}, "players": {"<player name>": [2 lines about that player]}, "field": [8 lines comparing players or teams across the event]}
Use the exact team and player names you're given. Every team and every player gets their lines.`;

const REPORT_SYSTEM = `${STYLE}

This time write the full report.
Return only JSON:
{"matchups": [{"a": "<team name>", "b": "<team name>", "lines": [3 lines about this matchup: who the crowd backs, where it's won, who gets exposed]}], "cards": {"<player name>": {"grade": "<A+ to F>", "verdict": "<one savage line, under 160 characters>"}}}
One matchup for EVERY pair of teams (each pair once). A card for every player. The grade follows their overall rating against the field. Use the exact names you're given.`;

const lines = (x: unknown, n: number) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.trim().length > 4).map((s) => s.trim().slice(0, 240)).slice(0, n) : []);

function clean(raw: unknown, teamNames: string[], playerNames: string[]): Banter | null {
  const o = raw as Partial<Banter>;
  if (!o || typeof o !== "object") return null;
  const pickMap = (m: unknown, names: string[], n: number) => {
    const out: Record<string, string[]> = {};
    const src = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    for (const name of names) {
      const key = Object.keys(src).find((k) => k.trim().toLowerCase() === name.toLowerCase());
      const l = key ? lines(src[key], n) : [];
      if (l.length) out[name] = l;
    }
    return out;
  };
  const b = { teams: pickMap(o.teams, teamNames, 6), players: pickMap(o.players, playerNames, 3), field: lines(o.field, 10) };
  return Object.keys(b.teams).length ? b : null;
}

function cleanReport(raw: unknown, teamNames: string[], playerNames: string[]): Report | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as { matchups?: unknown; cards?: unknown };
  const team = (x: unknown) => (typeof x === "string" ? teamNames.find((t) => t.toLowerCase() === x.trim().toLowerCase()) : undefined);
  const seen = new Set<string>();
  const matchups = (Array.isArray(o.matchups) ? o.matchups : []).flatMap((m: { a?: unknown; b?: unknown; lines?: unknown }) => {
    const a = team(m?.a), b = team(m?.b), l = lines(m?.lines, 4);
    const key = [a, b].sort().join("|");
    if (!a || !b || a === b || !l.length || seen.has(key)) return [];
    seen.add(key);
    return [{ a, b, lines: l }];
  });
  const src = (o.cards && typeof o.cards === "object" ? o.cards : {}) as Record<string, { grade?: unknown; verdict?: unknown }>;
  const cards: Report["cards"] = {};
  for (const name of playerNames) {
    const key = Object.keys(src).find((k) => k.trim().toLowerCase() === name.toLowerCase());
    const c = key ? src[key] : null;
    if (c && typeof c.grade === "string" && typeof c.verdict === "string" && c.verdict.trim().length > 4) cards[name] = { grade: c.grade.trim().slice(0, 3), verdict: c.verdict.trim().slice(0, 240) };
  }
  return matchups.length || Object.keys(cards).length ? { matchups, cards } : null;
}

/** Is the caller signed in as crew or admin? (their own token, checked by the database's is_admin()) */
async function isAdmin(req: Request, env: Env) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
  if (!token || !url || !key) return false;
  const r = await fetch(`${url}/rest/v1/rpc/is_admin`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
  return !!r && r.ok && (await r.json().catch(() => false)) === true;
}

/** One model call: the parsed JSON, its tokens and cost (added to the running total). */
async function ask(env: Env, d: Db, system: string, input: unknown, maxTokens: number) {
  const fw = await fetch(FIREWORKS, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL, reasoning_effort: "none", temperature: 0.95, max_tokens: maxTokens, response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(input) }],
    }),
  });
  if (!fw.ok) throw new Error(`model ${fw.status}: ${(await fw.text()).slice(0, 200)}`);
  const out = (await fw.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const tokens = { in: out.usage?.prompt_tokens ?? 0, out: out.usage?.completion_tokens ?? 0 };
  const usd = Math.round(((tokens.in * PRICE.in + tokens.out * PRICE.out) / 1e6) * 1e5) / 1e5;
  await d.rpc("scout_banter_cost", { p_usd: usd }).catch(() => {});
  const text = (out.choices?.[0]?.message?.content ?? "").replace(/^```(?:json)?|```$/g, "").trim();
  let parsed: unknown = null;
  try { parsed = JSON.parse(text); } catch {
    try { parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); }
    catch { throw new Error(`unreadable answer (finish ${out.choices?.[0]?.finish_reason}, ${text.length} chars, ${tokens.out} tokens): ${text.slice(0, 160)}`); }
  }
  return { parsed, tokens, usd };
}

async function load(d: Db) {
  const [res, pub, caps, series] = await Promise.all([
    d.rpc<Results>("scout_results"),
    d.get<{ data: { teams?: { name: string }[] } }[]>("published_teams?id=eq.1&select=data"),
    d.get<{ team: number; user_id: string }[]>("team_captains?select=team,user_id"),
    d.get<Series[]>("series?select=id,stage,status,team_a,team_b,score_a,score_b"),
  ]);
  const teamNames = (pub[0]?.data?.teams ?? []).map((t) => t.name);
  const playerNames = res.players.filter((p) => p.shown && p.overall !== null).map((p) => p.name);
  return { teamNames, playerNames, input: facts(res, teamNames, new Map(caps.map((c) => [c.team, c.user_id])), series) };
}

export async function handleBanter(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const d = db(env);
  if (!env.FIREWORKS_API_KEY || !d.ok) return json(503, { status: "off", error: "Banter isn't set up on the server (FIREWORKS_API_KEY / SUPABASE_SECRET_KEY)." });
  const mode = ((await req.json().catch(() => ({}))) as { mode?: string }).mode ?? "auto";
  if ((mode === "force" || mode === "report") && !(await isAdmin(req, env))) return json(403, { status: "denied", error: "Only the crew can do that." });
  const t0 = Date.now();

  if (mode === "report") {
    try {
      const { teamNames, playerNames, input } = await load(d);
      if (teamNames.length < 2 || !playerNames.length) return json(200, { status: "empty" });
      const { parsed, tokens, usd } = await ask(env, d, REPORT_SYSTEM, input, 9000);
      const report = cleanReport(parsed, teamNames, playerNames);
      if (!report) throw new Error("the model's answer had no usable report");
      await d.rpc("scout_banter_store_report", { p_data: { ...report, model: MODEL, tokens, usd, ms: Date.now() - t0 } });
      return json(200, { status: "done", ms: Date.now() - t0, usd, matchups: report.matchups.length, cards: Object.keys(report.cards).length });
    } catch (e) {
      return json(500, { status: "failed", error: (e as Error).message });
    }
  }

  const claim = await d.rpc<{ status: "off" | "fresh" | "busy" | "go"; hash: string; claim?: string }>("scout_banter_claim", { p_force: mode === "force" });
  if (claim.status !== "go") return json(200, { status: claim.status });
  try {
    const { teamNames, playerNames, input } = await load(d);
    if (!teamNames.length || !playerNames.length) {
      await d.rpc("scout_banter_store", { p_claim: claim.claim, p_hash: claim.hash, p_data: { teams: {}, players: {}, field: [] } });
      return json(200, { status: "empty" });
    }
    const { parsed, tokens, usd } = await ask(env, d, SYSTEM, input, 5000);
    const banter = clean(parsed, teamNames, playerNames);
    if (!banter) throw new Error("the model's answer had no usable lines");
    await d.rpc("scout_banter_store", { p_claim: claim.claim, p_hash: claim.hash, p_data: { ...banter, model: MODEL, tokens, usd, ms: Date.now() - t0 } });
    return json(200, { status: "done", ms: Date.now() - t0, usd });
  } catch (e) {
    const msg = (e as Error).message;
    await d.rpc("scout_banter_store", { p_claim: claim.claim, p_hash: claim.hash, p_data: null, p_error: msg }).catch(() => {});
    return json(500, { status: "failed", error: msg });
  }
}
