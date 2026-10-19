import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

// Overlays and the dashboard are separate bundles: overlay CSS makes the page
// transparent for OBS and must never load into the dashboard. Overlays are
// public (OBS browser sources can't log in); everything else needs Discord login.
const App = lazy(() => import("./App").then((m) => ({ default: m.App })));
const ov = (name: "ScoreboardOverlay" | "LowerThirdOverlay" | "CastersOverlay" | "ScreenOverlay" | "BackdropOverlay" | "CommsOverlay" | "FrameOverlay" | "ReplayOverlay" | "StingerOverlay" | "Placeholder") =>
  lazy(() => import("./pages/overlays/Overlays").then((m) => ({ default: m[name] })));

const PUBLIC: Record<string, React.LazyExoticComponent<() => React.JSX.Element>> = {
  "/overlay/scoreboard": ov("ScoreboardOverlay"),
  "/overlay/lowerthird": ov("LowerThirdOverlay"),
  "/overlay/casters": ov("CastersOverlay"),
  "/overlay/screen": ov("ScreenOverlay"),
  "/overlay/backdrop": ov("BackdropOverlay"),
  "/overlay/comms": ov("CommsOverlay"),
  "/overlay/frame": ov("FrameOverlay"),
  "/overlay/replay": ov("ReplayOverlay"),
  "/overlay/stinger": ov("StingerOverlay"),
  "/tv": lazy(() => import("./pages/overlays/Tv").then((m) => ({ default: m.TvScreen }))),
  "/placeholder": ov("Placeholder"),
  "/guide": lazy(() => import("./pages/InfoPages").then((m) => ({ default: m.GuidePage }))),
};

const Page = PUBLIC[location.pathname.replace(/\/$/, "")] ?? App;

createRoot(document.getElementById("root")!).render(
  <Suspense fallback={null}>
    <Page />
  </Suspense>,
);
