import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BASE } from "./lib/site";
import { selfUpdate } from "./lib/selfUpdate";
import { isChunkError, reloadForNewFiles, retryImport } from "./lib/lazyRetry";
import { ErrorBoundary } from "./components/ErrorBoundary";

// Overlays and the dashboard are separate bundles: overlay CSS makes the page
// transparent for OBS and must never load into the dashboard. Overlays are
// public (OBS browser sources can't log in); everything else needs Discord login.
const App = lazy(() => retryImport(() => import("./App")).then((m) => ({ default: m.App })));
const ov = (name: "ScoreboardOverlay" | "LowerThirdOverlay" | "CastersOverlay" | "ScreenOverlay" | "BackdropOverlay" | "CommsOverlay" | "FrameOverlay" | "ReplayOverlay" | "StingerOverlay" | "ClockOverlay" | "Placeholder" | "WallViewOverlay" | "MusicOverlay" | "CamLabelOverlay") =>
  lazy(() => retryImport(() => import("./pages/overlays/Overlays")).then((m) => ({ default: m[name] })));
const bc = (name: "LineupOverlay" | "VersusOverlay" | "DraftOverlay" | "BreakOverlay" | "StandingsOverlay" | "PollOverlay" | "ChampionsOverlay" | "Backdrop3DOverlay" | "MapPoolOverlay" | "TeamsOverlay" | "FantasyOverlay" | "CoinsOverlay" | "ScoutingOverlay") =>
  lazy(() => retryImport(() => import("./pages/overlays/Broadcast")).then((m) => ({ default: m[name] })));

const PUBLIC: Record<string, React.LazyExoticComponent<() => React.JSX.Element>> = {
  "/overlay/scoreboard": ov("ScoreboardOverlay"),
  "/overlay/lowerthird": ov("LowerThirdOverlay"),
  "/overlay/casters": ov("CastersOverlay"),
  "/overlay/screen": ov("ScreenOverlay"),
  "/overlay/backdrop": ov("BackdropOverlay"),
  "/overlay/comms": ov("CommsOverlay"),
  "/overlay/frame": ov("FrameOverlay"),
  "/overlay/camlabel": ov("CamLabelOverlay"),
  "/overlay/wallview": ov("WallViewOverlay"),
  "/overlay/music": ov("MusicOverlay"),
  "/overlay/3d": lazy(() => retryImport(() => import("./pages/overlays/three/Preview3D")).then((m) => ({ default: m.Preview3D }))),
  "/overlay/replay": ov("ReplayOverlay"),
  "/overlay/stinger": ov("StingerOverlay"),
  "/overlay/clock": ov("ClockOverlay"),
  "/overlay/versus": bc("VersusOverlay"),
  "/overlay/lineup": bc("LineupOverlay"),
  "/overlay/draft": bc("DraftOverlay"),
  "/overlay/tossfight": lazy(() => retryImport(() => import("./pages/overlays/TossFight")).then((m) => ({ default: m.TossFightOverlay }))),
  "/overlay/break": bc("BreakOverlay"),
  "/overlay/standings": bc("StandingsOverlay"),
  "/overlay/teams": bc("TeamsOverlay"),
  "/overlay/fantasy": bc("FantasyOverlay"),
  "/overlay/coins": bc("CoinsOverlay"),
  "/overlay/scouting": bc("ScoutingOverlay"),
  "/overlay/mappool": bc("MapPoolOverlay"),
  "/overlay/poll": bc("PollOverlay"),
  "/overlay/champions": bc("ChampionsOverlay"),
  "/overlay/backdrop3d": bc("Backdrop3DOverlay"),
  "/overlay/prizes": lazy(() => retryImport(() => import("./pages/overlays/PrizesOverlay")).then((m) => ({ default: m.PrizesOverlay }))),
  "/tv": lazy(() => retryImport(() => import("./pages/overlays/Tv")).then((m) => ({ default: m.TvScreen }))),
  // the screen in a team's cabin (?team=A or B): its drafted civs and maps, a civ reference, admin messages
  "/cabin": lazy(() => retryImport(() => import("./pages/Cabin")).then((m) => ({ default: m.CabinScreen }))),
  // the printed team books (A5 notebooks; scripts/print-teambooks.mjs makes one PDF per team)
  "/teambook": lazy(() => retryImport(() => import("./pages/TeamBook")).then((m) => ({ default: m.TeamBookPage }))),
  "/placeholder": ov("Placeholder"),
  "/overlay/cam": lazy(() => retryImport(() => import("./pages/overlays/MockCam")).then((m) => ({ default: m.CamOverlay }))),
  "/overlay/joincam": lazy(() => retryImport(() => import("./pages/overlays/MockCam")).then((m) => ({ default: m.JoinCamOverlay }))),
  "/guide": lazy(() => retryImport(() => import("./pages/InfoPages")).then((m) => ({ default: m.GuidePage }))),
  "/public": lazy(() => retryImport(() => import("./pages/Public")).then((m) => ({ default: m.PublicPage }))),
  "/food": lazy(() => retryImport(() => import("./pages/Public")).then((m) => ({ default: m.PublicPage }))),
  "/handbook": lazy(() => retryImport(() => import("./pages/Handbook")).then((m) => ({ default: m.HandbookPage }))),
  "/guides": lazy(() => retryImport(() => import("./pages/Guides")).then((m) => ({ default: m.GuidesPage }))),
  "/daysheets": lazy(() => retryImport(() => import("./pages/DaySheets")).then((m) => ({ default: m.DaySheetsPage }))),
  "/showmatch-guide": lazy(() => retryImport(() => import("./pages/ShowMatchGuide")).then((m) => ({ default: m.ShowMatchGuidePage }))),
  "/prize-plan": lazy(() => retryImport(() => import("./pages/PrizePlan")).then((m) => ({ default: m.PrizePlanPage }))),
  "/draft": lazy(() => retryImport(() => import("./pages/Draft")).then((m) => ({ default: m.DraftPage }))),
  "/casters": lazy(() => retryImport(() => import("./pages/Casters")).then((m) => ({ default: m.CastersPage }))),
  "/remote": lazy(() => retryImport(() => import("./pages/Remote")).then((m) => ({ default: m.RemotePage }))),
  "/overlays": lazy(() => retryImport(() => import("./pages/OverlayGallery")).then((m) => ({ default: m.OverlayGallery }))),
  "/recap": lazy(() => retryImport(() => import("./pages/Recap")).then((m) => ({ default: m.RecapPage }))),
  "/posters": lazy(() => retryImport(() => import("./pages/Posters")).then((m) => ({ default: m.PostersPage }))),
  // the page an admin's sign-in QR opens (lib/loginPass.ts)
  "/qr": lazy(() => retryImport(() => import("./pages/QrSignIn")).then((m) => ({ default: m.QrSignInPage }))),
  "/scouting": lazy(() => retryImport(() => import("./pages/ScoutResults")).then((m) => ({ default: m.ScoutResultsPage }))),
  // Wehle Warriors, the community fighting game (src/game/fight)
  "/fight": lazy(() => retryImport(() => import("./pages/fight/Fight")).then((m) => ({ default: m.FightPage }))),
};

// the help wiki: /help and /help/<page>
const HelpPageRoute = lazy(() => retryImport(() => import("./pages/Help")).then((m) => ({ default: m.HelpPageRoute })));
// On aoepak.com the hub lives under /los6 (lib/site.ts). Routing works on the path without the prefix,
// and every in-app link / URL change gets the prefix added back, so pages keep using plain "/public" etc.
const path = location.pathname.replace(/^\/los6(?=\/|$)/i, "").replace(/\/$/, "");
if (BASE) {
  // a hub page link: root-relative, not already prefixed, not a file (/brand/x.webp, /LOS6-Handbook.pdf) or an API
  const isPage = (h: string) => /^\/(?!los6(\/|$)|api\/|cm-api\/|assets\/|brand\/)[^?#.]*([?#].*)?$/i.test(h);
  const withBase = (h: string) => (h === "/" ? BASE : h.startsWith("/?") || h.startsWith("/#") ? BASE + h.slice(1) : BASE + h); // "/" -> "/los6" (no trailing slash)
  const fix = (a: Element) => { const h = a.getAttribute("href"); if (h && isPage(h)) a.setAttribute("href", withBase(h)); };
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes") fix(m.target as Element);
      else m.addedNodes.forEach((n) => { if (n instanceof Element) { if (n.matches("a[href]")) fix(n); n.querySelectorAll("a[href]").forEach(fix); } });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["href"] });
  for (const k of ["pushState", "replaceState"] as const) {
    const orig = history[k].bind(history);
    history[k] = (data: unknown, unused: string, url?: string | URL | null) => orig(data, unused, typeof url === "string" && isPage(url) ? withBase(url) : url);
  }
}
const Page = PUBLIC[path] ?? (path === "/help" || path.startsWith("/help/") ? HelpPageRoute : App);
// overlays and TV screens load a new deploy by themselves, when off air (lib/selfUpdate.ts)
if (path.startsWith("/overlay/") || path === "/tv" || path === "/cabin") selfUpdate();

// A file of the old deploy that's gone (Vite says so before a page's code runs): a fresh page has the new ones.
addEventListener("vite:preloadError", (e) => {
  const err = (e as Event & { payload?: unknown }).payload;
  if (isChunkError(err) && navigator.onLine !== false && reloadForNewFiles(err)) e.preventDefault();
});

// Overlays and TV screens never show an error on stream: they go blank and try again by themselves.
const onAir = path.startsWith("/overlay/") || path === "/tv" || path === "/cabin" || path === "/placeholder";
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary mode={onAir ? "silent" : "page"} name={onAir ? path : undefined}>
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  </ErrorBoundary>,
);
