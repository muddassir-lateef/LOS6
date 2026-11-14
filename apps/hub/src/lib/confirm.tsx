// The app's own "are you sure?" dialog, instead of the browser's confirm() box: styled like the
// app, says plainly what will happen, Enter / Esc work, and the big button says what it does
// ("Delete", "End stream"…). It mounts itself on first use, so any page can call it.
//
//   if (!(await ask("Delete the poll?"))) return;

import { AlertTriangle, HelpCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import "./confirm.css";

type Opts = { title?: string; ok?: string; cancel?: string; danger?: boolean };
type Req = Opts & { message: string; resolve: (v: boolean) => void };

let root: Root | null = null;
const queue: Req[] = [];

/** Words a message can start with that name the action, used for the button ("Delete", "Reset"…). */
const VERBS = ["Delete", "Reset", "Clear", "Forget", "Replace", "Publish", "Hide", "Lock", "Unlock", "Restart", "Reopen", "Crown", "Change", "Make", "Remove", "Rebuild"];
const DANGER = /^(Delete|Reset|Clear|Forget|Replace|End the stream|Take back|Remove|Move everyone)/;

function guess(message: string): Opts {
  const first = message.trim().split(/[\s?:,]/)[0];
  if (/^End the stream/.test(message)) return { ok: "End stream", danger: true };
  if (/^Go live/.test(message)) return { ok: "Go live" };
  if (/^Stop recording/.test(message)) return { ok: "Stop recording", danger: true };
  if (/^Take back/.test(message)) return { ok: "Take it back", danger: true };
  if (/^Pay out/.test(message)) return { ok: "Pay out" };
  return { ok: VERBS.includes(first) ? first : "Go ahead", danger: DANGER.test(message) };
}

export function ask(message: string, opts: Opts = {}): Promise<boolean> {
  return new Promise((resolve) => {
    queue.push({ ...guess(message), ...opts, message, resolve });
    render();
  });
}

function render() {
  if (typeof document === "undefined") return;
  if (!root) {
    const el = document.createElement("div");
    el.id = "los6-confirm";
    document.body.appendChild(el);
    root = createRoot(el);
  }
  const r = queue[0];
  root.render(r ? <Dialog key={queue.length + r.message} req={r} /> : null);
}

function Dialog({ req }: { req: Req }) {
  const okRef = useRef<HTMLButtonElement>(null);
  const done = (v: boolean) => { queue.shift(); req.resolve(v); render(); };
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); done(false); }
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [first, ...rest] = req.message.split(/\n\n+/);
  return (
    <div className="cfm-back" onMouseDown={(e) => e.target === e.currentTarget && done(false)}>
      <div className={`cfm${req.danger ? " is-danger" : ""}`} role="alertdialog" aria-modal="true" aria-labelledby="cfm-t" aria-describedby="cfm-d">
        <div className="cfm-icon">{req.danger ? <AlertTriangle size={20} /> : <HelpCircle size={20} />}</div>
        <div className="cfm-body">
          <h2 id="cfm-t">{req.title ?? first}</h2>
          <div id="cfm-d">
            {(req.title ? [first, ...rest] : rest).map((p, i) => <p key={i}>{p}</p>)}
          </div>
          <div className="cfm-actions">
            <button className="cfm-btn" onClick={() => done(false)}>{req.cancel ?? "Cancel"}</button>
            <button ref={okRef} className={`cfm-btn ${req.danger ? "is-danger" : "is-ok"}`} onClick={() => done(true)}>{req.ok}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
