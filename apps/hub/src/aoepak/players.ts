// aoepak.com/players: every Pakistani player as a leaderboard (ranked by the chosen game type), and a small
// "N playing now" pill that opens the games in progress. The list comes from the database (community_list:
// synced Pakistani-flag players, ones added by hand, LOS6 players); who is in a game is asked of aoe2companion
// by this browser once a minute while the page is visible (data.ts). Plain DOM, no React.

import { avatarUrl, profileUrl, splitClan, type LiveMatch, type Person } from "../lib/community";
import { ago, esc, flag, loadPeople, minsSince, watchLive, type Live } from "./data";
import "./players.css";

/** the rating columns; Empire Wars and Deathmatch take the better of 1v1 and team */
const COLS = [
  { id: "rm_1v1", label: "1v1", of: ["rm_1v1"] },
  { id: "rm_team", label: "Team", of: ["rm_team"] },
  { id: "ew", label: "Empire Wars", short: "EW", of: ["ew_1v1", "ew_team"] },
  { id: "dm", label: "Deathmatch", short: "DM", of: ["dm_1v1", "dm_team"] },
  { id: "unranked", label: "Unranked", of: ["unranked"] },
] as const;
type Col = (typeof COLS)[number]["id"];
/** what the board ranks by: one game type, or "all" = each player's best rating on any of them */
type Board = Col | "all";
const TABS: { id: Board; label: string }[] = [{ id: "all", label: "All" }, ...COLS];
const PAGE = 50;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
let people: Person[] = [];
let live: Live = { matches: [], byId: new Map(), playing: 0 };
let sortBy: "rating" | "recent" | "name" = "rating";
let board: Board = "all", query = "", only: "all" | "live" | "los6" = "all", shown = PAGE;

const rating = (p: Person, c: Board): number | null => {
  if (c === "all") return Math.max(0, ...COLS.map((x) => rating(p, x.id) ?? 0)) || null;
  const col = COLS.find((x) => x.id === c)!;
  return Math.max(0, ...col.of.map((b) => p.ratings[b]?.r ?? 0)) || null;
};
/** the column a player's best rating is in (for "all") */
const bestCol = (p: Person): Col | null => { let b: Col | null = null, v = 0; for (const c of COLS) { const r = rating(p, c.id) ?? 0; if (r > v) { v = r; b = c.id; } } return b; };
const lit = (p: Person, c: Col) => (board === "all" ? bestCol(p) === c : board === c);
const gameOf = (p: Person) => p.ids.map((id) => live.byId.get(id)).find(Boolean) ?? null;

function avatar(p: Person) {
  const src = avatarUrl(p.accounts.find((a) => a.avatar)?.avatar);
  const { name } = splitClan(p.main.name);
  return `<span class="lb-av">${src ? `<img src="${esc(src)}" alt="" loading="lazy" width="42" height="42" />` : `<span>${esc(name.slice(0, 1).toUpperCase())}</span>`}</span>`;
}

// ---------------------------------------------------------------- the board
function renderBoards() {
  const el = $("lb-boards"); if (!el) return;
  el.innerHTML = TABS.map((c) => {
    const n = people.filter((p) => rating(p, c.id)).length;
    return `<button type="button" role="tab" data-board="${c.id}" aria-selected="${board === c.id}">${esc(c.label)}<small>${n}</small></button>`;
  }).join("");
  el.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => { board = b.dataset.board as Board; shown = PAGE; renderBoards(); renderTable(); }));
}

function renderTable() {
  const box = $("lb"); if (!box) return;
  const q = query.trim().toLowerCase();
  // rank among everyone rated on this board (searching or filtering keeps each player's real rank)
  const rated = people.filter((p) => rating(p, board)).sort((a, b) => rating(b, board)! - rating(a, board)! || a.main.name.localeCompare(b.main.name));
  const rank = new Map(rated.map((p, i) => [p, i + 1]));
  const unrated = people.filter((p) => !rating(p, board)).sort((a, b) => (b.last_match ?? "").localeCompare(a.last_match ?? ""));
  const keep = (p: Person) => (!q || p.accounts.some((a) => a.name.toLowerCase().includes(q))) && (only !== "live" || !!gameOf(p)) && (only !== "los6" || p.los6);
  // rating order (rated first), or by last game played (whoever is in a game first: most active on top), or by name
  const list = (sortBy === "rating" ? [...rated, ...unrated]
    : [...people].sort(sortBy === "name"
      ? (a, b) => splitClan(a.main.name).name.localeCompare(splitClan(b.main.name).name, undefined, { sensitivity: "base" })
      : (a, b) => Number(!!gameOf(b)) - Number(!!gameOf(a)) || (b.last_match ?? "").localeCompare(a.last_match ?? ""))).filter(keep);
  const count = $("lb-count"); if (count) count.textContent = `${list.length} player${list.length === 1 ? "" : "s"}`;
  const more = $("lb-more");
  if (!list.length) {
    box.innerHTML = `<p class="lb-empty">${q ? "Nobody by that name." : only === "live" ? "Nobody is in a game right now." : "Nobody here yet."}</p>`;
    if (more) more.hidden = true;
    return;
  }
  const head = `<div class="lb-row lb-head${board === "all" ? " is-all" : ""}" role="row"><span class="lb-hn" title="Position in this list">#</span><span class="lb-hrank">Rank</span><span>Player</span>${COLS.map((c) => `<span class="lb-hr${c.id === board ? " is-board" : ""}">${esc("short" in c ? c.short : c.label)}</span>`).join("")}<span class="lb-hbest">Best</span><span class="lb-hl">Last game</span></div>`;
  let sepDone = false;
  const rows = list.slice(0, shown).map((p, i) => {
    const r = rank.get(p);
    const sep = sortBy === "rating" && !r && !sepDone && rated.some(keep) ? ((sepDone = true), `<div class="lb-sep">${board === "all" ? "No rating yet" : `No ${esc(COLS.find((c) => c.id === board)!.label)} rating`}</div>`) : "";
    const { clan, name } = splitClan(p.main.name);
    const g = gameOf(p);
    const sub = g
      ? `<small class="lb-now"><span class="live"></span>In a game · ${esc(g.mapName ?? "")}</small>`
      : `<small>${flag(p.main.country)}${clan ? ` [${esc(clan)}]` : ""}${p.accounts.length > 1 ? ` · ${p.accounts.length} accounts` : ""}</small>`;
    return `${sep}<a class="lb-row${g ? " is-live" : ""}" role="row" href="${esc(profileUrl(p.main.profile_id))}" target="_blank" rel="noopener">
      <span class="lb-n">${i + 1}</span>
      <span class="lb-rank${r && r <= 3 ? ` r${r}` : ""}">${r ?? "–"}</span>
      <span class="lb-player">${avatar(p)}<span class="lb-name"><b>${esc(name)}${p.los6 ? `<span class="lb-los6" title="Playing LOS6">LOS6</span>` : ""}</b>${sub}</span></span>
      ${COLS.map((c) => { const v = rating(p, c.id); return `<span class="lb-r${lit(p, c.id) ? " is-board" : ""}${v ? "" : " none"}">${v ?? "–"}${board === "all" ? `<small>${esc("short" in c ? c.short : c.label)}</small>` : ""}</span>`; }).join("")}${board === "all" && !bestCol(p) ? `<span class="lb-r is-board none lb-only-narrow">–</span>` : ""}
      <span class="lb-last">${g ? "now" : esc(ago(p.last_match))}</span>
    </a>`;
  }).join("");
  box.innerHTML = head + rows;
  box.classList.toggle("is-all", board === "all");
  if (more) { more.hidden = list.length <= shown; more.textContent = `Show all ${list.length}`; }
}

// ---------------------------------------------------------------- playing now
function renderLive() {
  const wrap = $("lv"), n = $("lv-n"), listEl = $("lv-list");
  if (!wrap || !n || !listEl) return;
  wrap.hidden = false;
  wrap.classList.remove("is-loading");
  wrap.classList.toggle("is-zero", live.playing === 0);
  n.textContent = String(live.playing);
  document.querySelectorAll<HTMLElement>("[data-live-count]").forEach((el) => (el.textContent = String(live.playing)));
  document.querySelectorAll<HTMLElement>("[data-live-wrap]").forEach((el) => el.toggleAttribute("hidden", live.playing === 0));
  const sideN = $("lv-side-n"); if (sideN) sideN.textContent = String(live.playing);
  const sideList = $("lv-side-list");
  if (!live.matches.length) {
    const none = `<p class="lv-none">Nobody from the list is in a game right now. Evenings are busiest.</p>`;
    listEl.innerHTML = none; if (sideList) sideList.innerHTML = none;
    return;
  }
  const ours = new Set(people.flatMap((p) => p.ids));
  // our players' flags from the list (a game's own data sometimes has none)
  const country = new Map(people.flatMap((p) => p.accounts.map((a) => [a.profile_id, a.country] as const)));
  const side = (t: LiveMatch["teams"][number]) => `<div class="lv-side">${t.players.map((pl) => {
    const mine = ours.has(pl.profileId);
    const { name } = splitClan(pl.name ?? "?");
    return `<a class="lv-p${mine ? " is-ours" : ""}" href="${esc(profileUrl(pl.profileId))}" target="_blank" rel="noopener">${pl.civImageUrl ? `<img src="${esc(pl.civImageUrl)}" alt="" width="20" height="20" loading="lazy" />` : "<i></i>"}<span>${flag(pl.country ?? country.get(pl.profileId))} ${esc(name)}</span>${pl.rating ? `<small>${esc(pl.rating)}</small>` : ""}</a>`;
  }).join("")}</div>`;
  listEl.innerHTML = live.matches.map((m) => `<article class="lv-m">
    <div class="lv-m-top">${m.mapImageUrl ? `<img src="${esc(m.mapImageUrl)}" alt="" width="34" height="34" loading="lazy" />` : ""}<div><b>${esc(m.mapName ?? "Custom map")}</b><span>${esc(m.leaderboardName ?? "Lobby")} · ${minsSince(m.started)} min</span></div><a class="lv-watch" href="aoe2de://1/${esc(m.matchId)}" title="Watch this game live in Age of Empires II: DE (opens the game; it needs to be installed)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.4 1.5 12c1.2 2.6 5 7 10.5 7s9.3-4.4 10.5-7C21.3 9.4 17.5 5 12 5zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2.3a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z"/></svg>Spectate</a></div>
    ${m.teams.filter((t) => t.players?.length).map(side).join(`<span class="lv-vs">vs</span>`)}
  </article>`).join("");
  if (sideList) sideList.innerHTML = listEl.innerHTML;
}

function openPanel(open: boolean) {
  const panel = $("lv-panel"), pill = $("lv-pill");
  if (!panel || !pill) return;
  panel.hidden = !open;
  pill.setAttribute("aria-expanded", String(open));
}

async function start() {
  try { people = await loadPeople(); }
  catch { const b = $("lb"); if (b) b.innerHTML = `<p class="lb-empty">Couldn't load the players. Refresh to try again.</p>`; return; }
  const total = $("lb-total"); if (total) total.textContent = `${people.length} Pakistani players`;
  renderBoards(); renderTable();
  watchLive(people, (l) => { live = l; renderLive(); renderTable(); }, 60_000, () => {
    // the first check failed (aoe2companion busy): no pill, and say so in the sidebar; the next round tries again
    const w = $("lv"); if (!w?.classList.contains("is-loading")) return;
    w.hidden = true;
    const n = $("lv-side-n"); if (n) n.textContent = "";
    const l = $("lv-side-list"); if (l) l.innerHTML = `<p class="lv-none">Couldn't check right now; trying again in a minute.</p>`;
  });

  $<HTMLInputElement>("lb-q")?.addEventListener("input", (e) => { query = (e.target as HTMLInputElement).value; shown = PAGE; renderTable(); });
  document.querySelectorAll<HTMLButtonElement>("[data-only]").forEach((b) => b.addEventListener("click", () => {
    only = b.dataset.only as typeof only; shown = PAGE;
    document.querySelectorAll<HTMLButtonElement>("[data-only]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderTable();
  }));
  $<HTMLSelectElement>("lb-sort")?.addEventListener("change", (e) => { sortBy = (e.target as HTMLSelectElement).value as typeof sortBy; shown = PAGE; renderTable(); });
  $("lb-more")?.addEventListener("click", () => { shown = Infinity; renderTable(); });
  $("lb-copy")?.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    try { await navigator.clipboard.writeText(b.dataset.name ?? ""); b.textContent = "Copied"; } catch { b.textContent = b.dataset.name ?? ""; }
    setTimeout(() => (b.textContent = "Copy username"), 2000);
  });
  $("lv-pill")?.addEventListener("click", () => openPanel(Boolean($("lv-panel")?.hidden ?? true)));
  $("lv-x")?.addEventListener("click", () => openPanel(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") openPanel(false); });
}
start();
