// Code-split pages that survive a flaky connection and a new deploy.
//
// A page's code is a separate file named by its content hash. Two things can make loading it fail:
//   - the connection drops for a moment (venue wifi): trying again a little later works
//   - the site was deployed again while this tab was open: the old file is gone from the server,
//     so only a fresh copy of the page (with the new file names) can load it
// lazyRetry tries a few times, then reloads the page once (never in a loop) for the second case.

import { lazy, type ComponentType } from "react";

const RELOAD_KEY = "los6.chunkReload";
const RELOAD_GAP = 30_000;

/** A "couldn't load this part of the site" error (as opposed to a bug in it). */
export function isChunkError(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload|ChunkLoadError|Loading (CSS )?chunk \d+ failed/i.test(m);
}

/**
 * The files a load error names ("Failed to fetch dynamically imported module: https://…/App-x.js"),
 * fetched again past the browser's cache, so its copy is the real file. A file asked for in the
 * moment a deploy goes live can come back "not found" with the long cache header of /assets, and the
 * browser would keep that answer: a plain reload then fails the same way. Never waits more than 3 s.
 */
export async function refreshFailedFiles(e: unknown) {
  const urls = [...new Set(String((e as Error)?.message ?? e ?? "").match(/https?:\/\/[^\s'"]+\.(?:js|css)/g) ?? [])];
  if (!urls.length) return;
  await Promise.race([Promise.all(urls.map((u) => fetch(u, { cache: "reload" }).catch(() => null))), wait(3000)]);
}

/** Reloads with fresh copies of the files that failed (the page's own button, and the automatic reload). */
export async function reloadFresh(e?: unknown) {
  await refreshFailedFiles(e);
  location.reload();
}

/** Reloads the page to get the new deploy's files, at most once every 30 s (so never in a loop). True if it did. */
export function reloadForNewFiles(e?: unknown) {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GAP) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* private mode: still reload, the 30 s guard just can't be kept */ }
  void reloadFresh(e);
  return true;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs an import, trying again (after 0.6 s, then 2 s) when the file couldn't be fetched. */
export async function retryImport<T>(load: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await load();
    } catch (e) {
      if (!isChunkError(e)) throw e;
      await refreshFailedFiles(e); // a "not found" kept from a deploy's first seconds: fetch the file afresh
      if (i >= tries - 1) {
        // still failing: most likely a new deploy. A fresh page has the new file names.
        if (navigator.onLine !== false && reloadForNewFiles(e)) await new Promise(() => {}); // the page is going away
        throw e;
      }
      await wait(i === 0 ? 600 : 2000);
    }
  }
}

/** React.lazy for a named export, with retryImport. */
export function lazyNamed<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(() => retryImport(load).then((m) => ({ default: m[name] as M[K] extends ComponentType<any> ? M[K] : never })));
}

/** Loads code in the background when the browser is idle, so opening it later is instant. Failures are ignored. */
export function prefetchWhenIdle(loads: (() => Promise<unknown>)[], delay = 2500) {
  const run = () => loads.forEach((l, i) => setTimeout(() => { l().catch(() => {}); }, i * 150));
  const t = setTimeout(() => {
    const ric = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(run, { timeout: 5000 }); else run();
  }, delay);
  return () => clearTimeout(t);
}
