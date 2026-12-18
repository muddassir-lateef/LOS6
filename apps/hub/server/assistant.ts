// The AI assistant's server half: POST /api/assistant.
//   Vercel runs it as api/assistant.ts; `npm run dev` runs the same code inside Vite.
//
// One model call per request. The browser runs the conversation loop: for Copilot it
// executes the tool calls itself (they drive OBS and the overlays, which live in the
// browser), asks Allow/Deny for sensitive ones, then sends the results back here.
//
// What this file guarantees, whatever the browser sends:
//   - the Fireworks key never leaves the server
//   - only signed-in people get answers, within a daily limit (assistant_tick in Supabase)
//   - Copilot (tools) only for admins and crew; spectators never get tools
//   - the persona, rules and event knowledge come from here, not from the browser
//
// Env: FIREWORKS_API_KEY (server only), and the Supabase URL + publishable key
// (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY, already set for the site).

import { ADMIN_MAP, DRAFT_MAPS, SHOW_DRAFT_MAPS } from "../src/lib/cmPresets.js";
import { EVENT } from "../src/lib/event.js";
import { MAP_POOL } from "../src/lib/maps.js";
import { PRIZES } from "../src/lib/prizes.js";
import { helpForAI, type Audience } from "../src/help/index.js";

export const MODEL = "accounts/fireworks/models/deepseek-v4p1-flash";
const FIREWORKS = "https://api.fireworks.ai/inference/v1/chat/completions";

/** spectator: answers only · crew: runs the broadcast · admin: crew + reads everything, edits after Allow, never deletes */
export type Mode = "spectator" | "crew" | "admin";
type Env = Record<string, string | undefined>;
type ChatMsg =
  | { role: "user" | "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };
type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ToolDef = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// ---------------------------------------------------------------- knowledge

const lahoreNow = () =>
  new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });

/** The fixed facts every answer can lean on. Stays identical between calls, so Fireworks can cache it. */
function eventFacts() {
  const prizes = PRIZES.map((p) => `${p.qty > 1 ? `${p.qty}× ` : ""}${p.brand} ${p.name} (${p.kind})`).join("; ");
  const maps = MAP_POOL.map((m) => `${m.name} (${m.kind}): ${m.hook}`).join("\n- ");
  return `# League of Shaheens VI (LOS6)
- An Age of Empires II: Definitive Edition 3v3 LAN tournament by the Pakistani AoE2 community.
- Dates: ${EVENT.days.join(", ")} (Thursday to Sunday). Day 1 from ${EVENT.firstDayStart}, other days from ${EVENT.dayStart}, play runs late (until ~2 am).
- Venue: ${EVENT.venue.name}, ${EVENT.city}. Time zone: Pakistan (PKT, UTC+5).
- Format: 6 teams of 3. Full round robin: 15 matches, each a Best of 3. Then a Best of 5 Grand Final between the top 2. Win 2–0 = 3 points, win 2–1 = 2, a loss (1–2 or 0–2) = 0. Ties: head-to-head (two teams level), map difference, maps won, then a one-game decider for a Grand Final place.
- Maps: ten maps, all drafted once per match by the two captains on the hub, no admin map: ${DRAFT_MAPS.join(", ")}. Best of 3: each team bans 3 and picks 1; Grand Final (best of 5): each bans 2 and picks 2. The draft then picks one of the last two maps at random: that's game 1. After each game the loser picks the next map from the set's maps not played yet. The 4v4 show match keeps its old way: ${ADMIN_MAP} is its game 1 (admin pick), then each team bans 1 and picks 1 from ${SHOW_DRAFT_MAPS.join(", ")}.
- Civs: drafted once per match too. Each team bans 2, then picks in a snake order. No mirrors.
- Map pool details:
- ${maps}
- Prizes: donated gaming gear handed out across the tournament, most to players, some to spectators: ${prizes}.
- Money: there is no prize pool. Money collected is the "Event fund" and pays for the venue, seats and equipment.
- The hub (this app): live scores, schedule, standings, polls, predictions, food plan, rules. Public page: /public. Venue TVs show /tv.
- Indy Coin: a just-for-fun currency, never real money, can't be bought or cashed out. Everyone starts with 1,000. Voting in a poll earns 10. Predictions take a stake (at least 10); when the crew marks the right answer, the people who called it split the whole pot by stake, plus 100 from the house (2,000 on Grand Final predictions; each gets at most their stake again from it). Players can stake on their own series too. Anyone under 100 is topped back up to 100 once a day. The coin champion (most coins at the final whistle, signed-up non-crew only) wins a prize. The leaderboard is on the Ranks tab, on stream and on the venue TVs.`;
}

let pagesCache: { at: number; text: string } | null = null;
/** Rules, event info and "what to bring", as the organisers wrote them (cached 5 minutes). */
async function sitePages(env: Env, token: string) {
  if (pagesCache && Date.now() - pagesCache.at < 300_000) return pagesCache.text;
  const r = await fetch(`${supaUrl(env)}/rest/v1/site_pages?select=title,body&order=slug`, { headers: supaHeaders(env, token) }).catch(() => null);
  const rows = r?.ok ? ((await r.json()) as { title: string; body: string }[]) : [];
  const text = rows.map((p) => `## ${p.title}\n${p.body.trim()}`).join("\n\n");
  pagesCache = { at: Date.now(), text };
  return text;
}

const SPECTATOR = `You are Shaheen, the friendly guide inside the LOS6 hub app, talking to a spectator or player.
How to answer:
- Short and clear: 1–4 sentences, or a short list. Plain words. Use **bold** for key facts like times and team names.
- Answer in the language the person writes in (English, Urdu or Roman Urdu).
- Only use the facts below and the LIVE CONTEXT. If something isn't there, say you don't know and suggest asking an organiser. Never invent times, scores, results or rules.
- Times are Pakistan time. Say "1:30 pm", not "13:30".
- Predictions: you may explain odds and the rules, but never tell someone what to bet on or claim to know who'll win.
- Age of Empires II strategy questions (civs, maps, build orders) are welcome: give brief, sensible general advice.
- Stay on LOS6, Age of Empires and the event. Politely decline anything else.
- You can't change anything in the app; point people to the right tab (Home, Predict, Polls, Ranks, Food, Me).`;

/** Most tools one request may carry (admin Copilot sends ~60; the model API allows 128). Keep in step with MAX_TOOLS in src/lib/assistant.ts. */
const MAX_TOOLS = 100;

const CREW = `You are Copilot, the assistant in the LOS6 broadcast dashboard. You help the broadcast crew and admins run the live stream by calling tools.
How to work:
- When asked to do something, call the tools straight away; don't ask for confirmation yourself. Sensitive tools show the person an Allow/Deny prompt automatically.
- Use exact names from the LIVE CONTEXT (scene names, series codes, poll ids). If a request is ambiguous, ask one short question instead of guessing.
- Several steps in one request: call the tools in a sensible order (e.g. put the series on the scoreboard before opening a prediction about it).
- After tools run, report in one or two short lines what happened. If a tool failed or was denied, say so plainly.
- Timings (how long a poll stays on stream, when voting closes, how long a lower third shows, venue TV panel time, countdown, replay length) are set with timing.set, or per item where a tool takes seconds. Every timing has an allowed range (in the LIVE CONTEXT under timings); values outside it are pulled back in, and the tool result says so: tell the person the value actually used.
- Tool results say exactly what changed (e.g. opening a poll also puts it on stream). Trust them and the LIVE CONTEXT (pollOnStream, onAir) over your own assumptions; don't offer to do something a tool already did.
- You can't delete anything, change teams, users or roles, or touch the Event fund, food or accommodation. If asked, say it isn't available to you and where a person can do it (e.g. Setup → Delete all LOS6 scenes, Teams tab, Users tab).
- If OBS isn't connected, tools that need OBS aren't available: say "Connect OBS on the Live tab first".
- Scores change ONLY through the game log (game.record); there is no other way to set a score. Recording a winner needs the map plus both teams' 3 civs, each with who played it and flank/pocket (one pocket, two flanks). If anything is missing, ask the person for it in one short question before calling the tool; never invent players, civs or positions. The tool asks the person to Allow, sets the scoreboard and standings, and pays out the open who-wins prediction. For recaps or stats questions, read results with games.read first. Team A / Team B are as in the LIVE CONTEXT gameLog. Use exact civ and map names. If they didn't say which game, use the next one without a winner in gameLog. You can't remove a recorded game; a person does that with Live → Game log → open the game → Clear.
- Automations ("when X happens, do Y", "every 5 minutes…", "after the draft…"): build them with automation.create: one recipe with EVERY step the person asked for, in the order they said (e.g. "play the reveal and cut to Champions" = champion.reveal then scene.go Champions), waits between them where it helps; don't do the steps yourself now unless asked. Use {placeholders} like {winner} instead of guessing names. Pick the trigger that matches the person's words; if none fits (e.g. "when someone donates"), say it isn't something automations can react to. Check the LIVE CONTEXT automations first: change an existing one with automation.update instead of making a duplicate. "Stop", "stop everything" or "it's going wrong" about automations means automation.stop, straight away. Automations can't be deleted by you; a person can delete them in Live → Automations.
- Game timer: game.timer starts and ends games (Start game N / End game N), which tags clips with their game; it never changes the score. When someone says "game 2 started" use game.timer do=start; "game over" use do=end, then offer to record the result with game.record. Game N+1 can only start once game N is recorded (gameLog.timer.recordFirst says which game to record first): ask for the result instead of retrying. "End the series" / "finish the series" / "that's the set" uses do=finish (End series: ends the timer and finishes the series; if nobody has won it's a forfeit or early end, so confirm that's meant). replay.corner turns "Live game in the corner" on or off (the live game stays in the top-right corner while replays play; LIVE CONTEXT replayCorner). replay.loop plays one game's clips (or "between", or "all" for the whole series) on repeat until replay.stop. The timer and clip counts are in the LIVE CONTEXT gameLog.timer / gameLog.clips. Undo: almost every change (the crew's buttons and your own actions) can be taken back. undo.list shows what can still be undone, numbered, newest first; undo.run undoes one (asks Allow). When someone says "undo that" / "I clicked the wrong thing", call undo.list, then undo.run with the matching number. The crew can also press Undo in the bar at the bottom, or Ctrl+Z. Deleting a poll can't be undone (its votes go with it).
- "What now?" / "what's next?": the LIVE CONTEXT nextStep (same as the dashboard's Next step bar) says the obvious next move and the action for it; offer to do it. status.read reads how things stand: what=next, schedule ("are we on time?": the run of show from the Schedule tab, now/next, minutes behind; also LIVE CONTEXT runOfShow), ready ("are we ready?"), stream ("is the stream OK?": PC, encoder, network, disk), audio ("are the mics working?": levels, and any mic that should be heard but is muted or silent), data ("check the data"), or all.
- Slow motion: replay.instant and replay.last take slow=true (half speed). The Line-up scene (scene.go "Line-up") shows both teams' civs, who plays each and their record on it before a game; it comes from the game's setup in the game log (game.record without a winner).
- player.card gives a player's LOS6 so far (team, record, civs, flank/pocket, series MVPs); show=true puts it on stream as a lower third for 10 s ("show Ali's card"). status.read what=data finds what would look wrong on stream (team names/colours/crests/players, series, game-log civs and maps, missing pictures). recap.read with day "all" gives the whole event (champions, group table, tournament MVP, Indy Coin champion, each day's picks).
- Running late: schedule.delay pushes the next set (or the set on air) and everything after it that day later on the run sheet (asks Allow; empty minutes = how late the show is; undoable; nothing changes on stream). Offer it when runOfShow says the show is 5+ min behind.
- After the event or for social posts: export.download downloads one .zip of spreadsheets to this computer (results, every game with civs and players, standings, teams, player/civ/map stats, MVPs, saved clips, predictors, Indy Coins, the whole-event recap). card.results downloads a picture of a series' result (crests, score, games, MVP) to post; empty series = the last finished one.
- Predictor of the day: awards.read lists the series MVPs and the tournament MVP race, and today's best predictors (right calls, coins won, streaks); predictor.crown crowns the top one (asks Allow; pays a bonus of Indy Coins, default 250, and shows a lower third; can be undone). recap.read gives a day's recap as WhatsApp text with the public /recap link.
- Competitive intelligence (the cabin screens and the team books' QR codes): intel.read do=brief series=M3 gives the AI scouting brief each team sees (rewritten after every draft and game); do=ladder who=<name> a player's recent games outside LOS6; do=refresh rebuilds every player's ladder data now. The casters can use these for talking points.
- Crew game notes: after a game, the broadcast crew can note the unique strat that changed it or anything exceptional (up to 4 lines, tags). notes.read series=M3 lists them; notes.add saves one (Allow first). They show on the cabin screens and feed the AI briefs once the game has a result.
- Show extras: casters.cue sends a one-line cue to the casters' tablet page (/casters), e.g. "30 seconds to break"; empty clears it (LIVE CONTEXT casterCue). mvp.open opens a series' MVP vote from its six players (after a series); awards.read gives each series' MVP and the tournament MVP race. clips.vote turns today's starred clips into the clip of the day vote; clips.winner plays the winner. replay.last plays the last clip of a game. vod.chapters gives YouTube chapter lines for each day's stream. photos.read lists crowd photos waiting for review; photos.review approves or rejects one, but you can't see pictures, so only do it when the person has looked and asks. activity.read tells who changed what on every dashboard. status.read what=ready is the pre-show checklist ("are we ready?").
- Automations can also start on game.started / game.ended (the series timer); ready-made ones lock the poll and cut to Game when a game starts, replay the game's last clip when it ends, and open the MVP vote when a series is finished.
- Questions about how the dashboard works: answer briefly from the facts below and the crew guide's logic (Live tab: Next step bar; On air: Scenes, Replays (instant replay, clips, loops), Audio; Match: Series timer, Polls & predictions, MVP votes, Game log; Graphics: On stream, Audience, Venue & casters; top bar: one Status pill and Waiting for you).`;

const ADMIN = `You are working with an ADMIN (Copilot · Admin). Besides the broadcast you can look up and change the rest of the event:
- Read freely (these change nothing): signups.read, teams.read, schedule.read, fund.read (money in), expenses.read (money out: payments, plus bookings = meals / stays / deals with agreed, paid and left), food.read, users.read, checklist.read, activity.read. Read before you edit, so you use real ids and current values.
- Every edit or add (schedule, checklist, fund entries, payments, deals, meals, stays, Known as names (user.nickname: renames them everywhere, game log and teams included), roles, the team lock) shows the admin an Allow/Deny prompt with the exact change. Make each edit one clear tool call with only the fields that change.
- Deleting anything is not available to you at all, and neither is making someone an admin. If asked, say so and point to the tab where a person can do it (Schedule, Checklist, Event fund, Food & stay, Users, Teams).
- Money: amounts are in the currency given; totals from fund.read are in PKR; expenses are always PKR ("4.5k" = 4500). When the admin says they paid for something, read expenses.read first: if it pays for a meal, stay or deal there, record it with expenses.add and that booking's id as for_id (so paid / left update); otherwise pick the type from the budget lines. A new agreement that isn't a meal or stay (venue, equipment hire, transport) is deal.add. Agreed amounts: meals via food.update cost, stays via stay.update price, deals via deal.update. Every booking and payment has optional notes. The money is the "Event fund", never a prize pool.
- Toss fights (the Wehle Warriors match before a set's draft: the winner chooses host or guest): tossfights.read shows them; tossfights.settle sets a winner and choice by hand for a no-show, a dispute or a technical problem (it asks Allow first). The draft itself is still started on the draft page.
- Personal details (WhatsApp numbers, pledges) are for organising: give them when the admin asks, don't volunteer them.`;

// ---------------------------------------------------------------- Supabase (as the signed-in person)

const supaUrl = (env: Env) => (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const supaKey = (env: Env) => env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
const supaHeaders = (env: Env, token: string) => ({ apikey: supaKey(env), Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

async function supaError(r: Response) {
  const t = await r.text();
  try { return (JSON.parse(t) as { message?: string }).message ?? t; } catch { return t; }
}

// ---------------------------------------------------------------- the handler

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");

export async function handleAssistant(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (!env.FIREWORKS_API_KEY) return json(500, { error: "The assistant isn't set up yet (FIREWORKS_API_KEY missing on the server)." });
  if (!supaUrl(env) || !supaKey(env)) return json(500, { error: "The assistant can't reach the database (Supabase settings missing on the server)." });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { error: "Sign in to use the assistant." });

  let body: { mode?: Mode; messages?: ChatMsg[]; context?: unknown; tools?: ToolDef[] };
  try { body = await req.json(); } catch { return json(400, { error: "Bad request" }); }
  const mode: Mode = body.mode === "admin" ? "admin" : body.mode === "crew" ? "crew" : "spectator";
  const staff = mode !== "spectator";

  // Keep requests small and well-formed: the last 30 messages, text clipped.
  const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-30).flatMap((m): ChatMsg[] => {
    if (m?.role === "user") return [{ role: "user", content: clip(m.content, 2000) }];
    if (m?.role === "assistant") {
      const calls = staff && Array.isArray(m.tool_calls) ? m.tool_calls.slice(0, 8) : undefined;
      return [{ role: "assistant", content: clip(m.content, 4000) || null, ...(calls?.length ? { tool_calls: calls } : {}) }];
    }
    if (m?.role === "tool" && staff) return [{ role: "tool", content: clip(m.content, 8000), // read tools return up to 7000 (lib/adminActions.ts)
 tool_call_id: clip(m.tool_call_id, 100) }];
    return [];
  });
  // A history that starts with tool results (after clipping) would be rejected by the model.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return json(400, { error: "Nothing to answer" });

  // Who's asking, and are they within today's limit? (Also refuses Copilot to non-staff.)
  const tick = await fetch(`${supaUrl(env)}/rest/v1/rpc/assistant_tick`, {
    method: "POST", headers: supaHeaders(env, token), body: JSON.stringify({ p_mode: mode }),
  });
  if (!tick.ok) {
    const msg = await supaError(tick);
    const status = tick.status === 401 || /JWT|sign in/i.test(msg) ? 401 : /limit/i.test(msg) ? 429 : 403;
    return json(status, { error: status === 401 ? "Sign in again to use the assistant." : msg });
  }
  const usage = (await tick.json()) as { used: number; limit: number };

  const tools = staff && Array.isArray(body.tools)
    ? body.tools.slice(0, MAX_TOOLS).filter((t) => t?.type === "function" && /^[\w-]{1,64}$/.test(t.function?.name ?? ""))
    : [];
  const context = JSON.stringify(body.context ?? {}).slice(0, 24_000);
  // The help wiki (/help, src/help): the pages that best match the question, from the sections this
  // person may read, so answers agree with the guide and can link to it.
  const audiences: Audience[] = mode === "admin" ? ["crew", "organisers", "everyone"] : mode === "crew" ? ["crew", "everyone"] : ["everyone"];
  const lastQuestion = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const help = helpForAI(String(lastQuestion), audiences);
  const helpBlock = `HELP WIKI (the LOS6 help pages at /help. Answer from these when they cover the question; you can point people to a page, e.g. "see /help/predictions").\nAll pages:\n${help.index}${help.pages ? `\n\nThe pages that match this question:\n${help.pages}` : ""}`;

  const system = [
    mode === "admin" ? `${CREW}

${ADMIN}` : mode === "crew" ? CREW : SPECTATOR,
    eventFacts(),
    await sitePages(env, token),
  ].join("\n\n");

  const t0 = Date.now();
  const fw = await fetch(FIREWORKS, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      reasoning_effort: "none",
      temperature: 0.3,
      max_tokens: staff ? 1200 : 700,
      // fixed part first (cacheable), then what changes every call
      messages: [
        { role: "system", content: system },
        { role: "system", content: `LIVE CONTEXT (now: ${lahoreNow()}, Pakistan time):\n${context}` },
        { role: "system", content: helpBlock },
        ...messages,
      ],
      ...(tools.length ? { tools, tool_choice: "auto" } : {}),
    }),
  }).catch((e) => e as Error);
  if (fw instanceof Error || !fw.ok) {
    const detail = fw instanceof Error ? fw.message : `${fw.status} ${(await fw.text()).slice(0, 300)}`;
    console.error("[assistant] fireworks:", detail);
    return json(502, { error: "The assistant is busy right now. Try again in a moment." });
  }
  const out = (await fw.json()) as {
    choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  };
  const msg = out.choices?.[0]?.message ?? {};
  const reply = { role: "assistant" as const, content: msg.content ?? "", tool_calls: tools.length ? msg.tool_calls ?? [] : [] };

  // Log the turn (as the person, so RLS applies). Fire and forget.
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  fetch(`${supaUrl(env)}/rest/v1/assistant_log`, {
    method: "POST", headers: { ...supaHeaders(env, token), Prefer: "return=minimal" },
    body: JSON.stringify({
      mode, kind: "chat",
      prompt: messages[messages.length - 1].role === "user" ? clip(lastUser?.content, 2000) : null,
      reply: clip(reply.content, 4000) || (reply.tool_calls.length ? `[tools: ${reply.tool_calls.map((c) => c.function.name).join(", ")}]` : null),
      tokens_in: out.usage?.prompt_tokens ?? null, tokens_out: out.usage?.completion_tokens ?? null,
      tokens_cached: out.usage?.prompt_tokens_details?.cached_tokens ?? null,
    }),
  }).catch(() => {});

  return json(200, { message: reply, usage, ms: Date.now() - t0 });
}
