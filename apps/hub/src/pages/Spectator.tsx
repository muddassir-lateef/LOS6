import { UtensilsCrossed } from "lucide-react";
import { Users, BedDouble, CalendarDays, Car, ClipboardList, Coins, Home, LayoutDashboard, LogOut, Mic, Monitor, Moon, Pencil, Sun, Swords, Trophy, User, Vote } from "lucide-react";
import { BookOpen, Download, Gift, ListChecks, Map as MapIcon } from "lucide-react";
import { draftId, useAoeDraft } from "../lib/draft";
import { useEffect, useState } from "react";
import { InfoView } from "./InfoPages";
import { FoodGuide, NextMealCard } from "./FoodGuide";
import { usePublishedTeams } from "../lib/publishedTeams";
import { TeamCrest } from "../lib/teamLogos";
import { Crest, Glyph, Wordmark } from "../components/Brand";
import { CountUp, motion, TabPanel } from "../components/Motion";
import { displayName, type Auth } from "../lib/auth";
import { dayShort, defaultHours } from "../lib/event";
import type { Registration } from "../lib/registration";
import { useHubState, type Scoreboard } from "../lib/state";
import { pollTotal, useMyVotes, usePolls, type Poll } from "../lib/series";
import { useTheme, type ThemeMode } from "../lib/theme";
import { Avatar } from "./Portal";
import "../styles/theme.css";
import "./portal.css";
import "./spectator.css";

type Tab = "home" | "predict" | "polls" | "ranks" | "food" | "me" | "info";
const TABS: { id: Tab; label: string; icon: typeof Home; glyph: string }[] = [
  { id: "home", label: "Home", icon: Home, glyph: "home" },
  { id: "predict", label: "Predict", icon: Coins, glyph: "predictions" },
  { id: "polls", label: "Polls", icon: Vote, glyph: "polls" },
  { id: "ranks", label: "Ranks", icon: Trophy, glyph: "leaderboard" },
  { id: "food", label: "Food", icon: UtensilsCrossed, glyph: "food" },
  { id: "me", label: "Me", icon: User, glyph: "profile" },
];

function useHashTab(): [Tab, (t: Tab) => void] {
  const read = () => (location.hash === "#info" ? "info" : TABS.find((t) => `#${t.id}` === location.hash)?.id ?? "home") as Tab;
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
  const name = displayName(auth.profile);
  const polls = usePolls() ?? [];
  const my = useMyVotes(auth.profile?.id);
  const predicts = polls.filter((p) => p.kind === "predict");
  const plainPolls = polls.filter((p) => p.kind === "poll");

  return (
    <div className="sp">
      <header className="sp-bar">
        <Wordmark size={20} sub />
        <span className="spacer" />
        <button className="sp-avatar-btn" onClick={() => go("me")} aria-label="Your profile">
          <Avatar url={auth.profile?.avatar_url} name={name} size={34} />
        </button>
      </header>

      <main className="sp-main">
        <TabPanel id={tab} className="stagger">
        {tab === "home" && <HomeTab name={name} hub={hub} go={go} me={auth.profile?.id} predicts={predicts} polls={plainPolls} my={my} />}
        {tab === "predict" && (
          <Page title="Predictions" icon={Coins}>
            <img className="sp-coin-hero" src="/brand/coin-96.webp" alt="" width={84} height={84} aria-hidden="true" />
            {predicts.length ? <PollList polls={predicts} my={my} /> : (
              <Empty icon={Coins} title="No predictions open">
                Before each game the casters open predictions: who wins, first to Castle Age, game length. Stake Indie Coins and win more if you’re right.
              </Empty>
            )}
          </Page>
        )}
        {tab === "polls" && (
          <Page title="Polls" icon={Vote}>
            {plainPolls.length ? <PollList polls={plainPolls} my={my} /> : (
              <Empty icon={Vote} title="No polls right now">
                MVP votes, map picks and fun questions pop up here during the show. Every vote earns you Indie Coins.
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
            <Empty icon={Trophy} title="The race hasn’t started">
              The richest Indie Coin holders show up here, and on the big screen at the venue.
            </Empty>
          </Page>
        )}
        {tab === "me" && <MeTab auth={auth} theme={theme} setTheme={setTheme} reg={reg} onEdit={onEditRegistration} go={go} />}
        {tab === "food" && (
          <Page title="Food & dining" icon={UtensilsCrossed}>
            <FoodGuide />
          </Page>
        )}
        {tab === "info" && (
          <Page title="Rules & info" icon={BookOpen}>
            <InfoView />
          </Page>
        )}
        </TabPanel>
      </main>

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
            <ul>{t.players.map((p) => <li key={p.user_id}><Avatar url={p.avatar} name={p.name} size={24} /> {p.name}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

type MyVotes = ReturnType<typeof useMyVotes>;

function HomeTab({ name, hub, go, me, predicts, polls, my }: { name: string; hub: ReturnType<typeof useHubState>; go: (t: Tab) => void; me?: string; predicts: Poll[]; polls: Poll[]; my: MyVotes }) {
  const openPredict = predicts.filter((p) => p.status === "open").slice(0, 1);
  const openPoll = polls.filter((p) => p.status === "open").slice(0, 1);
  return (
    <>
      <p className="sp-hello">Welcome back, <b>{name}</b> · League of Shaheens 6</p>
      <MatchHero s={hub.state.scoreboard} connected={hub.connected} />
      <LiveDraftCard id={draftId(hub.state.draft.id)} />
      <NextMealCard onOpen={() => go("food")} />
      <nav className="sp-quick" aria-label="Event pages">
        <a className="card sp-info-link" href="/public#matches"><CalendarDays size={18} /><span><b>Schedule & results</b><span className="muted small">Every match and the table</span></span></a>
        <a className="card sp-info-link" href="/public#prizes"><Gift size={18} /><span><b>Prizes</b><span className="muted small">The gear up for grabs</span></span></a>
        <a className="card sp-info-link" href="/public#maps"><MapIcon size={18} /><span><b>Map pool</b><span className="muted small">Arabia plus eight to draft</span></span></a>
        <a className="card sp-info-link" href="/LOS6-Handbook.pdf" download><Download size={18} /><span><b>Handbook (PDF)</b><span className="muted small">Everything in one file</span></span></a>
      </nav>
      <TeamsSection me={me} />
      <button className="card sp-info-link" onClick={() => go("info")}>
        <BookOpen size={18} />
        <span><b>Rules & event info</b><span className="muted small">Times, venue, what to bring and the tournament rules</span></span>
        <span aria-hidden="true">›</span>
      </button>

      <section className="sp-section">
        <SectionHead icon={Coins} title="Predictions" onMore={() => go("predict")} />
        {openPredict.length ? <PollList polls={openPredict} my={my} /> : (
          <div className="card">
            <Empty icon={Swords} title="Waiting for the next game" compact>
              Predictions open right before each game starts.
            </Empty>
          </div>
        )}
      </section>

      <section className="sp-section">
        <SectionHead icon={Vote} title="Polls" onMore={() => go("polls")} />
        {openPoll.length ? <PollList polls={openPoll} my={my} /> : (
          <div className="card">
            <Empty icon={Vote} title="No polls right now" compact>
              You’ll get a heads-up on stream when one opens.
            </Empty>
          </div>
        )}
      </section>

      <section className="sp-section">
        <SectionHead icon={Coins} title="How Indie Coin works" img="/brand/coin-96.webp" />
        <ol className="card sp-steps">
          <li><span>1</span><div><b>Get coins</b><p>Everyone starts with a stack. Voting in polls earns more.</p></div></li>
          <li><span>2</span><div><b>Predict</b><p>Stake coins on game outcomes before they lock.</p></div></li>
          <li><span>3</span><div><b>Climb</b><p>Top holders get shouted out on stream and crowned at the end.</p></div></li>
        </ol>
        <p className="muted xs sp-note">Indie Coins are just for fun. They can’t be bought or cashed out.</p>
      </section>
    </>
  );
}

/** While a captains' draft is on stream: who's drafting and a link to watch it live. */
function LiveDraftCard({ id }: { id: string }) {
  const { draft } = useAoeDraft(id);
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

/** Vote while a poll is open; see the split once you've voted or it locks. */
function PollList({ polls, my }: { polls: Poll[]; my: MyVotes }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="sp-polls">
      {polls.map((p) => {
        const mine = my.votes[p.id];
        const total = pollTotal(p);
        const reveal = mine !== undefined || p.status !== "open";
        return (
          <div key={p.id} className={`card sp-poll is-${p.status}`}>
            <div className="sp-poll-top">
              <span className={`pill ${p.status === "open" ? "pill-live" : ""}`}>{p.status === "open" ? "Open" : p.status === "locked" ? "Locked" : "Result"}</span>
              <span className="muted xs">{total} vote{total === 1 ? "" : "s"}</span>
            </div>
            <b className="sp-poll-q">{p.question}</b>
            <div className="sp-poll-opts">
              {p.options.map((o, i) => {
                const pct = total ? Math.round(((p.counts?.[i] ?? 0) / total) * 100) : 0;
                return (
                  <button key={i} className={`sp-poll-opt${mine === i ? " is-mine" : ""}${p.answer === i ? " is-answer" : ""}`} disabled={p.status !== "open"}
                    aria-pressed={mine === i} onClick={() => my.vote(p.id, i).then(() => setErr(null), (e) => setErr(e.message))}>
                    {reveal && <span className="sp-poll-fill" style={{ width: `${pct}%` }} />}
                    <span className="sp-poll-o">{o}{p.answer === i ? " ✓" : ""}</span>
                    {reveal && <span className="mono">{pct}%</span>}
                  </button>
                );
              })}
            </div>
            {mine !== undefined && p.status === "open" && <span className="muted xs">You can change your vote until it locks.</span>}
            {p.answer !== null && mine !== undefined && <span className={`xs ${mine === p.answer ? "sp-poll-right" : "muted"}`}>{mine === p.answer ? "You called it!" : "Not this time."}</span>}
          </div>
        );
      })}
      {err && <p className="error-text small" role="alert">{err}</p>}
    </div>
  );
}

function MatchHero({ s, connected }: { s: Scoreboard; connected: boolean }) {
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
          <span className={`pill ${connected ? "pill-live" : ""}`}>
            <span className={`dot ${connected ? "dot-pulse" : ""}`} />
            {connected ? "Live" : "Offline"}
          </span>
          <span className="sp-hero-meta">{s.title} · Bo{s.bestOf}</span>
        </div>
        <div className="sp-teams">
          <div className="sp-team" style={{ ["--c" as any]: s.colorA }}>
            <span className="sp-team-bar" />
            <span className="sp-team-name">{s.teamA}</span>
            {pips(s.scoreA, s.colorA)}
          </div>
          <div className="sp-score mono" aria-label={`Score ${s.scoreA} to ${s.scoreB}`}>
            <span><CountUp value={s.scoreA} /></span>
            <i>:</i>
            <span><CountUp value={s.scoreB} /></span>
          </div>
          <div className="sp-team b" style={{ ["--c" as any]: s.colorB }}>
            <span className="sp-team-bar" />
            <span className="sp-team-name">{s.teamB}</span>
            {pips(s.scoreB, s.colorB)}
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
            {auth.profile?.role === "admin" ? "Admin" : reg?.attend_as === "player" ? "Player" : "Spectator"}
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
        <button className="sp-list-row sp-link" onClick={() => go("info")}>
          <span className="row"><BookOpen size={18} /> Rules & event info</span>
          <span aria-hidden="true">›</span>
        </button>
        {auth.profile?.role === "admin" && (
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
