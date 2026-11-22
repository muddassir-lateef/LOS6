/**
 * Good plays: a clip can be tagged with the team (and optionally the player) who made the play
 * (highlights.play_team / play_player, migration 0064). Dashboard → Replays tags them; Copilot
 * can too (clips.goodplay). showcaseClips() is the list a Showcase scene plays: every tagged clip
 * of one team, or of one player, oldest first, building up over the event to the Grand Final.
 */
import { supabase } from "./auth";
import type { PublishedTeam } from "./publishedTeams";
import { sideTeam, teamAt, type Series } from "./series";
import { SHOW_BASE } from "./showTeams";
import { offerUndo } from "./undo";

/** The columns a tag needs (a Highlight has them all). */
export type TaggedClip = { id: string; created_at: string; label: string | null; series_id: string | null; game: number | null; play_team: number | null; play_player: string | null };
export type PlayTag = { team: number; player: string | null } | null;

/** The <select> value for a tag: "" (none), "t:3" (team 3), "p:3:<user id>" (a player of team 3). */
export const tagValue = (h: Pick<TaggedClip, "play_team" | "play_player">) =>
  h.play_team === null || h.play_team === undefined ? "" : h.play_player ? `p:${h.play_team}:${h.play_player}` : `t:${h.play_team}`;
export function parseTagValue(v: string): PlayTag {
  const m = /^(t|p):(\d+)(?::(.+))?$/.exec(v);
  if (!m) return null;
  return { team: Number(m[2]), player: m[1] === "p" ? m[3] ?? null : null };
}

/** The teams a clip can be tagged with: the two of its series, or (no series) every team. */
export function tagTeams(s: Series | null, all: Series[], teams: PublishedTeam[]): { team: number; t: PublishedTeam }[] {
  const nums = s ? [sideTeam(s, "a", all, teams.length), sideTeam(s, "b", all, teams.length)] : teams.map((_, i) => i);
  return nums.flatMap((n) => { const t = n === null ? null : teamAt(teams, n); return t ? [{ team: n!, t }] : []; });
}

/** "Good play: Nadir (Lahore Samurai)" / "Good play: Lahore Samurai" / null. */
export function tagText(h: Pick<TaggedClip, "play_team" | "play_player">, teams: PublishedTeam[]) {
  if (h.play_team === null || h.play_team === undefined) return null;
  const t = teamAt(teams, h.play_team);
  const p = h.play_player ? t?.players.find((x) => x.user_id === h.play_player) : null;
  const team = t?.name ?? (h.play_team >= SHOW_BASE ? `Show team ${h.play_team - SHOW_BASE + 1}` : `Team ${h.play_team + 1}`);
  return p ? `${p.name} (${team})` : h.play_player ? `A player of ${team}` : team;
}

/** The Showcase list: one team's tagged clips (team plays and its players' plays), or one player's. Oldest first. */
export function showcaseClips<T extends TaggedClip>(items: T[], who: { team: number } | { player: string }): T[] {
  return items
    .filter((h) => ("player" in who ? h.play_player === who.player : h.play_team === who.team))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** How many good plays each team and each player has (for pickers and Copilot's context). */
export function showcaseCounts(items: TaggedClip[]) {
  const teams = new Map<number, number>(), players = new Map<string, number>();
  for (const h of items) {
    if (h.play_team !== null && h.play_team !== undefined) teams.set(h.play_team, (teams.get(h.play_team) ?? 0) + 1);
    if (h.play_player) players.set(h.play_player, (players.get(h.play_player) ?? 0) + 1);
  }
  return { teams, players };
}

/** Saves a clip's tag (null clears it); with `undo`, offers an Undo that puts the old tag back. */
export async function setClipPlay(clip: Pick<TaggedClip, "id" | "label" | "play_team" | "play_player">, tag: PlayTag, teams: PublishedTeam[], undo = true) {
  const patch = { play_team: tag?.team ?? null, play_player: tag?.player ?? null };
  const { error } = await supabase.from("highlights").update(patch).eq("id", clip.id);
  if (error) throw new Error(error.message);
  const name = clip.label || "Highlight";
  const text = tag ? `“${name}” tagged as a good play by ${tagText(patch, teams)}` : `“${name}”: good play tag removed`;
  if (undo) offerUndo(text, async () => { await setClipPlay({ ...clip, ...patch }, clip.play_team === null ? null : { team: clip.play_team, player: clip.play_player }, teams, false); });
  return text;
}

/** Finds a team (by number, name or first word) and optionally one of its players (by name), for Copilot. */
export function resolveTag(teams: PublishedTeam[], teamQ: string, playerQ: string, allowed?: number[]): PlayTag {
  const norm = (x: string) => x.trim().toLowerCase();
  const pool = (allowed ?? teams.map((_, i) => i)).map((n) => ({ n, t: teamAt(teams, n) })).filter((x): x is { n: number; t: PublishedTeam } => !!x.t);
  const pq = norm(playerQ);
  if (pq) {
    const hits = pool.flatMap(({ n, t }) => t.players.filter((p) => norm(p.name) === pq || norm(p.name).startsWith(pq)).map((p) => ({ n, p })));
    const exact = hits.filter((h) => norm(h.p.name) === pq);
    const pick = exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null;
    if (!pick) throw new Error(hits.length ? `More than one player matches “${playerQ}”: ${hits.map((h) => h.p.name).join(", ")}.` : `No player “${playerQ}” in ${allowed ? "this series" : "the teams"}.`);
    return { team: pick.n, player: pick.p.user_id };
  }
  const tq = norm(teamQ);
  if (!tq) return null;
  const hit = pool.find(({ n, t }) => String(n + 1) === tq || norm(t.name) === tq) ?? pool.find(({ t }) => norm(t.name).startsWith(tq) || norm(t.name).split(" ").includes(tq));
  if (!hit) throw new Error(`No team “${teamQ}”${allowed ? " in this series" : ""}. Teams: ${pool.map((x) => x.t.name).join(", ")}.`);
  return { team: hit.n, player: null };
}

/**
 * Copilot: tag a clip as a good play (or clear the tag). The clip: "last" (default), part of its name,
 * or the time it was saved ("21:40"). Allowed teams: the clip's series' two teams.
 */
export function clipActions({ items, teams, series, reload }: { items: TaggedClip[]; teams: PublishedTeam[]; series: Series[]; reload?: () => void }) {
  const tagged = items.filter((h) => h.play_team !== null && h.play_team !== undefined);
  const find = (q: string) => {
    const newest = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const k = q.trim().toLowerCase();
    if (!k || k === "last" || k === "latest") return newest[0] ?? null;
    if (/^\d{1,2}:\d{2}$/.test(k)) return newest.find((h) => new Date(h.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" }) === k.padStart(5, "0")) ?? null;
    return newest.find((h) => (h.label ?? "").toLowerCase().includes(k)) ?? null;
  };
  return [{
    id: "clips.goodplay", label: "Tag a clip as a good play", risk: "safe" as const,
    description: "Say which team, or which player, made the play in a saved clip (it goes into their showcase reel), or clear=true to remove the tag. "
      + `Now ${tagged.length} of ${items.length} clips are tagged. A player's tag also counts for their team. Can be undone.`,
    params: [
      { name: "clip", type: "string" as const, description: "\"last\" (default), part of the clip's name, or the time it was saved (e.g. 21:40)", optional: true },
      { name: "team", type: "string" as const, description: "Team name (for a team play)", optional: true },
      { name: "player", type: "string" as const, description: "Player name (for one player's play; their team is found from it)", optional: true },
      { name: "clear", type: "boolean" as const, description: "true = remove the tag", optional: true },
    ],
    run: async (a?: Record<string, unknown>) => {
      const h = find(String(a?.clip ?? ""));
      if (!h) throw new Error(items.length ? `No clip matches “${a?.clip}”.` : "There are no saved clips yet.");
      const clear = a?.clear === true || a?.clear === "true";
      const s = series.find((x) => x.id === h.series_id) ?? null;
      const allowed = s ? tagTeams(s, series, teams).map((x) => x.team) : undefined;
      const tag = clear ? null : resolveTag(teams, String(a?.team ?? ""), String(a?.player ?? ""), allowed);
      if (!clear && !tag) throw new Error("Say the team or the player who made the play (or clear=true).");
      const msg = await setClipPlay(h, tag, teams);
      reload?.();
      return msg;
    },
  }];
}
