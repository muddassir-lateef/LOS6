// The guide: event info, what to bring, rules. Editable by admins (dashboard), read
// in the spectator app and publicly at /guide (no sign-in, so it can be shared).
// Stored in site_pages as a small Markdown subset: ## headings, - bullets,
// - [ ] tick boxes, > notes, **bold**, *italic* and [links](https://…). No raw HTML.

import { Backpack, BookOpen, Check, Eye, Info, Pencil, Save, ScrollText } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Glyph, Wordmark } from "../components/Brand";
import { PaperBackdrop } from "../components/Paper";
import { offerUndo } from "../lib/undo";
import { supabase, type Auth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import "../styles/theme.css";
import "./portal.css";
import "./spectator.css";
import "./control.css";

type Slug = "info" | "players" | "rules";
export type SitePage = { slug: Slug; title: string; body: string; updated_at: string };
const ORDER: Slug[] = ["info", "players", "rules"];
const TAB: Record<Slug, { label: string; icon: typeof Info; glyph: string }> = {
  info: { label: "Event info", icon: Info, glyph: "schedule" },
  players: { label: "What to bring", icon: Backpack, glyph: "prize-pool" },
  rules: { label: "Rules", icon: ScrollText, glyph: "polls" },
};

export async function loadPages(): Promise<SitePage[]> {
  const { data, error } = await supabase.from("site_pages").select("slug, title, body, updated_at").order("slug");
  if (error) throw new Error(error.message);
  return (data as SitePage[]).sort((a, b) => ORDER.indexOf(a.slug) - ORDER.indexOf(b.slug));
}

/** Inline: **bold**, *italic*, [text](https://…). Everything else is plain text. */
function inline(text: string, key = 0): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<b key={`${key}-${i++}`}>{m[1]}</b>);
    else if (m[2]) out.push(<em key={`${key}-${i++}`}>{m[2]}</em>);
    else out.push(<a key={`${key}-${i++}`} href={m[4]} target="_blank" rel="noreferrer">{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A "- [ ] item" line: a tick box this person can tick; remembered on their device. */
function Tick({ storeKey, text }: { storeKey: string; text: string }) {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(storeKey) === "1"; } catch { return false; }
  });
  const toggle = () => {
    setOn((v) => {
      try { localStorage.setItem(storeKey, v ? "0" : "1"); } catch {}
      return !v;
    });
  };
  return (
    <li className={`md-tick${on ? " is-on" : ""}`}>
      <button type="button" className="md-tick-box" role="checkbox" aria-checked={on} onClick={toggle}>{on && <Check size={14} />}</button>
      <span onClick={toggle}>{inline(text)}</span>
    </li>
  );
}

export function Markdown({ text, tickKey }: { text: string; tickKey?: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      const ticks = list.every((l) => /^\[( |x|X)\]\s/.test(l));
      blocks.push(
        <ul key={blocks.length} className={ticks ? "md-ticks" : undefined}>
          {list.map((l, i) => {
            const t = l.match(/^\[( |x|X)\]\s+(.*)$/);
            return t ? <Tick key={i} storeKey={`los6.tick.${tickKey ?? "page"}.${t[2].slice(0, 60)}`} text={t[2]} /> : <li key={i}>{inline(l, i)}</li>;
          })}
        </ul>,
      );
    }
    list = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^\s*[-*]\s+/.test(line)) { list.push(line.replace(/^\s*[-*]\s+/, "")); continue; }
    flush();
    if (!line.trim()) continue;
    if (line.startsWith("## ")) blocks.push(<h2 key={blocks.length}>{inline(line.slice(3))}</h2>);
    else if (line.startsWith("# ")) blocks.push(<h2 key={blocks.length}>{inline(line.slice(2))}</h2>);
    else if (line.startsWith("> ")) blocks.push(<p key={blocks.length} className="md-note">{inline(line.slice(2))}</p>);
    else blocks.push(<p key={blocks.length}>{inline(line)}</p>);
  }
  flush();
  return <div className="md">{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}

/** The guide's tabs: event info, what to bring, rules. */
export function InfoView({ initial = "info" }: { initial?: Slug }) {
  const [pages, setPages] = useState<SitePage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Slug>(initial);
  useEffect(() => {
    loadPages().then(setPages).catch((e) => setError(e.message));
  }, []);
  if (error) return <p className="error-text small">{error}</p>;
  if (!pages) return <p className="muted small">Loading…</p>;
  const page = pages.find((p) => p.slug === tab) ?? pages[0];
  return (
    <div className="stack">
      <div className="seg guide-tabs" role="tablist">
        {pages.map((p) => {
          const { label, glyph } = TAB[p.slug] ?? { label: p.title, glyph: "schedule" };
          return <button key={p.slug} role="tab" aria-pressed={page?.slug === p.slug} onClick={() => setTab(p.slug)}><Glyph name={glyph} size={16} /> {label}</button>;
        })}
      </div>
      {page && <article className="card card-pad"><Markdown text={page.body} tickKey={page.slug} /></article>}
    </div>
  );
}

/** /guide: the same pages without signing in, for sharing the link anywhere. */
export function GuidePage() {
  useTheme("system");
  const initial = (["info", "players", "rules"] as Slug[]).find((s) => location.hash === "#" + s) ?? "info";
  return (
    <div className="sp">
      <PaperBackdrop />
      <header className="sp-bar">
        <Wordmark size={20} sub />
        <span className="spacer" />
        <a className="btn btn-sm" href="/">Open the hub</a>
      </header>
      <main className="sp-main">
        <h1 className="sp-page-title"><BookOpen size={22} /> Event info</h1>
        <InfoView initial={initial} />
      </main>
    </div>
  );
}

/** Dashboard: edit both pages with a live preview. */
export function InfoEditor({ auth }: { auth: Auth }) {
  const [pages, setPages] = useState<SitePage[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadPages().then(setPages).catch((e) => setError(e.message));
  }, []);
  return (
    <>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <p className="muted small">These pages are the <b>Event info</b>: in the spectator app, on the public page, in the printed <b>Handbook</b>, and publicly at <a href="/guide" target="_blank" rel="noreferrer">/guide</a> (no sign-in, so you can share it). Use <code>## Heading</code>, <code>- bullet</code>, <code>- [ ] tick box</code>, <code>**bold**</code>, <code>[link](https://…)</code> and <code>&gt; note</code>.</p>
      {pages.map((p) => <PageEditor key={p.slug} page={p} auth={auth} onSaved={(np) => setPages((ps) => ps.map((x) => (x.slug === np.slug ? np : x)))} />)}
    </>
  );
}

function PageEditor({ page, auth, onSaved }: { page: SitePage; auth: Auth; onSaved: (p: SitePage) => void }) {
  const [body, setBody] = useState(page.body);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = body !== page.body;
  const save = async () => {
    setSaving(true);
    setMsg(null);
    const { data, error } = await supabase.from("site_pages")
      .update({ body, updated_at: new Date().toISOString(), updated_by: auth.profile?.id ?? null })
      .eq("slug", page.slug).select("slug, title, body, updated_at").single();
    setSaving(false);
    if (error) setMsg(error.message);
    else {
      onSaved(data as SitePage); setMsg("Saved.");
      const old = page.body;
      offerUndo(`“${page.title}” saved`, async () => {
        const r = await supabase.from("site_pages").update({ body: old, updated_at: new Date().toISOString(), updated_by: auth.profile?.id ?? null })
          .eq("slug", page.slug).select("slug, title, body, updated_at").single();
        if (r.error) throw new Error(r.error.message);
        onSaved(r.data as SitePage); setBody(old);
      });
    }
  };
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title">{page.slug === "rules" ? <ScrollText size={16} /> : page.slug === "players" ? <Backpack size={16} /> : <BookOpen size={16} />} {page.title}</h2>
        <span className="spacer" />
        <span className="muted xs">Updated {new Date(page.updated_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
        <div className="seg">
          <button aria-pressed={!preview} onClick={() => setPreview(false)}><Pencil size={14} /> Edit</button>
          <button aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={14} /> Preview</button>
        </div>
      </div>
      <div className="card-body stack">
        {preview ? <Markdown text={body} /> : <textarea className="input md-editor" value={body} onChange={(e) => setBody(e.target.value)} rows={18} spellCheck />}
        <div className="row">
          <button className="btn btn-primary btn-sm" disabled={!dirty || saving} onClick={save}><Save size={14} /> {saving ? "Saving…" : "Save"}</button>
          {dirty && <button className="btn btn-ghost btn-sm" onClick={() => setBody(page.body)}>Discard changes</button>}
          {msg && <span className="muted xs">{msg}</span>}
        </div>
      </div>
    </section>
  );
}
