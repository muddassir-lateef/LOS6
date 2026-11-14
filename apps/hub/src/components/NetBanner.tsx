// "Connection lost" banner (lib/net.ts): while the server can't be reached it says so, and that
// changes are held, not lost; when it's back it says how many went through. OBS and the stream
// don't need it: they keep running on the PC.

import { CloudOff, Wifi } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { netState, subscribeNet } from "../lib/net";
import { useTick } from "../lib/meters";

export function NetBanner({ obsNote = false }: { obsNote?: boolean }) {
  const s = useSyncExternalStore(subscribeNet, netState);
  useTick(15_000);
  // "Back online" shows for a few seconds; s.sent counts the held changes as they go through
  const [back, setBack] = useState(false);
  const was = useRef(s.online);
  useEffect(() => {
    const came = !was.current && s.online;
    was.current = s.online;
    if (!came) return;
    setBack(true);
    const t = setTimeout(() => setBack(false), 6000);
    return () => clearTimeout(t);
  }, [s.online]);

  if (s.online && !back) return null;
  if (s.online) return (
    <div className="net is-back" role="status"><Wifi size={15} /> Back online{s.sent ? `: ${s.sent} held change${s.sent === 1 ? "" : "s"} sent` : ""}{s.held ? ` (${s.held} still going)` : ""}.</div>
  );
  const mins = s.since ? Math.floor((Date.now() - s.since) / 60_000) : 0;
  return (
    <div className="net" role="alert">
      <CloudOff size={15} />
      <span><b>Offline</b>{mins ? ` for ${mins} min` : ""}: no connection to the server. Changes you make are held and sent when it’s back{s.held ? ` (${s.held} waiting)` : ""}.{obsNote ? " OBS and the stream keep running." : ""}</span>
      <span className="net-dot" aria-hidden />
    </div>
  );
}
