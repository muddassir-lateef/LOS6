import {
  BarChart3, FlaskConical, Route, ArrowLeftRight, CalendarCheck, CircleHelp, Settings, Command, History, Workflow, Clapperboard, Palette, Camera, HardHat, Sparkles, Circle, ClipboardList, HandCoins, IdCard, Eye, Flag, Gift, Hourglass, Mic, MicOff, Monitor, Moon, Radio, SlidersHorizontal, Square, Sun, Timer, Type, Users as UsersIcon, Swords, BookOpen, ListChecks, Tv, UtensilsCrossed, Map as MapIcon, Volume2, VolumeX, Wrench, Wand2,
  Image as ImageIcon,
  Medal,
  Settings2,
  MonitorSmartphone,
  Check,
  Copy as CopyIcon,
} from "lucide-react";
import { TiebreakCard } from "../components/TiebreakCard";
import { SoundGrid } from "../components/SoundGrid";
import { useFlowTab } from "../lib/flowTab";
import { PlayerCardBar } from "../components/PlayerCardBar";
import { featureOn, toolOn } from "../lib/features";
import { ask } from "../lib/confirm";
import { offerUndo } from "../lib/undo";
import { setCastersMuted } from "../lib/actions";
import { holdCasters } from "../lib/sceneProfiles";
import { allowedNow, useSceneGuard } from "../lib/sceneGuard";
import { Suspense, useEffect, useRef, useState } from "react";
import { Wordmark } from "../components/Brand";
import { motion, TabPanel } from "../components/Motion";
import { displayName, isFullAdmin, isFundKeeper, supabase, type Auth } from "../lib/auth";
import type { Registration } from "../lib/registration";
import { camerasByRoom, camInputName, CASTER_MIC_INPUT, effectiveCameras, monitorViewUrl, MUSIC_INPUT, useConfig, type HubConfig } from "../lib/cameras";
import { useSeats } from "../lib/seats";
import { CENTER_SECS, CENTER_SLOT, centerOf, useCenterCam } from "../lib/centerCam";
import { screenshot, useObs, SCENE_PREFIX, type Obs } from "../lib/obs";
import { SLOT_USAGE, syncCameraSources } from "../lib/setup";
import { TV_PANEL_LABEL, TV_PANELS, useHubState } from "../lib/state";
import { fit, TEXT, untilFrom } from "../lib/limits";
import { TimingField } from "../components/TimingField";
import { usePublishedTeams } from "../lib/publishedTeams";
import { currentSeries, useSeries } from "../lib/series";
import { cabinSwapOn, useApplyCabinSwap } from "../lib/cabinSwap";
import { isOnline, resolveRemote, toConnection, useObsHosts, type ObsHost } from "../lib/obsHosts";
import { useTheme, type ThemeMode } from "../lib/theme";
import { UserMenu } from "./Portal";
import { HighlightsPanel, useHighlights } from "./Highlights";
import { ChampionsCard, ClockCard, DraftsCard, GraphicsGroups, IntroCard, MatchPanel, SceneViewsCard } from "./BroadcastControls";
import { openScenePane, ScenePane } from "../components/ScenePane";
import { FantasyCard } from "../components/FantasyCard";
import { CoinRaceCard } from "../components/ShowExtras";
import { ScoutCard } from "../components/ScoutCard";
import { SceneDeck } from "./SceneDeck";
import { Copilot } from "./Copilot";
import { AutomationsPanel, AutomationStrip } from "../components/Automations";
import { GameLog } from "../components/GameLog";
import { useKeepDraftResults } from "../lib/seriesGames";
import { useAutomationEngine } from "../lib/automations";
import { ActivityFeed, RecentButton, setActivityUser, UndoBar } from "../lib/undo";
import { LevelBar, MicWarning } from "../components/LiveHealth";
import { StatusHub } from "../components/StatusHub";
import { SettingsSheet } from "../components/SettingsSheet";
import { ShortcutSheet } from "../components/ShortcutSheet";
import { Tour } from "../components/Tour";
import "../lib/confirm.css";
import { WaitingList, type Go } from "../components/WaitingList";
import { ShowFlow } from "../components/ShowFlow";
import { useRemoteRunner } from "../lib/remote";
import { NetBanner } from "../components/NetBanner";
import { ResumeBanner } from "../components/ResumeBanner";
import { RunOfShow } from "../components/RunOfShow";
import { goto, shortcutFor, type GotoId } from "../lib/shortcuts";
import { useSim } from "../lib/simulator";
import { SimulatorBar } from "../components/SimulatorBar";
import { VenueTvs } from "../components/VenueTvs";
import { useCabinKeys } from "../lib/cabin";
import { useTvsOnline } from "../lib/tvPresence";
import { screensOf } from "../lib/tvScreens";
import { CommandPalette } from "../components/CommandPalette";
import "../styles/theme.css";
import "./portal.css";
import "./control.css";
import { HelpLink } from "../components/HelpDrawer";
import { HelpDrawer } from "../components/HelpDrawer";
import { SITE_URL } from "../lib/site";
import { lazyNamed, prefetchWhenIdle } from "../lib/lazyRetry";
import { ErrorBoundary } from "../components/ErrorBoundary";

// The tabs other than Live load when first opened (and in the background a few seconds after the
// dashboard opens), so the dashboard itself opens faster. Live, the automations, replays and OBS stay in here.
const loadSetup = () => import("./Setup");
const Setup = lazyNamed(loadSetup, "Setup");
const loadDonations = () => import("./Donations");
const Donations = lazyNamed(loadDonations, "Donations");
const loadChecklist = () => import("./Checklist");
const Checklist = lazyNamed(loadChecklist, "Checklist");
const loadInfoEditor = () => import("./InfoPages");
const InfoEditor = lazyNamed(loadInfoEditor, "InfoEditor");
const loadSignups = () => import("./Signups");
const Signups = lazyNamed(loadSignups, "Signups");
const loadTeams = () => import("./Teams");
const Teams = lazyNamed(loadTeams, "Teams");
const loadSchedule = () => import("./Schedule");
const Schedule = lazyNamed(loadSchedule, "Schedule");
const loadCastingDesk = () => import("./Casting");
const CastingDesk = lazyNamed(loadCastingDesk, "CastingDesk");
const loadBestCasterPanel = () => import("../components/BestCaster");
const BestCasterPanel = lazyNamed(loadBestCasterPanel, "BestCasterPanel");
const loadPrizeCeremony = () => import("./Prizes");
const PrizeCeremony = lazyNamed(loadPrizeCeremony, "PrizeCeremony");
const loadFoodStay = () => import("./FoodStay");
const FoodStay = lazyNamed(loadFoodStay, "FoodStay");
const loadShowMatch = () => import("./ShowMatch");
const ShowMatch = lazyNamed(loadShowMatch, "ShowMatch");
const loadVenue = () => import("./Venue");
const Venue = lazyNamed(loadVenue, "Venue");
const loadCabins = () => import("./Cabins");
const Cabins = lazyNamed(loadCabins, "Cabins");
const loadPcSetup = () => import("./PcSetup");
const PcSetup = lazyNamed(loadPcSetup, "PcSetup");
const loadUsers = () => import("./Users");
const Users = lazyNamed(loadUsers, "Users");
const loadCrewGuide = () => import("./CrewGuide");
const CrewGuide = lazyNamed(loadCrewGuide, "CrewGuide");
const TAB_CODE = [loadSetup, loadDonations, loadChecklist, loadInfoEditor, loadSignups, loadTeams, loadSchedule, loadCastingDesk, loadShowMatch, loadBestCasterPanel, loadPrizeCeremony, loadFoodStay, loadVenue, loadCabins, loadPcSetup, loadUsers, loadCrewGuide];

type Hub = ReturnType<typeof useHubState>;
type Tab = "live" | "automations" | "crew" | "setup" | "signups" | "teams" | "schedule" | "casting" | "showmatch" | "prizes" | "foodstay" | "venue" | "cabins" | "pcsetup" | "donations" | "checklist" | "info" | "users";

// adminOnly: hidden from the broadcast crew (and the database refuses them too).
// The app's other pages, each one entry in the sidebar's Pages group (opens in a new tab): the screens
// for the venue and the desk, what's shared with the public, and the printouts.
const PAGES: { href: string; label: string; icon: typeof Radio; group: "Screens" | "Public" | "Printouts"; hint: string; adminOnly?: true }[] = [
  { href: "/draft", label: "Captains' draft", icon: Swords, group: "Screens", hint: "Start the map and civ drafts, the captains' links" },
  { href: "/overlays", label: "Overlay gallery", icon: Palette, group: "Screens", hint: "Every overlay and scene with its link, to preview or copy into OBS" },
  { href: "/tv?screen=1", label: "Venue TV 1", icon: Tv, group: "Screens", hint: "The first venue TV's page (full screen, F11)" },
  { href: "/tv?screen=2", label: "Venue TV 2", icon: Tv, group: "Screens", hint: "The second venue TV's page (full screen, F11)" },
  { href: "/cabin?team=A", label: "Cabin A screen", icon: Monitor, group: "Screens", hint: "Competitive intelligence for the team in Cabin A (the set's Team A), on the cabin's extra screen (full screen, F11)" },
  { href: "/cabin?team=B", label: "Cabin B screen", icon: Monitor, group: "Screens", hint: "Competitive intelligence for the team in Cabin B (the set's Team B), on the cabin's extra screen (full screen, F11)" },
  { href: "/casters", label: "Casters' tablet", icon: Mic, group: "Screens", hint: "The desk's tablet: on air, talking points, rosters (no sign-in)" },
  { href: "/remote", label: "Phone remote", icon: Radio, group: "Screens", hint: "Instant replay, clips and mute from a phone" },
  { href: "/public", label: "Home (public site)", icon: Eye, group: "Public", hint: "Live score, schedule, standings, teams, for anyone" },
  { href: "/food", label: "Food", icon: UtensilsCrossed, group: "Public", hint: "The meals, where and when" },
  { href: "/guide", label: "Event info", icon: BookOpen, group: "Public", hint: "The venue, the days, the rules, what to bring" },
  { href: "/recap", label: "Day recap", icon: History, group: "Public", hint: "The day's results, MVPs and clips, to share in WhatsApp" },
  { href: "/posters", label: "Posters", icon: ImageIcon, group: "Public", hint: "Match, team and result posters to post and print" },
  { href: "/scout", label: "Scouting form", icon: ClipboardList, group: "Public", hint: "The crowd scouting form (open or lock it in Graphics → Before the event)" },
  { href: "/scouting", label: "Crowd scouting", icon: BarChart3, group: "Public", hint: "What the crowd thinks: the scouting report's totals, for anyone" },
  { href: "/fantasy", label: "Fantasy league", icon: Medal, group: "Public", hint: "My Team: everyone picks 3 players (open it in Graphics → Before the event)" },
  { href: "/handbook", label: "Handbook", icon: BookOpen, group: "Printouts", hint: "Schedule, teams, food and rules (Print, or the PDF from /help)" },
  { href: "/guides", label: "Show & Role Guides", icon: HardHat, group: "Printouts", hint: "One page per role" },
  { href: "/teambook", label: "Team Books", icon: BookOpen, group: "Printouts", hint: "A5 notebook per team: cover, map guide, a draft plan and game plan for every set, notes" },
  { href: "/daysheets", label: "Day Sheets", icon: ClipboardList, group: "Printouts", hint: "One page per day: who plays and casts, meals, checks" },
  { href: "/showmatch-guide", label: "Show Match guide", icon: Swords, group: "Printouts", hint: "The show match players' guide" },
  { href: "/prize-plan", label: "Prize plan", icon: Gift, group: "Printouts", hint: "The prizes and how they're given out", adminOnly: true },
];

// setupOnly: hidden in event-day mode (the sidebar switch), so the crew sees what they need on the day.
const NAV: { id: Tab; label: string; icon: typeof Radio; adminOnly?: true; setupOnly?: true }[] = [
  { id: "live", label: "Live", icon: Radio },
  { id: "automations", label: "Automations", icon: Workflow },
  { id: "crew", label: "Help", icon: HardHat },
  { id: "setup", label: "Setup", icon: Wrench, setupOnly: true },
  { id: "signups", label: "Sign-ups", icon: ClipboardList, setupOnly: true },
  { id: "teams", label: "Teams", icon: Flag, setupOnly: true },
  { id: "schedule", label: "Schedule", icon: Hourglass },
  { id: "casting", label: "Casting", icon: Mic },
  { id: "showmatch", label: "Show match", icon: Swords },
  { id: "prizes", label: "Prizes", icon: Gift, adminOnly: true },
  { id: "foodstay", label: "Food & stay", icon: UtensilsCrossed, adminOnly: true },
  { id: "venue", label: "Venue plan", icon: MapIcon, setupOnly: true },
  { id: "cabins", label: "Cabin screens", icon: MonitorSmartphone },
  { id: "pcsetup", label: "PC setup", icon: Monitor },
  { id: "donations", label: "Event fund", icon: HandCoins, adminOnly: true },
  { id: "checklist", label: "Checklist", icon: ListChecks },
  { id: "info", label: "Event info", icon: BookOpen, setupOnly: true },
  { id: "users", label: "Users", icon: UsersIcon, adminOnly: true },
];

export function Control({ auth, reg, onEditRegistration }: { auth: Auth; reg: Registration | null | undefined; onEditRegistration: () => void }) {
  const obs = useObs();
  const hub = useHubState(auth.session?.access_token);
  // the scene on air, for /casters (which has no OBS): kept by whichever dashboard runs OBS
  const onAirNow = obs.status === "connected" ? sceneLabel(obs.info.program) : null;
  useEffect(() => {
    if (onAirNow !== null && hub.canEdit && hub.state.show.onAir !== onAirNow) hub.patch({ show: { onAir: onAirNow } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onAirNow, hub.canEdit]);
  const [config, setConfig] = useConfig();
  // the big camera in the game scenes: crowd ↔ casters, by the clock (every dashboard agrees)
  useCenterCam(obs, config, hub);
  useSceneGuard(obs, config); // the scene on air plays only its own sources
  // teams in swapped cabins (Live → Cameras): this dashboard puts OBS's cabin spots on the other cabin's cameras
  const setNow = currentSeries(useSeries() ?? []);
  const swapped = cabinSwapOn(hub.state.show, setNow?.id);
  useApplyCabinSwap(obs, config, swapped);
  // Whenever camera/comms settings change (or OBS connects), point the OBS camera
  // sources at the current links, so switching a camera to VDO.Ninja just works.
  const camKey = JSON.stringify([config.cameras, config.comms, config.vdoPassword, config.overlayBase, swapped]);
  useEffect(() => {
    if (obs.status !== "connected") return;
    const t = setTimeout(() => syncCameraSources(obs.obs, config, swapped).catch(() => {}), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obs.status, camKey]);
  // Tab lives in the URL hash so a reload keeps your place.
  const admin = isFullAdmin(auth.profile);
  // event-day mode: this dashboard hides the tabs only needed while setting up
  const [eventDay, setEventDayState] = useState(() => { try { return localStorage.getItem("los6.eventDay") === "1"; } catch { return false; } });
  const setEventDay = (v: boolean) => { setEventDayState(v); try { localStorage.setItem("los6.eventDay", v ? "1" : "0"); } catch {} };
  // the Event fund tab: only its two keepers (lib/auth FUND_KEEPERS), not every admin
  const fundKeeper = isFundKeeper(auth.profile);
  const allNav = NAV.filter((n) => (admin || !n.adminOnly) && !(eventDay && n.setupOnly) && (n.id !== "donations" || fundKeeper));
  useEffect(() => { setActivityUser(auth.profile?.id ?? null, displayName(auth.profile)); }, [auth.profile]);
  const [activity, setActivity] = useState(false);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      // "Do the next step" (Settings → Keyboard shortcuts): presses the Next step bar's big button
      else {
        const sc = shortcutFor(e);
        if (sc === "nextStep") { e.preventDefault(); dispatchEvent(new Event("los6:nextstep")); }
        // "Go to …": from any tab, straight to that part of the dashboard
        else if (sc?.startsWith("go.")) { e.preventDefault(); goto(sc.slice(3) as GotoId); }
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const [tab, setTabState] = useState<Tab>(() => (allNav.find((n) => "#" + n.id === location.hash)?.id ?? "live"));
  // event day: only the tabs of the day; the rest under More (open while one of them is in use)
  const [moreOpen, setMoreOpen] = useState(false);
  const DAY_TABS: Tab[] = ["live", "automations", "schedule", "casting", "showmatch", "checklist", "crew"];
  const moreNav = eventDay ? allNav.filter((n) => !DAY_TABS.includes(n.id)) : [];
  const nav = eventDay ? allNav.filter((n) => DAY_TABS.includes(n.id) || moreOpen || n.id === tab) : allNav;
  // a tab hidden by event-day mode: back to Live
  useEffect(() => { if (!nav.some((n) => n.id === tab)) setTab("live"); }); // eslint-disable-line react-hooks/exhaustive-deps
  const setTab = (t: Tab) => {
    history.replaceState(null, "", t === "live" ? location.pathname : "#" + t);
    setTabState(t);
  };
  // other parts of the dashboard open a tab by name (the run-of-show bar → Schedule)
  const navRef = useRef(nav);
  navRef.current = nav;
  useEffect(() => {
    const on = (e: Event) => { const t = (e as CustomEvent<Tab>).detail; if (navRef.current.some((n) => n.id === t)) setTab(t); };
    addEventListener("los6:tab", on);
    return () => removeEventListener("los6:tab", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a "Go to" shortcut (lib/shortcuts.ts GOTO): the tab (Live switches its own part), then scroll to the section and flash it
  const allNavRef = useRef(allNav);
  allNavRef.current = allNav;
  useEffect(() => {
    const on = (e: Event) => {
      const g = (e as CustomEvent<{ tab: Tab; part?: string; anchor?: string }>).detail;
      if (!allNavRef.current.some((n) => n.id === g.tab)) return;
      // Live may not be on screen yet (another tab is): it opens on the part remembered here
      if (g.tab === "live" && g.part) try { localStorage.setItem("los6.livePart", g.part); } catch {}
      setTab(g.tab);
      const t0 = Date.now();
      const find = () => {
        const el = g.anchor ? document.querySelector<HTMLElement>(`[data-goto="${g.anchor}"]`) : document.querySelector<HTMLElement>(".dash-main");
        if (el) {
          if (g.anchor) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
            // the cards above may still be loading and growing: put it back at the top once they've settled
            for (const ms of [450, 900, 1500]) setTimeout(() => { const top = el.getBoundingClientRect().top; if (top < 40 || top > 140) el.scrollIntoView({ behavior: "auto", block: "start" }); }, ms);
            el.classList.remove("goto-flash"); void el.offsetWidth; el.classList.add("goto-flash");
            setTimeout(() => el.classList.remove("goto-flash"), 1400);
          } else { el.scrollTo?.({ top: 0, behavior: "smooth" }); scrollTo({ top: 0, behavior: "smooth" }); }
        } else if (Date.now() - t0 < 1500) setTimeout(find, 60); // the tab or part is still rendering
      };
      setTimeout(find, 30);
    };
    addEventListener("los6:goto", on);
    return () => removeEventListener("los6:goto", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [theme, setTheme] = useTheme("dark");
  const [settings, setSettings] = useState(false);
  useEffect(() => prefetchWhenIdle(TAB_CODE), []);
  // Replays live here (not in the Live tab) so Copilot can use them from any tab.
  const hl = useHighlights(obs, hub, auth, config, setConfig);
  // the phone replay remote (/remote): this dashboard runs its commands while it has OBS
  useRemoteRunner(obs, {
    clip: (s) => hl.clip(s),
    replayBlock: hl.replayBlock,
    replay: async (s, slow) => {
      const h = await hl.clip(s);
      if (h) void hl.playList([{ ...h, label: h.label || "Instant replay" }], { slow });
      return h;
    },
    playLast: hl.playLast,
    stop: hl.stop,
    mute: (on) => setCastersMuted(obs, hub, config, on),
  }, { id: auth.profile?.id ?? null, name: displayName(auth.profile) }, featureOn(hub.state, "remote"));
  // the casters' own mute (phone remote): every dashboard's scene presets keep them muted while it's on
  const castersMuted = !!hub.state.show.castersMuted;
  useEffect(() => { holdCasters(castersMuted); }, [castersMuted]);
  // "You haven't signed up": crew who aren't attending can hide it (this browser, this person)
  const nagKey = `los6.signupNag.${auth.profile?.id ?? ""}`;
  const [nagHidden, setNagHidden] = useState(() => { try { return localStorage.getItem(nagKey) === "off"; } catch { return false; } });
  const hideNag = () => { setNagHidden(true); try { localStorage.setItem(nagKey, "off"); } catch {} };
  const [copilot, setCopilot] = useState(() => { try { return localStorage.getItem("los6.copilot") === "1"; } catch { return false; } });
  // Automations run from here (every tab), so they keep going whatever tab is open.
  // Finished drafts of the series on air are saved, so the Draft scene keeps them.
  const onAirSeries = useSeries()?.find((s) => s.status === "live") ?? null;
  useKeepDraftResults(onAirSeries?.id ?? null, hub.canEdit);
  // The scoreboard's score is the series on air's, which the database counts from the game log.
  const sbA = hub.state.scoreboard.scoreA, sbB = hub.state.scoreboard.scoreB;
  // It waits a moment and reads the set again first: right after a simulation ends (or a checkpoint loads),
  // this dashboard can still hold the old score, and must not write it back over the restored one.
  useEffect(() => {
    if (!onAirSeries || !hub.canEdit) return;
    if (sbA === onAirSeries.score_a && sbB === onAirSeries.score_b) return;
    const t = setTimeout(async () => {
      const { data } = await supabase.from("series").select("status, score_a, score_b").eq("id", onAirSeries.id).maybeSingle();
      const s = data as { status: string; score_a: number; score_b: number } | null;
      if (!s || s.status !== "live") return;
      const { data: h } = await supabase.from("hub_state").select("state").eq("id", 1).maybeSingle();
      const sb = (h as { state: { scoreboard?: { scoreA?: number; scoreB?: number } } } | null)?.state?.scoreboard;
      if (sb && (sb.scoreA !== s.score_a || sb.scoreB !== s.score_b)) hub.patch({ scoreboard: { scoreA: s.score_a, scoreB: s.score_b } });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onAirSeries?.id, onAirSeries?.score_a, onAirSeries?.score_b, sbA, sbB, hub.canEdit]);
  const auto = useAutomationEngine({ obs, hub, config, hl, mode: admin ? "admin" : "crew", enabled: hub.canEdit });
  const toggleCopilot = (v: boolean) => { setCopilot(v); try { localStorage.setItem("los6.copilot", v ? "1" : "0"); } catch {} };

  // Auto-connect: to the remote OBS PC used last time, otherwise the saved direct settings.
  useEffect(() => {
    const remote = config.obs.remote;
    if (remote) resolveRemote(remote).then((c) => c && obs.connect(c, () => resolveRemote(remote)));
    else obs.connect(config.obs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The tab strip: on a phone it's one row that swipes. A mouse wheel scrolls it sideways, the edges
  // fade where there are more tabs, and the open tab is scrolled into sight.
  const tabStripRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = tabStripRef.current;
    if (!nav) return;
    const edges = () => {
      const more = nav.scrollWidth - nav.clientWidth > 2;
      nav.classList.toggle("more-left", more && nav.scrollLeft > 2);
      nav.classList.toggle("more-right", more && nav.scrollLeft < nav.scrollWidth - nav.clientWidth - 2);
    };
    const wheel = (e: WheelEvent) => {
      if (nav.scrollWidth - nav.clientWidth <= 2 || nav.scrollHeight - nav.clientHeight > 2 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      nav.scrollLeft += e.deltaY;
    };
    edges();
    const ro = new ResizeObserver(edges);
    ro.observe(nav);
    nav.addEventListener("scroll", edges, { passive: true });
    nav.addEventListener("wheel", wheel, { passive: false });
    return () => { ro.disconnect(); nav.removeEventListener("scroll", edges); nav.removeEventListener("wheel", wheel); };
  }, []);
  useEffect(() => {
    const nav = tabStripRef.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !item || nav.scrollWidth - nav.clientWidth <= 2) return;
    const l = item.offsetLeft - nav.offsetLeft, r = l + item.offsetWidth;
    if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollTo({ left: l - 24, behavior: "smooth" });
  }, [tab]);

  return (
    <div className={`dash${copilot ? " with-copilot" : ""}`}>
      <aside className="dash-side">
        <div className="dash-brand">
          <Wordmark size={20} sub />
        </div>
        <nav className="dash-nav" aria-label="Dashboard" ref={tabStripRef}>
          {!admin && <span className="pill pill-ok dash-crew-pill">Broadcast crew</span>}
          {nav.map(({ id, label, icon: Icon }) => (
            <button key={id} className="dash-nav-item" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
              {tab === id && <motion.span layoutId="dash-nav-pill" className="dash-nav-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <Icon size={18} /> <span>{label}</span>
            </button>
          ))}
          <PagesNav admin={admin} />
          {moreNav.length > 0 && (
            <button className="dash-nav-item dash-more" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} title="The other tabs (event-day mode shows only the day's)">
              <CircleHelp size={18} /> <span>{moreOpen ? "Fewer" : `More (${moreNav.length})`}</span>
            </button>
          )}
          <a className="dash-nav-item" href="/spectator">
            <Eye size={18} /> <span>Spectator view</span>
          </a>
          <button className="dash-nav-item" onClick={onEditRegistration}>
            <IdCard size={18} /> <span>My sign-up</span>
            {reg === null && <span className="dash-nav-dot" aria-label="not signed up yet" />}
          </button>
        </nav>
        <div className="dash-side-foot">
          <button className="dash-eventday dash-settings-btn" onClick={() => setSettings(true)} title="Settings: event-day mode, ½ speed, the look, mics follow scenes, the corner, the clock">
            <Settings size={15} /> Settings {eventDay && <span className="pill pill-ok" title="Event-day mode is on: setup-only tabs are hidden"><CalendarCheck size={11} /> Event day</span>}
          </button>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
          <UserMenu auth={auth} />
        </div>
      </aside>

      <div className="dash-main">
        <ErrorBoundary mode="panel" name="The top bar"><TopBar obs={obs} hub={hub} config={config} title={(nav.find((n) => n.id === tab) ?? NAV[0]).label} copilot={copilot} onCopilot={() => toggleCopilot(!copilot)}
          activity={activity} onActivity={() => setActivity((a) => !a)} onPalette={() => setPalette(true)}
          go={(part, record) => { setTab("live"); setTimeout(() => dispatchEvent(new CustomEvent("los6:go", { detail: { part, record } })), 0); }} /></ErrorBoundary>
        <ErrorBoundary mode="silent" name="Connection banner"><NetBanner obsNote /></ErrorBoundary>
        <ErrorBoundary mode="silent" name="Resume banner"><ResumeBanner obs={obs} hub={hub} config={config} go={(part, record) => { setTab("live"); setTimeout(() => dispatchEvent(new CustomEvent("los6:go", { detail: { part, record } })), 0); }} /></ErrorBoundary>
        <ErrorBoundary mode="silent" name="Automations bar"><AutomationStrip engine={auto} /></ErrorBoundary>
        <div className="dash-content">
          {reg === null && !nagHidden && (
            <div className="card dash-signup">
              <IdCard size={20} />
              <div>
                <b>You haven’t signed up for LOS6 yet</b>
                <p className="muted small">Playing or attending too? Sign up as a player or spectator so you’re counted in the schedule, casting, transport and beds.</p>
              </div>
              <span className="dash-signup-acts">
                <button className="btn btn-primary" onClick={onEditRegistration}>Sign up</button>
                <button className="btn btn-ghost btn-sm" onClick={hideNag} title="Hide this on this dashboard (My sign-up in the menu still works)">Not attending, hide this</button>
              </span>
            </div>
          )}
          <TabPanel id={tab} className="dash-tab stagger">
            <ErrorBoundary key={tab} name={(nav.find((n) => n.id === tab) ?? NAV[0]).label}>
            <Suspense fallback={<TabLoading />}>
            {tab === "setup" && obs.status !== "connected" && <ConnectPanel obs={obs} config={config} setConfig={setConfig} />}
            {tab === "live" && <Live obs={obs} hub={hub} config={config} setConfig={setConfig} hl={hl}  me={auth.profile?.id ?? null} admin={admin} />}
            {tab === "automations" && <AutomationsPanel engine={auto} />}
            {tab === "crew" && <CrewGuide />}
            {tab === "setup" && <Setup obs={obs} config={config} setConfig={setConfig} auth={auth} />}
            {tab === "signups" && <Signups auth={auth} />}
            {tab === "teams" && <Teams auth={auth} />}
            {tab === "schedule" && <Schedule />}
            {tab === "casting" && <>
              <section className="card card-pad"><h2 className="display">Casting desk</h2><CastingDesk /></section>
              <BestCasterPanel />
            </>}
            {tab === "showmatch" && <ShowMatch />}
            {tab === "prizes" && <PrizeCeremony hub={hub} />}
            {tab === "foodstay" && <FoodStay />}
            {tab === "venue" && <Venue />}
            {tab === "cabins" && <Cabins hub={hub} />}
            {tab === "pcsetup" && <PcSetup />}
            {tab === "donations" && fundKeeper && <Donations auth={auth} />}
            {tab === "checklist" && <Checklist auth={auth} />}
            {tab === "info" && <InfoEditor auth={auth} />}
            {tab === "users" && <Users auth={auth} />}
            </Suspense>
            </ErrorBoundary>
          </TabPanel>
        </div>
      </div>
      <ErrorBoundary mode="silent" name="Undo bar"><UndoBar /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Recent changes">{activity && <ActivityFeed onClose={() => setActivity(false)} />}</ErrorBoundary>
      <ErrorBoundary mode="silent" name="Command palette"><CommandPalette open={palette} onClose={() => setPalette(false)} obs={obs} hub={hub} config={config} hl={hl}
        tabs={nav.map((n) => ({ id: n.id, label: n.label, go: () => setTab(n.id) }))} /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Shortcuts"><ShortcutSheet /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Help"><HelpDrawer /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Tour"><Tour uid={auth.profile?.id ?? null} go={(part) => { setTab("live"); setTimeout(() => dispatchEvent(new CustomEvent("los6:go", { detail: { part } })), 0); }} /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Settings"><SettingsSheet open={settings} onClose={() => setSettings(false)} hub={hub} config={config} setConfig={setConfig}
        eventDay={eventDay} setEventDay={setEventDay} slow={hl.slow} setSlow={hl.setSlow} pipOn={hl.pipOn} setPip={(v) => { void hl.setPip(v); }}
        theme={theme} setTheme={setTheme} goSetup={() => setTab("setup")} /></ErrorBoundary>
      <ErrorBoundary mode="panel" name="Copilot"><Copilot obs={obs} hub={hub} config={config} hl={hl} open={copilot} onClose={() => toggleCopilot(false)} admin={admin} meId={auth.profile?.id ?? null} auto={auto} /></ErrorBoundary>
    </div>
  );
}

function TabLoading() {
  return <div className="muted small" role="status" style={{ padding: 24 }}>Loading…</div>;
}

function ThemeSwitch({ theme, setTheme }: { theme: ThemeMode; setTheme: (t: ThemeMode) => void }) {
  const opts: { v: ThemeMode; label: string; icon: typeof Sun }[] = [
    { v: "light", label: "Light theme", icon: Sun },
    { v: "dark", label: "Dark theme", icon: Moon },
    { v: "system", label: "Follow system", icon: Monitor },
  ];
  return (
    <div className="seg" role="group" aria-label="Theme">
      {opts.map(({ v, label, icon: Icon }) => (
        <button key={v} aria-pressed={theme === v} onClick={() => setTheme(v)} title={label} aria-label={label}>
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}

/**
 * The overlays' look, live for every overlay: v1 the painted Lahore backgrounds, v2 the AI video
 * loops (pages/overlays/Look.tsx). Only the full-screen backgrounds change; text and layout stay.
 */
function LookSwitch({ hub }: { hub: Hub }) {
  const look = hub.state.show.look === "v2" ? "v2" : "v1";
  const set = (to: "v1" | "v2") => {
    if (to === look) return;
    hub.patch({ show: { look: to } });
    offerUndo(`Overlay look ${to}`, () => hub.patch({ show: { look } }));
  };
  return (
    <div className="seg" role="group" aria-label="Overlay look" title="Overlay look: v1 painted backgrounds, v2 video backgrounds">
      <button aria-pressed={look === "v1"} onClick={() => set("v1")}>Look v1</button>
      <button aria-pressed={look === "v2"} onClick={() => set("v2")}>v2</button>
    </div>
  );
}

function TopBar({ obs, hub, config, title, copilot, onCopilot, activity, onActivity, onPalette, go }: {
  obs: Obs; hub: Hub; config: HubConfig; title: string; copilot: boolean; onCopilot: () => void; activity: boolean; onActivity: () => void; onPalette: () => void; go: Go;
}) {
  const { info, status } = obs;
  const call = obs.obs.call.bind(obs.obs);
  const [err, setErr] = useState<string | null>(null);
  const toggleStream = async () => {
    if (!(await ask(info.streaming ? "End the stream? Viewers will be cut off." : "Go live? Viewers will see the scene that’s on air now."))) return;
    await call(info.streaming ? "StopStream" : "StartStream").then(() => setErr(null), (e) => setErr(`OBS couldn’t ${info.streaming ? "end" : "start"} the stream: ${e.message}`));
  };
  const toggleRecord = async () => {
    if (info.recording && !(await ask("Stop recording?"))) return;
    await call(info.recording ? "StopRecord" : "StartRecord").then(() => setErr(null), (e) => setErr(`OBS couldn’t ${info.recording ? "stop" : "start"} recording: ${e.message}`));
  };
  return (
    <header className="dash-top">
      <h1 className="dash-title display">{title}</h1>
      <div className="dash-status">
        {info.streaming && (
          <span className="pill pill-live dash-onair"><span className="dot dot-pulse" /> On air {info.streamTime ?? ""}</span>
        )}
        {info.recording && <span className="pill pill-live"><Circle size={10} fill="currentColor" /> Rec</span>}
        <StatusHub obs={obs} hub={hub} config={config} />
        {hub.state.show.castersMuted && (
          <button className="pill pill-warn" onClick={() => setCastersMuted(obs, hub, config, false)} disabled={status !== "connected"}
            title="The casters muted themselves (phone remote). Scene changes keep them muted. Click to unmute.">
            <MicOff size={12} /> Casters muted
          </button>
        )}
        {status === "connected" && <MicWarning obs={obs} config={config} />}
        <WaitingList obs={obs} config={config} go={go} features={hub.state} />
      </div>
      {hub.canEdit && <LookSwitch hub={hub} />}
      <button className="btn btn-sm btn-ghost" onClick={onPalette} title="Command box (Ctrl+K): type a command or search"><Command size={14} /> <span className="kbd">Ctrl K</span></button>
      <button className="btn btn-sm btn-ghost btn-icon" onClick={() => dispatchEvent(new Event("los6:shortcuts"))} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><span className="kbd">?</span></button>
      <RecentButton />
      <button className={`btn btn-sm ${activity ? "btn-on" : "btn-ghost"}`} onClick={onActivity} aria-pressed={activity} title="Activity: who changed what, on every dashboard"><History size={14} /> Activity</button>
      <button className={`btn btn-sm ${copilot ? "btn-on" : ""}`} onClick={onCopilot} aria-pressed={copilot} title="Copilot: tell it what to do">
        <Sparkles size={14} /> Copilot
      </button>
      {status === "connected" && (
        <div className="dash-actions">
          <button className={`btn btn-sm ${info.recording ? "btn-danger" : ""}`} onClick={toggleRecord}>
            {info.recording ? <Square size={13} fill="currentColor" /> : <Circle size={13} fill="currentColor" />} {info.recording ? "Stop rec" : "Record"}
          </button>
          <button className={`btn btn-sm ${info.streaming ? "btn-danger" : "btn-live"}`} onClick={toggleStream}>
            <Radio size={15} /> {info.streaming ? "End stream" : "Go live"}
          </button>
        </div>
      )}
      {err && <p className="error-text small dash-top-err" role="alert">{err} <button className="btn btn-ghost btn-sm" onClick={() => setErr(null)}>OK</button></p>}
    </header>
  );
}

export function ConnectPanel({ obs, config, setConfig }: { obs: Obs; config: HubConfig; setConfig: (c: HubConfig) => void }) {
  const [c, setC] = useState(config.obs);
  const { hosts, error: hostsError, claim, remove } = useObsHosts();
  const [code, setCode] = useState("");
  const [pairMsg, setPairMsg] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local = { host: c.host, port: c.port, password: c.password };
    setConfig({ ...config, obs: local });
    obs.connect(local);
  };
  const connectRemote = (h: ObsHost) => {
    setConfig({ ...config, obs: { ...config.obs, remote: h.id } });
    obs.connect(toConnection(h), () => resolveRemote(h.id));
  };
  const pair = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairMsg(null);
    try {
      const name = await claim(code);
      setPairMsg(`Paired with ${name}. It shows up above.`);
      setCode("");
    } catch (err: any) {
      setPairMsg(err.message);
    }
  };
  const connecting = obs.status === "connecting";
  return (
    <section className="card">
      <div className="card-head"><h2 className="card-title"><Monitor size={16} /> Connect to OBS</h2></div>
      <div className="card-body stack">
        <div className="obs-hosts">
          <h3 className="su-h3">OBS PCs (from anywhere)</h3>
          {hosts.length === 0 && <p className="muted small">No OBS PC paired yet. Run the LOS6 Connector on the streaming PC, then pair it below.</p>}
          {hosts.map((h) => {
            const online = isOnline(h);
            const current = obs.status === "connected" && config.obs.remote === h.id;
            return (
              <div key={h.id} className="obs-host">
                <span className={`dot ${online ? "dot-ok" : ""}`} />
                <div className="obs-host-name"><b>{h.name}</b><span className="muted xs">{online ? "Online" : `Offline · last seen ${new Date(h.last_seen).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}</span></div>
                <span className="spacer" />
                {current ? (
                  <button type="button" className="btn btn-sm" onClick={obs.disconnect}>Disconnect</button>
                ) : (
                  <button type="button" className="btn btn-sm btn-primary" disabled={!online || connecting} onClick={() => connectRemote(h)}>Connect</button>
                )}
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Forget ${h.name}`} title="Forget this PC"
                  onClick={async () => (await ask(`Forget ${h.name}? It will need to be paired again.`)) && remove(h.id)}>×</button>
              </div>
            );
          })}
          {hostsError && <p className="error-text small">{hostsError}</p>}
          <details className="obs-pair">
            <summary>Pair an OBS PC</summary>
            <ol className="small stinger-steps">
              <li>On the streaming PC, download <a href="/downloads/LOS6-Connector.cmd" download>LOS6-Connector.cmd</a> and double-click it. (Windows may warn about an unknown file: <b>More info → Run anyway</b>.)</li>
              <li>It sets up OBS, opens a secure tunnel and shows a 6-digit code.</li>
              <li>Enter the code here. Any admin or crew member can then connect to that PC from anywhere, as long as the connector window stays open.</li>
            </ol>
            <form className="row" onSubmit={pair}>
              <input className="input mono" style={{ width: 140 }} inputMode="numeric" placeholder="123 456" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Pairing code" />
              <button className="btn btn-sm" disabled={code.replace(/\D/g, "").length !== 6}>Pair</button>
              {pairMsg && <span className="small">{pairMsg}</span>}
            </form>
          </details>
        </div>

        <details className="obs-direct" open={!hosts.length}>
          <summary>This computer (direct)</summary>
          <p className="muted small">
            In OBS open <b>Tools → WebSocket Server Settings</b>, tick <b>Enable WebSocket server</b>, then copy the port and password from <b>Show Connect Info</b>.
            Use <code>localhost</code> if OBS runs on this computer. {location.protocol === "https:" ? <>For OBS on another PC, use the connector above.</> : "Otherwise use the OBS PC’s LAN address."}
          </p>
          <form className="connect-form" onSubmit={submit}>
            <label className="field">Host<input className="input" value={c.host} onChange={(e) => setC({ ...c, host: e.target.value })} /></label>
            <label className="field" style={{ width: 110 }}>Port<input className="input" type="number" value={c.port} onChange={(e) => setC({ ...c, port: Number(e.target.value) })} /></label>
            <label className="field">Password<input className="input" type="password" value={c.password} onChange={(e) => setC({ ...c, password: e.target.value })} /></label>
            <button className="btn btn-primary" disabled={connecting}>{connecting ? "Connecting…" : "Connect"}</button>
            {obs.status === "connected" && !config.obs.remote && <button type="button" className="btn" onClick={obs.disconnect}>Disconnect</button>}
          </form>
        </details>
        {obs.error && <p className="error-text small" role="alert">{obs.error}</p>}
      </div>
    </section>
  );
}

const sceneLabel = (s: string | null) => (s?.startsWith(SCENE_PREFIX) ? s.slice(SCENE_PREFIX.length) : s ?? "");

/** Sidebar → Pages: the app's other pages, grouped, each opening in a new tab. Folds away (remembered). */
function PagesNav({ admin }: { admin: boolean }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("los6.pagesOpen") !== "0"; } catch { return true; } });
  const toggle = () => { const n = !open; setOpen(n); try { localStorage.setItem("los6.pagesOpen", n ? "1" : "0"); } catch {} };
  const list = PAGES.filter((p) => admin || !p.adminOnly);
  const { keys: cabinKeys } = useCabinKeys(true);
  const [copiedCab, setCopiedCab] = useState<string | null>(null);
  return (
    <div className="dash-pages">
      <button className="dash-pages-head" onClick={toggle} aria-expanded={open}>Pages <span className="muted">{open ? "" : `(${list.length})`}</span></button>
      {open && (["Screens", "Public", "Printouts"] as const).map((g) => (
        <div key={g} className="dash-pages-group" role="group" aria-label={g}>
          <span className="dash-pages-l">{g}</span>
          {list.filter((p) => p.group === g).map(({ href, label, icon: Icon, hint }) => (
            <a key={href} className="dash-nav-item dash-page" href={href} target="_blank" rel="noreferrer" title={hint}>
              <Icon size={16} /> <span>{label}</span>
            </a>
          ))}
          {g === "Screens" && (["A", "B"] as const).map((t) => {
            const u = `${SITE_URL}/cabin?team=${t}&screen=action${cabinKeys?.[t] ? `&key=${cabinKeys[t]}` : ""}`;
            return (
              <span key={t} className="dash-page-row">
                <a className="dash-nav-item dash-page" href={u} target="_blank" rel="noreferrer" title={`Cabin ${t}'s Action screen: the captain drafts and picks maps here (the link carries the cabin's key)`}>
                  <MonitorSmartphone size={16} /> <span>Cabin {t} action</span>
                </a>
                <button className="dash-page-copy" disabled={!cabinKeys} title={copiedCab === t ? "Copied" : `Copy Cabin ${t}'s Action link`} aria-label={`Copy Cabin ${t}'s Action link`}
                  onClick={() => { void navigator.clipboard?.writeText(u); setCopiedCab(t); setTimeout(() => setCopiedCab(null), 1500); }}>
                  {copiedCab === t ? <Check size={13} /> : <CopyIcon size={13} />}
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

type LivePart = "flow" | "air" | "sound" | "match" | "graphics";
const LIVE_PARTS: { id: LivePart; label: string; icon: typeof Radio; hint: string }[] = [
  { id: "flow", label: "Show flow", icon: Route, hint: "The usual set, step by step: only what's needed now" },
  { id: "air", label: "On air", icon: Radio, hint: "Scenes, replays, cameras, sound" },
  { id: "sound", label: "Sound", icon: SlidersHorizontal, hint: "Every scene's sound, levels, fades and transition in one grid" },
  { id: "match", label: "Match", icon: Clapperboard, hint: "Series, game log, drafts, polls" },
  { id: "graphics", label: "Graphics", icon: Palette, hint: "Scoreboard, lower third, countdown, TVs, standings" },
];

/** Live: On air (OBS), Match (the result and everything around it), Graphics (what's drawn on screen). */
function Live({ obs, hub, config, setConfig, hl, me, admin = false }: { obs: Obs; hub: Hub; config: HubConfig; setConfig: (c: HubConfig) => void; hl: ReturnType<typeof useHighlights>; me?: string | null; admin?: boolean }) {
  const { info } = obs;
  const call = obs.obs.call.bind(obs.obs);
  const on = obs.status === "connected";
  // the Show flow tab is off unless Settings turns it on (lib/flowTab.ts): then On air stands in for it
  const flowTab = useFlowTab();
  const [stored, setPartState] = useState<LivePart>(() => {
    try { const v = localStorage.getItem("los6.livePart"); if (v === "flow" || v === "air" || v === "sound" || v === "match" || v === "graphics") return v; } catch {}
    return "air";
  });
  const part: LivePart = stored === "flow" && !flowTab ? "air" : stored;
  const setPart = (p: LivePart) => { setPartState(p); try { localStorage.setItem("los6.livePart", p); } catch {} };
  useEffect(() => {
    const on = (e: Event) => { const g = (e as CustomEvent<{ tab: string; part?: LivePart }>).detail; if (g.tab === "live" && g.part) setPart(g.part); };
    addEventListener("los6:goto", on);
    return () => removeEventListener("los6:goto", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [record, setRecord] = useState<{ series: string; game: number; key: number } | null>(null);
  // "Waiting for you" (top bar) jumps here: a part of Live, and maybe a game's record form
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ part: LivePart; record?: { series: string; game: number } }>).detail;
      setPart(d.part);
      if (d.record) setRecord({ ...d.record, key: Date.now() });
    };
    addEventListener("los6:go", on);
    return () => removeEventListener("los6:go", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clips need the buffer already rolling: start it if it's enabled but stopped when we
  // first connect. Only that first look counts: if it stops later, someone stopped it on
  // purpose (e.g. another admin changing the clip length restarts it), so don't fight them.
  const firstRb = useRef<boolean | null | undefined>(undefined);
  useEffect(() => {
    if (info.replayBuffer === null || firstRb.current !== undefined) return;
    firstRb.current = info.replayBuffer;
    if (info.replayBuffer === false) call("StartReplayBuffer").catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.replayBuffer]);

  // One screen: scene buttons cut straight to air with the selected transition.
  // The hub doesn't use OBS studio mode; switch it off if someone turned it on in OBS.
  useEffect(() => {
    if (info.studioMode) call("SetStudioModeEnabled", { studioModeEnabled: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.studioMode]);

  const hasLos6 = info.slots.length > 0;
  // the simulator: shown while a simulation runs (for everyone), or when someone opens it
  const sim = useSim();
  // the scene pane (components/ScenePane.tsx): opened by the deck or the Live bar's Scene settings
  const [pane, setPane] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => setPane((e as CustomEvent<string>).detail); addEventListener("los6:scene-pane", f); return () => removeEventListener("los6:scene-pane", f); }, []);
  const programLabel = on && info.program ? sceneLabel(info.program) : null;
  const [simOpen, setSimOpenState] = useState(() => { try { return localStorage.getItem("los6.simOpen") === "1"; } catch { return false; } });
  const setSimOpen = (v: boolean) => { setSimOpenState(v); try { localStorage.setItem("los6.simOpen", v ? "1" : "0"); } catch {} };
  const simOn = !!sim?.started_at;

  return (
    <div className="live-grid">
      <nav className="live-parts" aria-label="Live">
        {LIVE_PARTS.filter((p) => p.id !== "flow" || flowTab).map(({ id, label, icon: Icon, hint }) => (
          <button key={id} className="live-part" aria-current={part === id ? "page" : undefined} onClick={() => setPart(id)} title={hint}>
            <Icon size={16} /> <span>{label}</span>
          </button>
        ))}
        <StatusChips obs={obs} hub={hub} />
        {programLabel && <button className="live-part live-scene-set" aria-pressed={pane === programLabel} onClick={() => (pane === programLabel ? setPane(null) : openScenePane(programLabel))}
          title="The scene on air: its settings, audio and the mixer, in a panel on the right"><Settings2 size={16} /> <span>{programLabel}: settings</span></button>}
        {(simOn || featureOn(hub.state, "simulator")) && (
          <button className={`live-part live-sim${simOn ? " is-on" : ""}`} aria-pressed={simOn || simOpen} onClick={() => setSimOpen(!simOpen)} title="Rehearse sets on the real system, then put the event back (Settings → Features → Simulator button hides this)">
            <FlaskConical size={16} /> <span>{simOn ? "Simulation on" : "Simulator"}</span>
          </button>
        )}
      </nav>
      {pane && (() => { const ss = sceneSettings(pane, hub); return (
        <ScenePane scene={pane} obs={obs} config={config} setConfig={setConfig} canSetUp settings={ss.node} note={ss.note} mixer={<Mixer obs={obs} config={config} compact />} onClose={() => setPane(null)} />
      ); })()}
      {(simOn || (simOpen && featureOn(hub.state, "simulator"))) && <SimulatorBar hub={hub} me={me ?? null} admin={admin} onClose={simOn ? undefined : () => setSimOpen(false)} />}
      <RunOfShow />
      {flowTab && part !== "flow" && <p className="muted small live-back">Full controls, for special needs. The usual steps are in <button className="btn btn-sm btn-ghost" onClick={() => setPart("flow")}><Route size={14} /> Show flow</button></p>}
      {part === "flow" && (
        // the flow on the left; the whole Replays panel stays on the right (sticky), whatever the step
        <div className="flow-layout">
          <div className="flow-main">
            <ShowFlow obs={obs} hub={hub} config={config} hl={hl} onFull={() => setPart("air")}
              tc={async () => (on && info.streaming ? String((await call("GetStreamStatus")).outputTimecode ?? "").split(".")[0] || null : null)} />
            {!on && <ConnectPanel obs={obs} config={config} setConfig={setConfig} />}
          </div>
          <aside className="flow-side" aria-label="Replays and highlights">
            {on ? <HighlightsPanel obs={obs} hl={hl} hub={hub} />
              : <section className="card"><div className="card-body"><p className="muted small">Replays and highlights appear here once OBS is connected.</p></div></section>}
          </aside>
        </div>
      )}
      {part === "air" && <>
        {/* player cards, pinned while scrolling: for running the show without the Show flow (cards work on any scene, no OBS needed) */}
        <PlayerCardBar hub={hub} className="air-cards" />
        {!on && <ConnectPanel obs={obs} config={config} setConfig={setConfig} />}
        {on && <Monitors obs={obs} config={config} />}
        {on && <div data-goto="scenes"><SceneDeck obs={obs} hub={hub} config={config} setConfig={setConfig} hl={hl} /></div>}
        {on && <div data-goto="replays"><HighlightsPanel obs={obs} hl={hl} hub={hub} /></div>}
        {on && hasLos6 && <div data-goto="cameras"><Cameras obs={obs} config={config} hub={hub} /></div>}
        {on && <div data-goto="mixer"><Mixer obs={obs} config={config} /></div>}
        {!on && <p className="muted small">Without OBS (e.g. on your phone) the <b>Match</b> and <b>Graphics</b> parts still work.</p>}
      </>}
      {part === "sound" && <SoundGrid obs={obs} config={config} setConfig={setConfig} />}
      {part === "match" && <>
        <TiebreakCard />
        <MatchPanel hub={hub} onRecord={(series, game) => setRecord({ series, game, key: Date.now() })} />
        <div data-goto="gamelog"><GameLog open={record} tc={async () => (on && info.streaming ? String((await call("GetStreamStatus")).outputTimecode ?? "").split(".")[0] || null : null)} /></div>
      </>}
      {part === "graphics" && <GraphicsGroups hub={hub} me={me ?? null} overlays={<OverlayControls hub={hub} />} venue={<VenueTvs hub={hub} />} />}
    </div>
  );
}

/** Live's status at a glance, in the row with the parts: OBS, the stream, the venue TVs. */
function StatusChips({ obs, hub }: { obs: Obs; hub: Hub }) {
  const tvs = useTvsOnline();
  const want = screensOf(hub.state.tv);
  const tvOn = want.filter((w) => tvs?.some((t) => t.screen === w.id)).length;
  const on = obs.status === "connected";
  const streaming = on && !!obs.info.streaming;
  return (
    <span className="live-status" aria-label="Status">
      <span className={`ls-chip ${on ? "ok" : "bad"}`} title={on ? "This dashboard controls OBS" : "Not connected to OBS (On air → Connect)"}>OBS {on ? "on" : "off"}</span>
      <span className={`ls-chip ${streaming ? "live" : ""}`} title={streaming ? "The stream is live" : "Not streaming"}>{streaming ? "Live" : "Not live"}</span>
      <span className={`ls-chip ${tvs === null ? "" : tvOn === want.length ? "ok" : "warn"}`} title={tvs === null ? "Checking the TVs" : `${tvOn} of ${want.length} venue TVs on`}>TVs {tvs === null ? "…" : `${tvOn}/${want.length}`}</span>
    </span>
  );
}

function usePoll(fn: () => Promise<void>, ms: number, deps: unknown[]) {
  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try {
        await fn();
      } finally {
        if (!stop) t = setTimeout(loop, ms);
      }
    };
    loop();
    return () => {
      stop = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Near-live thumbnail of a scene, via OBS screenshots. Aims for maxFps, but never
 * spends more than half of OBS's time on it: if a frame takes 60 ms to grab, it
 * waits at least 60 ms before the next. Stops while the dashboard tab is hidden.
 */
function useLiveShot(obs: Obs, source: string | null, enabled: boolean, maxFps = 10, width = 640) {
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !source) return;
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stop) return;
      if (document.hidden) {
        t = setTimeout(loop, 500);
        return;
      }
      const t0 = performance.now();
      const img = await screenshot(obs.obs, source, width);
      const took = performance.now() - t0;
      if (stop) return;
      if (img) setFrame(img);
      t = setTimeout(loop, Math.max(1000 / maxFps - took, took));
    };
    loop();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [obs.obs, source, enabled, maxFps, width]);
  return frame;
}

/**
 * "Preview from OBS" (this computer only, off by default): the on-air picture and the camera
 * thumbnails are OBS screenshots, asked for many times a second. That work runs inside OBS and can
 * make scene switches and transitions start late, so it's only on when someone turns it on.
 */
const PREVIEW_KEY = "los6.obsPreview";
const PREVIEW_EVENT = "los6-obs-preview";
function useObsPreview() {
  const read = () => { try { return localStorage.getItem(PREVIEW_KEY) === "1"; } catch { return false; } };
  const [on, setOn] = useState(read);
  useEffect(() => {
    const sync = () => setOn(read());
    window.addEventListener(PREVIEW_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(PREVIEW_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const set = (v: boolean) => {
    try { localStorage.setItem(PREVIEW_KEY, v ? "1" : "0"); } catch {}
    setOn(v);
    window.dispatchEvent(new Event(PREVIEW_EVENT));
  };
  return [on, set] as const;
}

function Monitors({ obs, config }: { obs: Obs; config: HubConfig }) {
  const { info } = obs;
  const liveProgram = !!config.monitor?.enabled;
  const [preview, setPreview] = useObsPreview();
  const prog = useLiveShot(obs, info.program, !liveProgram && preview);
  return (
    <section className="card monitors monitors-single">
      {(liveProgram || preview) && (
        <div className="monitor is-program">
          {liveProgram ? (
            <iframe className="monitor-video" src={monitorViewUrl(config)} title="Program monitor" allow="autoplay" />
          ) : (
            prog && <img src={prog} alt="" />
          )}
          <span className="monitor-tag">On air{liveProgram ? " · live" : ""}</span>
          <span className="monitor-name">{sceneLabel(info.program)}</span>
        </div>
      )}
      {!liveProgram && (
        <div className="monitor-bar">
          {!preview && <span className="monitor-onair"><span className="monitor-onair-tag">On air</span><b>{sceneLabel(info.program)}</b></span>}
          <label className="monitor-switch" title="The picture is made of OBS screenshots taken many times a second. That work runs inside OBS and can make scene switches and transitions start late. Only this computer.">
            <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
            <span>Preview from OBS</span>
            <span className={`xs ${preview ? "monitor-warn" : "muted"}`}>
              {preview ? "On: scene switches and transitions can lag. Turn it off during the match." : "Turning it on can make scene switches and transitions lag."}
            </span>
          </label>
        </div>
      )}
      {info.transitions.length > 1 && (
        <div className="xfade xfade-row">
          <span className="muted xs xfade-label">Transition</span>
          {info.transitions.map((t) => (
            <button key={t} className={`btn btn-sm ${t === info.transition ? "btn-primary" : ""}`} aria-pressed={t === info.transition}
              onClick={() => obs.obs.call("SetCurrentSceneTransition", { transitionName: t })}>
              {t}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const camLabel = (source: string) => source.replace(/^LOS6 Cam · /, "").replace(/^LOS6 /, "");

function Cameras({ obs, config, hub }: { obs: Obs; config: HubConfig; hub: Hub }) {
  const { info } = obs;
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const names = effectiveCameras(config).map(camInputName);
  const [preview] = useObsPreview(); // camera pictures are OBS screenshots too: same switch
  usePoll(async () => {
    if (!preview) { setThumbs({}); return; }
    const next: Record<string, string | null> = {};
    for (const n of names) next[n] = await screenshot(obs.obs, n, 240);
    setThumbs(next);
  }, 2000, [names.join("|"), preview]);

  const center = centerOf(hub.state.show);
  const setCenter = (p: Partial<typeof center>, undoText?: string) => {
    const prev = hub.state.show.centerCam ?? null;
    hub.patch({ show: { centerCam: { ...center, ...p } } });
    if (undoText) offerUndo(undoText, () => hub.patch({ show: { centerCam: prev ?? center } }));
  };
  const choose = async (scene: string, itemId: number) => {
    const slot = info.slots.find((s) => s.scene === scene);
    if (!slot) return;
    if (slot.label === CENTER_SLOT && center.on) setCenter({ on: false }, "Center camera held (rotation off)");
    // Show the new one first, then hide the rest: no empty frame in between.
    await obs.obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: itemId, sceneItemEnabled: true });
    for (const it of slot.items) {
      if (it.id !== itemId && it.enabled) {
        await obs.obs.call("SetSceneItemEnabled", { sceneName: scene, sceneItemId: it.id, sceneItemEnabled: false });
      }
    }
  };
  type Slot = (typeof info.slots)[number];
  // each slot's choices grouped by room (the camera list's rooms), your own sources last
  const roomOf = new Map(effectiveCameras(config).map((c) => [camInputName(c), c.room ?? "Other"]));
  const groups = camerasByRoom(effectiveCameras(config));
  const chipsOf = (slot: Slot) => {
    const order = [...new Set([...groups.map((g) => g.room), "Other"])];
    const by = new Map<string, Slot["items"]>();
    for (const it of slot.items) { const r = roomOf.get(it.source) ?? "Other"; by.set(r, [...(by.get(r) ?? []), it]); }
    return order.filter((r) => by.has(r)).map((r) => ({ room: r, items: by.get(r)! }));
  };
  const seatSlots = info.slots.filter((s) => /^Seat [AB]\d$/.test(s.label));
  const mainSlots = info.slots.filter((s) => !seatSlots.includes(s));
  const slotCard = (slot: Slot) => (
    <div key={slot.scene} className="slot">
      <div className="slot-head">
        <span className="slot-name">{slot.label}</span>
        <span className="slot-used">{SLOT_USAGE[slot.label]?.join(" · ") ?? "custom slot"}</span>
      </div>
      {slot.label === CENTER_SLOT && (
        <div className="center-rot">
          <button className={`btn btn-sm toggle ${center.on ? "btn-on" : ""}`} aria-pressed={center.on} onClick={() => setCenter({ on: !center.on }, center.on ? "Center camera rotation off" : "Center camera rotating")}>
            <span className="dot" /> {center.on ? "Rotating" : "Held"}
          </button>
          <select className="select select-sm" aria-label="Seconds per camera" value={center.secs} onChange={(e) => setCenter({ secs: Number(e.target.value) })}>
            {CENTER_SECS.map((s) => <option key={s} value={s}>every {s} s</option>)}
          </select>
          <span className="muted xs">between {config.cameras.filter((c) => center.cams.includes(c.id)).map((c) => c.name).join(" and ") || "nothing"}</span>
          <details className="center-pick">
            <summary className="muted xs">Change</summary>
            <div className="chips">
              {config.cameras.map((c) => {
                const on = center.cams.includes(c.id);
                return <button key={c.id} className={`chip ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => setCenter({ cams: on ? center.cams.filter((x) => x !== c.id) : [...center.cams, c.id] })}>{c.name}</button>;
              })}
            </div>
          </details>
        </div>
      )}
      <div className="slot-rooms">
        {chipsOf(slot).map((g) => (
          <div key={g.room} className="chips" role="group" aria-label={g.room}>
            {groups.length > 1 && <span className="slot-room">{g.room}</span>}
            {g.items.map((it) => (
              <button key={it.id} className={`chip ${it.enabled ? "is-on" : ""}`} aria-pressed={it.enabled} onClick={() => choose(slot.scene, it.id)}>
                {camLabel(it.source)}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Camera size={16} /> Cameras</h2>
        <HelpLink slug="on-air" label="Cameras" />
        <span className="muted xs">Pick what fills each spot. It changes in every scene using that slot.</span>
      </div>
      <div className="card-body stack">
        <CabinSwapSwitch hub={hub} />
        <div className="slots">{mainSlots.map(slotCard)}</div>
        {seatSlots.length > 0 && <>
          <h3 className="cam-sub">Player cams <span className="muted xs">the Team A / Team B scenes: the name under each seat's camera</span></h3>
          <SeatNames hub={hub} />
          <details className="cam-seat-slots">
            <summary className="muted small">Which camera each seat shows</summary>
            <div className="slots">{seatSlots.map(slotCard)}</div>
          </details>
        </>}
        {groups.map((g) => (
          <div key={g.room} className="cam-room">
            {groups.length > 1 && <h3 className="cam-sub">{g.room}</h3>}
            <div className="cams">
              {g.cams.map((c) => {
                const img = thumbs[camInputName(c)];
                return (
                  <div key={c.id} className="cam">
                    <div className="cam-thumb">{img ? <img src={img} alt="" /> : <span className="xs">{img === null ? "Not in OBS" : "…"}</span>}</div>
                    <div className="cam-meta">
                      <span className={`dot ${img ? "ok" : img === null ? "bad" : ""}`} />
                      <span className="cam-name">{c.name}</span>
                      <span className="cam-kind">{c.kind === "vdo" ? (c.quality === "light" ? "Webcam" : "VDO.Ninja") : c.kind === "join" ? "Joined" : "Sample"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * "Teams in swapped cabins" for the set on air (or next): Team A sits in Cabin B. Flips the cabin cameras, the comms,
 * Wall View and the camera labels; the set's teams, drafts and game log stay as the toss made them (lib/cabinSwap.ts).
 */
function CabinSwapSwitch({ hub }: { hub: Hub }) {
  const set = currentSeries(useSeries() ?? []);
  if (!set) return null;
  const on = cabinSwapOn(hub.state.show, set.id);
  const s = hub.state.scoreboard;
  const toggle = () => {
    const was = hub.state.show.cabinSwap ?? null;
    hub.patch({ show: { cabinSwap: on ? null : set.id } });
    offerUndo(on ? `${set.code}: teams back in their own cabins` : `${set.code}: teams in swapped cabins`, () => hub.patch({ show: { cabinSwap: was } }));
  };
  return (
    <div className="row" style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <button className={`btn btn-sm toggle ${on ? "btn-on" : ""}`} aria-pressed={on} onClick={toggle} title="Use this instead of changing the set's teams: the drafts, game log and team books keep the toss's sides">
        <span className="dot" /> Teams in swapped cabins
      </button>
      <span className="muted xs">
        {on
          ? <>{set.code}: <b>{s.teamA || "Team A"}</b> sits in <b>Cabin B</b>, <b>{s.teamB || "Team B"}</b> in <b>Cabin A</b>. Cameras, comms, Wall View and labels follow. Ends by itself with this set.</>
          : <>{set.code}: Team A ({s.teamA || "toss winner"}) in Cabin A. Turn on if the teams sat the other way round; don't change the set's teams.</>}
      </span>
    </div>
  );
}

/** Who sits at each player webcam: the seating by strength (captain in the middle), or set by hand for this series. */
function SeatNames({ hub }: { hub: Hub }) {
  const { seats, seriesId, rosters } = useSeats();
  const set = hub.state.show.seats;
  const names = set && set.series === seriesId ? set.names : {};
  const put = (seat: string, name: string) => {
    const prev = hub.state.show.seats ?? { series: null, names: {} };
    const next = { ...names };
    if (name) next[seat] = name; else delete next[seat];
    hub.patch({ show: { seats: { series: seriesId, names: next } } });
    offerUndo(name ? `Seat ${seat}: ${name}` : `Seat ${seat} back to the line-up`, () => hub.patch({ show: { seats: prev } }));
  };
  return (
    <div className="seat-grid">
      {seats.map((s) => {
        const roster = s.seat[0] === "A" ? rosters.a : rosters.b;
        const opts = [...new Set([...roster, ...(s.name ? [s.name] : [])])];
        return (
          <label key={s.seat} className="seat-pick" style={{ ["--c" as any]: s.color }}>
            <span className="seat-l"><i />{s.seat}</span>
            <select className="select" value={s.manual ? s.name ?? "" : ""} onChange={(e) => put(s.seat, e.target.value)} aria-label={`Who sits at ${s.seat}`}>
              <option value="">{s.name ? `${s.name} (${s.fromSeating ? "seating" : s.fromLineup ? "line-up" : "roster"})` : "Nobody yet"}</option>
              {opts.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        );
      })}
    </div>
  );
}

/** Text input that only publishes on Enter / blur, so half-typed names never hit the stream. */
function Field({ label, value, onCommit, className }: { label?: string; value: string; onCommit: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onCommit(v);
  const input = <input className="input" value={v} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />;
  return label ? <label className={`field ${className ?? ""}`}>{label}{input}</label> : input;
}

function Toggle({ on, onClick, labels = ["On screen", "Hidden"] }: { on: boolean; onClick: () => void; labels?: [string, string] }) {
  return (
    <button className={`btn btn-sm toggle ${on ? "btn-on" : ""}`} aria-pressed={on} onClick={onClick}>
      <span className="dot" /> {on ? labels[0] : labels[1]}
    </button>
  );
}

/**
 * Each scene's own settings, for its pane (components/ScenePane.tsx): the same cards as in Graphics, only the
 * ones that scene shows. note: what feeds a scene that has nothing to set here.
 */
function sceneSettings(scene: string, hub: Hub): { node: React.ReactNode; note?: React.ReactNode } {
  const ov = (...only: OverlayPart[]) => <OverlayControls hub={hub} only={only} />;
  switch (scene) {
    case "Starting Soon": return { node: ov("countdown"), note: "The headline, subtitle and countdown on the Starting Soon screen." };
    case "BRB": return { node: ov("countdown"), note: "The BRB screen shows the countdown's subtitle and time." };
    case "Break": return { node: ov("countdown"), note: "The Break screen counts down to the next match with this countdown, and shows what's next from the schedule." };
    case "Ending": return { node: null, note: "The end screen: nothing to set." };
    case "Trailer": return { node: null, note: "Plays the trailer video, with its own sound." };
    case "Versus": return { node: <>{ov("scoreboard")}<IntroCard hub={hub} /></>, note: "The two teams come from the scoreboard (the set on air sets them by itself)." };
    case "Draft": case "Draft · Bo5": return { node: <DraftsCard hub={hub} />, note: "Shows both drafts of the set on air." };
    case "Line-up": return { node: null, note: "From the game log: save the next game's map and civs (Live → Match → Record game) without a winner." };
    case "Map Pool": return { node: null, note: "The map pool: nothing to set." };
    case "Game": return { node: <>{ov("scoreboard", "lowerThird")}<ClockCard hub={hub} /></> };
    case "Team A · In game": case "Team B · In game": case "Team A · Room": case "Team B · Room": case "Full Camera": case "Wall View":
      return { node: ov("lowerThird"), note: "The cameras: Live → On air → Cameras." };
    case "Replay": return { node: null, note: "The replay player: the Replays panel (On air or Show flow)." };
    case "Casters": case "Casters + Teams": return { node: ov("casters", "lowerThird") };
    case "Standings": return { node: <SceneViewsCard hub={hub} scene="standings" /> };
    case "Teams": return { node: <SceneViewsCard hub={hub} scene="teams" /> };
    case "Coins": return { node: <><SceneViewsCard hub={hub} scene="coins" /><CoinRaceCard /></>, note: "Indy Coins, live: pick a view or rotate several." };
    case "Scouting": return { node: <><SceneViewsCard hub={hub} scene="scout" /><ScoutCard me={null} /></>, note: "The Crowd Scouting Report, live: pick a view or rotate several." };
    case "Fantasy": return { node: <><SceneViewsCard hub={hub} scene="fantasy" /><FantasyCard /></>, note: "The fantasy league (My Team), live: pick a view or rotate several." };
    case "Champions": return { node: <ChampionsCard hub={hub} /> };
    case "Prizes": return { node: null, note: "The prize ceremony runs from the Prizes page." };
    default: return { node: null, note: "One of your own OBS scenes: only its audio is set here." };
  }
}

type OverlayPart = "scoreboard" | "lowerThird" | "casters" | "countdown";
/** The stream's text graphics; only: just these cards (the scene pane shows the ones its scene uses). */
function OverlayControls({ hub, only }: { hub: Hub; only?: OverlayPart[] }) {
  const has = (k: OverlayPart) => !only || only.includes(k);
  const { state, patch } = hub;
  const teams = usePublishedTeams();
  const s = state.scoreboard;
  const l = state.lowerThird;
  const c = state.casters;
  const cd = state.countdown;
  const [lt, setLt] = useState({ title: l.title, subtitle: l.subtitle });
  const tm = state.timing;
  const setTiming = (k: keyof typeof tm, v: number) => patch({ timing: { [k]: v } });
  const liveSeries = useSeries()?.find((x) => x.status === "live") ?? null;
  useEffect(() => setLt({ title: l.title, subtitle: l.subtitle }), [l.title, l.subtitle]);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = cd.endsAt ? Math.max(0, cd.endsAt - now) : null;

  return (
      <>
        {hub.connected && !hub.canEdit && !hub.checking && (
          <p className="error-text small ov-grid-full" role="alert">
            The overlay server didn’t accept your sign-in, so changes here won’t reach the stream. Try signing out and back in.
          </p>
        )}
          {has("scoreboard") && (
          <div className="ov-card">
            <header><img className="ov-card-art" src="/brand/vs.webp" alt="" width={22} height={24} /> Scoreboard <Toggle on={s.visible} onClick={() => patch({ scoreboard: { visible: !s.visible } })} /></header>
            {teams && teams.length > 1 && (
              <div className="ov-row score-pick">
                {(["A", "B"] as const).map((side) => (
                  <label key={side} className="field grow">Team {side}
                    <select className="select" value={teams.findIndex((t) => t.name === (side === "A" ? s.teamA : s.teamB))}
                      onChange={(e) => {
                        const t = teams[Number(e.target.value)];
                        if (t) patch({ scoreboard: side === "A" ? { teamA: t.name, colorA: t.color } : { teamB: t.name, colorB: t.color } });
                      }}>
                      <option value={-1}>Pick a team…</option>
                      {teams.map((t, i) => <option key={i} value={i}>{t.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {(["A", "B"] as const).map((side) => (
              <div key={side} className="score-row">
                <input type="color" className="input-color" aria-label={`Team ${side} colour`} value={side === "A" ? s.colorA : s.colorB}
                  onChange={(e) => patch({ scoreboard: { [side === "A" ? "colorA" : "colorB"]: e.target.value } })} />
                <Field label={`Team ${side} name`} value={side === "A" ? s.teamA : s.teamB} onCommit={(v) => patch({ scoreboard: { [side === "A" ? "teamA" : "teamB"]: v } })} className="score-name" />
                <span className="mono stepper-n" title="Comes from the game log (Live → Match)">{side === "A" ? s.scoreA : s.scoreB}</span>
              </div>
            ))}
            <div className="ov-row">
              <Field label="Title" value={s.title} onCommit={(v) => patch({ scoreboard: { title: v } })} className="grow" />
              <label className="field" style={{ width: 84 }}>Best of
                <select className="select" value={s.bestOf} onChange={(e) => patch({ scoreboard: { bestOf: Number(e.target.value) } })}>
                  {[1, 3, 5, 7].map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            </div>
            <div className="row">
              <button className="btn btn-sm" disabled={!!liveSeries} title={liveSeries ? `Off while ${liveSeries.label} is on air: the score is that series’ result` : "Swap the two teams’ sides"}
                onClick={() => patch({ scoreboard: { teamA: s.teamB, teamB: s.teamA, scoreA: s.scoreB, scoreB: s.scoreA, colorA: s.colorB, colorB: s.colorA } })}>
                <ArrowLeftRight size={14} /> Swap sides
              </button>
            </div>
            <p className="muted xs">The score comes from the <b>game log</b> (Live → Match → Record game). Names and colours here are only how they look on stream.</p>
          </div>
          )}

          {has("lowerThird") && (
          <div className="ov-card">
            <header><Type size={16} /> Lower third <Toggle on={l.visible && (!l.until || l.until > Date.now())} onClick={() => patch({ lowerThird: { visible: !l.visible, until: null } })} /></header>
            <label className="field">Title<input className="input" maxLength={TEXT.lowerThirdTitle} value={lt.title} onChange={(e) => setLt({ ...lt, title: e.target.value })} /></label>
            <label className="field">Subtitle<input className="input" maxLength={TEXT.lowerThirdSub} value={lt.subtitle} onChange={(e) => setLt({ ...lt, subtitle: e.target.value })} /></label>
            <p className="muted xs">Typing doesn’t change the stream until you press Show. Up to {TEXT.lowerThirdTitle} and {TEXT.lowerThirdSub} characters, so it always fits.</p>
            <div className="row">
              <TimingField k="lowerThirdSecs" value={tm.lowerThirdSecs} onCommit={(v) => setTiming("lowerThirdSecs", v)} compact />
              <button className="btn btn-sm btn-primary" onClick={() => patch({ lowerThird: { title: fit(lt.title, TEXT.lowerThirdTitle), subtitle: fit(lt.subtitle, TEXT.lowerThirdSub), visible: true, until: untilFrom(tm.lowerThirdSecs) } })}><Timer size={14} /> Show</button>
              <button className="btn btn-sm btn-ghost" onClick={() => patch({ lowerThird: { visible: false, until: null } })}>Hide</button>
            </div>
          </div>
          )}

          {has("casters") && (
          <div className="ov-card">
            <header><Mic size={16} /> Caster names <Toggle on={c.visible} onClick={() => patch({ casters: { visible: !c.visible } })} /></header>
            <div className="two">
              {[0, 1].map((i) => (
                <Field key={i} label={`Caster ${i + 1}`} value={c.names[i] ?? ""}
                  onCommit={(v) => { const names = [...c.names]; names[i] = v; patch({ casters: { names } }); }} />
              ))}
            </div>
            <p className="muted xs">Shown on the Casters scene.</p>
          </div>
          )}

          {has("countdown") && (
          <div className="ov-card">
            <header>
              <Hourglass size={16} /> Countdown
              <span className="countdown-now mono">
                {left === null ? "—:—" : `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`}
              </span>
            </header>
            <Field label="Headline (Starting Soon)" value={cd.title} onCommit={(v) => patch({ countdown: { title: v } })} />
            <Field label="Subtitle (Starting Soon & BRB)" value={cd.subtitle} onCommit={(v) => patch({ countdown: { subtitle: v } })} />
            <div className="ov-row">
              <TimingField k="countdownMins" label="Minutes" value={tm.countdownMins} onCommit={(v) => setTiming("countdownMins", v)} compact />
              <button className="btn btn-primary" onClick={() => patch({ countdown: { endsAt: Date.now() + tm.countdownMins * 60000 } })}>Start</button>
              <button className="btn" onClick={() => cd.endsAt && patch({ countdown: { endsAt: cd.endsAt + 60000 } })}>+1 min</button>
              <button className="btn btn-ghost" onClick={() => patch({ countdown: { endsAt: null } })}>Clear</button>
            </div>
          </div>
          )}

      </>
  );
}

// Real audio: devices, desktop/app capture, media files. Browser sources (our overlays and
// the silent camera feeds) and video captures also get a mixer channel in OBS; hide those.
const AUDIO_KIND = /^(wasapi_|coreaudio_|pulse_|alsa_|jack_|sndio_|pipewire_audio|ffmpeg_source|vlc_source)/;
const isRealAudio = (a: { name: string; kind: string }) => a.name.startsWith("LOS6 Comms") || a.name === CASTER_MIC_INPUT || a.name === MUSIC_INPUT || AUDIO_KIND.test(a.kind);

/** The OBS mixer. compact: no card, no tools, only the real audio sources (the scene pane). */
function Mixer({ obs, config, compact = false }: { obs: Obs; config: HubConfig; compact?: boolean }) {
  const { info } = obs;
  const [showAll, setShowAll] = useState(false);
  const [tools, setTools] = useState<string | null>(null);
  if (!info.audio.length) return null;
  // the scene on air plays only its own sources: the others can't be switched on here (add them in its settings)
  const blocked = (a: { name: string }) => !allowedNow(obs, config, a.name);
  const blockedText = `Not on ${sceneLabel(info.program)}'s list of sources: add it in that scene's settings to switch it on`;
  const real = info.audio.filter(isRealAudio);
  const shown = showAll && !compact ? info.audio : real;
  if (compact) return (
    <div className="mixer mixer-compact">
      {shown.map((a) => (
        <div key={a.name} className={`ch ${a.muted ? "is-muted" : ""}${blocked(a) ? " is-blocked" : ""}`}>
          <button className="btn btn-icon btn-sm ch-mute" aria-pressed={a.muted} disabled={a.muted && blocked(a)} title={blocked(a) ? blockedText : a.muted ? "Unmute" : "Mute"} aria-label={`${a.muted ? "Unmute" : "Mute"} ${a.name}`}
            onClick={() => obs.obs.call("SetInputMute", { inputName: a.name, inputMuted: !a.muted })}>
            {a.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <div className="ch-body">
            <div className="ch-top"><span className="ch-name" title={a.name}>{a.name}</span><span className="ch-db mono">{a.volumeDb <= -100 ? "−∞" : a.volumeDb.toFixed(1)} dB</span></div>
            <LevelBar obs={obs} name={a.name} />
            <input type="range" min={-60} max={0} step={0.5} value={Math.max(-60, a.volumeDb)} aria-label={`${a.name} volume`}
              onChange={(e) => obs.obs.call("SetInputVolume", { inputName: a.name, inputVolumeDb: Number(e.target.value) })} />
          </div>
        </div>
      ))}
    </div>
  );
  const hidden = info.audio.length - real.length;
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><Volume2 size={16} /> Audio</h2>
        <HelpLink slug="on-air" label="Audio" />
        <span className="spacer" />
        {hidden > 0 && (
          <button className="btn btn-ghost btn-sm" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? "Only audio sources" : `Show all (${hidden} more)`}
          </button>
        )}
      </div>
      <div className="card-body">
        <div className="mixer">
          {shown.map((a) => (
            <div key={a.name} className={`ch ${a.muted ? "is-muted" : ""}${blocked(a) ? " is-blocked" : ""}`}>
              <button className="btn btn-icon btn-sm ch-mute" aria-pressed={a.muted} disabled={a.muted && blocked(a)} title={blocked(a) ? blockedText : a.muted ? "Unmute" : "Mute"}
                aria-label={`${a.muted ? "Unmute" : "Mute"} ${a.name}`}
                onClick={() => obs.obs.call("SetInputMute", { inputName: a.name, inputMuted: !a.muted })}>
                {a.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <div className="ch-body">
                <div className="ch-top">
                  <span className="ch-name" title={a.name}>{a.name}</span>
                  <span className="ch-db mono">{a.volumeDb <= -100 ? "−∞" : a.volumeDb.toFixed(1)} dB</span>
                  <button className="btn btn-icon btn-sm btn-ghost" aria-pressed={tools === a.name} aria-label={`Audio tools for ${a.name}`} title="Voice polish, ducking, sync offset"
                    onClick={() => setTools(tools === a.name ? null : a.name)}><Wand2 size={14} /></button>
                </div>
                <LevelBar obs={obs} name={a.name} />
                <input type="range" min={-60} max={0} step={0.5} value={Math.max(-60, a.volumeDb)} aria-label={`${a.name} volume`}
                  onChange={(e) => obs.obs.call("SetInputVolume", { inputName: a.name, inputVolumeDb: Number(e.target.value) })} />
                {tools === a.name && <AudioTools obs={obs} input={a.name} mics={real.map((r) => r.name).filter((n) => n !== a.name)} />}
              </div>
            </div>
          ))}
        </div>
        <p className="muted xs" style={{ marginTop: 10 }}>
          <Wand2 size={12} /> on a channel: <b>Voice polish</b> for mics (noise removal, compressor, limiter at −1 dB), <b>Duck under</b> for game sound (drops it while a caster talks), and a sync offset to line voices up with the cameras.
        </p>
      </div>
    </section>
  );
}

// OBS filters the hub adds and removes. Names start with "LOS6" so a rebuild of
// the scenes leaves them alone on the user's own mic and game audio sources.
const VOICE_FILTERS: { name: string; kind: string; settings: Record<string, string | number> }[] = [
  { name: "LOS6 Voice · Noise", kind: "noise_suppress_filter_v2", settings: { method: "rnnoise" } },
  { name: "LOS6 Voice · Compressor", kind: "compressor_filter", settings: { ratio: 4, threshold: -20, attack_time: 6, release_time: 80, output_gain: 2, sidechain_source: "none" } },
  { name: "LOS6 Voice · Limiter", kind: "limiter_filter", settings: { threshold: -1, release_time: 60 } },
];
const DUCK_FILTER = "LOS6 Ducking";

function AudioTools({ obs, input, mics }: { obs: Obs; input: string; mics: string[] }) {
  const call = obs.obs.call.bind(obs.obs);
  const [filters, setFilters] = useState<{ name: string; settings: Record<string, unknown> }[] | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    try {
      const { filters } = await call("GetSourceFilterList", { sourceName: input });
      setFilters((filters as any[]).map((f) => ({ name: f.filterName, settings: f.filterSettings })));
      const { inputAudioSyncOffset } = await call("GetInputAudioSyncOffset", { inputName: input });
      setOffset(inputAudioSyncOffset as number);
    } catch (e) { setErr((e as Error).message); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [input]);
  if (!filters) return err ? <p className="error-text xs">{err}</p> : null;

  const has = (n: string) => filters.some((f) => f.name === n);
  const polished = VOICE_FILTERS.every((f) => has(f.name));
  const duck = filters.find((f) => f.name === DUCK_FILTER);
  const act = async (fn: () => Promise<unknown>) => {
    try { setErr(null); await fn(); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const togglePolish = () => act(async () => {
    for (const f of VOICE_FILTERS) {
      if (polished) await call("RemoveSourceFilter", { sourceName: input, filterName: f.name });
      else if (!has(f.name)) await call("CreateSourceFilter", { sourceName: input, filterName: f.name, filterKind: f.kind, filterSettings: f.settings });
    }
  });
  const setDuck = (mic: string) => act(async () => {
    if (duck) await call("RemoveSourceFilter", { sourceName: input, filterName: DUCK_FILTER });
    if (mic) await call("CreateSourceFilter", {
      sourceName: input, filterName: DUCK_FILTER, filterKind: "compressor_filter",
      filterSettings: { ratio: 8, threshold: -32, attack_time: 10, release_time: 450, output_gain: 0, sidechain_source: mic },
    });
  });

  return (
    <div className="ch-tools">
      <button className={`btn btn-sm ${polished ? "btn-on" : ""}`} aria-pressed={polished} onClick={togglePolish}>
        <span className="dot" /> Voice polish
      </button>
      <label className="field ch-tool-f">Duck under
        <select className="select" value={(duck?.settings.sidechain_source as string) ?? ""} onChange={(e) => setDuck(e.target.value)}>
          <option value="">Off</option>
          {mics.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="field ch-tool-f">Sync offset (ms)
        <input className="input" type="number" step={10} value={offset ?? 0} onChange={(e) => setOffset(Number(e.target.value))}
          onBlur={() => act(() => call("SetInputAudioSyncOffset", { inputName: input, inputAudioSyncOffset: offset ?? 0 }))} />
      </label>
      {err && <p className="error-text xs">{err}</p>}
    </div>
  );
}
