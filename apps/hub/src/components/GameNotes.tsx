// The crew's note on a game (Game log → a game, once it has started; lib/gameNotes.ts, table game_notes): the unique
// strat that changed the game or anything exceptional, in up to 4 lines, with a few tags. It shows on the cabin
// screens and feeds the AI scouting briefs once the game has a result. Every save offers Undo.

import { NotebookPen, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { addNote, checkNote, editNote, NOTE_CHARS, NOTE_HINT, NOTE_LINES, NOTE_TAGS, removeNote, type GameNote } from "../lib/gameNotes";
import type { Series } from "../lib/series";

export function GameNotes({ s, game, rows, done }: { s: Series; game: number; rows: GameNote[]; done: boolean }) {
  const [editing, setEditing] = useState<GameNote | "new" | null>(rows.length ? null : "new");
  return (
    <div className="gn">
      <div className="gn-head">
        <b><NotebookPen size={15} /> Crew note</b>
        <span className="muted xs">{done ? "On the cabin screens and in the AI briefs." : "Goes on the cabin screens and into the AI briefs once this game has a result."}</span>
        {editing === null && <button className="btn btn-sm btn-ghost" onClick={() => setEditing("new")}>Add a note</button>}
      </div>
      {rows.map((n) => editing !== null && editing !== "new" && editing.id === n.id ? (
        <NoteForm key={n.id} s={s} game={game} note={n} onDone={() => setEditing(null)} />
      ) : (
        <div key={n.id} className="gn-note">
          <p>{n.body}</p>
          <span className="gn-meta">
            {n.tags.map((t) => <i key={t} className="gn-tag">{t}</i>)}
            <span className="muted xs">{n.author_name ?? "Crew"}</span>
            <button className="btn btn-sm btn-ghost" aria-label="Edit note" onClick={() => setEditing(n)}><Pencil size={13} /></button>
            <button className="btn btn-sm btn-ghost" aria-label="Remove note" onClick={() => void removeNote(n, s.code)}><Trash2 size={13} /></button>
          </span>
        </div>
      ))}
      {editing === "new" && <NoteForm s={s} game={game} onDone={() => setEditing(null)} canCancel={rows.length > 0} />}
    </div>
  );
}

function NoteForm({ s, game, note, onDone, canCancel = true }: { s: Series; game: number; note?: GameNote; onDone: () => void; canCancel?: boolean }) {
  const [body, setBody] = useState(note?.body ?? "");
  const [tags, setTags] = useState<string[]>(note?.tags ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lines = body.split("\n").length, chars = body.trim().length;
  const over = lines > NOTE_LINES || chars > NOTE_CHARS;
  const toggle = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : tags.length < 4 ? [...tags, t] : tags);

  async function save() {
    const c = checkNote(body);
    if (!c.ok) { setErr(c.why); return; }
    setBusy(true); setErr(null);
    try {
      if (note) await editNote(note, body, tags, s.code);
      else await addNote(s.id, game, body, tags, s.code);
      setBody(""); setTags([]); onDone();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  return (
    <div className="gn-form">
      <textarea rows={NOTE_LINES} value={body} placeholder={NOTE_HINT} maxLength={NOTE_CHARS + 40}
        onChange={(e) => { const v = e.target.value; setBody(v.split("\n").length > NOTE_LINES ? v.split("\n").slice(0, NOTE_LINES).join("\n") : v); }} />
      <div className="gn-tags" role="group" aria-label="Tags">
        {NOTE_TAGS.map((t) => <button key={t} type="button" className={`gn-tag${tags.includes(t) ? " on" : ""}`} aria-pressed={tags.includes(t)} onClick={() => toggle(t)}>{t}</button>)}
      </div>
      <div className="gn-foot">
        <span className={`xs ${over ? "error-text" : "muted"}`}>{lines}/{NOTE_LINES} lines · {chars}/{NOTE_CHARS}</span>
        {err && <span className="xs error-text">{err}</span>}
        <span className="spacer" />
        {canCancel && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={onDone}>Cancel</button>}
        <button className="btn btn-sm btn-primary" disabled={busy || over || chars < 3} onClick={save}>{note ? "Save" : "Save note"}</button>
      </div>
    </div>
  );
}
