// Live civ/map draft from aoe2cm.net (Captains Mode), for the Draft scene, the TV and the
// dashboard. aoe2cm's REST API (CORS *) only knows a draft once it's finished: while one runs
// it answers 404. So a running draft is watched over aoe2cm's socket as a spectator (lib/cm.ts,
// the same connection the /draft page uses), which also sends the finished record. The REST
// API stays as the fallback for when the socket can't connect.

import { useEffect, useMemo, useState } from "react";
import { useCmRoom } from "./cm";

/** "https://aoe2cm.net/draft/rePSr", ".../spectate/rePSr", our "/draft?d=_rePSr" or a bare id → the id. */
export function draftId(input: string) {
  const s = input.trim();
  const m = /aoe2cm\.net\/(?:draft|spectate)\/([\w-]+)/.exec(s) ?? /\/draft\?(?:.*&)?d=([\w-]+)/.exec(s);
  return m ? m[1] : /^[\w-]{3,12}$/.test(s) ? s : "";
}

export type DraftAction = "pick" | "ban" | "snipe" | "steal" | "other";
export type DraftEntry = { side: "host" | "guest"; action: DraftAction; option: string | null; name: string; image: string | null; random: boolean };
export type DraftTurn = { side: "host" | "guest" | "none"; action: DraftAction; hidden: boolean };

export type LiveDraft = {
  title: string;
  host: string;
  guest: string;
  entries: DraftEntry[];
  turns: DraftTurn[];
  next: number; // index of the turn being played
  done: boolean;
  isMaps: boolean;
  /** the tournament's map draft: the map the draft picked at random from the last two, game 1 (lib/cmPresets.ts) */
  game1?: { option: string | null; name: string; image: string | null } | null;
};

/** A set's game 1: the show match's admin map, else the map draft's random pick (null until it's made). */
export const game1Map = (maps: LiveDraft | null | undefined, admin: string | null): string | null => admin ?? maps?.game1?.name ?? null;

const act = (a: string): DraftAction => {
  const x = a.toLowerCase();
  return x === "pick" || x === "ban" || x === "snipe" || x === "steal" ? x : "other";
};
const sideOf = (p: string) => (p === "HOST" ? "host" : p === "GUEST" ? "guest" : "none");
const pretty = (id: string) => id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function parse(d: any): LiveDraft {
  const preset = d.preset ?? {};
  const options = new Map<string, { name: string; image: string | null }>();
  let isMaps = false;
  for (const pool of preset.pools ?? []) {
    for (const o of pool.draftOptions ?? []) {
      options.set(o.id, { name: o.name ?? pretty(o.id), image: o.imageUrls?.emblem ?? o.imageUrls?.unit ?? null });
      if (!/civemblem/i.test(o.imageUrls?.emblem ?? "")) isMaps = true;
    }
  }
  const turns: DraftTurn[] = (preset.turns ?? [])
    .map((t: any) => ({ side: sideOf(t.player), action: act(t.action ?? ""), hidden: !!t.hidden }))
    .filter((t: DraftTurn) => t.side !== "none" && t.action !== "other");
  // the draft's own turn (aoe2cm's admin pick): one of the last two maps at random, game 1
  const wantsGame1 = (preset.turns ?? []).some((t: any) => t.player === "NONE" && act(t.action ?? "") === "pick");
  const g1 = (d.events ?? []).find((e: any) => e.player === "NONE" && act(e.actionType ?? "") === "pick" && e.chosenOptionId);
  const game1 = g1 ? { option: g1.chosenOptionId as string, name: options.get(g1.chosenOptionId)?.name ?? pretty(g1.chosenOptionId), image: options.get(g1.chosenOptionId)?.image ?? null } : null;
  const entries: DraftEntry[] = (d.events ?? [])
    .filter((e: any) => e.actionType && act(e.actionType) !== "other" && (e.player === "HOST" || e.player === "GUEST"))
    .map((e: any) => {
      const id: string | null = e.chosenOptionId ?? null;
      const hidden = !id || /^HIDDEN/i.test(id);
      const known = id ? options.get(id) : undefined;
      return {
        side: e.player === "HOST" ? "host" : "guest",
        action: act(e.actionType),
        option: hidden ? null : id,
        name: hidden ? "Hidden" : known?.name ?? pretty(id!),
        image: hidden ? null : known?.image ?? `https://aoe2cm.net/images/civemblems/${id!.toLowerCase()}.png`,
        random: !!e.isRandomlyChosen,
      } satisfies DraftEntry;
    });
  return {
    title: preset.name ?? "Draft",
    host: d.nameHost || "Host",
    guest: d.nameGuest || "Guest",
    entries,
    turns,
    next: entries.length,
    done: entries.length >= turns.length && turns.length > 0 && (!wantsGame1 || !!game1),
    isMaps,
    game1,
  };
}

/**
 * One aoe2cm draft, live: every ban and pick shows as it happens (socket), finished or not.
 * If the socket has nothing after 6 s, the REST API is polled instead (finished drafts only).
 */
export function useAoeDraft(id: string) {
  const room = useCmRoom(id, "SPEC");
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!id || room.state) return;
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [id, !!room.state]);
  const live = useMemo(() => (room.state ? parse(room.state) : null), [room.state]);
  const rest = useRestDraft(slow && !room.state ? id : "");
  if (live) return { draft: live, error: null };
  return { draft: rest.draft, error: slow ? rest.error ?? (room.conn === "lost" ? "Can't reach aoe2cm.net" : null) : null };
}

/** Polls aoe2cm's REST API every 2 s while the draft runs, every 20 s once it's finished. */
function useRestDraft(id: string) {
  const [draft, setDraft] = useState<LiveDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(null);
    setError(null);
    if (!id) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let wait = 2000;
      try {
        const r = await fetch(`https://aoe2cm.net/api/draft/${id}`, { cache: "no-store" });
        if (!r.ok) throw new Error(r.status === 404 ? "Draft not found" : `aoe2cm.net answered ${r.status}`);
        const d = parse(await r.json());
        if (!alive) return;
        setDraft(d);
        setError(null);
        if (d.done) wait = 20000;
      } catch (e) {
        if (alive) setError((e as Error).message);
        wait = 5000;
      }
      if (alive) timer = setTimeout(tick, wait);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [id]);
  return { draft, error };
}
