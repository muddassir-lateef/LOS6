// The dashboard's help: every card has a small "?" (HelpLink) that opens its help page in this side
// panel, without leaving the dashboard. Links inside move within the panel; "Open full page" opens
// /help in a new tab. Esc or a click outside closes it.

import { CircleHelp, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { helpPage } from "../help";
import { HelpArticle } from "./HelpArticle";
import "../pages/help.css";
import { SITE_HOST } from "../lib/site";

export const openHelp = (slug: string) => dispatchEvent(new CustomEvent("los6:help", { detail: slug }));

/** A small "?" next to a card's title: opens that card's help page. */
export function HelpLink({ slug, label }: { slug: string; label?: string }) {
  const page = helpPage(slug);
  if (!page) return null;
  return (
    <button type="button" className="help-link" onClick={(e) => { e.preventDefault(); e.stopPropagation(); openHelp(slug); }} aria-label={`Help: ${label ?? page.title}`} title={`Help: ${label ?? page.title}`}>
      <CircleHelp size={15} />
    </button>
  );
}

export function HelpDrawer() {
  const [slug, setSlug] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: Event) => setSlug((e as CustomEvent<string>).detail);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setSlug(null); };
    addEventListener("los6:help", on);
    addEventListener("keydown", key);
    return () => { removeEventListener("los6:help", on); removeEventListener("keydown", key); };
  }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [slug]);
  const page = slug ? helpPage(slug) : null;
  if (!page) return null;
  return createPortal(
    <div className="help-drawer-back" onMouseDown={(e) => e.target === e.currentTarget && setSlug(null)}>
      <aside className="help-drawer" role="dialog" aria-label={`Help: ${page.title}`}>
        <div className="help-drawer-head">
          <CircleHelp size={17} />
          <b>{page.title}</b>
          <span className="spacer" />
          <a className="btn btn-sm btn-ghost" href={`/help/${page.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Open full page</a>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={() => setSlug(null)}><X size={16} /></button>
        </div>
        <div className="help-drawer-body" ref={body}>
          <HelpArticle page={page} onNavigate={setSlug} compact />
          <p className="muted xs">All the help: <a href="/help" target="_blank" rel="noreferrer">{SITE_HOST}/help</a></p>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
