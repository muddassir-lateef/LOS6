// aoepak.com/players: every Pakistani player as a leaderboard (ranked by the chosen game type), a "playing now"
// list (sidebar on wide screens, a pill + panel on small ones) and a card per player. The list comes from the
// database (community_list: synced Pakistani-flag players, ones added by hand, LOS6 players); who is in a game is asked of aoe2companion by this browser once
// a minute while the page is visible, or on Refresh (data.ts). Plain DOM, no React.

import { avatarUrl, BOARDS, getJson, limitedFor, RateLimited, waitText, profileUrl, recentMatches, splitClan, type LiveMatch, type Match, type Person } from "../lib/community";
import { ago, esc, flag, lastSync, loadPeople, maybeSignedIn, minsSince, watchLive, type Live } from "./data";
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
let live: Live = { matches: [], byId: new Map(), playing: 0, lastSeen: new Map(), checkedAt: 0 };
let sortBy: "rating" | "peak" | "recent" | "name" = "rating";
let board: Board = "all", query = "", only: "all" | "live" | "los6" = "all", shown = PAGE;
let checking = true;
/** why the last check of who is playing failed (shown above the games until a check works again) */
let liveNote = "";

const rating = (p: Person, c: Board): number | null => {
  if (c === "all") return Math.max(0, ...COLS.map((x) => rating(p, x.id) ?? 0)) || null;
  const col = COLS.find((x) => x.id === c)!;
  return Math.max(0, ...col.of.map((b) => p.ratings[b]?.r ?? 0)) || null;
};
/** the highest 1v1 rating ever, across the player's accounts (aoe2companion's peak; a sync never lowers it) */
const peak1v1 = (p: Person): number | null => Math.max(0, ...p.accounts.map((a) => a.ratings?.rm_1v1?.max ?? a.ratings?.rm_1v1?.r ?? 0)) || null;
/** the column a player's best rating is in (for "all") */
const bestCol = (p: Person): Col | null => { let b: Col | null = null, v = 0; for (const c of COLS) { const r = rating(p, c.id) ?? 0; if (r > v) { v = r; b = c.id; } } return b; };
const lit = (p: Person, c: Col) => (board === "all" ? bestCol(p) === c : board === c);
const gameOf = (p: Person) => p.ids.map((id) => live.byId.get(id)).find(Boolean) ?? null;
/** last game: the list's (as of the last sync), or a newer one this page has seen since */
const lastOf = (p: Person) => p.ids.reduce<string | null>((m, id) => { const s = live.lastSeen.get(id); return s && (!m || s > m) ? s : m; }, p.last_match);
function avatar(p: Person, size = 42) {
  const src = avatarUrl(p.accounts.find((a) => a.avatar)?.avatar);
  const { name } = splitClan(p.main.name);
  return `<span class="lb-av">${src ? `<img src="${esc(src)}" alt="" loading="lazy" width="${size}" height="${size}" />` : `<span>${esc(name.slice(0, 1).toUpperCase())}</span>`}</span>`;
}
const ICON_COPY = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h10a3 3 0 0 1 3 3v10h-2V6a1 1 0 0 0-1-1H8V3zm-3 4h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zm0 2v11h10V9H5z"/></svg>`;
const ICON_EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.4 1.5 12c1.2 2.6 5 7 10.5 7s9.3-4.4 10.5-7C21.3 9.4 17.5 5 12 5zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2.3a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z"/></svg>`;
const ICON_OUT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14V3zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg>`;
const spectate = (m: LiveMatch) => `<a class="lv-watch" href="aoe2de://1/${esc(m.matchId)}" title="Watch this game live in Age of Empires II: DE (opens the game; it needs to be installed)">${ICON_EYE}Spectate</a>`;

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
  const unrated = people.filter((p) => !rating(p, board)).sort((a, b) => (lastOf(b) ?? "").localeCompare(lastOf(a) ?? ""));
  const keep = (p: Person) => (!q || p.accounts.some((a) => a.name.toLowerCase().includes(q))) && (only !== "live" || !!gameOf(p)) && (only !== "los6" || p.los6);
  // rating order (rated first); last game played (whoever is in a game first); name
  const recent = (a: Person, b: Person) => Number(!!gameOf(b)) - Number(!!gameOf(a)) || (lastOf(b) ?? "").localeCompare(lastOf(a) ?? "");
  const byPeak = (a: Person, b: Person) => (peak1v1(b) ?? 0) - (peak1v1(a) ?? 0) || a.main.name.localeCompare(b.main.name);
  const list = (sortBy === "rating" ? [...rated, ...unrated]
    : sortBy === "peak" ? [...people].sort(byPeak)
    : [...people].sort(sortBy === "name" ? (a, b) => splitClan(a.main.name).name.localeCompare(splitClan(b.main.name).name, undefined, { sensitivity: "base" })
      : recent)).filter(keep);
  const count = $("lb-count"); if (count) count.textContent = `${list.length} player${list.length === 1 ? "" : "s"}`;
  const more = $("lb-more");
  if (!list.length) {
    box.innerHTML = `<p class="lb-empty">${q ? "Nobody by that name." : only === "live" ? "Nobody is in a game right now." : "Nobody here yet."}</p>`;
    if (more) more.hidden = true;
    return;
  }
  const head = `<div class="lb-row lb-head${board === "all" ? " is-all" : ""}" role="row"><span class="lb-hn" title="Position in this list">#</span><span class="lb-hrank">Rank</span><span>Player</span>${COLS.map((c) => `<span class="lb-hr${c.id === board ? " is-board" : ""}">${esc("short" in c ? c.short : c.label)}</span>${c.id === "rm_1v1" ? `<span class="lb-hpk${sortBy === "peak" ? " is-sort" : ""}" title="The highest 1v1 rating this player has ever had">1v1 peak</span>` : ""}`).join("")}<span class="lb-hbest">Best</span><span class="lb-hl">Last game</span></div>`;
  let sepDone = false;
  const rows = list.slice(0, shown).map((p, i) => {
    const r = rank.get(p);
    const sep = sortBy === "rating" && !r && !sepDone && rated.some(keep) ? ((sepDone = true), `<div class="lb-sep">${board === "all" ? "No rating yet" : `No ${esc(COLS.find((c) => c.id === board)!.label)} rating`}</div>`) : "";
    const { clan, name } = splitClan(p.main.name);
    const g = gameOf(p);
    const pk = peak1v1(p);
    const sub = g
      ? `<small class="lb-now"><span class="live"></span>In a game · ${esc(g.mapName ?? "")}</small>`
      : `<small>${flag(p.main.country)}${clan ? ` [${esc(clan)}]` : ""}${p.accounts.length > 1 ? ` · ${p.accounts.length} accounts` : ""}</small>`;
    return `${sep}<a class="lb-row${g ? " is-live" : ""}" role="row" href="${esc(profileUrl(p.main.profile_id))}" data-person="${p.main.profile_id}" target="_blank" rel="noopener">
      <span class="lb-n">${i + 1}</span>
      <span class="lb-rank${r && r <= 3 ? ` r${r}` : ""}">${r ?? "–"}</span>
      <span class="lb-player">${avatar(p)}<span class="lb-name"><b>${esc(name)}${p.los6 ? `<span class="lb-los6" title="Playing LOS6">LOS6</span>` : ""}</b>${sub}</span></span>
      ${COLS.map((c) => { const v = rating(p, c.id); return `<span class="lb-r${lit(p, c.id) ? " is-board" : ""}${v ? "" : " none"}">${v ?? "–"}${board === "all" ? `<small>${esc("short" in c ? c.short : c.label)}</small>` : ""}${c.id === "rm_1v1" && board === "rm_1v1" && pk ? `<small class="lb-pk-narrow">peak ${pk}</small>` : ""}</span>${c.id === "rm_1v1" ? `<span class="lb-pk${pk ? "" : " none"}${sortBy === "peak" ? " is-sort" : ""}"${pk && v && pk > v ? ` title="${pk - v} below their peak"` : ""}>${pk ?? "–"}</span>` : ""}`; }).join("")}${board === "all" && !bestCol(p) ? `<span class="lb-r is-board none lb-only-narrow">–</span>` : ""}
      <span class="lb-last">${g ? "now" : esc(ago(lastOf(p)))}</span>
    </a>`;
  }).join("");
  box.innerHTML = head + rows;
  box.classList.toggle("is-all", board === "all");
  if (more) { more.hidden = list.length <= shown; more.textContent = `Show all ${list.length}`; }
}

// ---------------------------------------------------------------- playing now
function renderChecked() {
  const t = checking ? "Checking…" : liveNote && limitedFor() ? `Paused for ${waitText(limitedFor())}` : live.checkedAt ? `Updated ${Math.round((Date.now() - live.checkedAt) / 60_000) < 1 ? "just now" : `${Math.round((Date.now() - live.checkedAt) / 60_000)} min ago`}` : "updates every minute";
  document.querySelectorAll<HTMLElement>("[data-checked]").forEach((el) => (el.textContent = t));
  document.querySelectorAll<HTMLButtonElement>("[data-refresh]").forEach((b) => { b.disabled = checking; b.classList.toggle("is-busy", checking); });
}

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
  renderChecked();
  const warn = liveNote ? `<p class="lv-warn">${esc(liveNote)}</p>` : "";
  if (!live.matches.length) {
    const none = warn + (live.checkedAt ? `<p class="lv-none">Nobody from the list is in a game right now. Evenings are busiest.</p>` : "");
    listEl.innerHTML = none; if (sideList) sideList.innerHTML = none;
    return;
  }
  const ours = new Map(people.flatMap((p) => p.ids.map((id) => [id, p] as const)));
  // our players' flags from the list (a game's own data sometimes has none)
  const country = new Map(people.flatMap((p) => p.accounts.map((a) => [a.profile_id, a.country] as const)));
  const side = (t: LiveMatch["teams"][number]) => `<div class="lv-side">${t.players.map((pl) => {
    const mine = ours.get(pl.profileId);
    const { name } = splitClan(pl.name ?? "?");
    return `<a class="lv-p${mine ? " is-ours" : ""}" href="${esc(profileUrl(pl.profileId))}"${mine ? ` data-person="${mine.main.profile_id}"` : ""} target="_blank" rel="noopener">${pl.civImageUrl ? `<img src="${esc(pl.civImageUrl)}" alt="" width="20" height="20" loading="lazy" />` : "<i></i>"}<span>${flag(pl.country ?? country.get(pl.profileId))} ${esc(name)}</span>${pl.rating ? `<small>${esc(pl.rating)}</small>` : ""}</a>`;
  }).join("")}</div>`;
  listEl.innerHTML = warn + live.matches.map((m) => `<article class="lv-m">
    <div class="lv-m-top">${m.mapImageUrl ? `<img src="${esc(m.mapImageUrl)}" alt="" width="34" height="34" loading="lazy" />` : ""}<div><b>${esc(m.mapName ?? "Custom map")}</b><span>${esc(m.leaderboardName ?? "Lobby")} · ${minsSince(m.started)} min</span></div>${spectate(m)}</div>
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

// ---------------------------------------------------------------- a player's card
type ProfileLb = { leaderboardId: string; leaderboardName?: string; rating: number; maxRating?: number | null; games?: number | null; wins?: number | null; losses?: number | null; streak?: number | null; rank?: number | null; rankCountry?: number | null; lastMatchTime?: string | null };
type Extra = { boards: Map<string, ProfileLb>; matches: Match[] };
const extra = new Map<number, Promise<Extra>>();
const got = new Map<number, Extra>();   // the ones back already
let cardFor: Person | null = null;
let cardError = "";

/** the extra stats (win rates, streaks, recent games) are asked of aoe2companion when a card opens: 2 requests */
function loadExtra(p: Person) {
  if (!extra.has(p.main.profile_id)) {
    const job = (async () => {
      const [prof, matches] = await Promise.all([
        getJson<{ leaderboards?: ProfileLb[] }>(`/profiles/${p.main.profile_id}`),
        recentMatches(p.ids.slice(0, 60)),
      ]);
      const x = { boards: new Map((prof.leaderboards ?? []).map((l) => [l.leaderboardId, l])), matches };
      got.set(p.main.profile_id, x);
      return x;
    })();
    job.catch(() => extra.delete(p.main.profile_id));   // try again next time it opens
    extra.set(p.main.profile_id, job);
  }
  return extra.get(p.main.profile_id)!;
}

function cardHtml(p: Person, x?: Extra | "failed") {
  const { clan, name } = splitClan(p.main.name);
  const g = gameOf(p);
  const best = bestCol(p);
  const total = p.accounts.reduce((s, a) => s + (a.games ?? 0), 0);
  const loading = `<p class="pc-wait"><span class="spin"></span> Asking aoe2companion…</p>`;
  const failed = `<p class="pc-wait pc-bad">${esc(cardError || "Couldn't reach aoe2companion just now.")} The rest of the card is from our list.</p>`;
  const data = x && x !== "failed" ? x : null;
  const pend = x === "failed" ? "–" : "…";   // waiting for aoe2companion, or it didn't answer

  const ratings = BOARDS.filter((b) => p.ratings[b.id]?.r).map((b) => {
    const r = p.ratings[b.id], l = data?.boards.get(b.id);
    const wl = l && (l.wins ?? 0) + (l.losses ?? 0) ? `${Math.round((100 * (l.wins ?? 0)) / ((l.wins ?? 0) + (l.losses ?? 0)))}%` : "–";
    const st = l?.streak ? `<span class="${l.streak > 0 ? "pc-win" : "pc-loss"}">${l.streak > 0 ? `W${l.streak}` : `L${-l.streak}`}</span>` : "–";
    return `<tr><th>${esc(b.short)}</th><td class="pc-big">${l?.rating ?? r.r}</td><td>${l?.maxRating ?? r.max ?? "–"}</td><td>${l?.games ?? r.games ?? "–"}</td><td>${data ? wl : pend}</td><td>${data ? st : pend}</td><td>${data ? (l?.rankCountry ? `#${l.rankCountry}` : "–") : pend}</td></tr>`;
  }).join("");

  const mine = new Set(p.ids);
  const games = (data?.matches ?? []).filter((m) => m.finished || !m.abandoned).slice(0, 10);
  const civs = new Map<string, { n: number; img: string | null }>();
  for (const m of data?.matches ?? []) for (const t of m.teams ?? []) for (const pl of t.players ?? []) if (mine.has(pl.profileId) && pl.civName) {
    const c = civs.get(pl.civName) ?? { n: 0, img: pl.civImageUrl }; c.n++; civs.set(pl.civName, c);
  }
  const gameRow = (m: Match) => {
    const me = m.teams.flatMap((t) => t.players).find((pl) => mine.has(pl.profileId));
    const inProgress = !m.finished && !m.abandoned;
    const res = inProgress ? `<span class="pc-res is-live">Live</span>` : me?.won === true ? `<span class="pc-res pc-win">W</span>` : me?.won === false ? `<span class="pc-res pc-loss">L</span>` : `<span class="pc-res">–</span>`;
    const size = m.teams.length > 2 ? `${m.teams.reduce((n, t) => n + t.players.length, 0)}-player FFA` : m.teams.map((t) => t.players.length).join("v");
    return `<li>${res}${m.mapImageUrl ? `<img class="pc-map" src="${esc(m.mapImageUrl)}" alt="" width="28" height="28" loading="lazy" />` : `<i class="pc-map"></i>`}<span class="pc-g"><b>${esc(m.mapName ?? "Custom map")}</b><small>${esc(size)} · ${esc(m.leaderboardName ?? "Lobby")}</small></span>${me?.civImageUrl ? `<img class="pc-civ" src="${esc(me.civImageUrl)}" alt="" title="${esc(me.civName ?? "")}" width="22" height="22" loading="lazy" />` : ""}<span class="pc-civn">${esc(me?.civName ?? "")}</span><span class="pc-diff${(me?.ratingDiff ?? 0) > 0 ? " pc-win" : (me?.ratingDiff ?? 0) < 0 ? " pc-loss" : ""}">${me?.ratingDiff ? `${me.ratingDiff > 0 ? "+" : ""}${me.ratingDiff}` : ""}</span><small class="pc-when">${inProgress ? `${minsSince(m.started)} min` : esc(ago(m.started))}</small></li>`;
  };
  const recentWl = (() => {
    let wn = 0, ln = 0;
    for (const m of data?.matches ?? []) { const me = m.teams.flatMap((t) => t.players).find((pl) => mine.has(pl.profileId)); if (me?.won === true) wn++; else if (me?.won === false) ln++; }
    return wn + ln ? `${wn}–${ln}` : "–";
  })();

  return `
  <button type="button" class="pc-x" data-close aria-label="Close">×</button>
  <header class="pc-head${g ? " is-live" : ""}">
    ${avatar(p, 72)}
    <div class="pc-who">
      <div class="pc-name"><h2 id="pc-title">${esc(name)}</h2><button type="button" class="pc-copy" data-copy="${esc(p.main.name)}" title="Copy name">${ICON_COPY}<span>Copy name</span></button></div>
      <p class="pc-sub">${flag(p.main.country)}${clan ? `<span>[${esc(clan)}]</span>` : ""}${p.los6 ? `<span class="lb-los6" title="Playing LOS6">LOS6</span>` : ""}<span class="pc-id">ID ${p.main.profile_id}</span></p>
      ${g ? `<p class="pc-now"><span class="pc-now-t"><span class="live"></span>In a game now · ${esc(g.mapName ?? "")} · ${minsSince(g.started)} min</span>${spectate(g)}</p>` : `<p class="pc-last">Last game ${esc(ago(lastOf(p)) || "unknown")}</p>`}
    </div>
  </header>
  <div class="pc-actions">
    <a class="btn btn-sm btn-main" href="${esc(profileUrl(p.main.profile_id))}" target="_blank" rel="noopener">${ICON_OUT}Open on aoe2companion</a>
    <button type="button" class="btn btn-sm" data-copy="${esc(profileUrl(p.main.profile_id))}">${ICON_COPY}<span>Copy profile link</span></button>
  </div>
  <div class="pc-stats">
    <div><b>${best ? rating(p, best) : "–"}</b><span>Best rating${best ? ` · ${esc(COLS.find((c) => c.id === best)!.label)}` : ""}</span></div>
    <div><b>${g ? "Now" : esc(ago(lastOf(p)) || "–")}</b><span>Last game</span></div>
    <div><b>${data ? recentWl : pend}</b><span>Last ${data?.matches.length || 20} games W–L</span></div>
    <div><b>${total ? total.toLocaleString("en") : "–"}</b><span>Games in total</span></div>
  </div>
  ${ratings ? `<h3>Ratings</h3><div class="pc-scroll"><table class="pc-table"><thead><tr><th></th><th>Now</th><th>Peak</th><th>Games</th><th>Win</th><th>Streak</th><th title="Rank among Pakistani players on aoe2companion">In PK</th></tr></thead><tbody>${ratings}</tbody></table></div>` : ""}
  ${civs.size ? `<h3>Favourite civs <small>recent games</small></h3><div class="pc-civs">${[...civs].sort((a, b) => b[1].n - a[1].n).slice(0, 5).map(([c, v]) => `<span>${v.img ? `<img src="${esc(v.img)}" alt="" width="20" height="20" loading="lazy" />` : ""}${esc(c)} <b>${v.n}</b></span>`).join("")}</div>` : ""}
  <h3>Recent games</h3>
  ${x === "failed" ? failed : !data ? loading : games.length ? `<ul class="pc-games">${games.map(gameRow).join("")}</ul>` : `<p class="pc-wait">No recent games.</p>`}
  <h3>Accounts <small>${p.accounts.length}</small></h3>
  <ul class="pc-accs">${p.accounts.map((a, i) => `<li>
    <span class="pc-acc">${flag(a.country)}<b>${esc(a.name)}</b>${i === 0 && p.accounts.length > 1 ? `<em>main</em>` : ""}<small>ID ${a.profile_id}${a.games ? ` · ${a.games.toLocaleString("en")} games` : ""}${a.last_match ? ` · last game ${esc(ago(a.last_match))}` : ""}</small></span>
    <button type="button" class="pc-icon" data-copy="${esc(a.name)}" title="Copy name">${ICON_COPY}</button>
    <a class="pc-icon" href="${esc(profileUrl(a.profile_id))}" target="_blank" rel="noopener" title="Open on aoe2companion">${ICON_OUT}</a>
  </li>`).join("")}</ul>`;
}

function renderCard(x?: Parameters<typeof cardHtml>[1]) {
  const box = $("pc-box"); if (!box || !cardFor) return;
  const y = box.scrollTop;
  box.innerHTML = cardHtml(cardFor, x);
  box.scrollTop = y;
}

function openCard(p: Person) {
  const wrap = $("pc"); if (!wrap) return;
  cardFor = p;
  wrap.hidden = false;
  document.body.classList.add("pc-open");
  renderCard();
  $("pc-box")!.scrollTop = 0;
  history.replaceState(null, "", `#${p.main.profile_id}`);
  loadExtra(p).then((x) => { if (cardFor === p) renderCard(x); }, (e: Error) => { cardError = e.message; if (cardFor === p) renderCard("failed"); });
  ($("pc-box")?.querySelector(".pc-x") as HTMLElement | null)?.focus();
}
function closeCard() {
  const wrap = $("pc"); if (!wrap || wrap.hidden) return;
  wrap.hidden = true; cardFor = null;
  document.body.classList.remove("pc-open");
  history.replaceState(null, "", location.pathname + location.search);
}

async function copy(btn: HTMLElement, text: string) {
  const label = btn.querySelector("span");
  const was = label?.textContent;
  try { await navigator.clipboard.writeText(text); } catch { return; }
  btn.classList.add("is-done");
  if (label) label.textContent = "Copied";
  setTimeout(() => { btn.classList.remove("is-done"); if (label && was) label.textContent = was; }, 1500);
}

// ---------------------------------------------------------------- refresh / sync
let byMain = new Map<number, Person>();
let watcher: ReturnType<typeof watchLive> | null = null;
let syncedAt: string | null = null;
/** the admin side, loaded only when an admin or crew is signed in to the hub in this browser */
let admin: typeof import("./adminSync") | null = null;
let busy: AbortController | null = null;

function setPeople(list: Person[]) {
  people = list;
  byMain = new Map(people.flatMap((p) => p.ids.map((id) => [id, p] as const)));
  const total = $("lb-total"); if (total) total.textContent = `${people.length} Pakistani players`;
  renderBoards(); renderTable();
}

function startWatch() {
  watcher?.stop();
  checking = true; renderChecked();
  watcher = watchLive(people, (l) => { live = l; checking = false; liveNote = ""; renderLive(); renderTable(); if (cardFor) renderCard(got.get(cardFor.main.profile_id)); }, 60_000, (e) => {
    checking = false;
    // say why, in words, and keep showing the last games we had; the next round tries again
    liveNote = e instanceof RateLimited
      ? `${e.message} What's shown is from the last check; it carries on by itself.`
      : "Couldn't reach aoe2companion just now (your connection, or theirs). Trying again in a minute.";
    const n = $("lv-side-n"); if (n && !live.checkedAt) n.textContent = "";
    renderLive();
    const wr = $("lv"); if (wr && !live.checkedAt) wr.hidden = true;   // nothing to show in the pill yet
  });
}

/** the line under the tools: when the stats were synced, or what the sync is doing */
function syncLine(text?: string, kind: "" | "is-busy" | "is-bad" = "") {
  const el = $("lb-synced"); if (!el) return;
  el.className = `lb-synced ${kind}`;
  el.textContent = text ?? (syncedAt ? `Ratings synced from aoe2companion ${ago(syncedAt)}. Sync everything gets the latest; who is playing updates every minute.` : "");
}

function setButton(running: boolean) {
  const b = $("lb-sync"); if (!b) return;
  b.classList.toggle("is-busy", running);
  const label = b.querySelector("span");
  if (label) label.textContent = running ? (busyLocal ? "Stop" : "Syncing…") : "Sync everything";
  b.title = "Get the latest ratings from aoe2companion for every Pakistani player (up to a minute), then reload the list and check who is playing";
}

/** the server's answer to "Sync everything" (server/communitySync.ts) */
type SyncReply = { ok?: boolean; found?: number; new?: number; complete?: boolean; fresh?: boolean; synced_at?: string | null; running?: boolean; error?: string; setup?: boolean };
/** true while an admin's own browser sync runs (that one can be stopped) */
let busyLocal = false;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sync everything, for anyone: the server gets the latest ratings from aoe2companion and saves them (at most
 * once every 10 minutes; a press sooner just reloads), then the list reloads and who is playing is checked.
 * If the server isn't set up yet, an admin's browser does the sync itself (as before).
 */
async function refreshAll() {
  if (busy) { if (busyLocal) busy.abort(); return; }
  busy = new AbortController();
  setButton(true);
  let note: string | undefined, bad = false;
  try {
    syncLine("Getting the latest ratings from aoe2companion… (up to a minute)", "is-busy");
    let r: SyncReply;
    try {
      const res = await fetch("/api/community-sync", { method: "POST" });
      r = (await res.json().catch(() => ({ error: `the server answered ${res.status}` }))) as SyncReply;
    } catch { r = { error: "couldn't reach the server" }; }
    if (r.running) {
      // someone else pressed it a moment ago: wait for theirs to finish (up to about a minute)
      syncLine("Someone else is syncing right now; waiting for it…", "is-busy");
      const was = await lastSync();
      for (let i = 0; i < 14 && (await lastSync()) === was; i++) await pause(5000);
    } else if (r.fresh) {
      note = `Ratings were synced ${ago(r.synced_at) || "a moment ago"}, so they're already up to date (a sync runs at most every 10 minutes).`;
    } else if (r.ok) {
      note = `Synced ${r.found} players${r.new ? ` (${r.new} new)` : ""}${r.complete === false ? "; aoe2companion was slow, so the rarer game types update on the next sync" : ""}.`;
    } else if (admin && r.setup) {
      // the server can't sync yet: an admin's browser does it
      busyLocal = true; setButton(true);
      syncLine("Starting the sync…", "is-busy");
      const x = await admin.syncCommunity({ onProgress: (t) => syncLine(t, "is-busy"), signal: busy.signal });
      note = `Synced: ${x.found} players with the Pakistani flag (${x.new} new).`;
    } else {
      note = `Couldn't sync: ${r.error ?? "unknown error"}. The list below is from the last sync.`; bad = true;
    }
    const [list, at] = await Promise.all([loadPeople(), lastSync()]);
    syncedAt = at;
    setPeople(list);
    startWatch();
    syncLine(note && `${note} ${bad ? "" : `Who is playing updates every minute.`}`.trim(), bad ? "is-bad" : "");
  } catch (e) {
    syncLine((e as Error).name === "AbortError" ? "Stopped. What was synced is saved; Sync everything again to finish."
      : e instanceof RateLimited ? `${e.message} What was synced before that is saved; Sync everything again then to finish.`
      : `Couldn't refresh: ${(e as Error).message}`, "is-bad");
    try { setPeople(await loadPeople()); startWatch(); } catch { /* keep what's shown */ }
  } finally { busy = null; busyLocal = false; setButton(false); }
}

// ---------------------------------------------------------------- start
async function start() {
  try { setPeople(await loadPeople()); }
  catch { const b = $("lb"); if (b) b.innerHTML = `<p class="lb-empty">Couldn't load the players. Refresh to try again.</p>`; return; }
  startWatch();
  setInterval(() => { renderChecked(); if (!busy) syncLine(); }, 30_000);   // "updated N min ago"
  setButton(false);
  lastSync().then((at) => { syncedAt = at; if (!busy) syncLine(); });
  // signed in to the hub as an admin or crew? then, if the server can't sync yet, their browser does it
  if (maybeSignedIn()) import("./adminSync").then(async (m) => { if (await m.canSync()) { admin = m; if (!busy) { setButton(false); syncLine(); } } }).catch(() => {});

  // a card opened by link (aoepak.com/players#<profile id>)
  const fromHash = byMain.get(Number(location.hash.slice(1)));
  if (fromHash) openCard(fromHash);

  $("lb-sync")?.addEventListener("click", refreshAll);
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

  document.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>("[data-copy]");
    if (c) { e.preventDefault(); copy(c, c.dataset.copy ?? ""); return; }
    if (t.closest("[data-close]")) { closeCard(); return; }
    if (t.closest(".lv-watch, .pc-icon, .pc-actions a")) return;   // spectate / aoe2companion links do their own thing
    // a player (row, or one of ours in a game): open their card. Ctrl/middle click still opens aoe2companion.
    const row = t.closest<HTMLElement>("[data-person]");
    if (row && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0)) {
      const p = byMain.get(Number(row.dataset.person));
      if (p) { e.preventDefault(); openPanel(false); openCard(p); }
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeCard(); openPanel(false); } });
}
start();
