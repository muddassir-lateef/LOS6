// The whiteboard behind an automation (components/AutomationBoard.tsx): cards and the links
// between them, compiled on Save into the trigger + steps the engine runs (lib/automations.ts),
// and drawn back from them when an automation has no board yet (a template, or Copilot's).
//
// Cards:  When (a trigger)  ·  Do (an action)  ·  Check (conditions, with a yes and a no way out)
// Links:
//   then                 one card after another
//   then, after N s      a wait on the link
//   yes / no             out of a Check: the way taken when it holds or doesn't
//   any of these         several When cards linked to the same cards: any one starts it
//   each in turn         one card linked to several: each way is done, top one first
//   one each             When cards linked to different cards: each trigger does its own steps
// A card reached two ways is simply done on each way (the compiled steps repeat it).

import type { ActionStep, Cond, Step, Trigger } from "./automations";
import { isAction, isCheck, isSkip, isWait, triggersOf } from "./automations";

export type BNode =
  | { id: string; kind: "when"; x: number; y: number; t: Trigger }
  | { id: string; kind: "do"; x: number; y: number; step: ActionStep }
  | { id: string; kind: "check"; x: number; y: number; if: Cond[]; any?: boolean };
export type BLink = { id: string; from: string; to: string; port?: "yes" | "no"; wait?: number };
export type Board = { v: 1; nodes: BNode[]; links: BLink[]; sig?: string };

export class BoardError extends Error {
  constructor(msg: string, public node?: string) { super(msg); }
}

export const uid = () => Math.random().toString(36).slice(2, 9);

/** Key-order-proof JSON (the database returns jsonb keys in its own order). */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().filter((k) => (v as any)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export const sigOf = (r: { trigger: Trigger; steps: Step[] }) => stable({ trigger: r.trigger, steps: r.steps });

const byPlace = (nodes: Map<string, BNode>) => (a: BLink, b: BLink) => {
  const x = nodes.get(a.to)!, y = nodes.get(b.to)!;
  return x.y - y.y || x.x - y.x;
};

/** The board as trigger + steps (not yet checked against the actions: normalize() does that). */
export function compile(b: Board): { trigger: Trigger; steps: Step[]; origin: (string | undefined)[] } {
  const nodes = new Map(b.nodes.map((n) => [n.id, n]));
  const links = b.links.filter((l) => nodes.has(l.from) && nodes.has(l.to));
  const whens = b.nodes.filter((n): n is Extract<BNode, { kind: "when" }> => n.kind === "when").sort((a, c) => a.y - c.y || a.x - c.x);
  if (!whens.length) throw new BoardError("Add a When card: what starts it.");
  for (const l of links) {
    if (nodes.get(l.to)!.kind === "when") throw new BoardError("Nothing can link into a When card: it's where things start.", l.to);
    if (l.from === l.to) throw new BoardError("A card can't link to itself.", l.from);
  }
  // no circles: every run has to end
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) throw new BoardError("These links go round in a circle, so it would never end. Remove one.", id);
    state.set(id, 1);
    for (const l of links) if (l.from === id) visit(l.to);
    state.set(id, 2);
  };
  b.nodes.forEach((n) => visit(n.id));
  // every card is reached from a When
  const reached = new Set<string>();
  const reach = (id: string) => { if (reached.has(id)) return; reached.add(id); links.filter((l) => l.from === id).forEach((l) => reach(l.to)); };
  whens.forEach((w) => reach(w.id));
  const loose = b.nodes.find((n) => !reached.has(n.id));
  if (loose) throw new BoardError("This card isn't linked from a When card, so it would never run. Link it or delete it.", loose.id);

  const out = (id: string, port?: "yes" | "no") => links.filter((l) => l.from === id && (port ? l.port === port : !l.port || nodes.get(id)!.kind !== "check")).sort(byPlace(nodes));
  // which card each step came from (a wait: the card it leads to), to point at the card a problem is on
  const from = new Map<Step, string>();
  const tag = <S extends Step>(st: S, id: string) => { from.set(st, id); return st; };
  const seq = (ls: BLink[]): Step[] => ls.flatMap((l) => [...(l.wait ? [tag({ wait: l.wait }, l.to)] : []), ...card(l.to)]);
  const card = (id: string): Step[] => {
    const n = nodes.get(id)!;
    if (n.kind === "do") {
      if (!n.step.do) throw new BoardError("Pick what this Do card does.", n.id);
      return [tag({ ...n.step }, id), ...seq(out(id))];
    }
    if (n.kind === "check") {
      if (!n.if.length) throw new BoardError("Add a condition to this Check, or delete it.", n.id);
      const yes = seq(out(id, "yes")), no = seq(out(id, "no"));
      if (!yes.length && !no.length) throw new BoardError("Link this Check's yes or no to something.", n.id);
      const check = { if: n.if, ...(n.any ? { any: true } : {}) };
      return no.length ? [tag({ ...check, skip: yes.length + 1 }, id), ...yes, tag({ skip: no.length }, id), ...no] : [tag({ ...check, skip: yes.length }, id), ...yes];
    }
    return [];
  };

  const ways = whens.map((w) => out(w.id));
  const empty = whens.find((_, i) => !ways[i].length);
  if (empty) throw new BoardError("Link this When card to what it should do.", empty.id);
  const key = (ls: BLink[]) => stable(ls.map((l) => [l.to, l.wait ?? 0]));
  let steps: Step[];
  if (ways.every((w) => key(w) === key(ways[0]))) steps = seq(ways[0]);
  else {
    // each trigger its own steps: {via} says which one started it
    steps = ways.flatMap((w, i) => {
      const body = seq(w);
      return [{ if: [{ v: "via", op: "is" as const, value: String(i) }], skip: body.length }, ...body];
    });
  }
  const [first, ...rest] = whens.map((w) => ({ ...w.t, also: undefined }));
  const trigger: Trigger = rest.length ? { ...first, also: rest } : first;
  return { trigger, steps, origin: steps.map((st) => from.get(st)) };
}

export const COL = 300, ROW = 130;

/** Draws trigger + steps as a board (left to right, branches below). */
export function decompile(r: { trigger: Trigger; steps: Step[] }): Board {
  const nodes: BNode[] = [];
  const links: BLink[] = [];
  const whens = triggersOf(r.trigger).map((t, i) => {
    const n: BNode = { id: uid(), kind: "when", x: 0, y: i * ROW, t: { ...t, also: undefined } };
    nodes.push(n);
    return n;
  });
  let lanes = whens.length;
  // an open end of a way, with any wait still to come before whatever follows it
  type End = { id: string; port?: "yes" | "no"; wait?: number };
  const link = (ends: End[], to: string, wait: number) => ends.forEach((e) => {
    const w = (e.wait ?? 0) + wait;
    links.push({ id: uid(), from: e.id, to, ...(e.port ? { port: e.port } : {}), ...(w ? { wait: w } : {}) });
  });
  // builds steps[a, b) after `ends`; returns the open ends
  const build = (a: number, b: number, ends: End[], col: number, lane: number): End[] => {
    let wait = 0;
    for (let i = a; i < b; i++) {
      const s = r.steps[i];
      if (isWait(s)) { wait += s.wait; continue; }
      if (isAction(s)) {
        const n: BNode = { id: uid(), kind: "do", x: col * COL, y: lane * ROW, step: s };
        nodes.push(n);
        link(ends, n.id, wait);
        ends = [{ id: n.id }];
        wait = 0;
        col++;
        continue;
      }
      if (isCheck(s)) {
        const n: BNode = { id: uid(), kind: "check", x: col * COL, y: lane * ROW, if: s.if, ...(s.any ? { any: true } : {}) };
        nodes.push(n);
        link(ends, n.id, wait);
        wait = 0;
        const yesEnd = Math.min(b, i + 1 + s.skip);
        const last = r.steps[yesEnd - 1];
        const hasNo = s.skip > 0 && last && isSkip(last) && yesEnd - 1 > i;
        const yes = build(i + 1, hasNo ? yesEnd - 1 : yesEnd, [{ id: n.id, port: "yes" }], col + 1, lane);
        const noLane = lanes++;
        const no = hasNo ? build(yesEnd, Math.min(b, yesEnd + (last as { skip: number }).skip), [{ id: n.id, port: "no" }], col + 1, noLane) : [{ id: n.id, port: "no" as const }];
        i = hasNo ? yesEnd + (last as { skip: number }).skip - 1 : yesEnd - 1;
        ends = [...yes, ...no];
        col += 2;
        continue;
      }
      else if (isSkip(s)) i += s.skip;
    }
    // a wait at the end of a way belongs on its links to what follows
    return wait ? ends.map((e) => ({ ...e, wait: (e.wait ?? 0) + wait })) : ends;
  };
  // sections compiled per trigger ({via} is N) go back onto their When cards
  const via = (s: Step) => isCheck(s) && s.if.length === 1 && s.if[0].v === "via" && s.if[0].op === "is" ? Number(s.if[0].value) : -1;
  if (r.steps.length && via(r.steps[0]) >= 0) {
    for (let i = 0; i < r.steps.length;) {
      const s = r.steps[i] as { skip: number };
      const w = whens[via(r.steps[i])];
      if (via(r.steps[i]) < 0 || !w) { build(i, r.steps.length, whens.map((x) => ({ id: x.id })), 1, 0); break; }
      build(i + 1, i + 1 + s.skip, [{ id: w.id }], 1, whens.indexOf(w));
      i += 1 + s.skip;
    }
  } else build(0, r.steps.length, whens.map((w) => ({ id: w.id })), 1, 0);
  return { v: 1, nodes, links };
}

/** A tidy left-to-right layout for a board (keeps the cards and links, moves the cards). */
export function tidy(b: Board): Board {
  const depth = new Map<string, number>();
  const nodes = new Map(b.nodes.map((n) => [n.id, n]));
  const go = (id: string, d: number) => {
    if ((depth.get(id) ?? -1) >= d) return;
    depth.set(id, d);
    b.links.filter((l) => l.from === id && nodes.has(l.to)).forEach((l) => go(l.to, d + 1));
  };
  b.nodes.filter((n) => n.kind === "when").sort((a, c) => a.y - c.y).forEach((n) => go(n.id, 0));
  const cols = new Map<number, BNode[]>();
  for (const n of b.nodes) {
    const d = depth.get(n.id) ?? 0;
    cols.set(d, [...(cols.get(d) ?? []), n]);
  }
  const placed = new Map<string, { x: number; y: number }>();
  [...cols.keys()].sort((a, c) => a - c).forEach((d) => {
    // keep each column in its current up-down order
    cols.get(d)!.sort((a, c) => a.y - c.y).forEach((n, i) => placed.set(n.id, { x: d * COL, y: i * ROW }));
  });
  return { ...b, nodes: b.nodes.map((n) => ({ ...n, ...placed.get(n.id)! })) };
}

/** A new board: one When card. */
export const blankBoard = (): Board => ({ v: 1, nodes: [{ id: uid(), kind: "when", x: 0, y: 0, t: { on: "game.won" } }], links: [] });
