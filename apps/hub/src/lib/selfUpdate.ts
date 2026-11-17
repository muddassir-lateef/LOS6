// Overlays and TV screens pick up a new deploy by themselves. OBS browser sources keep the page they
// first loaded (until someone clicks "Refresh cache of current page"), so after a deploy they'd show
// the old version. Every few minutes this checks which build the site serves now; when it changed,
// the page reloads the next time it's off air (an OBS source that isn't showing), or right away in
// a normal browser tab that's hidden. Never mid-shot.

const EVERY_MS = 3 * 60_000;

/** The main script of a page's HTML (Vite names it by content hash, so a new build = a new name). */
const entryOf = (html: string) => html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1] ?? null;

export function selfUpdate() {
  if (import.meta.env.DEV) return;
  const mine = (document.querySelector('script[type="module"][src]') as HTMLScriptElement | null)?.getAttribute("src") ?? null;
  if (!mine) return;
  const obs = "obsstudio" in window;
  let onAir = obs; // in OBS: assume showing until told otherwise
  let stale = false;
  const reloadIfOff = () => { if (stale && (obs ? !onAir : document.hidden)) location.reload(); };
  addEventListener("obsSourceActiveChanged", (e) => { onAir = !!(e as CustomEvent<{ active: boolean }>).detail?.active; reloadIfOff(); });
  addEventListener("obsSourceVisibleChanged", (e) => { if (!(e as CustomEvent<{ visible: boolean }>).detail?.visible) onAir = false; reloadIfOff(); });
  document.addEventListener("visibilitychange", reloadIfOff);
  setInterval(async () => {
    try {
      const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
      const now = entryOf(html);
      if (now && now !== mine) { stale = true; reloadIfOff(); }
    } catch { /* offline: try again later */ }
  }, EVERY_MS);
}
