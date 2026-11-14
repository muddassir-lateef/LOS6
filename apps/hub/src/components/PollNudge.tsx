// On pages people read without signing in (schedule & results, recap): when a poll or prediction is
// open, a slim bar says so and links to the app, where the vote pops up (Spectator → PollPopup).
import { Vote, X } from "lucide-react";
import { useEffect, useState } from "react";
import { pollOpen, usePolls } from "../lib/series";
import { serverNow } from "../lib/serverTime";

export function PollNudge() {
  const polls = usePolls() ?? [];
  const [now, setNow] = useState(serverNow());
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 5000); return () => clearInterval(t); }, []);
  const p = polls.find((x) => pollOpen(x, now));
  if (!p || hidden === p.id) return null;
  return (
    <div className="poll-nudge" role="status">
      <Vote size={16} />
      <span><b>{p.kind === "predict" ? "Prediction open" : "Poll open"}:</b> {p.question}</span>
      <a className="btn btn-sm btn-primary" href="/">Vote in the app</a>
      <button className="btn btn-ghost btn-icon btn-sm" aria-label="Hide" onClick={() => setHidden(p.id)}><X size={14} /></button>
    </div>
  );
}
