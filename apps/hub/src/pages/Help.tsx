// /help and /help/<page>: the LOS6 help wiki, for everyone (no sign-in). Search, three sections
// (spectators & players, crew, organisers), one short page per topic, printable, shareable links.
// Content: src/help. The dashboard's "?" buttons open the same pages in a side panel.

import { ArrowLeft, ArrowRight, BookOpen, Download, MessageCircleQuestion, Printer, Search, Share2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HelpArticle } from "../components/HelpArticle";
import { AUDIENCES, HELP, helpPage, plain, scoreText, searchHelp, type HelpPage } from "../help";
import { chooseHelpRole, HELP_ROLES, rememberedHelpRole, type HelpRole } from "../help/roles";
import "../styles/theme.css";
import "./help.css";
import { appPath } from "../lib/site";
import { SITE_HOST } from "../lib/site";

const slugOf = () => /^\/help\/([\w-]+)/.exec(appPath())?.[1] ?? null;

export function HelpPageRoute() {
  const [slug, setSlug] = useState(slugOf);
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get("q") ?? "");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const on = () => { setSlug(slugOf()); window.scrollTo(0, 0); };
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, []);
  const page = slug ? helpPage(slug) : null;
  useEffect(() => { document.title = page ? `${page.title} · LOS6 help` : "LOS6 help"; }, [page]);
  const go = (s: string | null) => {
    history.pushState(null, "", s ? `/help/${s}` : "/help");
    setSlug(s); setQ(""); window.scrollTo(0, 0);
  };
  const results = useMemo(() => (q.trim() ? searchHelp(q) : []), [q]);
  const info = useEventInfo(!!q.trim());
  const infoHits = useMemo(() => (q.trim() && info ? info.map((p) => ({ p, score: scoreText(q, { title: p.title, body: p.body }) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score) : []), [q, info]);
  const found = results.length + infoHits.length;
  const [role, setRole] = useState<HelpRole | null>(rememberedHelpRole);
  const pickRole = (r: HelpRole) => { setRole(r); chooseHelpRole(r); };
  const section = page ? HELP.filter((p) => p.audience === page.audience) : [];
  const at = page ? section.indexOf(page) : -1;
  const share = async () => {
    const url = location.href;
    if (navigator.share) { try { await navigator.share({ title: page?.title ?? "LOS6 help", url }); return; } catch {} }
    await navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="help">
      <header className="help-top">
        <a className="help-brand" href="/help" onClick={(e) => { e.preventDefault(); go(null); }}><img src="/brand/logo-icon-96.webp" alt="" width={28} height={28} /> <b>LOS6 help</b></a>
        <label className="help-search"><Search size={16} />
          <input className="input" type="search" placeholder="Search: coins, draft, replay, offline…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the help" />
          {q && <button className="btn btn-ghost btn-icon btn-sm" aria-label="Clear" onClick={() => setQ("")}><X size={14} /></button>}
        </label>
        <a className="btn btn-sm btn-ghost help-app" href="/">← App</a>
      </header>

      <main className="help-main">
        {q.trim() ? (
          <section className="help-results">
            <h2>{found ? `${found} page${found === 1 ? "" : "s"} for “${q.trim()}”` : `Nothing for “${q.trim()}”`}</h2>
            {!found && <p className="muted">Try another word, or ask Shaheen, the event's AI guide (English or Urdu).</p>}
            <ul className="help-list">
              {results.slice(0, 12).map(({ page: p }) => (
                <li key={p.slug}><a href={`/help/${p.slug}`} onClick={(e) => { e.preventDefault(); go(p.slug); }}>
                  <b>{p.title}</b><span className="help-aud">{AUDIENCES.find((a) => a.id === p.audience)?.label}</span>
                  <small>{snippet(p, q)}</small>
                </a></li>
              ))}
              {infoHits.map(({ p }) => (
                <li key={"info-" + p.slug}><a href={`/guide#${p.slug}`}>
                  <b>{p.title}</b><span className="help-aud">Event info</span>
                  <small>{snippetOf(plain(p.body), q) ?? "Event info, rules and what to bring."}</small>
                </a></li>
              ))}
            </ul>
            <a className="btn help-ask" href={`/spectator?ask=${encodeURIComponent(q.trim())}`}><MessageCircleQuestion size={16} /> Ask Shaheen: “{q.trim().slice(0, 60)}”</a>
          </section>
        ) : page ? (
          <div className="help-layout">
            <nav className="help-side" aria-label={AUDIENCES.find((a) => a.id === page.audience)?.label}>
              <b>{AUDIENCES.find((a) => a.id === page.audience)?.label}</b>
              <ul>{section.map((p) => <li key={p.slug}><a href={`/help/${p.slug}`} aria-current={p === page ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(p.slug); }}>{p.title}</a></li>)}</ul>
              <a className="help-all" href="/help" onClick={(e) => { e.preventDefault(); go(null); }}><BookOpen size={14} /> All help</a>
            </nav>
            <div className="help-doc">
              <div className="help-tools">
                <a href="/help" onClick={(e) => { e.preventDefault(); go(null); }}>Help</a> <span className="muted">›</span> <span className="muted">{AUDIENCES.find((a) => a.id === page.audience)?.label}</span>
                <span className="spacer" />
                <button className="btn btn-sm btn-ghost" onClick={share}><Share2 size={14} /> {copied ? "Link copied" : "Share"}</button>
                <button className="btn btn-sm btn-ghost help-print" onClick={() => print()}><Printer size={14} /> Print</button>
              </div>
              <HelpArticle page={page} onNavigate={go} />
              <div className="help-pager">
                {at > 0 ? <a href={`/help/${section[at - 1].slug}`} onClick={(e) => { e.preventDefault(); go(section[at - 1].slug); }}><ArrowLeft size={14} /> {section[at - 1].title}</a> : <span />}
                {at >= 0 && at < section.length - 1 && <a href={`/help/${section[at + 1].slug}`} onClick={(e) => { e.preventDefault(); go(section[at + 1].slug); }}>{section[at + 1].title} <ArrowRight size={14} /></a>}
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className="help-hero">
              <h1>How can we help?</h1>
              <p className="muted">Everything about the LOS6 app, the stream and the event, in short pages. Search above, or say who you are.</p>
            </section>
            {slug && <p className="error-text">There's no help page called “{slug}”. Here's everything instead.</p>}
            <section className="help-who" aria-labelledby="help-who-h">
              <h2 id="help-who-h">I’m a…</h2>
              <div className="help-roles" role="radiogroup" aria-labelledby="help-who-h">
                {HELP_ROLES.map((r) => (
                  <button key={r.id} role="radio" aria-checked={role === r.id} className={role === r.id ? "is-on" : ""} onClick={() => pickRole(r.id)}>
                    <b>{r.label}</b><small>{r.hint}</small>
                  </button>
                ))}
              </div>
              {role && <RolePages role={role} go={go} />}
            </section>
            <section className="help-extra" aria-label="Event info and printed versions">
              <a className="help-extra-link" href="/guide"><BookOpen size={18} /><span><b>Event info, rules and what to bring</b><small>The venue, the days, the full rules</small></span></a>
              <a className="help-extra-link" href="/LOS6-Handbook.pdf" download><Download size={18} /><span><b>Handbook (PDF)</b><small>Schedule, teams, food and rules, to print</small></span></a>
              <a className="help-extra-link" href="/LOS6-Guides.pdf" download><Download size={18} /><span><b>Show &amp; Role Guides (PDF)</b><small>One page per role, to print</small></span></a>
              <a className="help-extra-link" href="/LOS6-Day-Sheets.pdf" download><Download size={18} /><span><b>Day Sheets (PDF)</b><small>One page per day: who plays and casts, meals, checks</small></span></a>
              <a className="help-extra-link" href="/LOS6-Show-Match-Guide.pdf" download><Download size={18} /><span><b>Show Match players' guide (PDF)</b><small>The two teams, the draft, the evening</small></span></a>
            </section>
            <h2 className="help-every">Every page</h2>
            {AUDIENCES.map((a) => (
              <section key={a.id} className="help-sec">
                <h2>{a.label}</h2>
                <p className="muted small">{a.hint}</p>
                <ul className="help-cards">
                  {HELP.filter((p) => p.audience === a.id).map((p) => (
                    <li key={p.slug}><a href={`/help/${p.slug}`} onClick={(e) => { e.preventDefault(); go(p.slug); }}><b>{p.title}</b><small>{p.summary}</small></a></li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  );
}

/** A line of the page around the first search word. */
function snippet(p: HelpPage, q: string) {
  return snippetOf(plain(p.body), q) ?? p.summary;
}
function snippetOf(body: string, q: string) {
  const text = body.replace(/\{site\}/g, SITE_HOST).replace(/\s+/g, " ");
  const w = q.trim().toLowerCase().split(/\s+/).find((x) => x.length > 1 && text.toLowerCase().includes(x));
  if (!w) return null;
  const i = text.toLowerCase().indexOf(w);
  return (i > 60 ? "…" : "") + text.slice(Math.max(0, i - 60), i + 110).trim() + "…";
}

/** A role's Start here page, then the pages it needs, in reading order. */
function RolePages({ role, go }: { role: HelpRole; go: (s: string) => void }) {
  const r = HELP_ROLES.find((x) => x.id === role)!;
  const start = helpPage(r.start);
  const rest = r.pages.map(helpPage).filter((p): p is HelpPage => !!p);
  return (
    <div className="help-role-pages">
      {start && (
        <a className="help-start" href={`/help/${start.slug}`} onClick={(e) => { e.preventDefault(); go(start.slug); }}>
          <span className="help-start-k">Start here</span><b>{start.title}</b><small>{start.summary}</small>
        </a>
      )}
      <ul className="help-list help-then">
        {rest.map((p) => <li key={p.slug}><a href={`/help/${p.slug}`} onClick={(e) => { e.preventDefault(); go(p.slug); }}><b>{p.title}</b><small>{p.summary}</small></a></li>)}
      </ul>
    </div>
  );
}

/** The event info pages (venue, what to bring, rules: edited in the dashboard), loaded on the first search. */
function useEventInfo(want: boolean) {
  const [pages, setPages] = useState<{ slug: string; title: string; body: string }[] | null>(null);
  useEffect(() => {
    if (!want || pages) return;
    let alive = true;
    import("../lib/auth")
      .then(({ supabase }) => supabase.from("site_pages").select("slug, title, body"))
      .then(({ data }) => { if (alive && data) setPages(data as { slug: string; title: string; body: string }[]); })
      .catch(() => {});
    return () => { alive = false; };
  }, [want, pages]);
  return pages;
}
