// npm run test:ui -- <suite…|quick|all|obs>   (from apps/hub, with `npm run dev` running)
// Runs browser/database test suites against the dev site and the real Supabase project, each with
// temporary accounts that are deleted afterwards. See tests/README.md.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(TESTS, "../../..");
const KIND = {
  feat: "admin", feat2: "admin", timer: "admin", help: "admin", ui4: "admin", ui5: "admin", ui7: "admin", ui8: "admin",
  people: "people", coins: "users", popup: "users", persona: "personas", invite: "personas", showmatch: "personas",
  ui6: "admin", e2e: "admin", loop: "admin", showcase: "admin", sim: "admin", views: "admin", checkpoint: "admin", tvs: "admin", scout: "users", fantasy: "users", qrlogin: "users", community: "users",
};
const OBS = new Set(["ui6", "e2e", "loop"]);
const GROUPS = {
  quick: ["coins", "ui8", "popup"],
  all: Object.keys(KIND).filter((s) => !OBS.has(s)),
  obs: [...OBS],
};

// --site=https://www.aoepak.com: drive the live site instead of the dev server (same as LOS6_SITE)
const siteArg = process.argv.slice(2).find((a) => a.startsWith("--site="));
if (siteArg) process.env.LOS6_SITE = siteArg.slice(7);
const { SITE, at } = await import("./lib/site.mjs");
const asked = process.argv.slice(2).filter((a) => !a.startsWith("-"));
if (!asked.length) {
  console.log(`Usage: npm run test:ui -- <suite…|quick|all|obs>\n\nSuites: ${Object.keys(KIND).join(", ")}\nGroups: quick (${GROUPS.quick.join(", ")}), all (everything without OBS), obs (${GROUPS.obs.join(", ")}: starts a throwaway OBS)`);
  process.exit(0);
}
const suites = [...new Set(asked.flatMap((a) => GROUPS[a] ?? [a]))];
const unknown = suites.filter((s) => !KIND[s]);
if (unknown.length) { console.error("Unknown suite:", unknown.join(", ")); process.exit(2); }

const python = process.env.LOS6_PYTHON
  ?? [join(ROOT, "services/replays/.venv/Scripts/python.exe"), join(ROOT, "services/replays/.venv/bin/python")].find(existsSync)
  ?? "python";
try { await fetch(at("/")); } catch {
  console.error(process.env.LOS6_SITE
    ? `Can't reach ${SITE}: check the address and your connection.`
    : "The dev site isn't running: start it with `npm run dev` (http://localhost:5173), then run the tests.");
  process.exit(2);
}
console.log(`Site: ${at("/")}`);
const OUT = join(TESTS, ".out");
mkdirSync(OUT, { recursive: true });
const env = { ...process.env, LOS6_ROOT: ROOT, LOS6_TEST_OUT: OUT, LOS6_PYTHON: python };

const needObs = suites.some((s) => OBS.has(s));
if (needObs && spawnSync(python, [join(TESTS, "lib/obs_portable.py"), "start"], { stdio: "inherit", env }).status !== 0) process.exit(1);
const results = [];
try {
  for (const s of suites) {
    console.log(`\n=== ${s} ===`);
    const r = spawnSync(python, [join(TESTS, "lib/runners.py"), KIND[s], s], { stdio: "inherit", env, cwd: join(ROOT, "apps/hub") });
    results.push([s, r.status === 0]);
  }
} finally {
  if (needObs) spawnSync(python, [join(TESTS, "lib/obs_portable.py"), "stop"], { stdio: "inherit", env });
}
console.log("\n" + results.map(([s, ok]) => `${ok ? "PASS" : "FAIL"}  ${s}`).join("\n"));
console.log(`Screenshots and files: ${OUT}`);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
