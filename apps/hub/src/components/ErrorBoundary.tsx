// Keeps one broken part from taking the whole page down.
//
//   page     the whole app: a short "something went wrong" with Try again / Reload
//   panel    one tab or panel: the rest of the page (and the dashboard's automations, replays and OBS
//            link, which live outside the tabs) keeps working
//   silent   overlays and TV screens: nothing broken ever shows on stream; it shows nothing and tries
//            again by itself a few seconds later (5 s, 10 s, 20 s ... at most every minute)
//
// A part that failed to load because the site was deployed again reloads the page once (lib/lazyRetry.ts).

import { Component, type ReactNode } from "react";
import { isChunkError, reloadForNewFiles, reloadFresh } from "../lib/lazyRetry";

type Props = { mode?: "page" | "panel" | "silent"; children: ReactNode; /** what this is, for the message and the console */ name?: string };
type State = { error: Error | null; tries: number };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, tries: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error(`[${this.props.name ?? "page"}]`, error, info.componentStack);
    if (isChunkError(error) && navigator.onLine !== false && reloadForNewFiles(error)) return;
    if (this.props.mode === "silent") {
      const ms = Math.min(60_000, 5000 * 2 ** this.state.tries);
      this.timer = setTimeout(() => this.setState((s) => ({ error: null, tries: s.tries + 1 })), ms);
    }
  }

  componentWillUnmount() {
    if (this.timer) clearTimeout(this.timer);
  }

  // a part that failed to download stays failed in React's cache: only a fresh page gets it again
  private retry = () => (isChunkError(this.state.error) ? void reloadFresh(this.state.error) : this.setState((s) => ({ error: null, tries: s.tries + 1 })));

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const mode = this.props.mode ?? "panel";
    if (mode === "silent") return null;
    const offline = navigator.onLine === false || isChunkError(error);
    const text = offline
      ? "This part couldn’t be loaded. Check the connection, then try again."
      : `${this.props.name ? `${this.props.name} hit a problem` : "Something went wrong"}. Trying again usually fixes it.`;
    if (mode === "panel") {
      return (
        <div className="card card-pad" role="alert" style={{ display: "grid", gap: 10, justifyItems: "start" }}>
          <b>{text}</b>
          <span className="muted small mono" style={{ overflowWrap: "anywhere" }}>{error.message}</span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary btn-sm" onClick={this.retry}>Try again</button>
            <button className="btn btn-sm" onClick={() => void reloadFresh(this.state.error)}>Reload the page</button>
          </span>
        </div>
      );
    }
    // the whole page: plain styles, since the theme's CSS may be what failed to load
    return (
      <div role="alert" style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: 16, background: "#140e0a", color: "#f4eee2", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 420, display: "grid", gap: 12, textAlign: "center" }}>
          <b style={{ fontSize: 18 }}>{text}</b>
          <span style={{ opacity: 0.6, fontSize: 12, overflowWrap: "anywhere" }}>{error.message}</span>
          <span style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={this.retry} style={btn}>Try again</button>
            <button onClick={() => void reloadFresh(this.state.error)} style={{ ...btn, background: "#e0b27a", color: "#140e0a" }}>Reload the page</button>
          </span>
        </div>
      </div>
    );
  }
}

const btn = { padding: "10px 18px", borderRadius: 8, border: "1px solid #6b5a48", background: "transparent", color: "inherit", font: "inherit", fontWeight: 600, cursor: "pointer" } as const;
