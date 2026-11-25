// A crowd-scouting meme with pictures (lib/jabs.ts writes the words). The layout follows the joke:
//   Expectation vs reality   two panels: the team's crest glowing with the trophy, then knocked over in grey
//   "Nobody: / X:" and POV    one big picture, the punchline in white meme text with a black outline
//   two rows (A: … / B: …)    the "no thanks / yes please" format: a row per line, a picture beside each
// Pictures: the team crests and the brand's own art (units, trophy, coin, lanterns), never players' photos.
// MEME_ART (below) is where the original illustrated templates go once they exist (public/brand/memes/).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { availableTemplates, fitSize, pickTemplate, templateById, type MemeTemplate } from "../lib/memeTemplates";
import { teamLogo } from "../lib/teamLogos";
import "./meme.css";

const UNITS = ["/brand/unit-knight.webp", "/brand/unit-king.webp", "/brand/unit-archer.webp", "/brand/unit-monk.webp"];
/**
 * Illustrated meme templates (public/brand/memes/), by the jab's `art` key. A key with no file yet falls
 * back to the brand's unit art. The keys, and what each picture is:
 *   chappal        a flying house slipper (ammi ki chappal)          sweeps, a captain at the bottom
 *   rickshaw       a rickshaw loaded far past its limit                one player carrying a team
 *   biryani        a deg of biryani next to a plate of plain rice     a big gap inside a team
 *   chai           a glass of doodh patti going cold                   waiting, captains who explain losses
 *   loadshedding   a bulb going dark, a dead ceiling fan               last in the crowd's order
 *   nazar          a blue nazar charm                                  the crowd's favourites
 *   phones         three phones, each with a different plan            bad teamwork
 *   cycle          a bicycle lined up against a sports car             a mismatch
 */
export const MEME_ART: Record<string, string> = {};

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const unitFor = (s: string) => UNITS[hash(s) % UNITS.length];

/** A popular template (lib/memeTemplates.ts) with the lines written into its boxes. */
/** A template with its words; `who` (the names it is about) is written into the meme, on a band under the picture. */
export function TemplateMeme({ tpl, lines, text, who }: { tpl: MemeTemplate; lines: string[]; text: string; who?: string[] }) {
  // set-up and punchline: the first line on top, the rest below; otherwise one line per box
  const parts = tpl.boxes.length === 2 && lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
  return (
    <figure className="mm mm-tpl" aria-label={who?.length ? `${who.join(", ")}: ${text}` : text}>
      <div className="mm-pic">
      <img src={tpl.file} alt="" />
      {tpl.boxes.map((b, i) => parts[i] ? (
        <span key={i} className={`mm-box${b.stroke ? " is-impact" : " is-ink"}`} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, color: b.color, background: b.bg, textAlign: b.align ?? "center", justifyContent: b.align === "left" ? "flex-start" : "center" }}>
          <FitText size={fitSize(b, tpl.ar, parts[i])} max={b.max ?? (b.stroke ? 8 : 7)} text={parts[i]} />
        </span>
      ) : null)}
      </div>
      {who?.length ? <figcaption className="mm-who">{who.join(" · ")}</figcaption> : null}
    </figure>
  );
}

/** The words, starting at the estimated size and shrinking (measured) until every word fits its box. */
function FitText({ size, max, text }: { size: number; max: number; text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    // the biggest size (in cqw, up to max) at which no word sticks out sideways and the lines fit the box
    // (1px of slack: the browser rounds measured widths up); a little smaller at the end for the outline
    const fit = () => {
      const cs = getComputedStyle(box);
      const ih = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const ok = (v: number) => { el.style.fontSize = `${v.toFixed(2)}cqw`; return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= ih + 1; };
      let lo = 1.4, hi = max;
      if (ok(hi)) lo = hi;
      else for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
      el.style.fontSize = `${(lo * 0.95).toFixed(2)}cqw`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    // fonts that arrive later change the words' width: fit again
    void document.fonts?.ready.then(fit);
    document.fonts?.addEventListener?.("loadingdone", fit);
    const late = setTimeout(fit, 800);
    return () => { ro.disconnect(); clearTimeout(late); document.fonts?.removeEventListener?.("loadingdone", fit); };
  }, [size, max, text]);
  return <span ref={ref} style={{ fontSize: `${size.toFixed(2)}cqw` }}>{text}</span>;
}

/** A meme the AI wrote: a template id and the words for its slots, and who it's about underneath. */
export function AiMeme({ t, text, about }: { t: string; text: string[]; about?: string[] }) {
  const tpl = templateById(t);
  if (!tpl) return null;
  return (
    <div className="mm-ai">
      {/* the "who" band only when the words don't already name them (it's there for context, not decoration) */}
      <TemplateMeme tpl={tpl} lines={text} text={text.join(" / ")} who={about?.filter((n) => !text.join(" ").toLowerCase().includes(n.toLowerCase()))} />
    </div>
  );
}

export function MemeCard({ text, teams = [], art }: { text: string; teams?: (string | null | undefined)[]; art?: string }) {
  const [have, setHave] = useState<Set<string> | null>(null);
  useEffect(() => { let on = true; availableTemplates().then((s) => on && setHave(s)); return () => { on = false; }; }, []);
  const lines = text.split("\n").filter(Boolean);
  const tpl = have ? pickTemplate(lines, text, have) : null;
  if (tpl) return <TemplateMeme tpl={tpl} lines={lines} text={text} />;
  // a picture the art key asks for, once it's been drawn and listed in MEME_ART
  const crest = (i = 0) => teamLogo(teams[i] ?? teams[0]) ?? "/brand/logo-icon-192.webp";
  const pic = (art && MEME_ART[art]) || null;

  // Expectation vs reality
  if (/^expectation/i.test(lines[0] ?? "") && lines[1]) {
    const say = (l: string) => l.replace(/^(expectation|reality):\s*/i, "");
    return (
      <figure className="mm mm-ev" aria-label={text}>
        <div className="mm-panel mm-up">
          <span className="mm-tag">Expectation</span>
          <img className="mm-trophy" src="/brand/trophy.svg" alt="" />
          <img className="mm-crest" src={crest()} alt="" />
          <span className="mm-cap">{say(lines[0])}</span>
        </div>
        <div className="mm-panel mm-down">
          <span className="mm-tag">Reality</span>
          <img className="mm-crest mm-fallen" src={crest()} alt="" />
          <span className="mm-cap">{say(lines[1])}</span>
        </div>
        {lines.slice(2).map((l, i) => <figcaption key={i}>{l}</figcaption>)}
      </figure>
    );
  }

  // one big picture: Nobody / POV
  if (/^(nobody|pov)/i.test(lines[0] ?? "")) {
    return (
      <figure className="mm mm-one" aria-label={text}>
        <p className="mm-top">{lines[0]}</p>
        <div className="mm-stage">
          {pic ? <img className="mm-art" src={pic} alt="" /> : <>
            <img className="mm-unit" src={unitFor(text)} alt="" />
            <img className="mm-crest mm-crest-sm" src={crest()} alt="" />
          </>}
          <p className="mm-impact">{lines.slice(1).join(" ")}</p>
        </div>
      </figure>
    );
  }

  // two (or more) rows: each line beside its own picture, the last one is the punchline
  return (
    <figure className="mm mm-rows" aria-label={text}>
      {lines.map((l, i) => {
        const last = i === lines.length - 1;
        const [who, ...said] = l.split(":");
        const hasWho = said.length > 0 && who.length < 40;
        return (
          <div key={i} className={`mm-row${last ? " is-punch" : ""}`}>
            <div className="mm-row-pic">
              {pic && last ? <img className="mm-art" src={pic} alt="" /> : <img className={last ? "mm-crest" : "mm-unit"} src={last ? crest(1) : unitFor(l)} alt="" />}
            </div>
            <p>{hasWho ? <><b>{who}:</b>{said.join(":")}</> : l}</p>
          </div>
        );
      })}
    </figure>
  );
}
