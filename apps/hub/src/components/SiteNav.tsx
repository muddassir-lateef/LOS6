// The spectator website's shared top bar: Back (to the page you came from, else the public home), the LOS6
// crest home, the site's pages (the current one marked) and the app's own sections, the page's own buttons
// (Share, Handbook…) and Open the app. On a phone everything folds into a Menu.
// Used by every public page (through PublicShell, and /public and /help directly). The signed-in app
// (/spectator) shows the same menu from its top bar (SiteMenu), so both halves are one site.

import { ArrowLeft, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "./sitenav.css";

/** The public site, one name per page, used the same way in the menu, the page titles and the dashboard's Pages list. */
export const SITE_PAGES = [
  { href: "/public", label: "Home", match: /^\/public$/ },
  { href: "/scouting", label: "Crowd scouting", match: /^\/scout(ing)?$/ },
  { href: "/fantasy", label: "My Team", match: /^\/fantasy$/ },
  { href: "/recap", label: "Day recap", match: /^\/recap$/ },
  { href: "/guide", label: "Event info", match: /^\/guide$/ },
  { href: "/food", label: "Food", match: /^\/food$/ },
  { href: "/help", label: "Help", match: /^\/help/ },
] as const;
/** The signed-in app's sections (its bottom tabs), reachable from the public site too. */
export const APP_PAGES = [
  { href: "/spectator#predict", label: "Predict" },
  { href: "/spectator#polls", label: "Polls" },
  { href: "/spectator#ranks", label: "Ranks" },
] as const;

const here = () => location.pathname.replace(/^\/los6(?=\/|$)/i, "").replace(/\/$/, "") || "/";

/** Back to where you came from on this site; arriving from outside (or a fresh tab), the public home. */
function back() {
  const sameSite = !!document.referrer && new URL(document.referrer).origin === location.origin;
  if (sameSite && history.length > 1) history.back();
  else location.href = "/public";
}

/** Closes on a click outside or Escape. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("click", off); addEventListener("keydown", esc);
    return () => { removeEventListener("click", off); removeEventListener("keydown", esc); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

/** The menu's two groups: the event site, and the app. */
function Sheet({ path, close, inApp = false }: { path: string; close: () => void; inApp?: boolean }) {
  return (
    <nav className="sn-sheet" aria-label="Site">
      <span className="sn-sheet-h">The event</span>
      {SITE_PAGES.map((l) => <a key={l.href} href={l.href} aria-current={l.match.test(path) ? "page" : undefined} onClick={close}>{l.label}</a>)}
      <span className="sn-sheet-h">In the app</span>
      {APP_PAGES.map((l) => <a key={l.href} href={l.href} onClick={close}>{l.label}</a>)}
      {!inApp && <a className="sn-sheet-app" href="/">Open the app</a>}
    </nav>
  );
}

export function SiteNav({ children }: { children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const path = here();
  const home = path === "/public";
  return (
    <header className="sn" ref={ref}>
      <div className="sn-in">
        {!home && <button type="button" className="sn-back" onClick={back} aria-label="Back"><ArrowLeft size={18} /><span>Back</span></button>}
        <a className="sn-brand" href="/public" aria-label="League of Shaheens VI: home">
          <img src="/brand/logo-icon-96.webp" alt="" width={30} height={30} /><b>LOS6</b>
        </a>
        <nav className="sn-links" aria-label="Site">
          {SITE_PAGES.map((l) => <a key={l.href} href={l.href} aria-current={l.match.test(path) ? "page" : undefined}>{l.label}</a>)}
          <span className="sn-sep" aria-hidden="true" />
          {APP_PAGES.map((l) => <a key={l.href} href={l.href} className="sn-app-link">{l.label}</a>)}
        </nav>
        <span className="sn-space" />
        {children && <span className="sn-actions">{children}</span>}
        <a className="btn btn-sm btn-primary sn-app" href="/">Open the app</a>
        <button type="button" className="sn-menu" aria-expanded={open} aria-label="Menu" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{open ? <X size={20} /> : <Menu size={20} />}</button>
      </div>
      {open && <Sheet path={path} close={() => setOpen(false)} />}
    </header>
  );
}

/** The same menu as a button, for the signed-in app's top bar: the event site's pages one tap away. */
export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  return (
    <div className="sn-pop" ref={ref}>
      <button type="button" className="btn btn-sm sn-pop-btn" aria-expanded={open} aria-label="Event pages" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {open ? <X size={15} /> : <Menu size={15} />} <span className="sn-pop-label">Event</span>
      </button>
      {open && <Sheet path={here()} close={() => setOpen(false)} inApp />}
    </div>
  );
}
