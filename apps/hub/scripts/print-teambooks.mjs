// Prints /teambook to one A5 PDF per team (and one per show match team): printouts/team-books/LOS6 Team Book - <team>.pdf
// git-ignored). Start the dev server first (npm run dev), then: node scripts/print-teambooks.mjs [base-url]
// Uses Chrome (or set BROWSER to another Chromium). Re-print after the teams, photos or schedule change.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] ?? "http://localhost:5173";
const OUT = join(HERE, "..", "..", "..", "printouts", "team-books");
const BROWSER = process.env.BROWSER ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const env = Object.fromEntries(readFileSync(join(HERE, "..", ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const pub = await (await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/published_teams?select=data&id=eq.1`, { headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY } })).json();
const teams = pub[0]?.data?.teams ?? [];
if (!teams.length) throw new Error("No published teams yet.");
// the show match's two teams (lib/showTeams.ts): numbers 100 and 101, their own shorter book
const show = await (await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/show_teams?select=data&id=eq.1`, { headers: { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY } })).json();
const books = [...teams.map((t, i) => ({ q: i, name: t.name, file: `LOS6 Team Book - ${t.name}` })),
  ...(show[0]?.data?.teams ?? []).map((t, i) => ({ q: 100 + i, name: t.name, file: `LOS6 Show Match Book - ${t.name}` })),
  { q: "sample", name: "Sample", file: "LOS6 Team Book - Sample" }]; // the shareable sneak peek, tips locked
// the download copies on the site (pages/TeamBook.tsx bookPdf): public/teambooks/<name>.pdf, made small
const WEB = join(HERE, "..", "public", "teambooks");
mkdirSync(WEB, { recursive: true });
const webName = (file) => file.replace(/[^A-Za-z0-9]+/g, "-") + ".pdf";
const py = (script, a, b) => { const r = spawnSync("uv", ["run", "--with", "pymupdf", "python", join(HERE, script), a, b], { encoding: "utf8" }); if (r.status) throw new Error(`${script}: ${r.stderr}`); };
// the print copies are CMYK for the print shop (Ghostscript; its default CMYK profile). The site copies stay RGB.
const GS = process.env.GS ?? "C:/Program Files/gs/gs10.08.1/bin/gswin64c.exe";
const cmyk = (from, to) => {
  const r = spawnSync(GS, ["-q", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-sDEVICE=pdfwrite", "-dPDFSETTINGS=/prepress",
    "-sColorConversionStrategy=CMYK", "-sProcessColorModel=DeviceCMYK", `-sOutputFile=${to}`, from], { encoding: "utf8" });
  if (r.status) throw new Error(`Ghostscript: ${r.stderr || r.error}`);
};
mkdirSync(OUT, { recursive: true });

const PORT = 9481, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(BROWSER, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "tb-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(250); } }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const my = ++id; pending.set(my, r); ws.send(JSON.stringify({ id: my, method, params })); });
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;

try {
  for (const b of books) {
    await send("Page.navigate", { url: b.q === "sample" ? `${BASE}/teambook?sample=1` : `${BASE}/teambook?team=${b.q}` });
    // wait for the book and every picture (crests, photos, maps)
    for (let k = 0; k < 60; k++) { await sleep(500); if (await ev(`!!document.querySelector('.bk-page') && [...document.images].every(im => im.complete)`)) break; }
    await sleep(800);
    const pages = await ev(`document.querySelectorAll('.bk-page').length`);
    const pdf = await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    if (!pdf.result) throw new Error(JSON.stringify(pdf.error));
    const file = join(OUT, `${b.file.replace(/[\/:*?"<>|]/g, "")}.pdf`);
    writeFileSync(file, Buffer.from(pdf.result.data, "base64"));
    const tmp = join(mkdtempSync(join(tmpdir(), "tbw-")), "a.pdf");
    py("shrink-pdf.py", file, tmp);
    py("web-pdf.py", tmp, join(WEB, webName(b.file)));
    const rgb = join(dirname(tmp), "rgb.pdf"); writeFileSync(rgb, readFileSync(file)); cmyk(rgb, file);
    console.log(`${b.name}: ${pages} pages -> ${file} in CMYK (and public/teambooks/${webName(b.file)}, RGB)`);
  }
} finally { chrome.kill(); }
process.exit(0);
