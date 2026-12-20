import { UtensilsCrossed } from "lucide-react";
import { featureOn, toolOn } from "../lib/features";
import { SharePhotoCard } from "../components/SharePhoto";
import { Users, BedDouble, CalendarDays, Car, ClipboardList, Coins, Home, LayoutDashboard, LogOut, Mic, Monitor, Moon, Pencil, Sun, Swords, Trophy, User, Vote } from "lucide-react";
import { BookOpen, Download, Gift, ListChecks, Map as MapIcon } from "lucide-react";
import { Check, Crown, Flame, Gamepad2 } from "lucide-react";
import { page } from "../lib/site";
import { BestCasterCard } from "../components/BestCaster";
import { useOnCastingDesk } from "../lib/casting";
import { PlayerCardDialog } from "../components/PlayerCard";
import { playerCard } from "../lib/players";
import { useStats } from "../lib/stats";
import { predictorLine, useDayPredictors, useMyStreak } from "../lib/predictors";
import { eventDay } from "../lib/event";
import { useOnAirDrafts } from "../lib/seriesGames";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { serverNow } from "../lib/serverTime";
import { InfoView } from "./InfoPages";
import { FoodGuide, NextMealCard } from "./FoodGuide";
import { usePublishedTeams } from "../lib/publishedTeams";
import { TeamCrest } from "../lib/teamLogos";
import { DRAFTED_WORD } from "../lib/maps";
import { Crest, Glyph, Wordmark } from "../components/Brand";
import { CountUp, motion, TabPanel } from "../components/Motion";
import { displayName, isStaff, type Auth } from "../lib/auth";
import { coinFmt, HOUSE_BONUS, MIN_STAKE, oddsFor, oddsLabel, START_COINS, useLeaderboard, useWallet, VOTE_REWARD, type Wallet } from "../lib/coins";
import { dayShort, defaultHours } from "../lib/event";
import type { Registration } from "../lib/registration";
import { useHubState, type Scoreboard } from "../lib/state";
import { lahoreTime, mmss, pollLeft, pollOpen, pollTotal, sideTeam, useMyVotes, usePolls, useSeries, useTeamsOrPlaceholders, type Poll, type Series, teamAt } from "../lib/series";
import { useTheme, type ThemeMode } from "../lib/theme";
import { Avatar } from "./Portal";
import { AskShaheen } from "../components/AskShaheen";
import { CastingWelcome, YourDraft, YoureCasting, YourShowMatch } from "../components/RoleCards";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { coinShower, IndyCoin } from "../components/IndyCoin";
import { CoinTest } from "../components/CoinTest";
import { fx, useCoinSound } from "../lib/coinFx";
import { Volume2, VolumeX } from "lucide-react";
import "../styles/theme.css";
import { loadMyScout, useScoutState } from "../lib/scout";
import { useFantasy } from "../lib/fantasy";
import { EVENT_SECTIONS, EventSections, type EventSection } from "./Public";
import { SiteMenu } from "../components/SiteNav";
import "./portal.css";
import "./spectator.css";

type Tab = "home" | "predict" | "polls" | "ranks" | "event" | "me";
const TABS: { id: Tab; label: string; icon: typeof Home; glyph: string }[] = [
  { id: "home", label: "Home", icon: Home, glyph: "home" },
  { id: "predict", label: "Predict", icon: Coins, glyph: "predictions" },
  { id: "polls", label: "Polls", icon: Vote, glyph: "polls" },
  { id: "ranks", label: "Ranks", icon: Trophy, glyph: "leaderboard" },
  { id: "event", label: "Event", icon: CalendarDays, glyph: "schedule" },
  { id: "me", label: "Me", icon: User, glyph: "profile" },
];

/** #event/matches opens the Event tab on Matches; the old #food and #info links land on those sections. */
const OLD: Record<string, EventSection> = { "#food": "food", "#info": "info" };
const sectionOf = (): EventSection => (OLD[location.hash] ?? (EVENT_SECTIONS.find((s) => location.hash === `#event/${s.id}`)?.id ?? "schedule")) as EventSection;
function useHashTab(): [Tab, (t: Tab) => void] {
  const read = () => (OLD[location.hash] ? "event" : TABS.find((t) => location.hash.split("/")[0] === `#${t.id}`)?.id ?? "home") as Tab;
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => {
    const on = () => setTab(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = (t: Tab) => {
    history.replaceState(null, "", t === "home" ? location.pathname : `#${t}`);
    setTab(t);
    scrollTo({ top: 0 });
  };
  return [tab, go];
}

export function Spectator({ auth, reg, onEditRegistration }: { auth: Auth; reg: Registration | null; onEditRegistration: () => void }) {
  const [theme, setTheme] = useTheme("system");
  const [tab, go] = useHashTab();
  const hub = useHubState();
  const onDesk = useOnCastingDesk(auth.profile?.id);
  const name = displayName(auth.profile);
  const polls = usePolls() ?? [];
  const my = useMyVotes(auth.profile?.id);
  const { wallet, refresh } = useWallet(auth.profile?.id);
  const coins = { wallet, refresh };
  const predicts = polls.filter((p) => p.kind === "predict");
  const plainPolls = polls.filter((p) => p.kind === "poll");
  usePayoutCelebration(polls, my, auth.profile?.id);

  return (
    <div className="sp">
      <header className="sp-bar">
        <Wordmark size={20} sub />
        <span className="spacer" />
        <SiteMenu />
        {wallet && (
          <button className="sp-wallet" onClick={() => go("ranks")} aria-label={`${coinFmt(wallet.coins)} Indy Coins. See the leaderboard`}>
            <img key={wallet.coins} className="sp-wallet-coin" src="/brand/coin-96.webp" alt="" width={22} height={22} />
            <b className="mono">{coinFmt(wallet.coins)}</b>
          </button>
        )}
        {/* the casting manager: the casting desk; them and the casters on the desk: the phone remote */}
        {auth.profile?.role === "caster" && <a className="btn btn-sm" href={page("/casting")}><Mic size={14} /> Casting</a>}
        {(auth.profile?.role === "caster" || onDesk) && <a className="btn btn-sm" href={page("/remote")}><Gamepad2 size={14} /> Remote</a>}
        <button className="sp-avatar-btn" onClick={() => go("me")} aria-label="Your profile">
          <Avatar url={auth.profile?.avatar_url} name={name} size={34} />
        </button>
      </header>

      <main className="sp-main">
        <TabPanel id={tab} className="stagger">
        <ErrorBoundary key={tab} name={TABS.find((t) => t.id === tab)?.label ?? "This page"}>
        {tab === "home" && <HomeTab name={name} hub={hub} go={go} me={auth.profile?.id} role={auth.profile?.role} predicts={predicts} polls={plainPolls} my={my} coins={coins} />}
        {tab === "predict" && (
          <Page title="Predictions" icon={Coins}>
            <IndyCoin className="sp-coin-hero" size={84} />
            {new URLSearchParams(location.search).has("cointest") && <CoinTest />}
            {wallet && <WalletCard wallet={wallet} onRanks={() => go("ranks")} me={auth.profile?.id} predictor={featureOn(hub.state, "predictor")} />}
            {predicts.length ? <PollList polls={predicts} my={my} coins={coins} /> : (
              <Empty icon={Coins} title="No predictions open">
                Before each game the casters open predictions: who wins, game length and more. Stake Indy Coins and win more if you’re right.
              </Empty>
            )}
          </Page>
        )}
        {tab === "polls" && (
          <Page title="Polls" icon={Vote}>
            {plainPolls.length ? <PollList polls={plainPolls} my={my} coins={coins} /> : (
              <Empty icon={Vote} title="No polls right now">
                MVP votes, map picks and fun questions pop up here during the show. Every vote earns you {VOTE_REWARD} Indy Coins.
              </Empty>
            )}
          </Page>
        )}
        {tab === "ranks" && (
          <Page title="Leaderboard" icon={Trophy}>
            <div className="sp-medals" aria-hidden="true">
              <img src="/brand/medal-silver.webp" alt="" width={72} height={72} />
              <img src="/brand/medal-gold.webp" alt="" width={92} height={92} />
              <img src="/brand/medal-bronze.webp" alt="" width={72} height={72} />
            </div>
            <Ranks wallet={wallet} onPredict={() => go("predict")} me={auth.profile?.id} predictor={featureOn(hub.state, "predictor")} />
          </Page>
        )}
        {tab === "me" && <MeTab auth={auth} theme={theme} setTheme={setTheme} reg={reg} onEdit={onEditRegistration} go={go} />}
        {tab === "event" && <EventTab />}
        </ErrorBoundary>
        </TabPanel>
      </main>

      <ErrorBoundary mode="silent" name="Ask Shaheen"><AskShaheen state={hub.state} wallet={wallet} name={name} /></ErrorBoundary>
      <ErrorBoundary mode="silent" name="Poll popup"><PollPopup polls={polls} my={my} coins={coins} tab={tab} go={go} /></ErrorBoundary>

      <nav className="sp-nav" aria-label="Sections">
        {TABS.map(({ id, label, glyph }) => (
          <button key={id} className="sp-nav-item" aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
            {tab === id && <motion.span layoutId="sp-nav-pill" className="sp-nav-pill" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}
            <Glyph name={glyph} size={24} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

/** The published teams, with the viewer's own team first and highlighted. */
function TeamsSection({ me }: { me?: string }) {
  const teams = usePublishedTeams();
  const stats = useStats();
  const polls = usePolls() ?? [];
  const series = useSeries() ?? [];
  const [card, setCard] = useState<string | null>(null);
  if (!teams?.length) return null;
  const mine = teams.findIndex((t) => t.players.some((p) => p.user_id === me));
  const order = mine >= 0 ? [teams[mine], ...teams.filter((_, i) => i !== mine)] : teams;
  return (
    <section className="sp-section">
      <SectionHead icon={Users} title="Teams" />
      <div className="sp-teams-list">
        {order.map((t, i) => (
          <div key={t.name + i} className={`card sp-teamcard${mine >= 0 && i === 0 ? " is-mine" : ""}`} style={{ ["--c" as any]: t.color }}>
            <div className="sp-teamcard-head"><TeamCrest name={t.name} className="sp-teamcard-crest" /><span className="sp-teamcard-bar" /><b>{t.name}</b>{mine >= 0 && i === 0 && <span className="pill pill-accent">Your team</span>}</div>
            <ul>{t.players.map((p) => <li key={p.user_id}><button className="pc-open" onClick={() => setCard(p.name)} title={`${p.name}'s card: record, civs, MVPs`}><Avatar url={p.photo ?? p.avatar} name={p.name} size={76} /><span className="sp-pname">{p.name}</span></button></li>)}</ul>
          </div>
        ))}
      </div>
      <PlayerCardDialog card={card ? playerCard(card, { stats, teams, polls, series }) : null} onClose={() => setCard(null)} />
    </section>
  );
}

type MyVotes = ReturnType<typeof useMyVotes>;

type Coins = { wallet: Wallet | null; refresh: () => void };

/** The app's Event tab: every section of the public Home page, in the app (the section is in the address). */
function EventTab() {
  const [section, setSection] = useState<EventSection>(sectionOf);
  useEffect(() => { const on = () => setSection(sectionOf()); addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  const pick = (s: EventSection) => { history.replaceState(null, "", `#event/${s}`); setSection(s); scrollTo({ top: 0 }); };
  return <EventSections section={section} onSection={pick} />;
}

/**
 * My Team, one card for the two halves of the same story: rate the players in Crowd scouting (the ratings
 * become the fantasy prices), then pick your fantasy team. Each step says if it's done; once the
 * tournament starts, it's your team's points and place.
 */
function MyTeamCard({ me }: { me?: string }) {
  const st = useScoutState();
  const f = useFantasy();
  const [rated, setRated] = useState<boolean | null>(null);
  useEffect(() => { if (me && st?.open) loadMyScout(me).then((m) => setRated(!!m.submittedAt), () => setRated(null)); }, [me, st?.open]);
  const fantasyOn = !!f && (f.open || f.locked) && !!f.prices.length;
  if (!st?.open && !fantasyOn) return null;
  const i = f ? f.board.findIndex((r) => r.user_id === me) : -1;
  const mine = f && i >= 0 ? f.board[i] : null;
  const nth = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;
  if (f?.locked) return (
    <a className="card sp-info-link sp-scout" href="/fantasy">
      <Users size={18} />
      <span><b>My Team{mine ? `: ${mine.team_name ?? "your team"} · ${mine.points} pts · ${nth(i + 1)} of ${f.board.length}` : ""}</b>
        <span className="muted small">{mine ? (mine.over ? "Over the budget when teams locked: it scores nothing." : "Your team is locked in. Points come in as maps are won.") : "Teams are locked. See the leaderboard."}</span></span>
      <span aria-hidden="true">›</span>
    </a>
  );
  return (
    <section className="card sp-myteam" aria-label="My Team">
      <header><Users size={18} /> <b>My Team</b><span className="muted small">the fantasy league, priced by the crowd</span></header>
      <ol>
        {st?.open && (
          <li className={rated ? "is-done" : ""}>
            <a href="/scouting">
              <span className="sp-step">{rated ? <Check size={14} /> : 1}</span>
              <span><b>{rated ? "Players rated" : "Rate the players"}</b><span className="muted small">{rated ? "Change your ratings any time while Crowd scouting is open." : `Strategy, Economy, Army, Teamwork. ${st.coins} Indy Coins. The crowd's ratings set the prices.`}</span></span>
              <span aria-hidden="true">›</span>
            </a>
          </li>
        )}
        {fantasyOn && f && (
          <li className={mine && !mine.over ? "is-done" : mine?.over ? "is-warn" : ""}>
            <a href="/fantasy">
              <span className="sp-step">{mine && !mine.over ? <Check size={14} /> : st?.open ? 2 : 1}</span>
              <span><b>{mine ? (mine.over ? "Fix your team" : `${mine.team_name ?? "Your team"} is in`) : "Pick your team"}</b>
                <span className="muted small">{mine ? (mine.over ? `Prices moved: it costs ${mine.cost} of ${f.budget} credits. Until it's fixed it scores nothing.` : "You can change it until the first match.") : `3 players within ${f.budget} credits, one as captain. ${f.entry_coins} Indy Coins for entering.`}{st?.open ? " Prices move until Crowd scouting locks." : ""}</span></span>
              <span aria-hidden="true">›</span>
            </a>
          </li>
        )}
      </ol>
    </section>
  );
}

function HomeTab({ name, hub, go, me, role, predicts, polls, my, coins }: { name: string; hub: ReturnType<typeof useHubState>; go: (t: Tab) => void; me?: string; role?: string; predicts: Poll[]; polls: Poll[]; my: MyVotes; coins: Coins }) {
  const openPredict = predicts.filter((p) => pollOpen(p)).slice(0, 1);
  const openPoll = polls.filter((p) => pollOpen(p)).slice(0, 1);
  return (
    <>
      <p className="sp-hello">Welcome back, <b>{name}</b> · League of Shaheens VI</p>
      {/* what this person's role means for them today (components/RoleCards.tsx) */}
      <ErrorBoundary mode="silent" name="Role cards">
        <CastingWelcome me={me} role={role} />
        <YourDraft me={me} />
        <YourShowMatch me={me} />
        <YoureCasting me={me} />
      </ErrorBoundary>
      <HomeHero hub={hub} />
      <MyTeamCard me={me} />
      <LiveDraftCard />
      <BestCasterCard me={me} />
      <NextMealCard onOpen={() => { location.hash = "#event/food"; }} />
      <nav className="sp-quick" aria-label="Event pages">
        <a className="card sp-info-link" href="#event/matches"><CalendarDays size={18} /><span><b>Schedule & results</b><span className="muted small">Every match and the table</span></span></a>
        <a className="card sp-info-link" href="#event/prizes"><Gift size={18} /><span><b>Prizes</b><span className="muted small">The gear up for grabs</span></span></a>
        <a className="card sp-info-link" href="#event/maps"><MapIcon size={18} /><span><b>Map pool</b><span className="muted small">{DRAFTED_WORD[0].toUpperCase() + DRAFTED_WORD.slice(1)} maps, all drafted</span></span></a>
        <a className="card sp-info-link" href="/LOS6-Handbook.pdf" download><Download size={18} /><span><b>Handbook (print / PDF)</b><span className="muted small">Everything in one file</span></span></a>
      </nav>
      <TeamsSection me={me} />
      <button className="card sp-info-link" onClick={() => { location.hash = "#event/info"; }}>
        <BookOpen size={18} />
        <span><b>Event info</b><span className="muted small">Times, venue, what to bring and the tournament rules</span></span>
        <span aria-hidden="true">›</span>
      </button>

      <section className="sp-section">
        <SectionHead icon={Coins} title="Predictions" onMore={() => go("predict")} />
        {openPredict.length ? <PollList polls={openPredict} my={my} coins={coins} /> : (
          <div className="card">
            <Empty icon={Swords} title="Waiting for the next game" compact>
              Predictions open right before each game starts.
            </Empty>
          </div>
        )}
      </section>

      <section className="sp-section">
        <SectionHead icon={Vote} title="Polls" onMore={() => go("polls")} />
        {openPoll.length ? <PollList polls={openPoll} my={my} coins={coins} /> : (
          <div className="card">
            <Empty icon={Vote} title="No polls right now" compact>
              You’ll get a heads-up on stream when one opens.
            </Empty>
          </div>
        )}
      </section>

      {featureOn(hub.state, "photos") && <SharePhotoCard />}

      <section className="sp-section">
        <SectionHead icon={Coins} title="How Indy Coin works" img="/brand/coin-96.webp" />
        <ol className="card sp-steps">
          <li><span>1</span><div><b>Get coins</b><p>Everyone starts with {coinFmt(START_COINS)}. Every poll you vote in adds {VOTE_REWARD}.</p></div></li>
          <li><span>2</span><div><b>Predict</b><p>Stake at least {MIN_STAKE} on a prediction before it locks. Right callers split the whole pot by stake, plus {HOUSE_BONUS} from the house.</p></div></li>
          <li><span>3</span><div><b>Climb</b><p>The leaderboard is on stream and on the venue TVs. Top holders get crowned at the end.</p></div></li>
        </ol>
        <p className="muted xs sp-note">Indy Coins are just for fun. They can’t be bought or cashed out. <a href="/help/predictions">Full rules and examples</a></p>
      </section>
    </>
  );
}

/** While a captains' draft is on stream: who's drafting and a link to watch it live. */
function LiveDraftCard() {
  const live = useSeries()?.find((s) => s.status === "live") ?? null;
  const { latest } = useOnAirDrafts(live?.id ?? null);
  const draft = latest?.draft;
  const id = latest?.id ?? "";
  if (!id || !draft) return null;
  return (
    <a className="card sp-info-link sp-draft-live" href={`/draft?d=${id}`}>
      <ListChecks size={18} />
      <span>
        <b>{draft.done ? "Draft result" : "Draft live now"}: {draft.host} vs {draft.guest}</b>
        <span className="muted small">{draft.isMaps ? "Map draft" : "Civ draft"} · {draft.done ? "see the picks" : "watch every ban and pick"}</span>
      </span>
      <span aria-hidden="true">›</span>
    </a>
  );
}

const STAKES = [50, 100, 250, 500];

/**
 * Vote while a poll is open; see the split once you've voted or it locks.
 * Predictions take an Indy Coin stake: pick an amount, then tap your call.
 * Tapping another amount after voting changes the stake (until it locks).
 */
function PollList({ polls, my, coins }: { polls: Poll[]; my: MyVotes; coins: Coins }) {
  const [err, setErr] = useState<string | null>(null);
  const [want, setWant] = useState<Record<string, number>>({});
  // a typed stake (the Custom chip): the text in its box per poll, open while not undefined
  const [custom, setCustom] = useState<Record<string, string | undefined>>({});
  // tick while any poll has a voting window, so the countdown and the lock happen on time
  const [now, setNow] = useState(serverNow());
  const timed = polls.some((p) => p.status === "open" && p.closes_at);
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(t);
  }, [timed]);
  const bal = coins.wallet?.coins ?? START_COINS;
  const place = (p: Poll, choice: number, stake: number) => {
    const first = my.votes[p.id] === undefined;
    return my.vote(p.id, choice, stake).then(() => {
      setErr(null);
      coins.refresh();
      // the sound of it: coins on the pile (a stake), or +10 for a first vote on a poll
      if (p.kind === "predict") fx.stake(); else if (first) fx.reward();
    }, (e) => setErr(e.message));
  };
  return (
    <div className="sp-polls">
      {polls.map((p) => {
        const mine = my.votes[p.id];
        const myStake = my.stakes[p.id] ?? 0;
        const total = pollTotal(p);
        const open = pollOpen(p, now);
        const left = pollLeft(p, now);
        const reveal = mine !== undefined || !open;
        const predict = p.kind === "predict";
        // what you can put on this one: your free coins plus what's already on it
        const room = bal + (mine !== undefined ? myStake : 0);
        const stake = Math.min(want[p.id] ?? (mine !== undefined ? myStake : Math.min(100, room)), room);
        const pick = (n: number) => {
          setWant((w) => ({ ...w, [p.id]: n }));
          if (mine !== undefined) place(p, mine, n);
        };
        const right = p.answer !== null && mine === p.answer;
        const payout = right && predict ? Math.round(myStake * (oddsFor(p, p.answer!) ?? 1)) : 0;
        return (
          <div key={p.id} className={`card sp-poll is-${p.status}`}>
            <div className="sp-poll-top">
              <span className={`pill ${open ? "pill-live" : ""}`}>{open ? (left !== null ? `Open · ${mmss(left)}` : "Open") : p.answer !== null ? "Result" : "Locked"}</span>
              <span className="muted xs">
                {predict && <><img className="sp-coin-xs" src="/brand/coin-96.webp" alt="" width={14} height={14} /> {coinFmt(Object.values(p.pots ?? {}).reduce((a, b) => a + b, 0))} in the pot · </>}
                {total} vote{total === 1 ? "" : "s"}
              </span>
            </div>
            <b className="sp-poll-q">{p.question}</b>
            {predict && open && (
              <div className="sp-stake" role="group" aria-label="Your stake">
                <span className="muted xs">{mine === undefined ? "Stake" : "Your stake"}</span>
                {STAKES.filter((n) => n <= room).map((n) => (
                  <button key={n} className="chip" aria-pressed={stake === n} onClick={() => pick(n)}>{n}</button>
                ))}
                {room >= MIN_STAKE && <button className="chip" aria-pressed={custom[p.id] === undefined && stake === room} onClick={() => { setCustom((c) => ({ ...c, [p.id]: undefined })); pick(room); }}>All in ({coinFmt(room)})</button>}
                {room >= MIN_STAKE && (custom[p.id] === undefined
                  ? <button className="chip" aria-pressed={!STAKES.includes(stake) && stake !== room} onClick={() => setCustom((c) => ({ ...c, [p.id]: String(stake) }))}>Custom</button>
                  : (() => {
                    const typed = Math.floor(Number(custom[p.id]));
                    const okAmt = Number.isFinite(typed) && typed >= MIN_STAKE && typed <= room;
                    const apply = () => { if (okAmt) { pick(typed); setCustom((c) => ({ ...c, [p.id]: undefined })); } };
                    return (
                      <span className="sp-stake-custom">
                        <input className="input" type="number" inputMode="numeric" min={MIN_STAKE} max={room} autoFocus aria-label="Your own stake"
                          value={custom[p.id]} onChange={(e) => {
                            const v = e.target.value, n = Math.floor(Number(v));
                            setCustom((c) => ({ ...c, [p.id]: v }));
                            // before a call is made the typed amount is the stake straight away (tapping a call uses it)
                            if (mine === undefined && Number.isFinite(n) && n >= MIN_STAKE && n <= room) setWant((w) => ({ ...w, [p.id]: n }));
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") apply(); if (e.key === "Escape") setCustom((c) => ({ ...c, [p.id]: undefined })); }} />
                        <button className="chip" aria-pressed disabled={!okAmt} onClick={apply}>Set</button>
                        {!okAmt && custom[p.id] !== "" && <span className="muted xs">{MIN_STAKE} to {coinFmt(room)}</span>}
                      </span>
                    );
                  })())}
                {room < MIN_STAKE && <span className="muted xs">You need at least {MIN_STAKE} coins.</span>}
              </div>
            )}
            <div className="sp-poll-opts">
              {p.options.map((o, i) => {
                const pct = total ? Math.round(((p.counts?.[i] ?? 0) / total) * 100) : 0;
                const odds = predict ? oddsFor(p, i, mine === i ? 0 : stake) : null;
                return (
                  <button key={i} className={`sp-poll-opt${mine === i ? " is-mine" : ""}${p.answer === i ? " is-answer" : ""}`} disabled={!open || (predict && stake < MIN_STAKE)}
                    aria-pressed={mine === i} onClick={() => place(p, i, predict ? stake : 0)}>
                    {reveal && <span className="sp-poll-fill" style={{ width: `${pct}%` }} />}
                    <span className="sp-poll-o">{o}{p.answer === i ? " ✓" : ""}</span>
                    {predict && open && <span className="sp-odds mono" title="What each coin pays if this is right, as things stand">pays {oddsLabel(odds)}</span>}
                    {reveal && <span className="mono">{pct}%</span>}
                  </button>
                );
              })}
            </div>
            {mine !== undefined && open && (
              <span className="muted xs">{predict ? `${coinFmt(myStake)} coins on “${p.options[mine]}”. ` : `+${VOTE_REWARD} coins for voting. `}You can change it until it locks.</span>
            )}
            {mine !== undefined && !open && p.answer === null && predict && <span className="muted xs">{coinFmt(myStake)} coins riding on “{p.options[mine]}”. Good luck!</span>}
            {p.answer !== null && mine !== undefined && (
              <span className={`xs ${right ? "sp-poll-right" : "muted"}`}>
                {right ? (predict ? `You called it! +${coinFmt(payout)} coins` : "You called it!") : predict ? `Not this time. ${coinFmt(myStake)} coins gone.` : "Not this time."}
              </span>
            )}
          </div>
        );
      })}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

/**
 * A poll or prediction just opened (or is open and you haven't voted): it pops up on your screen,
 * phone or PC, so you can vote right there. The same card as the Polls / Predict tab. "Not now"
 * puts it away for that poll; it doesn't pop up while you're on that tab anyway. After you vote it
 * says so and closes by itself.
 */
function PollPopup({ polls, my, coins, tab, go }: { polls: Poll[]; my: MyVotes; coins: Coins; tab: Tab; go: (t: Tab) => void }) {
  const [now, setNow] = useState(serverNow());
  const [shown, setShown] = useState<string | null>(null);
  const [, bump] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 2000); return () => clearInterval(t); }, []);
  const seen = (id: string) => { try { return localStorage.getItem("los6.pollSeen." + id) === "1"; } catch { return false; } };
  const markSeen = (id: string) => { try { localStorage.setItem("los6.pollSeen." + id, "1"); } catch {} bump((n) => n + 1); };
  const onItsTab = (p: Poll) => (p.kind === "predict" && tab === "predict") || (p.kind === "poll" && tab === "polls");
  const current = shown ? polls.find((p) => p.id === shown) ?? null : null;
  const next = my.loaded ? polls.find((p) => pollOpen(p, now) && my.votes[p.id] === undefined && !seen(p.id) && !onItsTab(p)) ?? null : null;
  useEffect(() => { if (!shown && next) setShown(next.id); }, [shown, next?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // voted: say so for a moment, then put it away; closed or moved to its tab: put it away
  const voted = current ? my.votes[current.id] !== undefined : false;
  // its own timer: the 2-second tick mustn't keep restarting it
  useEffect(() => {
    if (!voted || !current) return;
    const id = current.id;
    const t = setTimeout(() => { markSeen(id); setShown(null); }, 2200);
    return () => clearTimeout(t);
  }, [voted, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!current) { if (shown) setShown(null); return; }
    if (!voted && (!pollOpen(current, now) || onItsTab(current))) setShown(null);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  if (!current) return null;
  const predict = current.kind === "predict";
  const close = () => { markSeen(current.id); setShown(null); };
  return createPortal(
    <div className="sp-pop-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sp-pop" role="dialog" aria-label={predict ? "New prediction" : "New poll"}>
        <div className="sp-pop-head">
          <b>{predict ? <><Coins size={16} /> New prediction</> : <><Vote size={16} /> New poll</>}</b>
          <span className="muted xs">{voted ? "Done! It stays in " + (predict ? "Predict" : "Polls") + "." : predict ? "Stake Indy Coins on your call" : `Vote and earn ${VOTE_REWARD} coins`}</span>
          <button className="btn btn-ghost btn-sm sp-pop-later" onClick={close}>{voted ? "Close" : "Not now"}</button>
        </div>
        <PollList polls={[current]} my={my} coins={coins} />
        {!voted && <button className="btn btn-ghost btn-sm sp-pop-more" onClick={() => { close(); go(predict ? "predict" : "polls"); }}>See all {predict ? "predictions" : "polls"}</button>}
      </div>
    </div>,
    document.body,
  );
}

function WalletCard({ wallet, onRanks, me, predictor = true }: { wallet: Wallet; onRanks?: () => void; me?: string; predictor?: boolean }) {
  // refreshes when the balance changes (a prediction paid out)
  const st = useMyStreak(me, wallet.coins);
  const [sound, setSound] = useCoinSound();
  return (
    <div className="card sp-walletcard">
      <IndyCoin size={52} flipKey={wallet.coins} />
      <div>
        <b className="mono">{coinFmt(wallet.coins)}</b> <span className="muted small">Indy Coins</span>
        <div className="muted xs">
          {wallet.staked > 0 && <>{coinFmt(wallet.staked)} riding on open predictions · </>}
          {wallet.rank ? <>#{wallet.rank} of {wallet.players}</> : "Vote or predict to get on the board"}
        </div>
        {predictor && st && (st.streak >= 2 || st.crowned.length > 0) && (
          <div className="sp-badges">
            {st.streak >= 2 && <span className="sp-badge"><Flame size={13} /> {st.streak} right in a row</span>}
            {st.crowned.length > 0 && <span className="sp-badge gold"><Crown size={13} /> Predictor of the day{st.crowned.length > 1 ? ` ×${st.crowned.length}` : ""}</span>}
          </div>
        )}
      </div>
      {onRanks && <button className="btn btn-sm btn-ghost" onClick={onRanks}>Leaderboard</button>}
      <button className="btn btn-sm btn-ghost sp-sound" onClick={() => setSound(!sound)} aria-pressed={sound}
        aria-label={sound ? "Coin sounds on. Turn them off" : "Coin sounds off. Turn them on"} title={sound ? "Coin sounds on" : "Coin sounds off"}>
        {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
    </div>
  );
}

/** Today's best predictors (the predictor of the day race). */
function TodayPredictors() {
  const { rows } = useDayPredictors(eventDay(), 3);
  if (!rows?.length) return null;
  return (
    <div className="card sp-today">
      <div className="sp-today-head"><Crown size={15} /> {rows.some((r) => r.crowned) ? "Predictor of the day" : "Predictor of the day race"}</div>
      {rows.map((r) => (
        <div key={r.rank + r.name} className={`sp-today-row${r.is_me ? " is-me" : ""}`}>
          <Avatar url={r.avatar_url} name={r.name} size={26} />
          <span className="sp-board-name">{r.name}{r.crowned && <Crown size={12} className="sp-crowned" />}{r.is_me && <span className="muted"> (you)</span>}</span>
          <span className="muted xs">{predictorLine(r)}</span>
        </div>
      ))}
    </div>
  );
}

function Ranks({ wallet, onPredict, me, predictor = true }: { wallet: Wallet | null; onPredict: () => void; me?: string; predictor?: boolean }) {
  const rows = useLeaderboard(50);
  return (
    <>
      {wallet && <WalletCard wallet={wallet} me={me} predictor={predictor} />}
      {predictor && <TodayPredictors />}
      {rows && rows.length ? (
        <ol className="card sp-board">
          {rows.map((r, i) => (
            <li key={i} className={r.is_me ? "is-me" : ""}>
              <span className={`sp-board-rank${r.rank <= 3 ? ` m${r.rank}` : ""}`}>{r.rank}</span>
              <Avatar url={r.avatar_url} name={r.name} size={30} />
              <span className="sp-board-name">{r.name}{r.is_me && <span className="muted"> (you)</span>}</span>
              {r.right_calls > 0 && <span className="muted xs">{r.right_calls} right</span>}
              <b className="mono">{coinFmt(r.coins)}</b>
            </li>
          ))}
        </ol>
      ) : (
        <Empty icon={Trophy} title="The race hasn’t started">
          The richest Indy Coin holders show up here, on stream and on the big screen at the venue.
          <br /><button className="btn btn-sm btn-primary" style={{ marginTop: 10 }} onClick={onPredict}>Make a prediction</button>
        </Empty>
      )}
    </>
  );
}

/**
 * The match card on Home. While a series is on air: the live scoreboard. Otherwise
 * the next scheduled match (no score), or the last result once everything's played.
 * The scoreboard alone isn't enough: between shows it still holds whatever was last on it.
 */
function HomeHero({ hub }: { hub: ReturnType<typeof useHubState> }) {
  const series = useSeries();
  const teams = useTeamsOrPlaceholders();
  if (!series) return <MatchHero s={hub.state.scoreboard} connected={hub.connected} mode="live" />;
  if (series.some((x) => x.status === "live")) return <MatchHero s={hub.state.scoreboard} connected={hub.connected} mode="live" />;
  const next = series.find((x) => x.status === "upcoming");
  const last = [...series].reverse().find((x) => x.status === "done");
  const show: Series | undefined = next ?? last;
  if (!show) return null;
  const side = (k: "a" | "b") => {
    const i = sideTeam(show, k, series, teams.length);
    return teamAt(teams, i) ?? { name: (k === "a" ? show.seed_a : show.seed_b) ?? "TBD", color: "#8a7a64" };
  };
  const A = side("a"), B = side("b");
  const sb: Scoreboard = {
    ...hub.state.scoreboard, title: show.label, bestOf: show.best_of,
    teamA: A.name, teamB: B.name, colorA: A.color, colorB: B.color, scoreA: show.score_a, scoreB: show.score_b,
  };
  return <MatchHero s={sb} connected={hub.connected} mode={next ? "next" : "done"} when={next?.starts_at ? lahoreTime(next.starts_at) : undefined} />;
}

function MatchHero({ s, connected, mode, when }: { s: Scoreboard; connected: boolean; mode: "live" | "next" | "done"; when?: string }) {
  const wins = Math.ceil(s.bestOf / 2);
  const pips = (score: number, color: string) => (
    <span className="sp-pips" aria-label={`${score} of ${wins} wins`}>
      {Array.from({ length: wins }, (_, i) => (
        <i key={i} style={i < score ? { background: color, borderColor: color } : undefined} />
      ))}
    </span>
  );
  return (
    <section className="sp-hero">
      <span className="sp-hero-skyline" aria-hidden="true" />
      <Crest size={150} className="sp-hero-crest" />
      <div className="sp-hero-in">
        <div className="sp-hero-top">
          {mode === "live" ? (
            <span className={`pill ${connected ? "pill-live" : ""}`}>
              <span className={`dot ${connected ? "dot-pulse" : ""}`} />
              {connected ? "Live" : "Offline"}
            </span>
          ) : <span className="pill">{mode === "next" ? "Up next" : "Last result"}</span>}
          <span className="sp-hero-meta">{s.title} · Bo{s.bestOf}{when ? ` · ${when}` : ""}</span>
        </div>
        <div className="sp-teams">
          <div className="sp-team" style={{ ["--c" as any]: s.colorA }}>
            <span className="sp-team-bar" />
            <span className="sp-team-name">{s.teamA}</span>
            {mode !== "next" && pips(s.scoreA, s.colorA)}
          </div>
          {mode === "next" ? (
            <div className="sp-score mono sp-score-vs" aria-label="versus"><i>vs</i></div>
          ) : (
            <div className="sp-score mono" aria-label={`Score ${s.scoreA} to ${s.scoreB}`}>
              <span><CountUp value={s.scoreA} /></span>
              <i>:</i>
              <span><CountUp value={s.scoreB} /></span>
            </div>
          )}
          <div className="sp-team b" style={{ ["--c" as any]: s.colorB }}>
            <span className="sp-team-bar" />
            <span className="sp-team-name">{s.teamB}</span>
            {mode !== "next" && pips(s.scoreB, s.colorB)}
          </div>
        </div>
      </div>
    </section>
  );
}

function MeTab({ auth, theme, setTheme, reg, onEdit, go }: { auth: Auth; theme: ThemeMode; setTheme: (t: ThemeMode) => void; reg: Registration | null; onEdit: () => void; go: (t: Tab) => void }) {
  const name = displayName(auth.profile);
  const opts: { v: ThemeMode; label: string; icon: typeof Sun }[] = [
    { v: "light", label: "Light", icon: Sun },
    { v: "dark", label: "Dark", icon: Moon },
    { v: "system", label: "Auto", icon: Monitor },
  ];
  return (
    <Page title="Profile" icon={User}>
      <div className="card sp-profile">
        <Avatar url={auth.profile?.avatar_url} name={name} size={64} />
        <div className="sp-profile-text">
          <b>{name}</b>
          <span className="muted small">@{auth.profile?.username}</span>
          <span className={`pill ${auth.profile?.role === "admin" ? "pill-accent" : ""}`} style={{ alignSelf: "flex-start", marginTop: 6 }}>
            {auth.profile?.role === "admin" ? "Admin" : auth.profile?.role === "crew" ? "Broadcast crew" : reg?.attend_as === "player" ? "Player" : "Spectator"}
          </span>
        </div>
      </div>

      <RegistrationCard reg={reg} onEdit={onEdit} />

      <div className="card sp-list">
        <div className="sp-list-row">
          <span>Theme</span>
          <div className="seg" role="group" aria-label="Theme">
            {opts.map(({ v, label, icon: Icon }) => (
              <button key={v} aria-pressed={theme === v} onClick={() => setTheme(v)}>
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <a className="sp-list-row sp-link" href="/help">
          <span className="row"><BookOpen size={18} /> Help, event info &amp; FAQ</span>
          <span aria-hidden="true">›</span>
        </a>
        {isStaff(auth.profile) && (
          <a className="sp-list-row sp-link" href="/">
            <span className="row"><LayoutDashboard size={18} /> Broadcast dashboard</span>
            <span aria-hidden="true">›</span>
          </a>
        )}
        <button className="sp-list-row sp-link sp-danger" onClick={auth.signOut}>
          <span className="row"><LogOut size={18} /> Sign out</span>
        </button>
      </div>
    </Page>
  );
}

function Page({ title, icon: Icon, children }: { title: string; icon: typeof Home; children: React.ReactNode }) {
  return (
    <section className="sp-page">
      <h1 className="sp-page-title"><Icon size={22} /> {title}</h1>
      <div className="stack">{children}</div>
    </section>
  );
}

function SectionHead({ icon: Icon, title, onMore, img }: { icon: typeof Home; title: string; onMore?: () => void; img?: string }) {
  return (
    <div className="sp-section-head">
      <h2>{img ? <img className="sp-section-img" src={img} alt="" width={22} height={22} /> : <Icon size={17} />} {title}</h2>
      {onMore && <button className="btn btn-ghost btn-sm" onClick={onMore}>See all</button>}
    </div>
  );
}

function Empty({ icon: Icon, title, children, compact }: { icon: typeof Home; title: string; children: React.ReactNode; compact?: boolean }) {
  return (
    <div className={`empty ${compact ? "sp-empty-compact" : "card"}`}>
      <Icon size={compact ? 26 : 36} strokeWidth={1.6} />
      <strong>{title}</strong>
      <p className="small">{children}</p>
    </div>
  );
}

function RegistrationCard({ reg, onEdit }: { reg: Registration | null; onEdit: () => void }) {
  if (!reg) {
    return (
      <div className="card sp-reg">
        <div className="sp-reg-head"><ClipboardList size={18} /> <b>You haven’t signed up yet</b></div>
        <p className="muted small">Tell us which days you’re coming and whether you need transport or a bed.</p>
        <button className="btn btn-primary" onClick={onEdit}>Sign up for LOS6</button>
      </div>
    );
  }
  const hours = (d: Registration["days"][number]) => {
    const def = defaultHours(d.date);
    return d.from === def.from && d.to === def.to ? "all day" : `${d.from}–${d.to}`;
  };
  return (
    <div className="card sp-reg">
      <img className="sp-reg-seal" src="/brand/seal-oxblood.webp" alt="Signed up" width={74} height={76} />
      <div className="sp-reg-head">
        <ClipboardList size={18} /> <b>Your sign-up</b>
        <button className="btn btn-sm" onClick={onEdit}><Pencil size={14} /> Edit</button>
      </div>
      <ul className="sp-reg-list">
        <li><Swords size={16} /> {reg.attend_as === "player" ? `Player · ${reg.aoe_accounts?.length ? reg.aoe_accounts.map((a) => a.name).join(" + ") : reg.aoe_name ?? ""}` : "Spectator"}</li>
        <li><CalendarDays size={16} /> {reg.days.map((d) => `${dayShort(d.date)} (${hours(d)})`).join(", ") || "No days picked"}</li>
        {reg.can_cast && <li><Mic size={16} /> Casting, about {reg.cast_sets === 4 ? "4+" : reg.cast_sets} set{reg.cast_sets === 1 ? "" : "s"} a day</li>}
        {reg.needs_transport && <li><Car size={16} /> Needs a ride{reg.coming_from ? ` from ${reg.coming_from}` : ""}</li>}
        {reg.offers_transport && <li><Car size={16} /> Offering {reg.offer_seats} seat{reg.offer_seats === 1 ? "" : "s"}{reg.offer_from ? ` from ${reg.offer_from}` : ""}</li>}
        {reg.pledge_amount && <li><Coins size={16} /> Pledged {Number(reg.pledge_amount).toLocaleString()} {reg.pledge_currency}{reg.pledge_anonymous ? " (private)" : ""}</li>}
        {reg.needs_accommodation && reg.stay_from && reg.stay_to && <li><BedDouble size={16} /> Staying {dayShort(reg.stay_from)} → {dayShort(reg.stay_to)}</li>}
      </ul>
    </div>
  );
}

/**
 * A prediction of yours paid out: coins thrown up the screen with "+payout" and the win sound; one
 * that didn't come in gets a quiet dull clink. Each result is celebrated once per device. The first
 * time this runs it only notes what's already settled, so nobody gets a shower for last week.
 */
/** Open the Predict tab with ?cointest in the address to try every coin animation and sound (components/CoinTest.tsx). */

function usePayoutCelebration(polls: Poll[], my: ReturnType<typeof useMyVotes>, me?: string) {
  const ready = my.loaded && polls.length > 0;
  useEffect(() => {
    if (!ready || !me) return;
    const key = "los6.coinSeen." + me;
    let seen: string[] | null = null;
    try { seen = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* private mode */ }
    const settled = polls.filter((p) => p.kind === "predict" && p.answer !== null && my.votes[p.id] !== undefined);
    const fresh = seen ? settled.filter((p) => !seen!.includes(p.id)) : [];
    const keep = [...new Set([...(seen ?? []), ...settled.map((p) => p.id)])].slice(-200);
    try { localStorage.setItem(key, JSON.stringify(keep)); } catch { /* private mode */ }
    let won = 0;
    let lost = false;
    for (const p of fresh) {
      if (my.votes[p.id] === p.answer) won += Math.round((my.stakes[p.id] ?? 0) * (oddsFor(p, p.answer!) ?? 1));
      else lost = true;
    }
    if (won > 0) coinShower(won);
    else if (lost) fx.lose();
  }, [ready, me, polls, my.votes]); // eslint-disable-line react-hooks/exhaustive-deps
}
