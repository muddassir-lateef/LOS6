// /overlays: every overlay on one page, so the look can be checked without OBS. Each card has
// a live preview (loaded when you ask, as some scenes are heavy), the address to copy into an
// OBS browser source, and Open. Overlays with a demo mode show made-up data here.

import { Check, Copy, ExternalLink, Eye, LayoutGrid } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { OVERLAY_URLS } from "../lib/setup";
import "../styles/theme.css";
import "./gallery.css";
import { SITE_URL } from "../lib/site";

/** Overlays that can show made-up data (so the preview isn't empty before the event). */
const DEMO = ["/overlay/poll", "/overlay/draft", "/overlay/lineup", "/overlay/mappool", "/overlay/standings"];
const PAGES = [
  { name: "Venue TV", path: "/tv", note: "Full screen on each venue TV (F11)" },
  { name: "Casters' tablet", path: "/casters", note: "On the casters' desk" },
  { name: "Day recap", path: "/recap", note: "Public, for WhatsApp" },
  { name: "Phone replay remote", path: "/remote", note: "Crew sign-in" },
  { name: "Standings · Road to the Grand Final", path: "/overlay/standings?view=bracket", note: "Each team's chance, what it needs, what the next set decides" },
  { name: "Standings · Head to head", path: "/overlay/standings?view=h2h", note: "The set on air (or next); ?set=M7 for another" },
  { name: "Standings · Tonight's scenarios", path: "/overlay/standings?view=scenarios", note: "Who goes through or out with which result, the next three sets" },
  { name: "Standings · What just changed", path: "/overlay/standings?view=changed", note: "The last result and how every team's chance moved" },
  { name: "Standings · The race", path: "/overlay/standings?view=race", note: "Every team's chance after each set, as a chart" },
  { name: "Standings · Results grid", path: "/overlay/standings?view=grid", note: "Every pairing: scores, and the sets still to play" },
  { name: "Standings · Team profile", path: "/overlay/standings?view=team", note: "One team; ?team=2 or ?team=Lahore for another" },
  { name: "Standings · Player leaders", path: "/overlay/standings?view=players", note: "Most wins, win rates, pocket and flank, MVPs" },
  { name: "Standings · Draft meta", path: "/overlay/standings?view=draft", note: "Picked and banned civs and maps, first bans" },
  { name: "Standings · Records", path: "/overlay/standings?view=records", note: "Longest and fastest games, comebacks, runs" },
  { name: "Standings · Today", path: "/overlay/standings?view=today", note: "Every set of the day" },
  { name: "Break · later today", path: "/overlay/break?corner=today", note: "The corner pinned to the sets coming up, with likely times" },
];

function Card({ name, path, note, all }: { name: string; path: string; note?: string; all: boolean }) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = SITE_URL + path;
  const preview = path + (DEMO.includes(path.split("?")[0]) ? (path.includes("?") ? "&" : "?") + "demo=1" : "");
  const on = show || all;
  // the 1920×1080 page scaled to the card's width
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1920));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <article className="gl-card">
      <div className="gl-frame" ref={box}>
        {on ? <iframe src={preview} title={name} loading="lazy" style={{ transform: `scale(${scale})` }} /> : (
          <button className="gl-load" onClick={() => setShow(true)}><Eye size={18} /> Preview</button>
        )}
      </div>
      <div className="gl-meta">
        <b>{name}</b>
        <code>{path}</code>
        {note && <small>{note}</small>}
        <div className="gl-actions">
          <button onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy URL"}
          </button>
          <a href={preview} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
        </div>
      </div>
    </article>
  );
}

export function OverlayGallery() {
  const [all, setAll] = useState(false);
  useEffect(() => { document.title = "LOS6 · Overlays"; }, []);
  return (
    <main className="gl">
      <header className="gl-head">
        <h1><LayoutGrid size={22} /> Overlays</h1>
        <p>Every overlay with its address for OBS (Setup builds them all; this is for checking the look or adding one by hand). Previews with made-up data where an overlay has a demo mode; the rest show what’s live now.</p>
        <button className="gl-all" onClick={() => setAll(true)} disabled={all}><Eye size={16} /> Preview all</button>
      </header>
      <section className="gl-grid">
        {OVERLAY_URLS.map((o) => <Card key={o.path} name={o.name.replace(/^LOS6 Overlay · /, "")} path={o.path} all={all} />)}
      </section>
      <h2 className="gl-sub">Pages</h2>
      <section className="gl-grid">
        {PAGES.map((p) => <Card key={p.path} {...p} all={all} />)}
      </section>
    </main>
  );
}
