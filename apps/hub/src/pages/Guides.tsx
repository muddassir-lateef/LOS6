// /guides: the show and role guides as A4 pages, printed to PDF (scripts/print-guides.sh, output
// public/LOS6-Guides.pdf). One page per role: casting manager, casters, observer, overlay operator,
// admin / referee, players and captains, spectators and Indy Coin players; plus the setup and the
// run of show. The role text lives in src/help/roleGuides.ts, shared with the help wiki (one copy);
// the screenshots are in public/guides/.
// Same paper look as the handbook (handbook.css).

import { useEffect } from "react";
import { installPaper } from "../components/Paper";
import { GUIDE, ROLES, TIMELINE } from "../help/roleGuides";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import { Md, Page, Scene, sections, Title, useQr } from "./Handbook";
import "../styles/theme.css";
import "./handbook.css";
import "./guides.css";

const SITE = PUBLIC_SITE;
/** A link that prints as its short address. */
const L = (path: string) => `[${PUBLIC_SITE_HOST}${path}](${SITE}${path})`;

function Cards({ md, cols = 2 }: { md: string; cols?: 1 | 2 }) {
  const all = sections(md).filter((s) => s.title);
  return <div className={`gd-cards c${cols}`}>{all.map((s) => <div key={s.title} className="hb-rule-card"><Md s={s} /></div>)}</div>;
}

function Shot({ src, caption, phone }: { src: string; caption: string; phone?: boolean }) {
  return (
    <figure className={`gd-shot${phone ? " phone" : ""}`}>
      <img src={src} alt="" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Where({ items }: { items: [string, string][] }) {
  return (
    <div className="gd-where">
      <span className="hb-kicker">Where you work</span>
      {items.map(([what, path]) => <div key={what}><b>{what}</b><span>{path.startsWith("/") ? `${PUBLIC_SITE_HOST}${path}` : path}</span></div>)}
    </div>
  );
}

export function GuidesPage() {
  installPaper();
  useEffect(() => {
    const el = document.documentElement, before = el.getAttribute("data-theme");
    el.setAttribute("data-theme", "light");
    document.title = "LOS6 Show & Role Guides";
    return () => { if (before) el.setAttribute("data-theme", before); else el.removeAttribute("data-theme"); };
  }, []);
  const qrHelp = useQr(`${SITE}/help`);
  const qrPublic = useQr(`${SITE}/public`);
  const ready = !!(qrHelp && qrPublic);
  useEffect(() => { if (ready) document.documentElement.dataset.ready = "1"; }, [ready]);
  if (!ready) return <p className="hb-loading">Preparing the guides…</p>;

  let n = 1;
  return (
    <div className="hb">
      <button className="hb-print" onClick={() => print()}>Print / save as PDF</button>
      <Cover />
      <Page n={++n} section="Who does what"><Roles qr={qrHelp!} /></Page>
      <Page n={++n} section="The setup"><Setup /></Page>
      <Page n={++n} section="Run of show"><RunOfShow /></Page>
      <Page n={++n} section="Overlay operator"><Operator /></Page>
      <Page n={++n} section="Observer"><Observer /></Page>
      <Page n={++n} section="Casters"><Casters /></Page>
      <Page n={++n} section="Casting manager"><CastingManager /></Page>
      <Page n={++n} section="Admin and referee"><Admin /></Page>
      <Page n={++n} section="Players and captains"><Players /></Page>
      <Page n={++n} section="Spectators"><Spectators qr={qrPublic!} /></Page>
      <Back qr={qrHelp!} />
    </div>
  );
}

// ------------------------------------------------------------------ covers

function Cover() {
  return (
    <section className="hb-page hb-cover">
      <Scene />
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <img className="hb-cover-falcon" src="/brand/falcon-flight.svg" alt="" />
      <div className="hb-cover-text">
        <img className="hb-cover-logo" src="/brand/logo-full-512.webp" alt="League of Shaheens VI" />
        <span className="hb-cover-kicker">Crew, casters, players and spectators</span>
        <h1>Show &amp; Role Guides</h1>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <p className="hb-cover-date">How the show runs, and what you do in it</p>
      </div>
      <div className="hb-cover-foot">Setup · Run of show · Operator · Observer · Casters · Casting · Admin · Players · Spectators</div>
    </section>
  );
}

function Back({ qr }: { qr: string }) {
  return (
    <section className="hb-page hb-cover hb-back">
      <Scene />
      <div className="hb-cover-frame" />
      <img className="hb-corner tl" src="/brand/corner-top-left.svg" alt="" />
      <img className="hb-corner tr" src="/brand/corner-top-right.svg" alt="" />
      <img className="hb-corner bl" src="/brand/corner-bottom-left.svg" alt="" />
      <img className="hb-corner br" src="/brand/corner-bottom-right.svg" alt="" />
      <div className="hb-back-text">
        <img className="hb-back-icon" src="/brand/logo-icon-384.webp" alt="" />
        <h2>Stuck? Ask.</h2>
        <img className="hb-cover-orn" src="/brand/header-2.svg" alt="" />
        <a className="hb-back-qr" href={`${SITE}/help`}><img src={qr} alt="" /></a>
        <p>Every button, step by step, in the help pages:</p>
        <p className="hb-back-url">{PUBLIC_SITE_HOST}/help</p>
        <p className="hb-back-small">Signed in, the "Ask Shaheen" assistant answers questions about the event, and crew have Copilot on the dashboard.</p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ who does what

function Roles({ qr }: { qr: string }) {
  return (
    <>
      <Title kicker="One event, eight jobs" title="Who Does What" />
      <p className="hb-lead short">
        Find your role, then turn to its page. Everything you press is in the event hub at <b>{PUBLIC_SITE_HOST}</b>: sign in with your account
        and the hub shows what your role can use. Crew buttons that change something always offer <b>Undo</b>.
      </p>
      <div className="gd-roles">
        {ROLES.map(([t, , d, w]) => (
          <div key={t} className="gd-role">
            <b>{t}</b>
            <span>{d}</span>
            <i>{w}</i>
          </div>
        ))}
      </div>
      <div className="gd-qr-row">
        <img src={qr} alt="" />
        <div>
          <b>The help pages</b>
          <span>Step by step for every screen, with search: {PUBLIC_SITE_HOST}/help</span>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ setup

function Setup() {
  return (
    <>
      <Title kicker="Who sees and hears what" title="The Setup" />
      <svg className="gd-diagram" viewBox="0 0 760 420" role="img" aria-label="Setup diagram">
        <defs>
          <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8e1b1b" /></marker>
          <marker id="ag" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b8893a" /></marker>
        </defs>
        {/* boxes */}
        <g className="gd-box"><rect x="20" y="30" width="190" height="86" rx="10" /><text x="115" y="62">Player PCs</text><text className="s" x="115" y="84">6 players in the game</text><text className="s" x="115" y="102">no stream, no casters</text></g>
        <g className="gd-box"><rect x="20" y="170" width="190" height="86" rx="10" /><text x="115" y="202">Observer PC</text><text className="s" x="115" y="224">spectates the game</text><text className="s" x="115" y="242">(in-game or CaptureAge)</text></g>
        <g className="gd-box"><rect x="20" y="310" width="190" height="80" rx="10" /><text x="115" y="342">Cameras</text><text className="s" x="115" y="364">room cam, casters cam</text></g>
        <g className="gd-box hot"><rect x="285" y="150" width="200" height="126" rx="12" /><text x="385" y="184">Stream PC</text><text className="s" x="385" y="206">OBS + the dashboard</text><text className="s" x="385" y="224">overlay operator</text><text className="s" x="385" y="242">scenes, overlays, replays,</text><text className="s" x="385" y="258">the audio mixer</text></g>
        <g className="gd-box"><rect x="560" y="30" width="180" height="80" rx="10" /><text x="650" y="62">The stream</text><text className="s" x="650" y="84">what viewers watch</text></g>
        <g className="gd-box"><rect x="560" y="170" width="180" height="86" rx="10" /><text x="650" y="202">Casters' desk</text><text className="s" x="650" y="224">screen with the program feed</text><text className="s" x="650" y="242">mics, tablet, phone remote</text></g>
        <g className="gd-box"><rect x="560" y="310" width="180" height="80" rx="10" /><text x="650" y="342">Crew headphones</text><text className="s" x="650" y="364">hear the casters</text></g>
        {/* arrows */}
        <path className="gd-ar" d="M115 116 V170" markerEnd="url(#ar)" /><text className="gd-al" x="122" y="148" textAnchor="start">joins the lobby</text>
        <path className="gd-ar" d="M210 213 H285" markerEnd="url(#ar)" /><text className="gd-al" x="247" y="205">game feed</text>
        <path className="gd-ar" d="M210 350 C250 350 255 290 300 276" markerEnd="url(#ar)" />
        <path className="gd-ar" d="M440 150 C470 80 520 70 560 70" markerEnd="url(#ar)" /><text className="gd-al" x="505" y="92">program</text>
        <path className="gd-ar" d="M485 200 H560" markerEnd="url(#ar)" /><text className="gd-al" x="522" y="192">live feed</text>
        <path className="gd-ag" d="M560 236 H485" markerEnd="url(#ag)" /><text className="gd-al g" x="522" y="252">caster mics</text>
        <path className="gd-ag" d="M440 276 C470 340 520 350 560 350" markerEnd="url(#ag)" /><text className="gd-al g" x="500" y="330">casters' audio</text>
      </svg>
      <div className="gd-legend"><span><i className="r" /> pictures</span><span><i className="g" /> sound</span></div>
      <Cards md={GUIDE.setup(L)} />
    </>
  );
}

// ------------------------------------------------------------------ run of show

function RunOfShow() {
  return (
    <>
      <Title kicker="One match, start to finish" title="Run of Show" />
      <ol className="gd-tl">
        {TIMELINE.map(([t, h, d]) => (
          <li key={h}>
            <span className="gd-tl-t">{t}</span>
            <span className="gd-tl-dot" />
            <div><b>{h}</b><span>{d}</span></div>
          </li>
        ))}
      </ol>
      <Cards md={GUIDE.clips()} />
    </>
  );
}

// ------------------------------------------------------------------ overlay operator

function Operator() {
  return (
    <>
      <Title kicker="The stream PC" title="Overlay Operator" />
      <div className="gd-shots"><Shot src="/guides/versus.webp" caption="Versus scene (new look)" /><Shot src="/guides/draft.webp" caption="Draft scene" /></div>
      <Cards md={GUIDE.operator()} />
      <Where items={[["Dashboard", "/ (sign in) → Live → Show flow"], ["Help", "/help/show-flow"]]} />
    </>
  );
}

// ------------------------------------------------------------------ observer

function Observer() {
  return (
    <>
      <Title kicker="The camera in the game" title="Observer" />
      <p className="hb-lead short">
        Viewers only see what you look at. Your job is to be where the action is a second before it happens, and to stay there long enough for
        the casters to explain it.
      </p>
      <Cards md={GUIDE.observer()} />
      <Where items={[["Game feed", "Observer PC (in-game or CaptureAge)"], ["Phone remote", "/remote"]]} />
    </>
  );
}

// ------------------------------------------------------------------ casters

function Casters() {
  return (
    <>
      <Title kicker="On the mic" title="Casters" />
      <div className="gd-shots one"><Shot src="/guides/casters-tablet.webp" caption={`The casters' tablet: ${PUBLIC_SITE_HOST}/casters`} /></div>
      <Cards md={GUIDE.casters(L)} />
    </>
  );
}

// ------------------------------------------------------------------ casting manager

function CastingManager() {
  return (
    <>
      <Title kicker="Who casts what" title="Casting Manager" />
      <p className="hb-lead short">
        You put casters on every match. In the hub your role is <b>Casting manager</b>: you can open the casting desk and the phone remote.
      </p>
      <Cards md={GUIDE.castingManager(L)} />
      <Where items={[["Casting desk", "/casting"], ["Phone remote", "/remote"], ["Casters' tablet", "/casters"]]} />
    </>
  );
}

// ------------------------------------------------------------------ admin / referee

function Admin() {
  return (
    <>
      <Title kicker="Final word" title="Admin & Referee" />
      <Cards md={GUIDE.admin()} />
      <Where items={[["Full rules", "/guide → Rules"], ["Series clock", "Dashboard → Live → Match"]]} />
    </>
  );
}

// ------------------------------------------------------------------ players

function Players() {
  return (
    <>
      <Title kicker="Draft, play, win" title="Players & Captains" />
      <Cards md={GUIDE.players()} />
      <div className="gd-shots one"><Shot src="/guides/draft.webp" caption="Your draft, on stream as you make it" /></div>
    </>
  );
}

// ------------------------------------------------------------------ spectators

function Spectators({ qr }: { qr: string }) {
  return (
    <>
      <Title kicker="Follow, vote, predict" title="Spectators & Indy Coin" />
      <div className="gd-spec">
        <Shot src="/guides/public-phone.webp" caption={`${PUBLIC_SITE_HOST}/public`} phone />
        <Cards cols={1} md={GUIDE.spectators(L)} />
      </div>
      <div className="gd-qr-row"><img src={qr} alt="" /><div><b>Scan to follow live</b><span>{PUBLIC_SITE_HOST}/public</span></div>
        <img className="gd-coin" src="/brand/coin-512.webp" alt="The Indy Coin" /></div>
    </>
  );
}
