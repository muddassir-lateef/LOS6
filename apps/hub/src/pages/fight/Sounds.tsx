// /fight?sounds: the sound board. Every sound in the game: play it, trim it (start, cut), set its volume, replace it
// with an upload; and each fighter's moves, previewed with their animation and sound, where the sound effect and voice
// line of each move can be swapped (for any sound, or a new upload). Staff save it for everyone (soundConfig.ts); the
// games pick it up the next time they load. Anyone else can listen but not save.
import { useEffect, useMemo, useRef, useState } from "react";
import { FightAudio } from "../../game/fight/audio";
import { FIGHTERS, LINES, MOVE_LIST, ROSTER, STINGS } from "../../game/fight/fighters";
import { loadSprites, stripOf } from "../../game/fight/render";
import { emptyConfig, loadSoundConfig, saveSoundConfig, soundUrl, uploadSound, type SoundConfig, type SoundKey } from "../../game/fight/soundConfig";
import { LINE_USE, SOUND_GROUPS } from "../../game/fight/soundCatalog";
import type { FighterId, MoveDef, Sfx } from "../../game/fight/types";
import { isStaff, useAuth } from "../../lib/auth";
import { BASE } from "../../lib/site";
import { offerUndo } from "../../lib/undo";

const WHO: Record<string, string> = { malik: "Malik", indy: "Indy", zaryab: "Zaryab", msultanr: "MSultanr", irtaza: "Sir Irtaza", game: "Game" };
const clone = (c: SoundConfig): SoundConfig => JSON.parse(JSON.stringify(c));
const MAX_MB = 10;

// ---- the player: Web Audio, so it trims and sets volume exactly the way the game does
let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
function buffer(url: string) {
  if (!buffers.has(url)) {
    buffers.set(url, (async () => {
      try { const r = await fetch(url); if (!r.ok) return null; return await ctx!.decodeAudioData(await r.arrayBuffer()); } catch { return null; }
    })());
  }
  return buffers.get(url)!;
}
interface Playing { stop: () => void }
async function playUrl(url: string, opt: { start?: number; cut?: number; gain?: number; delay?: number } = {}): Promise<Playing | null> {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") await ctx.resume();
  const buf = await buffer(url);
  if (!buf) return null;
  const from = Math.max(0, Math.min(buf.duration - 0.05, opt.start ?? 0)), level = opt.gain ?? 1, at = ctx.currentTime + (opt.delay ?? 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = level;
  src.connect(g).connect(ctx.destination); src.start(at, from);
  if (opt.cut && buf.duration - from > opt.cut) {
    const fade = Math.min(0.25, opt.cut / 3);
    g.gain.setValueAtTime(level, at + opt.cut - fade); g.gain.linearRampToValueAtTime(0, at + opt.cut); src.stop(at + opt.cut + 0.02);
  }
  return { stop: () => { try { src.stop(); } catch { /* ended */ } } };
}

// ---- every sound, by key
interface Item { key: SoundKey; title: string; what: string; used: string; who?: string }
function allItems(): { title: string; items: Item[] }[] {
  const voice: Item[] = Object.entries(LINES).map(([id, cap]) => {
    const [who, ...rest] = id.split("-"), what = rest.join("-");
    return { key: `audio/${id}`, title: id, who: WHO[who] ?? who, what: `${cap.ur} — ${cap.en}`,
      used: (what.startsWith("vs-") ? `Intro against ${WHO[what.slice(3)] ?? what.slice(3)} (instead of the usual intro)` : LINE_USE[what] ?? (id === "game-intro" ? "When the game opens" : what)) + (STINGS[id] ? ` · with the song ${STINGS[id]}` : "") };
  });
  return [
    { title: "Voice lines", items: voice },
    ...SOUND_GROUPS.map((g) => ({ title: g.title, items: g.items.map((e) => ({ key: `${e.dir}/${e.id}`, title: e.id, what: e.what, used: e.used })) })),
  ];
}
const defaultCut = (key: SoundKey) => (key.startsWith("sfx/") ? FightAudio.MAX_LEN[key.slice(4)] : undefined);

/** Every sound a move can be given, for the pickers. */
function choices(cfg: SoundConfig) {
  const sfx = [...new Set(Object.values(FightAudio.FILES).flat()), ...SOUND_GROUPS.flatMap((g) => g.items.filter((e) => e.dir === "sfx").map((e) => e.id))];
  return {
    sfx: [...new Set(sfx)].map((id) => ({ key: `sfx/${id}`, label: id })),
    lines: Object.keys(LINES).map((id) => ({ key: `audio/${id}`, label: `${id}: ${LINES[id].en}` })),
    custom: Object.entries(cfg.custom).map(([id, c]) => ({ key: `custom/${id}`, label: `⬆ ${c.label}` })),
  };
}

// what the game plays when a move starts (sim.ts start() and spawn()), for the preview
const PROJECTILE_SFX: Record<string, Sfx> = { goat: "goat", coin: "coin", cannonball: "cannon", chord: "chord", boulder: "trebuchet" };
const firstFile = (k?: Sfx) => (k ? FightAudio.FILES[k]?.[0] : undefined);

export function Sounds({ onExit }: { onExit: () => void }) {
  const auth = useAuth();
  const staff = isStaff(auth.profile);
  const [saved, setSaved] = useState<SoundConfig>(emptyConfig());
  const [cfg, setCfg] = useState<SoundConfig>(emptyConfig());
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"moves" | "all">("moves");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSaved, setLastSaved] = useState<SoundConfig | null>(null);
  const [editing, setEditing] = useState<SoundKey | null>(null);
  useEffect(() => { void loadSoundConfig(true).then((c) => { setSaved(clone(c)); setCfg(clone(c)); setReady(true); }); }, []);

  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const set = (f: (c: SoundConfig) => void) => setCfg((c) => { const n = clone(c); f(n); return n; });

  // one thing playing at a time
  const playing = useRef<Playing[]>([]);
  const [now, setNow] = useState<string | null>(null);
  const stop = () => { for (const p of playing.current) p.stop(); playing.current = []; setNow(null); };
  useEffect(() => stop, []);
  const opts = (key: SoundKey) => ({ start: cfg.starts[key], cut: cfg.cuts[key] ?? defaultCut(key), gain: cfg.gains[key] ?? 1 });
  const playKey = async (tag: string, key: SoundKey, original = false) => {
    stop(); setNow(tag);
    const p = await playUrl(original ? `${BASE}/fight/${key}.mp3` : soundUrl(BASE, key, cfg), original ? { cut: defaultCut(key) } : opts(key));
    if (p) playing.current.push(p); else setMsg(`Couldn't play ${key}.`);
  };

  const save = async () => {
    setBusy(true); setMsg(null);
    const before = clone(saved);
    try {
      await saveSoundConfig(cfg);
      setSaved(clone(cfg)); setLastSaved(before);
      offerUndo("Fight sounds saved", async () => { await saveSoundConfig(before); setSaved(clone(before)); setCfg(clone(before)); });
      setMsg("Saved. Games pick it up the next time they load (refresh an open game or OBS scene).");
    } catch (e) { setMsg(`Not saved: ${(e as Error).message}`); }
    setBusy(false);
  };
  const undoSave = async () => {
    if (!lastSaved) return;
    setBusy(true);
    try { await saveSoundConfig(lastSaved); setSaved(clone(lastSaved)); setCfg(clone(lastSaved)); setLastSaved(null); setMsg("Back to how it was before that save."); }
    catch (e) { setMsg(`Couldn't undo: ${(e as Error).message}`); }
    setBusy(false);
  };

  /** Upload a file; returns its URL (or null). */
  const upload = async (file: File | undefined, name: string) => {
    if (!file) return null;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name)) { setMsg("That isn't a sound file (mp3, wav, ogg, m4a)."); return null; }
    if (file.size > MAX_MB * 1048576) { setMsg(`Too big: the limit is ${MAX_MB} MB.`); return null; }
    setBusy(true); setMsg(`Uploading ${file.name}…`);
    try { const url = await uploadSound(file, name); setMsg(`Uploaded ${file.name}. Save to use it in the game.`); return url; }
    catch (e) { setMsg(`Upload failed: ${(e as Error).message}`); return null; }
    finally { setBusy(false); }
  };
  const addCustom = async (file: File | undefined) => {
    const id = `u${Date.now().toString(36)}`;
    const url = await upload(file, id);
    if (!url || !file) return null;
    set((c) => { c.custom[id] = { url, label: file.name.replace(/\.[^.]+$/, "") }; });
    return `custom/${id}` as SoundKey;
  };

  return (
    <div className="snd">
      <header className="snd-top">
        <h1>Sound board</h1>
        <div className="snd-tabs">
          <button className={`ww-chip${tab === "moves" ? " on" : ""}`} onClick={() => setTab("moves")}>Moves</button>
          <button className={`ww-chip${tab === "all" ? " on" : ""}`} onClick={() => setTab("all")}>All sounds</button>
        </div>
        {staff ? (
          <>
            {dirty && <button className="ww-btn" disabled={busy} onClick={() => setCfg(clone(saved))}>Discard</button>}
            <button className={`ww-btn${dirty ? " snd-save" : ""}`} disabled={busy || !dirty} onClick={() => void save()}>{dirty ? "Save for everyone" : "Saved"}</button>
            {lastSaved && !dirty && <button className="ww-btn" disabled={busy} onClick={() => void undoSave()}>Undo save</button>}
          </>
        ) : <span className="ww-dim">{auth.loading ? "" : "Listen only: sign in as crew to change sounds"}</span>}
        <button className="ww-btn" onClick={() => { stop(); onExit(); }}>Back</button>
      </header>
      {msg && <p className="snd-msg">{msg}</p>}
      {!ready ? <p className="snd-note">Loading the sound settings…</p> : tab === "moves"
        ? <Moves cfg={cfg} set={set} staff={staff} now={now} stop={stop} playing={playing} setNow={setNow} opts={opts} addCustom={addCustom} edit={(k) => { stop(); setEditing(k); }} />
        : <AllSounds cfg={cfg} set={set} staff={staff} now={now} stop={stop} playKey={playKey} upload={upload} edit={(k) => { stop(); setEditing(k); }} />}
      {editing && <CropEditor key={editing} k={editing} cfg={cfg} set={set} staff={staff} onClose={() => setEditing(null)} />}
    </div>
  );
}

type SetCfg = (f: (c: SoundConfig) => void) => void;

// ---------------------------------------------------------------- every sound: play, trim, volume, replace
function AllSounds({ cfg, set, staff, now, stop, playKey, upload, edit }: {
  edit: (k: SoundKey) => void;
  cfg: SoundConfig; set: SetCfg; staff: boolean; now: string | null; stop: () => void;
  playKey: (tag: string, key: SoundKey, original?: boolean) => Promise<void>; upload: (f: File | undefined, name: string) => Promise<string | null>;
}) {
  const [filter, setFilter] = useState("");
  const [len, setLen] = useState<Record<string, number>>({});
  const groups = useMemo(allItems, []);
  const q = filter.toLowerCase();
  const match = (i: Item) => !q || [i.key, i.who, i.what, i.used].some((x) => x?.toLowerCase().includes(q));
  const changed = (key: SoundKey) => key in cfg.files || key in cfg.starts || key in cfg.cuts || key in cfg.gains;
  const reset = (key: SoundKey) => set((c) => { delete c.files[key]; delete c.starts[key]; delete c.cuts[key]; delete c.gains[key]; });
  useEffect(() => {
    // the files' lengths, for the sliders
    let alive = true;
    for (const g of groups) for (const i of g.items) {
      const a = new Audio(); a.preload = "metadata"; a.src = soundUrl(BASE, i.key, cfg);
      a.onloadedmetadata = () => { if (alive) setLen((l) => ({ ...l, [i.key]: a.duration })); };
    }
    return () => { alive = false; };
  }, [groups, cfg.files]);

  const custom = Object.entries(cfg.custom);
  return (
    <>
      <div className="snd-bar">
        <input placeholder="Filter: a name, a move, a word…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <span className="snd-note">▶ plays it as the game will (with your trims). <b>Original</b> plays the file that ships with the game.</span>
      </div>
      {groups.map((g) => {
        const items = g.items.filter(match);
        if (!items.length) return null;
        return (
          <section key={g.title}>
            <h2>{g.title}</h2>
            <table className="snd-table">
              <thead><tr><th>Sound</th><th>What it is</th><th>When it plays</th><th /><th>Trim and volume</th></tr></thead>
              <tbody>{items.map((i) => {
                const full = len[i.key] ?? 4, start = cfg.starts[i.key] ?? 0, cut = cfg.cuts[i.key] ?? defaultCut(i.key), gain = cfg.gains[i.key] ?? 1;
                return (
                  <tr key={i.key} className={`${now?.startsWith(i.key) ? "on" : ""}${changed(i.key) ? " snd-changed" : ""}`}>
                    <td>{i.who && <><b>{i.who}</b><br /></>}<code>{i.title}</code>{len[i.key] ? <small> {len[i.key].toFixed(1)} s</small> : null}
                      {cfg.files[i.key] && <div className="snd-tag">replaced by an upload</div>}</td>
                    <td className="snd-what">{i.what}</td>
                    <td className="snd-used">{i.used}</td>
                    <td className="snd-play">
                      <button className="ww-chip" onClick={() => (now === i.key ? stop() : void playKey(i.key, i.key))}>{now === i.key ? "■" : "▶"} Play</button>
                      {changed(i.key) && <button className="ww-chip" onClick={() => (now === i.key + ":o" ? stop() : void playKey(i.key + ":o", i.key, true))}>{now === i.key + ":o" ? "■" : "▶"} Original</button>}
                      <button className="ww-chip" onClick={() => edit(i.key)}>✂ Edit / crop</button>
                      {staff && (
                        <label className="ww-chip snd-up">⬆ Replace
                          <input type="file" accept="audio/*" hidden onChange={async (e) => { const url = await upload(e.target.files?.[0], i.title); e.target.value = ""; if (url) set((c) => { c.files[i.key] = url; delete c.starts[i.key]; delete c.cuts[i.key]; }); }} />
                        </label>
                      )}
                      {staff && changed(i.key) && <button className="ww-chip" onClick={() => reset(i.key)}>Reset</button>}
                    </td>
                    <td className="snd-cut">
                      <label>start {start.toFixed(2)} s
                        <input type="range" disabled={!staff} min={0} max={Math.max(0.5, full - 0.1)} step={0.05} value={start}
                          onChange={(e) => set((c) => { const v = +e.target.value; if (v > 0) c.starts[i.key] = v; else delete c.starts[i.key]; })} /></label>
                      <label>{cut ? `stops after ${cut.toFixed(1)} s` : "plays to the end"}
                        <input type="range" disabled={!staff} min={0.2} max={Math.max(1, Math.ceil(full))} step={0.1} value={cut ?? Math.ceil(full)}
                          onChange={(e) => set((c) => { const v = +e.target.value; if (v >= Math.ceil(full) && !defaultCut(i.key)) delete c.cuts[i.key]; else c.cuts[i.key] = v; })} /></label>
                      <label>volume {Math.round(gain * 100)}%
                        <input type="range" disabled={!staff} min={0} max={2} step={0.05} value={gain}
                          onChange={(e) => set((c) => { const v = +e.target.value; if (v === 1) delete c.gains[i.key]; else c.gains[i.key] = v; })} /></label>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </section>
        );
      })}
      {custom.length > 0 && (
        <section>
          <h2>Uploaded sounds</h2>
          <table className="snd-table"><tbody>{custom.map(([id, c]) => {
            const key = `custom/${id}`, used = Object.entries(cfg.moves).filter(([, m]) => m.sfx === key || m.line === key).map(([k]) => k);
            return (
              <tr key={id}>
                <td><input className="snd-name" disabled={!staff} value={c.label} onChange={(e) => set((x) => { x.custom[id].label = e.target.value; })} /></td>
                <td className="snd-used">{used.length ? `Used by ${used.join(", ")}` : "Not used by any move yet"}</td>
                <td className="snd-play">
                  <button className="ww-chip" onClick={() => (now === key ? stop() : void playKey(key, key))}>{now === key ? "■" : "▶"} Play</button>
                  <button className="ww-chip" onClick={() => edit(key)}>✂ Edit / crop</button>
                  {staff && <button className="ww-chip" onClick={() => set((x) => { delete x.custom[id]; for (const m of Object.values(x.moves)) { if (m.sfx === key) delete m.sfx; if (m.line === key) delete m.line; } })}>Remove</button>}
                </td>
              </tr>
            );
          })}</tbody></table>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- moves: the animation with its sound, and what plays
function Moves({ cfg, set, staff, now, stop, playing, setNow, opts, addCustom, edit }: {
  edit: (k: SoundKey) => void;
  cfg: SoundConfig; set: SetCfg; staff: boolean; now: string | null; stop: () => void;
  playing: React.MutableRefObject<Playing[]>; setNow: (s: string | null) => void;
  opts: (k: SoundKey) => { start?: number; cut?: number; gain: number }; addCustom: (f: File | undefined) => Promise<SoundKey | null>;
}) {
  const [who, setWho] = useState<FighterId>("malik");
  const [, setLoaded] = useState(0);
  useEffect(() => { void Promise.all(ROSTER.map((id) => loadSprites(id, BASE))).then(() => setLoaded((n) => n + 1)); }, []);
  const d = FIGHTERS[who];
  const names = useMemo(() => {
    // the move list's names, by the animation each one plays
    const byAnim: Record<string, string> = { light: "Light (L)", heavy: "Heavy (H)", crouchLight: "Crouching Light (↓ + L)", crouchHeavy: "Sweep (↓ + H)",
      airLight: "Jumping Light", airHeavy: "Jumping Heavy", taunt: "Taunt (T)", dare: "Taunt (T)" };
    for (const [input, name, , anim] of MOVE_LIST[who] ?? []) if (anim) byAnim[anim] = `${name} (${input})`;
    return byAnim;
  }, [who]);
  const pick = choices(cfg);
  const moves = Object.values(d.moves) as MoveDef[];

  return (
    <>
      <div className="snd-fighters">
        {ROSTER.map((id) => <button key={id} className={`ww-chip${who === id ? " on" : ""}`} onClick={() => { stop(); setWho(id); }}>{FIGHTERS[id].name}</button>)}
      </div>
      <p className="snd-note">▶ <b>Preview</b> plays the move's animation at game speed with the sounds it makes. Pick another sound effect or voice line for any move, or upload a new one. <b>Default</b> is what the game does now.</p>
      <div className="snd-moves">
        {moves.map((m) => {
          const mk = `${who}.${m.id}`, choice = cfg.moves[mk] ?? {};
          const defSfx = m.sfx ? FightAudio.FILES[m.sfx]?.join(" / ") : m.kind === "tarzan" ? "vine" : m.kind === "grab" ? "grab" : undefined;
          const defLine = m.line;
          const sfxKey = choice.sfx !== undefined ? choice.sfx : m.sfx ? `sfx/${firstFile(m.sfx)}` : "";
          const lineKey = choice.line !== undefined ? choice.line : defLine ? `audio/${defLine}` : "";
          const tag = `move:${mk}`;
          const preview = async () => {
            stop(); setNow(tag);
            const out: (Playing | null)[] = [];
            const at = (key: SoundKey, delay: number) => playUrl(soundUrl(BASE, key, cfg), { ...opts(key), delay });
            if (sfxKey) out.push(await at(sfxKey, 0));
            if (lineKey) out.push(await at(lineKey, 0));
            if (m.cost) out.push(await at("sfx/super", 0));
            if (m.kind === "tarzan" && !m.sfx && choice.sfx === undefined) out.push(await at("sfx/vine", 0));
            if (m.kind === "grab" && choice.sfx === undefined) out.push(await at("sfx/grab", 0));
            const proj = m.projectile && !Array.isArray(m.projectile) ? m.projectile : null;
            const ps = proj ? firstFile(PROJECTILE_SFX[proj.kind]) : undefined;
            if (ps && m.throwAt !== undefined) out.push(await at(`sfx/${ps}`, m.throwAt / 60));
            playing.current = out.filter(Boolean) as Playing[];
          };
          const select = (field: "sfx" | "line", v: string) => set((c) => {
            const cur = { ...(c.moves[mk] ?? {}) };
            if (v === "default") delete cur[field]; else cur[field] = v === "none" ? "" : v;
            if (cur.sfx === undefined && cur.line === undefined) delete c.moves[mk]; else c.moves[mk] = cur;
          });
          const val = (field: "sfx" | "line") => (choice[field] === undefined ? "default" : choice[field] === "" ? "none" : choice[field]!);
          return (
            <div key={m.id} className={`snd-move${now === tag ? " on" : ""}${cfg.moves[mk] ? " snd-changed" : ""}`}>
              <MovePreview who={who} anim={m.anim} seconds={m.frames / 60} play={now === tag} onEnd={() => { if (now === tag) setNow(null); }} />
              <div className="snd-move-body">
                <h3>{names[m.anim] ?? m.id} <small>{m.id} · {(m.frames / 60).toFixed(2)} s</small></h3>
                <button className="ww-chip" onClick={() => (now === tag ? stop() : void preview())}>{now === tag ? "■ Stop" : "▶ Preview"}</button>
                <label>{sfxKey ? <span className="snd-lab">Sound effect <button className="snd-mini" title="Edit / crop this sound" onClick={(e) => { e.preventDefault(); edit(sfxKey); }}>✂ crop</button></span> : "Sound effect"}
                  <select disabled={!staff} value={val("sfx")} onChange={(e) => select("sfx", e.target.value)}>
                    <option value="default">Default{defSfx ? `: ${defSfx}` : ": none"}</option>
                    <option value="none">None</option>
                    {pick.custom.length > 0 && <optgroup label="Uploads">{pick.custom.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>}
                    <optgroup label="Sound effects">{pick.sfx.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>
                    <optgroup label="Voice lines">{pick.lines.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>
                  </select>
                </label>
                <label>{lineKey ? <span className="snd-lab">Voice line <button className="snd-mini" title="Edit / crop this line" onClick={(e) => { e.preventDefault(); edit(lineKey); }}>✂ crop</button></span> : "Voice line"}
                  <select disabled={!staff} value={val("line")} onChange={(e) => select("line", e.target.value)}>
                    <option value="default">Default{defLine ? `: ${defLine}` : ": none"}</option>
                    <option value="none">None</option>
                    {pick.custom.length > 0 && <optgroup label="Uploads">{pick.custom.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>}
                    <optgroup label="Voice lines">{pick.lines.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>
                    <optgroup label="Sound effects">{pick.sfx.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>
                  </select>
                </label>
                {lineKey && LINES[lineKey.slice(6)] && <p className="snd-cap">“{LINES[lineKey.slice(6)].ur}” <i>{LINES[lineKey.slice(6)].en}</i></p>}
                {staff && (
                  <div className="snd-move-up">
                    <label className="ww-chip snd-up">⬆ New sound effect
                      <input type="file" accept="audio/*" hidden onChange={async (e) => { const k = await addCustom(e.target.files?.[0]); e.target.value = ""; if (k) select("sfx", k); }} />
                    </label>
                    <label className="ww-chip snd-up">⬆ New voice line
                      <input type="file" accept="audio/*" hidden onChange={async (e) => { const k = await addCustom(e.target.files?.[0]); e.target.value = ""; if (k) select("line", k); }} />
                    </label>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="snd-note">To trim or change the volume of any of these sounds, use <b>All sounds</b>; uploads show at the bottom there.</p>
    </>
  );
}

/** The move's animation: it loops gently; when previewing it plays once at game speed. */
function MovePreview({ who, anim, seconds, play, onEnd }: { who: FighterId; anim: string; seconds: number; play: boolean; onEnd: () => void }) {
  const st = stripOf(who, anim), height = 170;
  const [run, setRun] = useState(0);
  useEffect(() => { if (play) setRun((n) => n + 1); }, [play]);
  if (!st) return <div className="t3-preview snd-anim" style={{ height }} />;
  const k = height / st.h, w = st.w * k;
  const once = play && run > 0;
  return (
    <div className="t3-preview snd-anim" style={{ height }}>
      <div key={`${st.url}-${once ? run : "loop"}`} className="t3-strip" onAnimationEnd={once ? onEnd : undefined} style={{
        width: w, height, backgroundImage: `url(${st.url})`, backgroundSize: `${st.n * w}px ${height}px`,
        ["--sw" as string]: `${-st.n * w}px`,
        animation: once ? `t3-strip ${seconds.toFixed(2)}s steps(${st.n}) 1 forwards` : `t3-strip ${(st.n / st.fps).toFixed(2)}s steps(${st.n}) infinite`,
      }} />
    </div>
  );
}

// ---------------------------------------------------------------- the editor: crop on the waveform, volume
/** Drag the handles (or drag across the waveform) to choose the part that plays; scroll to zoom. Apply keeps the
 *  file as it is and stores where to start and stop, so it can always be undone (Reset, or the sound's Reset). */
function CropEditor({ k, cfg, set, staff, onClose }: { k: SoundKey; cfg: SoundConfig; set: SetCfg; staff: boolean; onClose: () => void }) {
  const url = soundUrl(BASE, k, cfg);
  const [buf, setBuf] = useState<AudioBuffer | null | undefined>(undefined);
  const [a, setA] = useState(cfg.starts[k] ?? 0);
  const [b, setB] = useState<number>(0);
  const [gain, setGain] = useState(cfg.gains[k] ?? 1);
  const [view, setView] = useState<[number, number]>([0, 1]);
  const [head, setHead] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<{ p: Playing; t0: number; from: number; to: number } | null>(null);
  const drag = useRef<"a" | "b" | null>(null);

  useEffect(() => {
    ctx ??= new AudioContext();
    let alive = true;
    void buffer(url).then((x) => {
      if (!alive) return;
      setBuf(x);
      if (!x) return;
      const d = x.duration, from = Math.min(cfg.starts[k] ?? 0, d), cut = cfg.cuts[k] ?? defaultCut(k);
      setA(from); setB(cut ? Math.min(d, from + cut) : d); setView([0, d]);
    });
    return () => { alive = false; play.current?.p.stop(); };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const dur = buf?.duration ?? 1;
  // the waveform's peaks for the part in view
  const peaks = useMemo(() => {
    if (!buf) return [];
    const ch = buf.getChannelData(0), n = 900, [v0, v1] = view, out: [number, number][] = [];
    const s0 = Math.floor(v0 * buf.sampleRate), per = Math.max(1, Math.floor(((v1 - v0) * buf.sampleRate) / n));
    for (let i = 0; i < n; i++) {
      let lo = 0, hi = 0;
      for (let j = s0 + i * per, e = Math.min(ch.length, j + per); j < e; j++) { const v = ch[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
      out.push([lo, hi]);
    }
    return out;
  }, [buf, view]);

  // draw
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const W = (c.width = c.clientWidth * devicePixelRatio), H = (c.height = c.clientHeight * devicePixelRatio), g = c.getContext("2d")!;
    const [v0, v1] = view, X = (t: number) => ((t - v0) / (v1 - v0)) * W;
    g.fillStyle = "#1a130d"; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(226,179,60,0.14)"; g.fillRect(X(a), 0, X(b) - X(a), H);
    const mid = H / 2, bw = W / Math.max(1, peaks.length);
    peaks.forEach(([lo, hi], i) => {
      const t = v0 + ((i + 0.5) / peaks.length) * (v1 - v0);
      g.fillStyle = t >= a && t <= b ? "#f0c75e" : "#5d4a33";
      g.fillRect(i * bw, mid - hi * mid * 0.95, Math.max(1, bw - 0.5), Math.max(1, (hi - lo) * mid * 0.95));
    });
    // seconds along the bottom
    g.fillStyle = "#9c8b6c"; g.font = `${11 * devicePixelRatio}px system-ui`;
    const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].find((s) => (v1 - v0) / s < 12) ?? 10;
    for (let t = Math.ceil(v0 / step) * step; t < v1; t += step) { g.fillRect(X(t), H - 6 * devicePixelRatio, 1, 6 * devicePixelRatio); g.fillText(`${+t.toFixed(2)}s`, X(t) + 3, H - 8 * devicePixelRatio); }
    for (const [t, lab] of [[a, "start"], [b, "end"]] as const) {
      g.fillStyle = "#ffd27a"; g.fillRect(X(t) - devicePixelRatio, 0, 2 * devicePixelRatio, H);
      g.fillRect(X(t) - 6 * devicePixelRatio, 0, 12 * devicePixelRatio, 14 * devicePixelRatio);
      g.fillStyle = "#1a1210"; g.font = `bold ${9 * devicePixelRatio}px system-ui`; g.fillText(lab[0].toUpperCase(), X(t) - 3 * devicePixelRatio, 11 * devicePixelRatio);
    }
    if (head !== null) { g.fillStyle = "#fff"; g.fillRect(X(head), 0, devicePixelRatio, H); }
  }, [peaks, a, b, view, head]);

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return Math.max(0, Math.min(dur, view[0] + ((clientX - r.left) / r.width) * (view[1] - view[0])));
  };
  const near = (t: number, x: number) => Math.abs(t - x) / (view[1] - view[0]) < 0.015;
  const down = (e: React.PointerEvent) => {
    if (!buf) return;
    const t = timeAt(e.clientX);
    canvas.current!.setPointerCapture(e.pointerId);
    if (near(t, a)) drag.current = "a";
    else if (near(t, b)) drag.current = "b";
    else { setA(t); setB(t); drag.current = "b"; }
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const t = timeAt(e.clientX);
    if (drag.current === "a") { if (t > b) { setA(b); setB(t); drag.current = "b"; } else setA(t); }
    else { if (t < a) { setB(a); setA(t); drag.current = "a"; } else setB(t); }
  };
  const up = () => { drag.current = null; if (b - a < 0.02) { setB(Math.min(dur, a + 0.2)); } };
  const wheel = (e: React.WheelEvent) => {
    if (!buf) return;
    const t = timeAt(e.clientX), f = e.deltaY > 0 ? 1.25 : 0.8, [v0, v1] = view;
    const w = Math.max(0.05, Math.min(dur, (v1 - v0) * f)), n0 = Math.max(0, Math.min(dur - w, t - ((t - v0) / (v1 - v0)) * w));
    setView([n0, n0 + w]);
  };

  const stopPlay = () => { play.current?.p.stop(); play.current = null; setHead(null); };
  const start = async (from: number, to: number) => {
    stopPlay();
    const p = await playUrl(url, { start: from, cut: to - from, gain });
    if (!p || !ctx) return;
    play.current = { p, t0: ctx.currentTime, from, to };
    const tick = () => {
      const cur = play.current; if (!cur || !ctx) return;
      const t = cur.from + (ctx.currentTime - cur.t0);
      if (t >= cur.to) { stopPlay(); return; }
      setHead(t); requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); if (play.current) stopPlay(); else void start(a, b); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const apply = () => {
    set((c) => {
      if (a > 0.005) c.starts[k] = +a.toFixed(3); else delete c.starts[k];
      // to the end: no cut (or, for a sound the game cuts short by default, a cut long enough to play it all)
      if (b >= dur - 0.005) { if (defaultCut(k)) c.cuts[k] = +(dur - a + 0.05).toFixed(3); else delete c.cuts[k]; }
      else c.cuts[k] = +(b - a).toFixed(3);
      if (Math.abs(gain - 1) > 0.001) c.gains[k] = gain; else delete c.gains[k];
    });
    onClose();
  };
  const num = (v: number, f: (x: number) => void) => (
    <input type="number" min={0} max={+dur.toFixed(2)} step={0.01} value={+v.toFixed(2)} onChange={(e) => f(Math.max(0, Math.min(dur, +e.target.value || 0)))} />
  );
  const name = k.startsWith("custom/") ? cfg.custom[k.slice(7)]?.label ?? k : k.split("/").slice(1).join("/");

  return (
    <div className="snd-modal" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="snd-editor">
        <header><h2>✂ {name}</h2><span className="ww-dim">{buf ? `${dur.toFixed(2)} s` : ""}</span><button className="ww-btn" onClick={onClose}>Close</button></header>
        {buf === undefined ? <p className="snd-note">Loading…</p> : buf === null ? <p className="snd-msg">Couldn't load this sound.</p> : (
          <>
            <canvas ref={canvas} className="snd-wave" onPointerDown={down} onPointerMove={move} onPointerUp={up} onWheel={wheel} />
            <p className="snd-note">Drag the <b>start</b> and <b>end</b> handles, or drag across the waveform to pick a new part. Scroll to zoom in for a precise cut. <b>Space</b> plays the selection.</p>
            <div className="snd-ed-row">
              <button className="ww-btn snd-save" onClick={() => (play.current ? stopPlay() : void start(a, b))}>{head !== null ? "■ Stop" : "▶ Play selection"}</button>
              <button className="ww-btn" onClick={() => void start(0, dur)}>▶ Whole file</button>
              <label>Start {num(a, (x) => setA(Math.min(x, b - 0.02)))} s</label>
              <label>End {num(b, (x) => setB(Math.max(x, a + 0.02)))} s</label>
              <span className="ww-dim">plays {(b - a).toFixed(2)} s</span>
            </div>
            <div className="snd-ed-row">
              <button className="ww-chip" onClick={() => setView([Math.max(0, a - (b - a) * 0.15), Math.min(dur, b + (b - a) * 0.15)])}>Zoom to selection</button>
              <button className="ww-chip" onClick={() => setView([0, dur])}>Show all</button>
              <button className="ww-chip" onClick={() => { setA(0); setB(dur); }}>Select all</button>
              <label className="snd-vol">Volume {Math.round(gain * 100)}%<input type="range" min={0} max={2} step={0.05} value={gain} onChange={(e) => setGain(+e.target.value)} /></label>
            </div>
            <footer>
              {staff ? <button className="ww-btn snd-save" onClick={apply}>Apply crop</button> : <span className="ww-dim">Listen only: sign in as crew to change sounds</span>}
              <button className="ww-btn" onClick={onClose}>Cancel</button>
              <span className="snd-note">The original file is kept: Reset brings it back. Then <b>Save for everyone</b> at the top.</span>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
