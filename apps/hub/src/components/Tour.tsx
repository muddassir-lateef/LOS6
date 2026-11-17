// The first-time tour: a short walk round the dashboard for new crew, one highlighted spot at a
// time (status pill, Waiting for you, Run of show, Next step, Replays, the series timer, Undo,
// Settings, shortcuts). It shows once per person on this browser; Settings or the ? sheet start it again.
// Steps whose spot isn't on screen (e.g. Replays without OBS) are skipped.

import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";

type Step = { find: () => Element | null; title: string; text: string; part?: "air" | "match" };
const byTitle = (t: string) => () => [...document.querySelectorAll(".card")].find((c) => c.querySelector(".card-title")?.textContent?.trim() === t) ?? null;
const button = (re: RegExp) => () => [...document.querySelectorAll(".dash-top button")].find((b) => re.test(b.textContent ?? "") || re.test(b.getAttribute("aria-label") ?? "")) ?? null;

const STEPS: Step[] = [
  { find: () => document.querySelector(".status-pill"), title: "How things are", text: "One pill: All good, “2 to check” or “1 problem”. Click it for the connections, stream health and the Ready for show list. Real problems (a silent mic, overlays offline) get a red pill of their own next to it." },
  { find: button(/Waiting for you/), title: "Waiting for you", text: "Things that need someone: a game to record, crowd photos to approve, an MVP vote to open… Each has a button that takes you there." },
  { find: () => document.querySelector(".ros"), part: "air", title: "Run of show", text: "On time or how many minutes behind the Schedule tab, what’s on now and next, and a heads-up before a break runs over. Running late? “Push back” moves the rest of today (Undo works)." },
  { find: () => document.querySelector(".next-step"), part: "air", title: "Next step", text: "What to press next, and why: Start game 2, Record game 1, End series… Its buttons are the normal ones: big things ask first, and Undo works." },
  { find: byTitle("Replays"), part: "air", title: "Replays", text: "Instant replay 10/20/30 s (R), save a clip (H), ½ speed, the live game in the corner, the clips of each game and Loop." },
  { find: () => document.querySelector(".sc"), part: "match", title: "The series timer", text: "One set of buttons for a set: Start game (opens the line-up; saving it starts the game) → End game → Record game → … → End series. Game 2 can only start once game 1 is recorded." },
  { find: button(/Activity/), title: "Undo", text: "Pressed something by mistake? Undo shows at the bottom for a few seconds, Ctrl+Z takes back the latest, and Recent (top bar, next to Activity) keeps the last 8. Activity shows who changed what on every dashboard." },
  { find: () => document.querySelector(".dash-settings-btn"), title: "Settings", text: "Every switch in one place: event-day mode, ½ speed, the look, your keys, mics follow scenes, the corner, the clock, which features this event uses, and Export everything." },
  { find: button(/Keyboard shortcuts/), title: "Shortcuts and commands", text: "? lists every keyboard shortcut, and Change keys sets your own (a Stream Deck too). Ctrl+K is the command box: type “start game”, “clip 30”, “export”… Copilot does the rest in plain words." },
];

const KEY = (uid: string | null) => `los6.tour.v1.${uid ?? "anon"}`;

export function Tour({ uid, go }: { uid: string | null; go: (part: "air" | "match") => void }) {
  const [i, setI] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);

  const finish = useCallback(() => { setI(null); setBox(null); try { localStorage.setItem(KEY(uid), "done"); } catch {} }, [uid]);
  // first time on this browser for this person: start once the dashboard has settled
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem(KEY(uid)) === "done"; } catch {}
    const t = !seen && uid ? setTimeout(() => setI(0), 2500) : undefined;
    const again = () => { setBox(null); setI(0); };
    addEventListener("los6:tour", again);
    return () => { clearTimeout(t); removeEventListener("los6:tour", again); };
  }, [uid]);

  // find the step's spot (switching the Live part first if needed); skip it if it isn't there
  const move = useCallback((from: number, dir: 1 | -1) => {
    let n = from;
    const tryStep = (tries: number) => {
      if (n < 0 || n >= STEPS.length) return finish();
      const s = STEPS[n];
      if (s.part) go(s.part);
      setTimeout(() => {
        const el = s.find();
        if (!el && tries < 1) return tryStep(tries + 1);
        if (!el) { n += dir; return tryStep(0); }
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setTimeout(() => { setBox(el.getBoundingClientRect()); setI(n); }, 350);
      }, s.part ? 400 : 50);
    };
    tryStep(0);
  }, [go, finish]);
  useEffect(() => { if (i === 0 && !box) move(0, 1); }, [i, box, move]);

  // keep the spot in place when the page scrolls or resizes
  useLayoutEffect(() => {
    if (i === null) return;
    const upd = () => { const el = STEPS[i].find(); if (el) setBox(el.getBoundingClientRect()); };
    addEventListener("resize", upd); addEventListener("scroll", upd, true);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); else if (e.key === "ArrowRight") move(i + 1, 1); else if (e.key === "ArrowLeft" && i > 0) move(i - 1, -1); };
    addEventListener("keydown", k);
    return () => { removeEventListener("resize", upd); removeEventListener("scroll", upd, true); removeEventListener("keydown", k); };
  }, [i, finish, move]);

  if (i === null || !box) return null;
  const s = STEPS[i];
  const pad = 6;
  const below = box.bottom + 220 < innerHeight;
  const left = Math.max(12, Math.min(box.left, innerWidth - 352));
  return (
    <div className="tour" role="dialog" aria-label={`Tour: ${s.title}`}>
      <div className="tour-spot" style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} />
      <div className="tour-card" style={below ? { top: box.bottom + 14, left } : { top: Math.max(12, box.top - 14), left, transform: "translateY(-100%)" }}>
        <div className="tour-head"><b>{s.title}</b><span className="muted xs">{i + 1} of {STEPS.length}</span>
          <button className="btn btn-ghost btn-icon btn-sm" aria-label="End the tour" onClick={finish}><X size={14} /></button></div>
        <p>{s.text}</p>
        <div className="tour-actions">
          <button className="btn btn-sm btn-ghost" onClick={finish}>Skip the tour</button>
          <span className="spacer" />
          {i > 0 && <button className="btn btn-sm" onClick={() => move(i - 1, -1)}><ArrowLeft size={14} /> Back</button>}
          <button className="btn btn-sm btn-primary" onClick={() => (i === STEPS.length - 1 ? finish() : move(i + 1, 1))}>{i === STEPS.length - 1 ? "Done" : <>Next <ArrowRight size={14} /></>}</button>
        </div>
      </div>
    </div>
  );
}
