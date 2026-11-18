// "Ask Shaheen": the spectators' AI guide, a floating button on the hub app that
// opens a chat. Each question goes to /api/assistant with a snapshot of what's live
// (matches, standings, your coins, open polls, meals, teams), so answers are current.
// It can't change anything; it only answers. The conversation stays in this tab.

import { Send, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ask, type ChatMsg } from "../lib/assistant";
import { oddsFor, oddsLabel, pot, useLeaderboard, type Wallet } from "../lib/coins";
import { lahoreTime, pollTotal, sideName, standings, usePolls, useSeries, useTeamsOrPlaceholders } from "../lib/series";
import type { HubState } from "../lib/state";
import { usePublicMeals } from "../pages/FoodGuide";
import { ChatText } from "./ChatText";

const KEY = "los6.ask";
const SUGGESTIONS = ["Who’s playing next?", "How do Indy Coins work?", "When’s the next meal?", "What’s the standings table?", "How does the map draft work?", "Good civs for Arena?"];

export function AskShaheen({ state, wallet, name }: { state: HubState; wallet: Wallet | null; name: string }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<{ role: "user" | "assistant"; content: string }[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; }
  });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const series = useSeries() ?? [];
  const teams = useTeamsOrPlaceholders();
  const polls = usePolls() ?? [];
  const board = useLeaderboard(5);
  const { meals } = usePublicMeals();

  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch {} }, [msgs]);
  // from the help wiki's "Ask Shaheen" (?ask=…): open with the question typed in, ready to send
  useEffect(() => {
    try {
      const u = new URL(location.href);
      const q = u.searchParams.get("ask");
      if (!q) return;
      setText(q.slice(0, 500));
      setOpen(true);
      u.searchParams.delete("ask");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch {}
  }, []);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  const context = () => {
    const live = series.find((s) => s.status === "live");
    const sb = state.scoreboard;
    return {
      askedBy: name,
      onAirNow: live ? { match: live.label, teams: `${sb.teamA} vs ${sb.teamB}`, score: `${sb.scoreA}-${sb.scoreB}`, bestOf: sb.bestOf } : "No match on air right now",
      matches: series.map((s) => ({
        code: s.code, label: s.label, teams: `${sideName(s, "a", series, teams)} vs ${sideName(s, "b", series, teams)}`, bestOf: s.best_of,
        when: s.starts_at ? lahoreTime(s.starts_at) : undefined, status: s.status, result: s.status === "upcoming" ? undefined : `${s.score_a}-${s.score_b}`,
      })),
      standings: standings(series, teams.length).map((r, i) => ({ pos: i + 1, team: teams[r.team]?.name, played: r.played, wins: r.wins, losses: r.losses, maps: `${r.gw}-${r.gl}`, points: r.points })),
      teams: teams.map((t) => ({ name: t.name, players: t.players.map((p) => p.name) })),
      myCoins: wallet ? { coins: wallet.coins, ridingOnOpenPredictions: wallet.staked, rank: wallet.rank, players: wallet.players } : undefined,
      polls: polls.filter((p) => p.status !== "draft").slice(0, 6).map((p) => ({
        kind: p.kind, question: p.question, status: p.status, votes: pollTotal(p), answer: p.answer === null ? undefined : p.options[p.answer],
        options: p.options.map((o, i) => (p.kind === "predict" && p.answer === null ? `${o} (pays ${oddsLabel(oddsFor(p, i))})` : o)),
        pot: p.kind === "predict" ? pot(p).total : undefined,
      })),
      coinLeaders: board?.map((r) => `${r.rank}. ${r.name} ${r.coins}`),
      meals: (meals ?? []).filter((m) => !m.day || m.day >= new Date(Date.now() - 6 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }))
        .slice(0, 12).map((m) => ({ day: m.day, at: m.at, until: m.ends, meal: m.title, where: m.vendor ?? m.place, menu: m.menu, payOwn: m.pay_own || undefined, note: m.public_note })),
    };
  };

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setErr(null);
    const next = [...msgs, { role: "user" as const, content: question }];
    setMsgs(next);
    setBusy(true);
    try {
      const r = await ask("spectator", next.slice(-12) as ChatMsg[], context());
      setMsgs([...next, { role: "assistant", content: r.message.content || "Sorry, I don’t have an answer for that." }]);
    } catch (e) {
      setErr((e as Error).message);
      setMsgs(msgs); // give the question back to try again
      setText(question);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className={`ask-fab${open ? " is-hidden" : ""}`} onClick={() => setOpen(true)} aria-label="Ask Shaheen, the LOS6 guide">
        <img src="/brand/logo-icon-96.webp" alt="" width={30} height={30} />
        <span>Ask</span>
      </button>
      {open && (
        <div className="ask" role="dialog" aria-modal="true" aria-label="Ask Shaheen">
          <header className="ask-head">
            <img src="/brand/logo-icon-96.webp" alt="" width={36} height={36} />
            <div className="ask-title">
              <b className="display">Ask Shaheen</b>
              <span className="muted xs">Your LOS6 guide · matches, rules, coins, food</span>
            </div>
            {msgs.length > 0 && <button className="btn btn-ghost btn-icon" onClick={() => setMsgs([])} aria-label="Start over"><Trash2 size={17} /></button>}
            <button className="btn btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Close"><X size={20} /></button>
          </header>
          <div className="ask-body">
            {!msgs.length && (
              <div className="ask-empty">
                <Sparkles size={26} />
                <p>Hi {name.split(" ")[0]}! Ask me anything about LOS6: who’s playing, the standings, how predictions work, when food is, or Age of Empires tips. English or Urdu, both fine.</p>
              </div>
            )}
            {msgs.map((m, i) => (m.role === "user"
              ? <div key={i} className="ask-user">{m.content}</div>
              : <div key={i} className="ask-bot"><img src="/brand/logo-icon-96.webp" alt="" width={24} height={24} /><div><ChatText text={m.content} /></div></div>))}
            {busy && <div className="ask-bot ask-typing"><img src="/brand/logo-icon-96.webp" alt="" width={24} height={24} /><span><i /><i /><i /></span></div>}
            {err && <p className="error-text small" role="alert">{err}</p>}
            <div ref={end} />
          </div>
          {!busy && (
            <div className="ask-chips">
              {SUGGESTIONS.filter((s) => !msgs.some((m) => m.content === s)).slice(0, 4).map((s) => <button key={s} className="ask-chip" onClick={() => send(s)}>{s}</button>)}
            </div>
          )}
          <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <label htmlFor="ask-in" className="sr-only">Ask Shaheen</label>
            <input id="ask-in" className="input" placeholder="Ask about matches, rules, food…" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoComplete="off" />
            <button className="btn btn-primary btn-icon ask-send" disabled={busy || !text.trim()} aria-label="Send"><Send size={18} /></button>
          </form>
          <p className="ask-note">Answers come from an AI and can be wrong. Check the schedule for anything important.</p>
        </div>
      )}
    </>
  );
}
