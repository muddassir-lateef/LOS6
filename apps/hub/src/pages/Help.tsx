// /help and /help/<page>: the LOS6 help wiki, for everyone (no sign-in). Search, three sections
// (spectators & players, crew, organisers), one short page per topic, printable, shareable links.
// Content: src/help. The dashboard's "?" buttons open the same pages in a side panel.

import { ArrowLeft, ArrowRight, BookOpen, Printer, Search, Share2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { HelpArticle } from "../components/HelpArticle";
import { AUDIENCES, HELP, helpPage, plain, searchHelp, type HelpPage } from "../help";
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
            <h2>{results.length ? `${results.length} page${results.length === 1 ? "" : "s"} for “${q.trim()}”` : `Nothing for “${q.trim()}”`}</h2>
            {!results.length && <p className="muted">Try another word, or ask <b>Ask Shaheen</b> in the app.</p>}
            <ul className="help-list">
              {results.slice(0, 12).map(({ page: p }) => (
                <li key={p.slug}><a href={`/help/${p.slug}`} onClick={(e) => { e.preventDefault(); go(p.slug); }}>
                  <b>{p.title}</b><span className="help-aud">{AUDIENCES.find((a) => a.id === p.audience)?.label}</span>
                  <small>{snippet(p, q)}</small>
                </a></li>
              ))}
            </ul>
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
              <p className="muted">Everything about the LOS6 app, the stream and the event, in short pages. Search above, or pick a section.</p>
            </section>
            {slug && <p className="error-text">There's no help page called “{slug}”. Here's everything instead.</p>}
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
  const text = plain(p.body).replace(/\{site\}/g, SITE_HOST).replace(/\s+/g, " ");
  const w = q.trim().toLowerCase().split(/\s+/).find((x) => x.length > 1 && text.toLowerCase().includes(x));
  if (!w) return p.summary;
  const i = text.toLowerCase().indexOf(w);
  return (i > 60 ? "…" : "") + text.slice(Math.max(0, i - 60), i + 110).trim() + "…";
}
