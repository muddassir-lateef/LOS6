// The spectator website's frame, so every public page looks like one site: always dark, the paper
// backdrop, the shared top bar (SiteNav), a Lahore dusk banner with the page's gold title (the same scene
// as the Home page's hero, shorter), an optional sticky tab row (the Home page's), and the page below.
// Section titles use <PubTitle>, panels the .psh-panel class (public.css).
//   Used by: /scouting, /scout, /recap, /guide. /public (Home) has the full-height hero of its own.

import { useEffect } from "react";
import { Glyph } from "./Brand";
import { PaperBackdrop } from "./Paper";
import { PollNudge } from "./PollNudge";
import { SiteNav } from "./SiteNav";
import "../styles/theme.css";
import "../pages/portal.css";
import "../pages/spectator.css";
import "../pages/food.css";
import "../pages/public.css";

export type ShellTab<T extends string> = { id: T; label: string; glyph?: string; icon?: React.ComponentType<{ size?: number }> };

/** Always dark (the scene is built for it), without touching the visitor's saved theme. */
export function useDarkPage() {
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "dark");
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
}

export function PublicShell<T extends string>({ kicker, title, sub, cta, actions, tabs, tab, onTab, children }: {
  kicker: string; title: string; sub?: React.ReactNode; cta?: React.ReactNode; actions?: React.ReactNode;
  tabs?: readonly ShellTab<T>[]; tab?: T; onTab?: (t: T) => void; children: React.ReactNode;
}) {
  useDarkPage();
  return (
    <div className="sp pub psh">
      <PaperBackdrop />
      <PollNudge />
      <SiteNav>{actions}</SiteNav>
      <div className="fp-hero-band">
        <section className="fp-hero psh-hero">
          <div className="fp-sky psh-sky" />
          <img className="fp-city psh-city" src="/brand/lahore/city.webp" alt="" />
          <div className="fp-fade" />
          <div className="fp-lantern l"><img src="/brand/lahore/lantern-2.webp" alt="" /></div>
          <div className="fp-lantern r"><img src="/brand/lahore/lantern-3.webp" alt="" /></div>
          <div className="fp-motes" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${-(i * 1.7) % 9}s`, animationDuration: `${8 + (i % 5) * 2}s` }} />)}</div>
          <div className="fp-hero-text psh-hero-text">
            <div className="fp-kicker">{kicker}</div>
            <h1 className="psh-title">{title}</h1>
            <div className="fp-orn" aria-hidden="true" />
            {sub && <p className="fp-sub psh-sub">{sub}</p>}
            {cta && <div className="psh-cta">{cta}</div>}
          </div>
        </section>
      </div>
      {tabs && tab && onTab && (
        <nav className="pub-tabs psh-tabs" aria-label="Sections">
          <div className="pub-tabs-in" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className="pub-tab" onClick={() => onTab(t.id)}>
                {t.glyph ? <Glyph name={t.glyph} size={20} /> : t.icon ? <t.icon size={18} /> : null}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}
      <main className="sp-main pub-main psh-main">{children}</main>
      <footer className="pub-foot psh-foot">
        <img src="/brand/logo-icon-96.webp" alt="" width={40} height={40} />
        <b>League of Shaheens VI</b>
        <span>17–20 December 2026 · Lahore</span>
      </footer>
    </div>
  );
}

/** A section title: small gold kicker, the title in gold, the ornament (the Home page's). */
export function PubTitle({ kicker, title, sub }: { kicker?: string; title: string; sub?: React.ReactNode }) {
  return (
    <div className="pub-title">
      {kicker && <span className="pub-title-kicker">{kicker}</span>}
      <h2>{title}</h2>
      <span className="pub-title-orn" aria-hidden="true" />
      {sub && <p className="psh-title-sub">{sub}</p>}
    </div>
  );
}
