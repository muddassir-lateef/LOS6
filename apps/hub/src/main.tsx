import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

// Overlays and the dashboard are separate bundles: overlay CSS makes the page
// transparent for OBS and must never load into the dashboard. Overlays are
// public (OBS browser sources can't log in); everything else needs Discord login.
const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const ov = (name: "ScoreboardOverlay" | "LowerThirdOverlay" | "CastersOverlay" | "ScreenOverlay" | "BackdropOverlay" | "CommsOverlay" | "FrameOverlay" | "ReplayOverlay" | "StingerOverlay" | "ClockOverlay" | "Placeholder") =>
  lazy(() => import("./pages/overlays/Overlays").then((m) => ({ default: m[name] })));
const bc = (name: "LineupOverlay" | "VersusOverlay" | "DraftOverlay" | "BreakOverlay" | "StandingsOverlay" | "PollOverlay" | "ChampionsOverlay" | "Backdrop3DOverlay" | "MapPoolOverlay") =>
  lazy(() => import("./pages/overlays/Broadcast").then((m) => ({ default: m[name] })));

const PUBLIC: Record<string, React.LazyExoticComponent<() => React.JSX.Element>> = {
  "/overlay/scoreboard": ov("ScoreboardOverlay"),
  "/overlay/lowerthird": ov("LowerThirdOverlay"),
  "/overlay/casters": ov("CastersOverlay"),
  "/overlay/screen": ov("ScreenOverlay"),
  "/overlay/backdrop": ov("BackdropOverlay"),
  "/overlay/comms": ov("CommsOverlay"),
  "/overlay/frame": ov("FrameOverlay"),
  "/overlay/3d": lazy(() => import("./pages/overlays/three/Preview3D").then((m) => ({ default: m.Preview3D }))),
  "/overlay/replay": ov("ReplayOverlay"),
  "/overlay/stinger": ov("StingerOverlay"),
  "/overlay/clock": ov("ClockOverlay"),
  "/overlay/versus": bc("VersusOverlay"),
  "/overlay/lineup": bc("LineupOverlay"),
  "/overlay/draft": bc("DraftOverlay"),
  "/overlay/break": bc("BreakOverlay"),
  "/overlay/standings": bc("StandingsOverlay"),
  "/overlay/mappool": bc("MapPoolOverlay"),
  "/overlay/poll": bc("PollOverlay"),
  "/overlay/champions": bc("ChampionsOverlay"),
  "/overlay/backdrop3d": bc("Backdrop3DOverlay"),
  "/tv": lazy(() => import("./pages/overlays/Tv").then((m) => ({ default: m.TvScreen }))),
  "/placeholder": ov("Placeholder"),
  "/guide": lazy(() => import("./pages/InfoPages").then((m) => ({ default: m.GuidePage }))),
  "/public": lazy(() => import("./pages/Public").then((m) => ({ default: m.PublicPage }))),
  "/food": lazy(() => import("./pages/Public").then((m) => ({ default: m.PublicPage }))),
  "/handbook": lazy(() => import("./pages/Handbook").then((m) => ({ default: m.HandbookPage }))),
  "/draft": lazy(() => import("./pages/Draft").then((m) => ({ default: m.DraftPage }))),
  "/casters": lazy(() => import("./pages/Casters").then((m) => ({ default: m.CastersPage }))),
  "/remote": lazy(() => import("./pages/Remote").then((m) => ({ default: m.RemotePage }))),
  "/overlays": lazy(() => import("./pages/OverlayGallery").then((m) => ({ default: m.OverlayGallery }))),
  "/recap": lazy(() => import("./pages/Recap").then((m) => ({ default: m.RecapPage }))),
  "/posters": lazy(() => import("./pages/Posters").then((m) => ({ default: m.PostersPage }))),
};

// the help wiki: /help and /help/<page>
const HelpPageRoute = lazy(() => import("./pages/Help").then((m) => ({ default: m.HelpPageRoute })));
const path = location.pathname.replace(/\/$/, "");
const Page = PUBLIC[path] ?? (path === "/help" || path.startsWith("/help/") ? HelpPageRoute : App);

createRoot(document.getElementById("root")!).render(
  <Suspense fallback={null}>
    <Page />
  </Suspense>,
);
