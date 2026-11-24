// Live → Graphics → Venue TVs (lib/tvScreens.ts): each TV set up on its own (a tab per TV): what it
// plays (TV panels, any overlay scene, a big-text or QR slide), rotate / hold one page / mirror the
// stream, seconds per slide, its ticker, look, header and fit. Takeover puts one slide on some or all
// TVs for a while; saved lists (presets) switch a TV in one click. Every change shows on the TVs live.

import { ArrowDown, ArrowUp, Copy, ExternalLink, Megaphone, Plus, Trash2, Tv } from "lucide-react";
import { useState } from "react";
import { ask } from "../lib/confirm";
import { fit, TEXT } from "../lib/limits";
import { SITE_URL, page } from "../lib/site";
import { TV_PANEL_LABEL, TV_PANELS, type TvPanel, type useHubState } from "../lib/state";
import { currentTakeover, newId, overlayDef, presetsOf, screensOf, slideLabel, TV_OVERLAYS, defaultScreen, type TvMode, type TvScreenConfig, type TvSlide } from "../lib/tvScreens";
import { offerUndo } from "../lib/undo";
import { useSeries } from "../lib/series";
import { useTvsOnline } from "../lib/tvPresence";
import { TimingField } from "./TimingField";
import { HelpLink } from "./HelpDrawer";

type Hub = ReturnType<typeof useHubState>;

const MODES: { id: TvMode; label: string; hint: string }[] = [
  { id: "rotate", label: "Rotate", hint: "Plays the list below in turn (slides with nothing to show are skipped)" },
  { id: "hold", label: "Hold one page", hint: "A permanent page: shows the slide you pick below until you change it" },
  { id: "mirror", label: "Mirror the stream", hint: "Shows the scene on air (Standings, Break, Draft…); cameras and the game show the score" },
];
const TAKE_SECS = [[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"], [900, "15 min"], [0, "Until I end it"]] as const;

/** Pick a slide: a TV panel, an overlay scene, big text or a QR code. */
function SlidePicker({ onPick, label = "Add", compact }: { onPick: (s: TvSlide) => void; label?: string; compact?: boolean }) {
  const [v, setV] = useState("panel:live");
  const [title, setTitle] = useState("");
  const [extra, setExtra] = useState("");
  const kind = v.split(":")[0];
  const make = (): TvSlide | null => {
    if (kind === "panel") return { id: newId("p"), kind: "panel", panel: v.slice(6) as TvPanel };
    if (kind === "ovl") return { id: newId("o"), kind: "overlay", overlay: v.slice(4) };
    if (kind === "text") return title.trim() ? { id: newId("t"), kind: "text", title: fit(title, 60), sub: extra.trim() ? fit(extra, 120) : undefined } : null;
    if (kind === "qr") return title.trim() && /^https?:\/\/\S+$/.test(extra.trim()) ? { id: newId("q"), kind: "qr", title: fit(title, 60), url: extra.trim() } : null;
    return null;
  };
  const s = make();
  const groups = [...new Set(TV_OVERLAYS.map((o) => o.group))];
  return (
    <div className={`tvs-pick${compact ? " compact" : ""}`}>
      <select className="input input-sm" value={v} onChange={(e) => setV(e.target.value)} aria-label="Slide">
        <optgroup label="TV panels">{TV_PANELS.map((p) => <option key={p} value={`panel:${p}`}>{TV_PANEL_LABEL[p]}</option>)}</optgroup>
        {groups.map((g) => <optgroup key={g} label={g === "Standings" ? "Standings scene" : g === "Teams" ? "Teams scene" : "Stream scenes"}>{TV_OVERLAYS.filter((o) => o.group === g).map((o) => <option key={o.id} value={`ovl:${o.id}`}>{o.label}</option>)}</optgroup>)}
        <optgroup label="Your own"><option value="text:">Big text</option><option value="qr:">QR code to a link</option></optgroup>
      </select>
      {(kind === "text" || kind === "qr") && <input className="input input-sm" value={title} maxLength={60} placeholder={kind === "text" ? "Food is served" : "Vote for the best caster"} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />}
      {kind === "text" && <input className="input input-sm" value={extra} maxLength={120} placeholder="Second line (optional)" onChange={(e) => setExtra(e.target.value)} aria-label="Second line" />}
      {kind === "qr" && <input className="input input-sm" value={extra} placeholder="https://…" onChange={(e) => setExtra(e.target.value)} aria-label="Link" />}
      <button className="btn btn-sm" disabled={!s} onClick={() => { if (s) { onPick(s); setTitle(""); setExtra(""); } }}><Plus size={14} /> {label}</button>
    </div>
  );
}

export function VenueTvs({ hub }: { hub: Hub }) {
  const { state, patch } = hub;
  const tv = state.tv;
  const screens = screensOf(tv);
  const presets = presetsOf(tv);
  const [tab, setTab] = useState(screens[0]?.id ?? "tv1");
  const cur = screens.find((s) => s.id === tab) ?? screens[0];
  const ix = screens.indexOf(cur);
  const [presetName, setPresetName] = useState("");
  const [take, setTake] = useState<{ secs: number; who: string }>({ secs: 60, who: "all" });
  const series = useSeries() ?? [];
  const tvsOn = useTvsOnline();
  const here = (id: string) => tvsOn?.find((t) => t.screen === id) ?? null;
  // the last set won (for "Test the celebration")
  const lastWon = [...series].filter((s) => s.status === "done" && s.score_a !== s.score_b).sort((a, b) => b.position - a.position)[0] ?? null;

  const setScreens = (list: TvScreenConfig[], undo?: string) => {
    const was = tv.screens;
    patch({ tv: { screens: list } });
    if (undo) offerUndo(undo, () => patch({ tv: { screens: was } }));
  };
  const upd = (p: Partial<TvScreenConfig>, undo?: string) => setScreens(screens.map((s) => (s.id === cur.id ? { ...s, ...p } : s)), undo);
  const setSlides = (slides: TvSlide[], undo?: string) => upd({ slides }, undo);
  const move = (i: number, d: number) => { const l = [...cur.slides]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); setSlides(l); };
  const link = (i: number) => `${SITE_URL}/tv?screen=${i + 1}`;
  const now = Date.now();
  const tk = currentTakeover(tv.takeover, now);
  const waiting = tv.takeover?.then && tk !== tv.takeover?.then && (tv.takeover.then.until === null || now < tv.takeover.then.until) ? tv.takeover.then : null;

  const addTv = () => {
    const id = newId("tv");
    setScreens([...screens, defaultScreen(id, `TV ${screens.length + 1}`)]);
    setTab(id);
  };
  const removeTv = async () => {
    if (screens.length < 2) return;
    if (!(await ask(`Remove “${cur.name}”?\n\nA TV still showing its link (/tv?screen=${ix + 1}) will show another TV's setup.`))) return;
    setScreens(screens.filter((s) => s.id !== cur.id), `Removed ${cur.name}`);
    setTab(screens.find((s) => s.id !== cur.id)!.id);
  };
  const applyPreset = (id: string) => {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    upd({ slides: p.slides.map((s) => ({ ...s, id: newId(s.kind[0]) })), secs: p.secs, mode: "rotate" }, `${cur.name}: ${p.name}`);
  };
  const savePreset = () => {
    const name = fit(presetName.trim() || `${cur.name}'s list`, 40);
    const was = tv.presets;
    patch({ tv: { presets: [...presets.filter((p) => p.name !== name), { id: newId("pr"), name, slides: cur.slides, secs: cur.secs }] } });
    offerUndo(`Saved list “${name}”`, () => patch({ tv: { presets: was } }));
    setPresetName("");
  };
  const deletePreset = (id: string) => {
    const was = tv.presets;
    patch({ tv: { presets: presets.filter((p) => p.id !== id) } });
    offerUndo("List deleted", () => patch({ tv: { presets: was } }));
  };
  const startTakeover = (slide: TvSlide) => {
    const was = tv.takeover;
    patch({ tv: { takeover: { slide, at: Date.now(), until: take.secs ? Date.now() + take.secs * 1000 : null, screens: take.who === "all" ? "all" : [take.who] } } });
    offerUndo("Takeover", () => patch({ tv: { takeover: was } }));
  };

  return (
    <div className="ov-card tvs">
      <header><Tv size={16} /> Venue TVs <HelpLink slug="venue-tvs" label="Venue TVs" /></header>

      <label className="tvs-l">Announcement on every TV's ticker (up to {TEXT.tvMessage} characters)
        <span className="row">
          <input className="input input-sm" defaultValue={tv.message} key={tv.message} maxLength={TEXT.tvMessage} placeholder="Food is here!" onBlur={(e) => e.target.value !== tv.message && patch({ tv: { message: fit(e.target.value, TEXT.tvMessage) } })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          <button className="btn btn-sm btn-ghost" disabled={!tv.message} onClick={() => patch({ tv: { message: "" } })}>Clear</button>
        </span>
      </label>

      {/* takeover: one slide on some or all TVs for a while */}
      <div className={`tvs-take${tk ? " on" : ""}`}>
        <span className="tvs-sub"><Megaphone size={14} /> Takeover</span>
        {tk ? (
          <span className="row">
            <b>{slideLabel(tk.slide)}</b>
            <span className="muted small">on {tk.screens === "all" ? "every TV" : tk.screens.map((id) => screens.find((s) => s.id === id)?.name ?? id).join(", ")}{tk.until ? ` until ${new Date(tk.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}` : ", until you end it"}</span>
            {waiting && <span className="muted small">then {slideLabel(waiting.slide)}</span>}
            <button className="btn btn-sm btn-danger" onClick={() => patch({ tv: { takeover: null } })}>End takeover</button>
          </span>
        ) : (
          <>
            <span className="row">
              <select className="input input-sm" value={take.who} onChange={(e) => setTake({ ...take, who: e.target.value })} aria-label="Which TVs">
                <option value="all">Every TV</option>
                {screens.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select className="input input-sm" value={take.secs} onChange={(e) => setTake({ ...take, secs: Number(e.target.value) })} aria-label="For how long">
                {TAKE_SECS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </span>
            <SlidePicker onPick={startTakeover} label="Take over" compact />
          </>
        )}
      </div>

      <div className="row tvs-victory">
        <span className="muted small">When a set is won, every TV with <b>Celebrate wins</b> on plays a 30-second victory takeover by itself.</span>
        <button className="btn btn-sm" disabled={!lastWon} title={lastWon ? `The victory showcase of ${lastWon.code} on every TV for 30 seconds` : "No set has been won yet"}
          onClick={() => { const was = tv.takeover; patch({ tv: { takeover: { slide: { id: newId("v"), kind: "victory", series: lastWon!.code }, at: Date.now(), until: Date.now() + 30_000, screens: "all" } } }); offerUndo("Celebration test", () => patch({ tv: { takeover: was } })); }}>
          Test the celebration{lastWon ? ` (${lastWon.code})` : ""}
        </button>
      </div>

      {tv.pin && (
        <p className="tvs-note">Every TV is holding <b>{TV_PANEL_LABEL[tv.pin]}</b> (pinned, e.g. by an automation). <button className="btn btn-sm btn-ghost" onClick={() => patch({ tv: { pin: null } })}>Unpin</button></p>
      )}
      {tv.off.length > 0 && (
        <p className="tvs-note">Hidden on every TV: {tv.off.map((p) => TV_PANEL_LABEL[p]).join(", ")}. <button className="btn btn-sm btn-ghost" onClick={() => patch({ tv: { off: [] } })}>Show them again</button></p>
      )}

      <div className="tvs-tabs" role="tablist" aria-label="TVs">
        {screens.map((s, i) => <button key={s.id} role="tab" aria-selected={s.id === cur.id} onClick={() => setTab(s.id)} title={here(s.id) ? `On: showing ${here(s.id)!.slide}` : "Not on: open its link on that TV"}><i className={`tvs-dot${here(s.id) ? " on" : ""}`} />{i + 1}. {s.name}</button>)}
        <button className="tvs-add" onClick={addTv} title="Add a TV"><Plus size={14} /> TV</button>
      </div>

      <div className="tvs-screen" role="tabpanel">
        <div className="row tvs-namerow">
          <input className="input input-sm" defaultValue={cur.name} key={cur.id + cur.name} maxLength={30} aria-label="TV name" onBlur={(e) => e.target.value.trim() && e.target.value !== cur.name && upd({ name: fit(e.target.value.trim(), 30) })} />
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(link(ix))} title={link(ix)}><Copy size={14} /> Copy link</button>
          <a className="btn btn-sm btn-ghost" href={page(`/tv?screen=${ix + 1}`)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
          {screens.length > 1 && <button className="btn btn-sm btn-ghost" onClick={removeTv} aria-label={`Remove ${cur.name}`}><Trash2 size={14} /></button>}
        </div>
        <p className="muted xs">{here(cur.id) ? <><b className="tvs-on">On</b> · showing <b>{here(cur.id)!.slide}</b> · </> : <><b className="tvs-off">Not on</b> · </>}Open <b>{link(ix).replace(/^https?:\/\//, "")}</b> full screen (F11) on this TV.</p>

        <div className="seg seg-grid tvs-modes" role="group" aria-label="What this TV does">
          {MODES.map((m) => <button key={m.id} aria-pressed={cur.mode === m.id} title={m.hint} onClick={() => upd({ mode: m.id, hold: m.id === "hold" ? cur.hold ?? cur.slides[0]?.id ?? null : cur.hold })}>{m.label}</button>)}
        </div>
        <p className="muted xs">{MODES.find((m) => m.id === cur.mode)?.hint}.</p>

        {cur.mode !== "mirror" && (
          <>
            <ol className="tvs-list">
              {cur.slides.map((s, i) => {
                const held = cur.mode === "hold" && (cur.hold === s.id || (!cur.slides.some((x) => x.id === cur.hold) && i === 0));
                return (
                  <li key={s.id} className={held ? "is-held" : undefined}>
                    {cur.mode === "hold" && <input type="radio" name={`hold-${cur.id}`} checked={held} onChange={() => upd({ hold: s.id })} aria-label={`Hold ${slideLabel(s)}`} />}
                    <span className="tvs-what">{slideLabel(s)}{s.kind === "overlay" && !overlayDef(s.overlay) ? " (unknown)" : ""}{s.kind === "text" && s.sub ? <small> · {s.sub}</small> : null}</span>
                    {cur.mode === "rotate" && (
                      <input className="input input-sm tvs-secs" type="number" min={5} max={300} placeholder="s" value={s.secs ?? ""} title="Seconds for this slide (empty = the TV's)"
                        onChange={(e) => setSlides(cur.slides.map((x) => (x.id === s.id ? { ...x, secs: e.target.value ? Math.max(5, Math.min(300, Number(e.target.value))) : undefined } : x)))} />
                    )}
                    <button className="btn btn-xs btn-ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Earlier"><ArrowUp size={13} /></button>
                    <button className="btn btn-xs btn-ghost" disabled={i === cur.slides.length - 1} onClick={() => move(i, 1)} aria-label="Later"><ArrowDown size={13} /></button>
                    <button className="btn btn-xs btn-ghost" onClick={() => setSlides(cur.slides.filter((x) => x.id !== s.id), `Removed ${slideLabel(s)}`)} aria-label={`Remove ${slideLabel(s)}`}><Trash2 size={13} /></button>
                  </li>
                );
              })}
              {!cur.slides.length && <li className="muted small">No slides: the TV shows the join QR code. Add some below.</li>}
            </ol>
            <SlidePicker onPick={(s) => upd({ slides: [...cur.slides, s], hold: cur.mode === "hold" ? s.id : cur.hold })} label={cur.mode === "hold" ? "Add and hold" : "Add slide"} />
          </>
        )}

        <div className="tvs-presets">
          <span className="tvs-sub">Saved lists</span>
          <div className="row tvs-preset-row">
            {presets.map((p) => (
              <span key={p.id} className="tvs-preset">
                <button className="btn btn-sm" onClick={() => applyPreset(p.id)} title={`${cur.name} rotates: ${p.slides.map(slideLabel).join(", ")}`}>{p.name}</button>
                <button className="btn btn-xs btn-ghost" onClick={() => deletePreset(p.id)} aria-label={`Delete the list ${p.name}`}><Trash2 size={12} /></button>
              </span>
            ))}
          </div>
          <span className="row">
            <input className="input input-sm" value={presetName} maxLength={40} placeholder={`Save ${cur.name}'s list as…`} onChange={(e) => setPresetName(e.target.value)} aria-label="List name" />
            <button className="btn btn-sm btn-ghost" disabled={!cur.slides.length} onClick={savePreset}>Save list</button>
          </span>
        </div>

        <details className="tvs-more">
          <summary>This TV's settings</summary>
          <div className="tvs-grid">
            <label>Each slide for
              <select className="input input-sm" value={cur.secs} onChange={(e) => upd({ secs: Number(e.target.value) })}>
                <option value={0}>The usual ({state.timing.tvRotateSecs} s)</option>
                {[8, 10, 15, 20, 30, 45, 60, 90].map((v) => <option key={v} value={v}>{v} seconds</option>)}
              </select>
            </label>
            <label>Ticker
              <select className="input input-sm" value={cur.ticker} onChange={(e) => upd({ ticker: e.target.value as TvScreenConfig["ticker"] })}>
                <option value="shared">The shared announcement</option><option value="own">This TV's own</option><option value="off">None</option>
              </select>
            </label>
            {cur.ticker === "own" && (
              <label className="wide">This TV's ticker
                <input className="input input-sm" defaultValue={cur.message} key={cur.id + cur.message} maxLength={TEXT.tvMessage} placeholder="Players: lobby opens at 4 pm" onBlur={(e) => e.target.value !== cur.message && upd({ message: fit(e.target.value, TEXT.tvMessage) })} />
              </label>
            )}
            <label>Look
              <select className="input input-sm" value={cur.look} onChange={(e) => upd({ look: e.target.value as TvScreenConfig["look"] })}>
                <option value="auto">Same as the stream</option><option value="v1">v1 painted</option><option value="v2">v2 video</option>
              </select>
            </label>
            <label>Fit (TVs that cut the edges)
              <select className="input input-sm" value={cur.zoom} onChange={(e) => upd({ zoom: Number(e.target.value) })}>
                {[100, 97, 95, 92, 90].map((v) => <option key={v} value={v}>{v === 100 ? "Full (100 %)" : `${v} %`}</option>)}
              </select>
            </label>
            <label>Between slides
              <select className="input input-sm" value={!cur.stinger ? "fade" : cur.stingerInGames ? "always" : "auto"} onChange={(e) => upd({ stinger: e.target.value !== "fade", stingerInGames: e.target.value === "always" })}>
                <option value="auto">Stinger, but a quiet fade during games</option>
                <option value="always">Stinger, always</option>
                <option value="fade">A quiet fade, always</option>
              </select>
            </label>
            <label className="row"><input type="checkbox" checked={cur.header} onChange={(e) => upd({ header: e.target.checked })} /> Header with the day and clock</label>
            <label className="row" title="A 30-second victory takeover the moment a set is won"><input type="checkbox" checked={cur.celebrate !== false} onChange={(e) => upd({ celebrate: e.target.checked })} /> Celebrate wins</label>
          </div>
          <TimingField k="tvRotateSecs" value={state.timing.tvRotateSecs} onCommit={(v) => patch({ timing: { tvRotateSecs: v } })} compact />
        </details>
      </div>
      <p className="muted xs">Each TV follows its tab live. Slides with nothing to show (no poll on stream, no meal soon) are skipped. <b>Takeover</b> puts one slide on every TV (or one) for a while, then they carry on. Automations can do all of this too (the <b>tv.control</b> step).</p>
    </div>
  );
}

