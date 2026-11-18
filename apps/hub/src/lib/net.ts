// "Connection lost": the Supabase client's fetch goes through here (lib/auth.ts). When the server
// can't be reached, changes aren't lost or failed: they're held and sent as soon as it's back
// (components/NetBanner.tsx says so on screen). Reads just fail and the pages retry by themselves.
//
//   offline already known       every change waits, then goes once (it was never sent: safe)
//   connection drops mid-send   only repeat-safe changes are sent again (updates, deletes, upserts,
//                               the shared broadcast state); a new row could arrive twice, so that one
//                               fails with a clear message instead
//   held over HOLD_MAX          it gives up with a message, so a lower third doesn't pop up 10 min late
//
// Offline is noticed from a failed request, the browser's offline event, or a light check every 20 s.

const HOLD_MAX = 3 * 60_000;
const PROBE_MS = 20_000;
const RETRY_MS = 3_000;

type NetState = { online: boolean; held: number; since: number | null; sent: number };
let st: NetState = { online: typeof navigator === "undefined" ? true : navigator.onLine !== false, held: 0, since: null, sent: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (p: Partial<NetState>) => { st = { ...st, ...p }; emit(); };
export const netState = () => st;
/** Pages that show the banner subscribe; only then does the light background check run (not on every overlay). */
export function subscribeNet(f: () => void) {
  subs.add(f);
  if (!ticker && typeof window !== "undefined") ticker = setInterval(() => { if (st.online && document.visibilityState === "visible") void probe().then((ok) => { if (!ok) goOffline(); }); }, PROBE_MS);
  return () => { subs.delete(f); if (!subs.size && ticker) { clearInterval(ticker); ticker = null; } };
}
let ticker: ReturnType<typeof setInterval> | null = null;

let base = "", key = "";
let waiters: (() => void)[] = [];
let probing: ReturnType<typeof setTimeout> | null = null;
const raw = (...a: Parameters<typeof fetch>) => globalThis.fetch(...a);

async function probe() {
  if (!base) return true;
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 4000);
    const r = await raw(`${base}/auth/v1/health`, { headers: { apikey: key }, signal: c.signal, cache: "no-store" });
    clearTimeout(t);
    return r.status < 500;
  } catch { return false; }
}

function goOnline() {
  if (probing) { clearTimeout(probing); probing = null; }
  if (st.online) return;
  set({ online: true, since: null });
  const w = waiters; waiters = [];
  w.forEach((f) => f());
}
function goOffline() {
  if (st.online) set({ online: false, since: Date.now(), sent: 0 });
  if (probing) return;
  const loop = async () => {
    if (await probe()) { probing = null; goOnline(); return; }
    probing = setTimeout(loop, RETRY_MS);
  };
  probing = setTimeout(loop, RETRY_MS);
}

/** Resolves when the server is reachable again; false if that took longer than HOLD_MAX. */
function waitOnline() {
  return new Promise<boolean>((resolve) => {
    const t = setTimeout(() => { waiters = waiters.filter((f) => f !== done); resolve(false); }, HOLD_MAX);
    const done = () => { clearTimeout(t); resolve(true); };
    waiters.push(done);
  });
}

const isWrite = (url: string, method: string) => method !== "GET" && method !== "HEAD" && /\/rest\/v1\//.test(url);
/** Sending it twice changes nothing: an update, delete, upsert or the shared broadcast state. */
function repeatSafe(url: string, method: string, headers: HeadersInit | undefined) {
  if (method === "PATCH" || method === "DELETE" || method === "PUT") return true;
  if (/\/rpc\/hub_patch\b/.test(url)) return true;
  const prefer = headers instanceof Headers ? headers.get("Prefer") : Array.isArray(headers) ? headers.find(([k]) => k.toLowerCase() === "prefer")?.[1] : (headers as Record<string, string> | undefined)?.Prefer ?? (headers as Record<string, string> | undefined)?.prefer;
  return !!prefer && /resolution=(merge|ignore)-duplicates/.test(prefer);
}

class HeldTooLong extends Error {
  constructor() { super("No connection to the server for a few minutes, so this change wasn't saved. Try again when the banner says you're back online."); }
}

/** Bookkeeping that rides along with a change (the activity feed, Copilot's log): held, but not counted as a change. */
const quiet = (url: string) => /\/rest\/v1\/(activity_log|assistant_log)(\?|$)/.test(url);

async function hold<T>(f: () => Promise<T>, counted: boolean): Promise<T> {
  if (counted) set({ held: st.held + 1 });
  try {
    if (!(await waitOnline())) throw new HeldTooLong();
    const r = await f();
    if (counted) set({ sent: st.sent + 1 });
    return r;
  } finally { if (counted) set({ held: Math.max(0, st.held - 1) }); }
}

/** The fetch the Supabase client uses. */
export function makeNetFetch(url: string, apikey: string): typeof fetch {
  base = url.replace(/\/$/, ""); key = apikey;
  if (typeof window !== "undefined") {
    addEventListener("offline", goOffline);
    addEventListener("online", () => { void probe().then((ok) => (ok ? goOnline() : goOffline())); });
  }
  const netFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const u = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const write = isWrite(u, method);
    if (write && !st.online) return hold(() => netFetch(input, init), !quiet(u));
    try {
      const r = await raw(input, init);
      if (!st.online) goOnline();
      return r;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      goOffline();
      if (write && repeatSafe(u, method, init?.headers)) return hold(() => netFetch(input, init), !quiet(u));
      if (write) throw new Error("No connection to the server: this wasn't saved. Try again when the banner says you're back online.");
      throw e;
    }
  };
  return netFetch as typeof fetch;
}

// ---------- reads ----------

/** The server couldn't be reached (as opposed to it answering "no"). */
export const isNetError = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && !e.code && /fetch|network|load failed|timed? ?out|abort/i.test(e.message ?? "");

const readTries = new WeakMap<object, number>();
/**
 * For a live read: true when it failed, so the caller keeps what's on screen instead of blanking it.
 * A connection blip also tries `again` a little later (2 s, 4 s, 8 s ... up to 6 times).
 *   .then(({ data, error }) => { if (readFailed(error, load)) return; setRows(data) })
 */
export function readFailed(error: { code?: string; message?: string } | null | undefined, again?: () => unknown): boolean {
  if (!error) { if (again) readTries.delete(again); return false; }
  if (again && isNetError(error)) {
    const n = readTries.get(again) ?? 0;
    if (n < 6) { readTries.set(again, n + 1); setTimeout(() => { void again(); }, Math.min(30_000, 2000 * 2 ** n)); }
  }
  return true;
}

/**
 * setInterval(load, ms) that skips while the page is hidden (a phone in a pocket, a background tab) and
 * catches up the moment it's shown again, so a hall full of phones doesn't keep asking for nothing.
 * OBS browser sources never skip: what they show has to be current the moment they go on air.
 */
export function everyWhileShown(load: () => unknown, ms: number) {
  const obs = typeof window !== "undefined" && "obsstudio" in window;
  let last = Date.now();
  const run = () => { last = Date.now(); void load(); };
  const t = setInterval(() => { if (obs || !document.hidden) run(); }, ms);
  const back = () => { if (!document.hidden && Date.now() - last >= ms) run(); };
  document.addEventListener("visibilitychange", back);
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
}
