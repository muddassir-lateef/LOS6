// /fight?sounds: the sound board. Every sound in the game with what it is and where it plays; voice lines with their
// transcript. ▶ Full plays the whole file; ▶ In game plays it the way the fight does (cut short where FightAudio.MAX_LEN
// says). Try a different cut with the slider, then "Copy changes" and paste it to the developer.
import { useMemo, useRef, useState } from "react";
import { FightAudio } from "../../game/fight/audio";
import { FIGHTERS, LINES, STINGS } from "../../game/fight/fighters";
import { LINE_USE, SOUND_GROUPS, type SoundEntry } from "../../game/fight/soundCatalog";
import { BASE } from "../../lib/site";

const url = (dir: string, id: string) => `${BASE}/fight/${dir}/${id}.mp3`;
const WHO: Record<string, string> = { malik: "Malik", indy: "Indy", zaryab: "Zaryab", msultanr: "MSultanr", irtaza: "Sir Irtaza", game: "Game" };

export function Sounds({ onExit }: { onExit: () => void }) {
  const playing = useRef<HTMLAudioElement | null>(null);
  const [now, setNow] = useState<string | null>(null);
  const [len, setLen] = useState<Record<string, number>>({});
  const [cuts, setCuts] = useState<Record<string, number>>({ ...FightAudio.MAX_LEN });
  const [filter, setFilter] = useState("");

  const stop = () => { playing.current?.pause(); playing.current = null; setNow(null); };
  const play = (key: string, src: string, cut?: number) => {
    stop();
    const a = new Audio(src);
    playing.current = a; setNow(key);
    a.onloadedmetadata = () => setLen((l) => ({ ...l, [src]: a.duration }));
    a.onended = () => { if (playing.current === a) setNow(null); };
    void a.play();
    if (cut) {
      // the game fades the last quarter second, then stops
      const t0 = performance.now();
      const tick = () => {
        if (playing.current !== a) return;
        const t = (performance.now() - t0) / 1000;
        if (t >= cut) { a.pause(); if (playing.current === a) setNow(null); return; }
        a.volume = t > cut - 0.25 ? Math.max(0, (cut - t) / 0.25) : 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  };

  const changed = Object.entries(cuts).filter(([k, v]) => FightAudio.MAX_LEN[k] !== v);
  const lines = useMemo(() => Object.entries(LINES).map(([id, cap]) => {
    const [who, ...rest] = id.split("-");
    const what = rest.join("-");
    return { id, who: WHO[who] ?? who, use: LINE_USE[what] ?? (id === "game-intro" ? "When the game opens" : what), cap, sting: STINGS[id] };
  }), []);
  const q = filter.toLowerCase();
  const match = (...t: (string | undefined)[]) => !q || t.some((x) => x?.toLowerCase().includes(q));

  const row = (e: SoundEntry) => {
    const src = url(e.dir, e.id), cut = cuts[e.id];
    const full = len[src];
    return (
      <tr key={e.id} className={now?.startsWith(e.id + ":") ? "on" : ""}>
        <td><code>{e.id}</code>{full ? <small> {full.toFixed(1)} s</small> : null}</td>
        <td>{e.what}</td>
        <td className="snd-used">{e.used}</td>
        <td className="snd-play">
          <button className="ww-chip" onClick={() => (now === e.id + ":full" ? stop() : play(e.id + ":full", src))}>{now === e.id + ":full" ? "■" : "▶"} Full</button>
          {cut !== undefined && <button className="ww-chip" onClick={() => (now === e.id + ":cut" ? stop() : play(e.id + ":cut", src, cut))}>{now === e.id + ":cut" ? "■" : "▶"} In game</button>}
        </td>
        <td className="snd-cut">
          {cut !== undefined ? (
            <label>
              <input type="range" min={0.2} max={Math.max(4, Math.ceil(full ?? 4))} step={0.1} value={cut} onChange={(ev) => setCuts((c) => ({ ...c, [e.id]: +ev.target.value }))} />
              <span>cut at {cut.toFixed(1)} s{FightAudio.MAX_LEN[e.id] !== cut ? " *" : ""}</span>
            </label>
          ) : <span className="ww-dim">plays in full</span>}
        </td>
      </tr>
    );
  };

  return (
    <div className="snd">
      <header className="snd-top">
        <h1>Sound board</h1>
        <input placeholder="Filter: a name, a move, a word…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {changed.length > 0 && (
          <button className="ww-btn" onClick={() => void navigator.clipboard?.writeText("Sound cuts (seconds): " + changed.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", "))}>
            Copy changes ({changed.length})
          </button>
        )}
        <button className="ww-btn" onClick={() => { stop(); onExit(); }}>Back</button>
      </header>
      <p className="snd-note">▶ <b>Full</b> plays the whole file. ▶ <b>In game</b> plays it the way the fight does, cut short with a quick fade. Move a slider to try another cut, then <b>Copy changes</b> and send it over.</p>

      <h2>Voice lines</h2>
      <table className="snd-table">
        <thead><tr><th>Line</th><th>Transcript</th><th>When it plays</th><th /></tr></thead>
        <tbody>
          {lines.filter((l) => match(l.id, l.who, l.use, l.cap.ur, l.cap.en)).map((l) => {
            const src = url("audio", l.id);
            return (
              <tr key={l.id} className={now === l.id ? "on" : ""}>
                <td><b>{l.who}</b><br /><code>{l.id}</code>{len[src] ? <small> {len[src].toFixed(1)} s</small> : null}</td>
                <td><span className="snd-ur">{l.cap.ur}</span><br /><span className="snd-en">{l.cap.en}</span></td>
                <td className="snd-used">{l.use}{l.sting ? ` · with the song ${l.sting}` : ""}</td>
                <td className="snd-play"><button className="ww-chip" onClick={() => (now === l.id ? stop() : play(l.id, src))}>{now === l.id ? "■" : "▶"} Play</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {SOUND_GROUPS.map((g) => {
        const items = g.items.filter((e) => match(e.id, e.what, e.used));
        if (!items.length) return null;
        return (
          <section key={g.title}>
            <h2>{g.title}</h2>
            <table className="snd-table">
              <thead><tr><th>File</th><th>What it is</th><th>When it plays</th><th /><th>Cut</th></tr></thead>
              <tbody>{items.map(row)}</tbody>
            </table>
          </section>
        );
      })}
      <p className="snd-note">Fighters: {Object.values(FIGHTERS).map((f) => f.name).join(", ")}. Files are in /fight/audio (voices), /fight/sfx and /fight/music.</p>
    </div>
  );
}
