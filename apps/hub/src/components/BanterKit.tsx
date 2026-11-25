// Crowd scouting's AI banter on the page (lib/banter.ts):
//   BanterProvider / useBanterCtx   one live copy of the banter for the whole /scouting page
//   BanterControls                  crew: the two switches, Write now, Full report, the cost so far
//   ShareBar                        under any jab or meme: share as a picture (WhatsApp from a phone's
//                                   share sheet; copied to the clipboard on a computer) or as text
//   AiLines                         the AI's lines, each with its ShareBar

import { Check, Copy, Image as ImageIcon, Loader2, Share2, Sparkles } from "lucide-react";
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { toPng } from "html-to-image";
import { generateBanter, setBanterSwitches, usd, useBanter, type BanterMeme } from "../lib/banter";
import { AiMeme } from "./MemeCard";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";

type BanterState = ReturnType<typeof useBanter>;
const Ctx = createContext<BanterState | null>(null);
export function BanterProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useBanter()}>{children}</Ctx.Provider>;
}
export const useBanterCtx = () => useContext(Ctx);

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};

// ---------------------------------------------------------------- crew panel
export function BanterControls() {
  const b = useBanterCtx();
  const [busy, setBusy] = useState<null | "force" | "report">(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!b) return null;
  const run = async (m: "force" | "report") => {
    setBusy(m); setMsg(null);
    try {
      const r = await generateBanter(m);
      setMsg(r.status === "done" ? `Done in ${Math.round((r.ms ?? 0) / 1000)} s · cost ${usd(r.usd ?? 0)}` : r.status === "busy" ? "Already being written: it'll appear in a moment." : `Didn't work: ${r.error ?? r.status}`);
    } catch (e) { setMsg((e as Error).message); }
    setBusy(null);
  };
  const flip = (patch: Parameters<typeof setBanterSwitches>[0]) =>
    setBanterSwitches(patch, { banter_auto: b.banter_auto, banter_on_edits: b.banter_on_edits }).then((t) => setMsg(t), (e) => setMsg((e as Error).message));
  return (
    <section className="psh-panel bk-crew">
      <h3><Sparkles size={16} /> AI banter <small className="muted">crew only</small></h3>
      <div className="bk-row">
        <button className={`btn btn-sm toggle ${b.banter_auto ? "btn-on" : ""}`} aria-pressed={b.banter_auto} onClick={() => flip({ banter_auto: !b.banter_auto })}>
          {b.banter_auto ? "Auto-writing: on" : "Auto-writing: off"}
        </button>
        <button className={`btn btn-sm toggle ${b.banter_on_edits ? "btn-on" : ""}`} aria-pressed={b.banter_on_edits} disabled={!b.banter_auto} onClick={() => flip({ banter_on_edits: !b.banter_on_edits })}>
          {b.banter_on_edits ? "Edits count too" : "First submissions only"}
        </button>
      </div>
      <p className="muted small">
        {b.banter_auto
          ? <>New jabs are written after {b.banter_on_edits ? "every save (first submissions and edits)" : "someone's first submission (edits don't count)"}, a new captain or a finished series.</>
          : <>Nothing rewrites the jabs on its own; use the buttons.</>}
      </p>
      <div className="bk-row">
        <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run("force")}>{busy === "force" ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Write the jabs now</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => run("report")}>{busy === "report" ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Full report: matchups + report cards</button>
      </div>
      <p className="small bk-stat">
        Jabs: {b.writing ? <b>being written…</b> : ago(b.generatedAt)}{b.pending && !b.writing ? " (new ones owed)" : ""}
        {" · "}Report: {ago(b.reportAt)}
        {" · "}<b>{b.runs}</b> AI call{b.runs === 1 ? "" : "s"}, <b>{usd(b.cost)}</b> in all
      </p>
      {b.failed && <p className="error-text small">Last try failed: {b.failed}</p>}
      {busy && <p className="muted small">Takes 20 to 60 seconds. You can leave the page: it finishes on the server.</p>}
      {msg && <p className="small" role="status">{msg}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- sharing
const SHARE_W = 1080;

/** The jab or meme as a branded picture: LOS6 header, the content, the link. */
async function picture(node: HTMLElement): Promise<Blob> {
  await Promise.all([...node.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  const inner = await toPng(node, { pixelRatio: 2, cacheBust: true, skipFonts: false, filter: (n) => !(n instanceof HTMLElement && n.dataset.noshare !== undefined), imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
  const img = new Image();
  img.src = inner;
  await img.decode();
  const pad = 56, scale = Math.min(1, (SHARE_W - pad * 2) / img.width);
  const w = img.width * scale, h = img.height * scale;
  const c = document.createElement("canvas");
  c.width = SHARE_W; c.height = Math.round(h + 230);
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, c.height);
  bg.addColorStop(0, "#1c140e"); bg.addColorStop(1, "#0d0a08");
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#c8a25a"; g.font = "700 30px Georgia, serif"; g.textAlign = "center";
  g.fillText("LEAGUE OF SHAHEENS VI", SHARE_W / 2, 66);
  g.fillStyle = "#f6ecd8"; g.font = "600 22px system-ui, sans-serif";
  g.fillText("Crowd scouting · what the crowd says", SHARE_W / 2, 102);
  g.drawImage(img, (SHARE_W - w) / 2, 136, w, h);
  g.fillStyle = "#c8a25a"; g.font = "600 24px system-ui, sans-serif";
  g.fillText(`${PUBLIC_SITE_HOST}/scouting`, SHARE_W / 2, c.height - 44);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no picture"))), "image/png"));
}

export function ShareBar({ target, text }: { target: RefObject<HTMLElement | null>; text: string }) {
  const [state, setState] = useState<null | "busy" | "copied" | "saved" | "texted">(null);
  const link = `${PUBLIC_SITE}/scouting`;
  const flash = (s: typeof state) => { setState(s); setTimeout(() => setState(null), 1800); };
  const sharePic = async () => {
    if (!target.current) return;
    setState("busy");
    try {
      const blob = await picture(target.current);
      const file = new File([blob], "los6-crowd-scouting.png", { type: "image/png" });
      const touch = matchMedia("(pointer: coarse)").matches;
      if (touch && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: link }).catch(() => {}); setState(null); return; }
      if (navigator.clipboard && "ClipboardItem" in window) {
        try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); flash("copied"); return; } catch { /* fall through to a download */ }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      flash("saved");
    } catch (e) { console.warn("share picture:", e); setState(null); }
  };
  const shareText = async () => {
    const body = `${text}\n\nLOS6 Crowd scouting: ${link}`;
    if (matchMedia("(pointer: coarse)").matches) { window.open(`https://wa.me/?text=${encodeURIComponent(body)}`, "_blank", "noopener"); return; }
    await navigator.clipboard?.writeText(body).catch(() => {});
    flash("texted");
  };
  return (
    <span className="bk-share" data-noshare>
      <button className="bk-share-b" onClick={sharePic} disabled={state === "busy"} title="Share as a picture (WhatsApp on a phone, copied on a computer)">
        {state === "busy" ? <Loader2 size={13} className="spin" /> : state === "copied" || state === "saved" ? <Check size={13} /> : <ImageIcon size={13} />}
        {state === "copied" ? "Picture copied" : state === "saved" ? "Picture saved" : "Picture"}
      </button>
      <button className="bk-share-b" onClick={shareText} title="Share the words (WhatsApp on a phone, copied on a computer)">
        {state === "texted" ? <Check size={13} /> : matchMedia("(pointer: coarse)").matches ? <Share2 size={13} /> : <Copy size={13} />}
        {state === "texted" ? "Copied" : "WhatsApp"}
      </button>
    </span>
  );
}

/** One shareable thing: the content, and its share buttons. */
export function Shareable({ text, children, className }: { text: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className={`bk-item ${className ?? ""}`}>
      <div ref={ref} className="bk-shot">{children}</div>
      <ShareBar target={ref} text={text} />
    </div>
  );
}

/** The AI's picture memes (template + its words), each shareable. */
export function AiMemes({ memes }: { memes: BanterMeme[] }) {
  if (!memes.length) return null;
  return <>{memes.map((m) => <Shareable key={m.t + m.text.join("|")} text={(m.about?.length ? m.about.join(", ") + ": " : "") + m.text.filter(Boolean).join(" / ")} className="bk-meme"><AiMeme t={m.t} text={m.text} about={m.about} /></Shareable>)}</>;
}

/** The AI memes about any of these names (teams or players), or all of them with no names. */
export function memesAbout(all: BanterMeme[] | undefined, names: string[], every = false) {
  const n = names.map((x) => x.toLowerCase());
  return (all ?? []).filter((m) => {
    const hit = (m.about ?? []).map((a) => a.toLowerCase());
    return every ? n.every((x) => hit.includes(x)) : n.some((x) => hit.includes(x));
  });
}

/** n items from a list, rotating with spin. */
export function rotate<T>(list: T[], n: number, spin: number): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[(spin * n + i) % list.length]);
}

/** The AI's lines (with a small "AI" mark), each shareable. */
export function AiLines({ lines, title }: { lines: string[]; title?: string }) {
  if (!lines.length) return null;
  return (
    <div className="bk-ai">
      {title && <span className="pub-title-kicker">{title}</span>}
      {lines.map((l) => <Shareable key={l} text={l}><p className="sr-jab">{l}</p></Shareable>)}
    </div>
  );
}
