// Ctrl+K: type what you want and press Enter. Jumps to a tab, finds a checklist or schedule
// item, or runs one of the dashboard's actions (the same ones Copilot uses), with no AI
// call. Words after the command fill its first setting: "clip 30", "loop 2", "scoreboard M3",
// "start game". Sensitive actions ask first, like everywhere else; changes can be undone.

import { featureOn, toolOn } from "../lib/features";
import { ask } from "../lib/confirm";
import { CornerDownLeft, Search, ShieldQuestion } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { broadcastActions, showActions, type BroadcastAction, type ReplayControls } from "../lib/actions";
import { supabase } from "../lib/auth";
import type { HubConfig } from "../lib/cameras";
import { bindings, GOTO, goto, type ShortcutId } from "../lib/shortcuts";
import { gameActions } from "../lib/gameActions";
import type { Obs } from "../lib/obs";
import { usePolls, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import { useSeriesClock } from "../lib/seriesClock";
import { useSeriesGames } from "../lib/seriesGames";
import type { useHubState } from "../lib/state";
import { undoActions } from "../lib/undo";
import { predictorActions } from "../lib/predictors";
import { playerActions } from "../lib/players";
import { planActions } from "../lib/runOfShow";
import { exportActions } from "../lib/exportAll";
import { cardActions } from "../lib/resultCard";
import { usePublishedTeams } from "../lib/publishedTeams";
import { useStats } from "../lib/stats";

type Hub = ReturnType<typeof useHubState>;
type Item =
  | { kind: "tab"; key: string; label: string; hint: string; go: () => void }
  | { kind: "action"; key: string; label: string; hint: string; action: BroadcastAction; arg: string | null; blocked: string | null; preset?: Record<string, unknown> };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** Extra words people type for an action. */
const ALIAS: Record<string, string> = {
  "replay.clip": "clip save highlight", "replay.instant": "instant replay", "replay.loop": "loop highlights", "replay.stop": "stop replay loop",
  "game.timer": "start game end game end series resume cancel timer", "series.scoreboard": "scoreboard put on air", "poll.open": "poll prediction open",
  "undo.run": "undo", "scene.go": "scene cut go", "countdown.start": "countdown timer", "tv.announce": "tv message announce",
};

/** Common commands with their settings filled in; a number typed after one goes to `num`. */
const PRESETS: { label: string; words: string; id: string; args: Record<string, unknown>; num?: string }[] = [
  { label: "Start the next game (timer)", words: "start game next", id: "game.timer", args: { do: "start" }, num: "game" },
  { label: "End the running game (timer)", words: "end game over", id: "game.timer", args: { do: "end" }, num: "game" },
  { label: "End series (the set is over: finishes it)", words: "end series finish set over forfeit", id: "game.timer", args: { do: "finish" } },
  { label: "Resume the last game (ended by mistake)", words: "resume game", id: "game.timer", args: { do: "resume" }, num: "game" },
  { label: "Start the series timer", words: "start series timer", id: "game.timer", args: { do: "series" } },
  { label: "Loop a game's highlights", words: "loop highlights game", id: "replay.loop", args: {}, num: "game" },
  { label: "Crown the predictor of the day", words: "crown predictor of the day bonus", id: "predictor.crown", args: {} },
  { label: "Line-up scene (civs and players for the next game)", words: "lineup line-up civs players", id: "scene.go", args: { scene: "Line-up" } },
  { label: "Slow-motion instant replay (last N seconds, half speed)", words: "slow motion slowmo replay half speed", id: "replay.instant", args: { slow: true }, num: "seconds" },
  { label: "Live game in the corner during replays: on", words: "corner pip live game replay on", id: "replay.corner", args: { on: true } },
  { label: "Live game in the corner during replays: off", words: "corner pip live game replay off clip alone", id: "replay.corner", args: { on: false } },
  { label: "Loop the whole series' highlights", words: "loop series all whole", id: "replay.loop", args: { game: "all" } },
  { label: "Save a clip (last N seconds)", words: "clip save highlight", id: "replay.clip", args: {}, num: "seconds" },
  { label: "Instant replay (last N seconds)", words: "replay instant", id: "replay.instant", args: {}, num: "seconds" },
  { label: "Undo the last change", words: "undo", id: "undo.run", args: {} },
  { label: "Export everything (download a .zip of spreadsheets)", words: "export download data csv spreadsheet zip backup", id: "export.download", args: {} },
  { label: "Results card for the last finished series (picture to post)", words: "card picture image result post social instagram", id: "card.results", args: {} },
  { label: "Running late: push the schedule back", words: "late delay behind push schedule run of show", id: "schedule.delay", args: {}, num: "minutes" },
];

export function CommandPalette({ open, onClose, obs, hub, config, hl, tabs }: {
  open: boolean; onClose: () => void; obs: Obs; hub: Hub; config: HubConfig; hl: ReplayControls;
  tabs: { id: string; label: string; go: () => void }[];
}) {
  if (!open) return null;
  return <Palette onClose={onClose} obs={obs} hub={hub} config={config} hl={hl} tabs={tabs} />;
}

function Palette({ onClose, obs, hub, config, hl, tabs }: { onClose: () => void; obs: Obs; hub: Hub; config: HubConfig; hl: ReplayControls; tabs: { id: string; label: string; go: () => void }[] }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [things, setThings] = useState<{ tab: string; title: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const games = useSeriesGames() ?? [];
  const clock = useSeriesClock() ?? [];
  const published = usePublishedTeams();
  const stats = useStats();
  useEffect(() => { input.current?.focus(); }, []);
  // checklist and schedule titles, to jump to them
  useEffect(() => {
    Promise.all([
      supabase.from("checklist_items").select("title").limit(300),
      supabase.from("schedule_items").select("title").limit(300),
    ]).then(([c, s]) => setThings([...(c.data ?? []).map((x) => ({ tab: "checklist", title: x.title as string })), ...(s.data ?? []).map((x) => ({ tab: "schedule", title: x.title as string }))]));
  }, []);

  const actions = useMemo(() => [
    ...(obs.status === "connected" ? broadcastActions({ obs, hub, config, replay: hl }) : []),
    ...showActions({ hub, series, teams, polls }),
    ...gameActions({ hub, series, teams, games, polls, clock }),
    ...predictorActions(hub),
    ...playerActions({ hub, stats, teams: published ?? [], polls, series }),
    ...planActions({ series, clock }),
    ...exportActions(),
    ...cardActions(),
    ...undoActions(),
  ].filter((a) => !/\.read$|^undo\.list$/.test(a.id) && toolOn(hub.state, a.id)), [obs, hub, config, hl, series, teams, polls, games, clock]);

  const items = useMemo<Item[]>(() => {
    const query = norm(q);
    const words = query.split(" ").filter(Boolean);
    const out: (Item & { score: number })[] = [];
    const goTab = (id: string) => tabs.find((t) => t.id === id)?.go;
    for (const t of tabs) {
      const hay = norm(`go ${t.label} ${t.id}`);
      if (!words.length || words.every((w) => hay.includes(w))) out.push({ kind: "tab", key: "tab:" + t.id, label: `Go to ${t.label}`, hint: "Tab", go: t.go, score: words.length ? 2 : 1 });
    }
    // the "Go to" places (lib/shortcuts.ts): a section inside Live, with its key if it has one
    if (words.length) for (const g of GOTO) {
      const hay = norm(`go ${g.label} ${g.id}`);
      if (words.every((w) => hay.includes(w))) out.push({ kind: "tab", key: "goto:" + g.id, label: `Go to ${g.label}`, hint: bindings()[`go.${g.id}` as ShortcutId] ?? "Section", go: () => goto(g.id), score: 2.2 });
    }
    for (const pr of PRESETS) {
      const a = actions.find((x) => x.id === pr.id);
      if (!a || !words.length) continue;
      const num = words.find((w) => /^\d+$/.test(w));
      const text = words.filter((w) => w !== num);
      if (!text.length || !text.every((w) => pr.words.includes(w))) continue;
      const args = { ...pr.args, ...(num && pr.num ? { [pr.num]: Number(num) } : {}) };
      out.push({ kind: "action", key: "pre:" + pr.label, label: pr.label + (num && pr.num ? ` · ${pr.num} ${num}` : ""), hint: a.risk === "sensitive" ? "asks first" : "", action: a, arg: null, blocked: null, preset: args, score: 10 + text.length });
    }
    for (const a of actions) {
      const hay = norm(`${a.label} ${a.id.replace(".", " ")} ${ALIAS[a.id] ?? ""}`);
      // the longest start of what's typed that matches this action; the rest is its first setting
      let used = 0;
      for (let n = words.length; n >= 1; n--) if (words.slice(0, n).every((w) => hay.includes(w))) { used = n; break; }
      if (words.length && !used) continue;
      const rest = q.trim().split(/\s+/).slice(used).join(" ") || null;
      const p = a.params ?? [];
      const needs = p.filter((x) => !x.optional).slice(rest ? 1 : 0);
      const blocked = needs.length ? `Needs ${needs.map((x) => x.name).join(", ")}: type it after the command, or ask Copilot` : null;
      out.push({ kind: "action", key: "act:" + a.id, label: a.label, hint: [a.risk === "sensitive" ? "asks first" : "", rest && p[0] ? `${p[0].name}: ${rest}` : ""].filter(Boolean).join(" · "), action: a, arg: rest, blocked, score: words.length ? 3 + used : 0 });
    }
    if (words.length) {
      for (const [ti, t] of things.entries()) {
        const hay = norm(t.title);
        if (words.every((w) => hay.includes(w))) {
          const go = goTab(t.tab);
          if (go) out.push({ kind: "tab", key: `${t.tab}:${ti}:${t.title}`, label: t.title, hint: t.tab === "checklist" ? "Checklist" : "Schedule", go, score: 1.5 });
        }
      }
    }
    return out.sort((x, y) => y.score - x.score).slice(0, 12);
  }, [q, actions, tabs, things]);
  useEffect(() => setSel(0), [q]);

  const run = async (it: Item | undefined) => {
    if (!it) return;
    if (it.kind === "tab") { it.go(); onClose(); return; }
    if (it.blocked) { setNote(it.blocked); return; }
    const p = it.action.params?.[0];
    const args: Record<string, unknown> = { ...(it.preset ?? {}) };
    if (p && it.arg !== null && !it.preset) args[p.name] = p.type === "number" && /^-?\d+(\.\d+)?$/.test(it.arg) ? Number(it.arg) : it.arg;
    if (it.action.risk === "sensitive" && !(await ask(`${it.action.preview?.(args) ?? it.action.label}\n\nGo ahead?`))) return;
    try {
      const r = await it.action.run(args);
      setNote(typeof r === "string" ? r : `Done: ${it.action.label}.`);
      setQ("");
    } catch (e) { setNote(`Couldn’t: ${(e as Error).message}`); }
  };

  return (
    <div className="cmdk-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-label="Command box">
        <div className="cmdk-input">
          <Search size={16} />
          <input ref={input} value={q} placeholder="Type a command or search: clip 30, start game, loop 2, M3, pickups…" aria-label="Command"
            onChange={(e) => { setQ(e.target.value); setNote(null); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); run(items[sel]); }
            }} />
          <span className="kbd">Esc</span>
        </div>
        <ul className="cmdk-list" role="listbox">
          {items.map((it, i) => (
            <li key={it.key} role="option" aria-selected={i === sel} className={`${i === sel ? "is-sel" : ""}${it.kind === "action" && it.blocked ? " is-blocked" : ""}`}
              onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); run(it); }}>
              <span className="cmdk-label">{it.kind === "action" && it.action.risk === "sensitive" && <ShieldQuestion size={13} />} {it.label}</span>
              <span className="muted xs">{it.kind === "action" ? (it.blocked ? "needs more" : it.hint) : it.hint}</span>
              {i === sel && <CornerDownLeft size={13} className="muted" />}
            </li>
          ))}
          {!items.length && <li className="muted small">Nothing matches. Copilot can do things in plain words.</li>}
        </ul>
        {note && <p className="cmdk-note small">{note}</p>}
      </div>
    </div>
  );
}
