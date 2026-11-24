// Dashboard → Help (the Crew guide): the help wiki's crew pages (src/help/crew.ts) in two parts (read once before
// day 1, then the pages for the day: help/roles.ts CREW_PARTS), with a contents list and Print (A4). The same pages are at /help and behind every "?" on the dashboard,
// and Copilot answers from them, so there's one copy of the text. The morning checklist ticks
// are kept for the day on this device.

import { BookOpen, ExternalLink, Printer } from "lucide-react";
import { HelpArticle } from "../components/HelpArticle";
import { openHelp } from "../components/HelpDrawer";
import { HELP, type HelpPage } from "../help";
import { CREW_PARTS } from "../help/roles";
import { EVENT } from "../lib/event";
import { SITE_HOST } from "../lib/site";
import "./help.css";

export function CrewGuide() {
  const all = HELP.filter((p) => p.audience === "crew");
  // two parts: read once before day 1, then the pages for the day (any page not placed goes last)
  const placed = new Set(CREW_PARTS.flatMap((x) => x.slugs));
  const parts = CREW_PARTS.map((x) => ({ ...x, pages: x.slugs.map((s) => all.find((p) => p.slug === s)).filter((p): p is HelpPage => !!p) }));
  parts[parts.length - 1].pages.push(...all.filter((p) => !placed.has(p.slug)));
  const pages = parts.flatMap((x) => x.pages);
  const jump = (slug: string) => document.getElementById(`crew-${slug}`)?.scrollIntoView({ behavior: "smooth" });
  return (
    <div className="crew">
      <section className="card crew-hero">
        <img src="/brand/logo-icon-192.webp" alt="" width={72} height={72} />
        <div>
          <h2 className="display">Welcome to the LOS6 crew</h2>
          <p className="muted">
            You run what the world sees of League of Shaheens VI: the stream, the replays, the screens at the venue and the photos and videos.
            {" "}{EVENT.days.length} days, {EVENT.venue.name}, {EVENT.city}. Part 1 once before day 1 (about 15 minutes); part 2 on the day.
          </p>
          <p className="muted small">
            Every card on the dashboard has a <b>?</b> that opens its page. The whole wiki, with the spectators’ and organisers’ pages too: <a href="/help" target="_blank" rel="noreferrer">{SITE_HOST}/help <ExternalLink size={12} /></a>
          </p>
        </div>
        <button className="btn crew-print" onClick={() => print()}><Printer size={15} /> Print</button>
      </section>

      {parts.map((part, k) => (
        <nav key={part.title} className="crew-toc" aria-label={part.title}>
          <b className="crew-part">{k + 1}. {part.title} <span className="muted small">{part.hint}</span></b>
          {part.pages.map((p) => <a key={p.slug} href={`#crew-${p.slug}`} onClick={(e) => { e.preventDefault(); jump(p.slug); }}><span>{pages.indexOf(p) + 1}</span>{p.title}</a>)}
        </nav>
      ))}

      {parts.map((part, k) => [
        <h2 key={part.title} className="display crew-part-h">{k + 1}. {part.title}</h2>,
        ...part.pages.map((p) => (
          <section key={p.slug} id={`crew-${p.slug}`} className="card crew-sec">
            <div className="card-head"><h2 className="card-title"><span className="crew-n">{pages.indexOf(p) + 1}</span> {p.title}</h2></div>
            <div className="card-body crew-body">
              <HelpArticle page={p} compact onNavigate={(slug) => (pages.some((x) => x.slug === slug) ? jump(slug) : openHelp(slug))} />
            </div>
          </section>
        )),
      ])}

      <section className="card crew-sec">
        <div className="card-head"><h2 className="card-title"><BookOpen size={16} /> More help</h2></div>
        <div className="card-body crew-body">
          <p>Organisers: the runbook for <a href="/help/org-people" target="_blank" rel="noreferrer">getting people in (invite links)</a>, <a href="/help/org-before" target="_blank" rel="noreferrer">two weeks before</a>, <a href="/help/org-test-day" target="_blank" rel="noreferrer">test day</a>, <a href="/help/org-morning" target="_blank" rel="noreferrer">each morning</a> and <a href="/help/org-after" target="_blank" rel="noreferrer">after the event</a>.</p>
          <p>For spectators and players (share these): <a href="/help/start" target="_blank" rel="noreferrer">getting started</a>, <a href="/help/predictions" target="_blank" rel="noreferrer">predictions &amp; Indy Coins</a>, the <a href="/help/captains" target="_blank" rel="noreferrer">captain’s guide</a>, <a href="/help/casting" target="_blank" rel="noreferrer">casting manager and casters</a> and the <a href="/help/faq" target="_blank" rel="noreferrer">FAQ</a>.</p>
        </div>
      </section>
    </div>
  );
}
