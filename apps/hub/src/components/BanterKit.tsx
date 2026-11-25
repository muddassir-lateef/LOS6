// Crowd scouting's roasts on the page (the bank: lib/roastBank.ts):
//   ShareBar / Shareable   under any jab or meme: share as a picture (WhatsApp from a phone's share sheet;
//                          copied to the clipboard on a computer) or as text
//   Lines                  roast lines, each shareable
//   PicMemes               picture memes (template + words, with who it's about written in), each shareable

import { Check, Copy, Image as ImageIcon, Loader2, Share2 } from "lucide-react";
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { toPng } from "html-to-image";
import type { PicMeme } from "../lib/roastBank";
import { PUBLIC_SITE, PUBLIC_SITE_HOST } from "../lib/site";
import { AiMeme } from "./MemeCard";
import type { RoastInput } from "../lib/roastInput";

/** The live numbers in the roast bank's shape (lib/roastInput.ts), for the whole /scouting page. */
export const RoastCtx = createContext<RoastInput | null>(null);
export const useRoast = () => useContext(RoastCtx);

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

/** Picture memes, each shareable. */
export function PicMemes({ memes }: { memes: PicMeme[] }) {
  if (!memes.length) return null;
  return <>{memes.map((m, i) => <Shareable key={i + m.t + m.text.join("|")} text={(m.about.length ? m.about.join(", ") + ": " : "") + m.text.filter(Boolean).join(" / ")} className="bk-meme"><AiMeme t={m.t} text={m.text} about={m.about} /></Shareable>)}</>;
}

/** n items from a list, rotating with spin. */
export function rotate<T>(list: T[], n: number, spin: number): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[(spin * n + i) % list.length]);
}

/** Roast lines, each shareable (an optional kicker on top). */
export function Lines({ lines, title }: { lines: string[]; title?: string }) {
  if (!lines.length) return null;
  return (
    <div className="bk-ai">
      {title && <span className="pub-title-kicker">{title}</span>}
      {lines.map((l, i) => <Shareable key={i + l} text={l}><p className="sr-jab">{l}</p></Shareable>)}
    </div>
  );
}
