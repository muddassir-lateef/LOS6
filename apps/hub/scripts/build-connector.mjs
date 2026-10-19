// Builds public/downloads/LOS6-Connector.cmd: a double-clickable Windows file that
// runs scripts/connector/connector.ps1 with the hub's (public) Supabase settings.
//   node scripts/build-connector.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)
    .map((l) => l.match(/^\s*(VITE_[A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY missing in .env.local");

const ps = fs.readFileSync(path.join(root, "scripts/connector/connector.ps1"), "utf8")
  .replace("__SUPABASE_URL__", url).replace("__SUPABASE_KEY__", key);
if (/[^\x00-\x7f]/.test(ps)) throw new Error("connector.ps1 must be plain ASCII (cmd + PowerShell 5 decoding)");

// cmd runs the first lines; PowerShell then runs everything after the marker.
const head = [
  "@echo off",
  "title LOS6 Connector",
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText('%~f0'); iex $s.Substring($s.IndexOf('#PS'+'START'))"`,
  "echo.",
  "echo   The connector has stopped. Press any key to close this window.",
  "pause >nul",
  "exit /b",
  "#PSSTART",
].join("\r\n");
const out = path.join(root, "public/downloads/LOS6-Connector.cmd");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, head + "\r\n" + ps.replace(/\r?\n/g, "\r\n"));
console.log("wrote", path.relative(root, out), Math.round(fs.statSync(out).size / 1024) + " KB");
