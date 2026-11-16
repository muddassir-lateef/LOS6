// Renders a help page's Markdown (src/help) as React elements (never innerHTML): ## / ### headings,
// paragraphs, - and 1. lists, "- [ ]" checklists (ticks kept for the day on this device), tables,
// > notes, **bold**, *italic*, `keys`, [links](...). Links to /help/<slug> call onNavigate.

import { Fragment, useState } from "react";
import type { HelpPage } from "../help";
import { SITE_HOST } from "../lib/site";

type Nav = (slug: string) => void;
const site = () => (typeof location !== "undefined" ? SITE_HOST : "the LOS6 site");

function inline(text: string, nav?: Nav): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  const t = text.replace(/\{site\}/g, site());
  while ((m = re.exec(t))) {
    if (m.index > last) out.push(<Fragment key={k++}>{t.slice(last, m.index)}</Fragment>);
    const s = m[0];
    if (s.startsWith("**")) out.push(<b key={k++}>{inline(s.slice(2, -2), nav)}</b>);
    else if (s.startsWith("`")) { const c = s.slice(1, -1); out.push(c.length <= 12 ? <span key={k++} className="kbd">{c}</span> : <code key={k++}>{c}</code>); }
    else if (s.startsWith("[")) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(s)!;
      const slug = /^\/help\/([\w-]+)$/.exec(href)?.[1];
      out.push(slug && nav
        ? <a key={k++} href={href} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); nav(slug); }}>{label}</a>
        : <a key={k++} href={href} target={/^https?:/.test(href) ? "_blank" : undefined} rel="noreferrer">{label}</a>);
    } else out.push(<i key={k++}>{s.slice(1, -1)}</i>);
    last = m.index + s.length;
  }
  if (last < t.length) out.push(<Fragment key={k++}>{t.slice(last)}</Fragment>);
  return out;
}

type Block =
  | { kind: "h2" | "h3" | "p" | "quote"; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "tasks"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

function parse(md: string): Block[] {
  const blocks: Block[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const last = blocks[blocks.length - 1];
    let m: RegExpExecArray | null;
    if ((m = /^(#{2,3})\s+(.*)$/.exec(line))) blocks.push({ kind: m[1].length === 2 ? "h2" : "h3", text: m[2] });
    else if ((m = /^- \[[ x]\]\s+(.*)$/.exec(line))) { if (last?.kind === "tasks") last.items.push(m[1]); else blocks.push({ kind: "tasks", items: [m[1]] }); }
    else if ((m = /^[-*]\s+(.*)$/.exec(line))) { if (last?.kind === "ul") last.items.push(m[1]); else blocks.push({ kind: "ul", items: [m[1]] }); }
    else if ((m = /^\d+[.)]\s+(.*)$/.exec(line))) { if (last?.kind === "ol") last.items.push(m[1]); else blocks.push({ kind: "ol", items: [m[1]] }); }
    else if (line.startsWith(">")) { const text = line.replace(/^>\s?/, ""); if (last?.kind === "quote") last.text += " " + text; else blocks.push({ kind: "quote", text }); }
    else if (line.startsWith("|")) {
      const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(line);
      const rows: string[][] = [];
      i++;
      if (lines[i] && /^\s*\|[\s|:-]+\|\s*$/.test(lines[i])) i++;
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
      i--;
      blocks.push({ kind: "table", head, rows });
    } else if (last?.kind === "p") last.text += " " + line;
    else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

/** Checklist ticks for this page, kept for today on this device. */
function useTicks(slug: string) {
  const key = `los6.help.${slug}.${new Date().toDateString()}`;
  const [ticks, set] = useState<Record<number, boolean>>(() => { try { return JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { return {}; } });
  const toggle = (i: number) => set((t) => { const n = { ...t, [i]: !t[i] }; try { localStorage.setItem(key, JSON.stringify(n)); } catch {} return n; });
  return { ticks, toggle };
}

export function HelpArticle({ page, onNavigate, compact }: { page: HelpPage; onNavigate?: Nav; compact?: boolean }) {
  const { ticks, toggle } = useTicks(page.slug);
  let task = 0;
  return (
    <article className={`help-article${compact ? " is-compact" : ""}`}>
      {!compact && <h1>{page.title}</h1>}
      {parse(page.body).map((b, i) => {
        switch (b.kind) {
          case "h2": return <h2 key={i}>{inline(b.text, onNavigate)}</h2>;
          case "h3": return <h3 key={i}>{inline(b.text, onNavigate)}</h3>;
          case "p": return <p key={i}>{inline(b.text, onNavigate)}</p>;
          case "quote": return <aside key={i} className="help-note">{inline(b.text, onNavigate)}</aside>;
          case "ul": return <ul key={i}>{b.items.map((t, j) => <li key={j}>{inline(t, onNavigate)}</li>)}</ul>;
          case "ol": return <ol key={i}>{b.items.map((t, j) => <li key={j}>{inline(t, onNavigate)}</li>)}</ol>;
          case "tasks": return (
            <ul key={i} className="help-tasks">
              {b.items.map((t, j) => { const n = task++; return (
                <li key={j}><label><input type="checkbox" checked={!!ticks[n]} onChange={() => toggle(n)} /> <span>{inline(t, onNavigate)}</span></label></li>
              ); })}
            </ul>
          );
          case "table": return (
            <div key={i} className="help-table"><table>
              <thead><tr>{b.head.map((h, j) => <th key={j}>{inline(h, onNavigate)}</th>)}</tr></thead>
              <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c, onNavigate)}</td>)}</tr>)}</tbody>
            </table></div>
          );
        }
      })}
    </article>
  );
}
