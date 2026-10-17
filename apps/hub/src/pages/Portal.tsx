import { displayName, type Auth } from "../lib/auth";
import { useHubState } from "../lib/state";
import "./control.css";
import "./portal.css";

export function Avatar({ url, name, size = 32 }: { url: string | null | undefined; name: string; size?: number }) {
  return url ? (
    <img className="avatar" src={url} alt="" width={size} height={size} />
  ) : (
    <span className="avatar avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function UserMenu({ auth }: { auth: Auth }) {
  const name = displayName(auth.profile);
  return (
    <span className="user-menu">
      <Avatar url={auth.profile?.avatar_url} name={name} size={28} />
      <span className="user-name">
        {name}
        <small>{auth.profile?.role}</small>
      </span>
      <button onClick={auth.signOut}>Sign out</button>
    </span>
  );
}

export function Login({ auth }: { auth: Auth }) {
  return (
    <main className="login">
      <div className="login-card">
        <div className="login-brand">LOS6</div>
        <p className="login-tag">Age of Empires II · 4v4 LAN</p>
        <button className="discord-btn" onClick={auth.signIn}>
          <DiscordMark />
          Continue with Discord
        </button>
        {auth.error && <p className="error small login-error">{auth.error}</p>}
        <p className="muted small">We only read your Discord name and avatar.</p>
      </div>
    </main>
  );
}

export function Loading() {
  return (
    <main className="login">
      <div className="login-brand pulse">LOS6</div>
    </main>
  );
}

export function Spectator({ auth }: { auth: Auth }) {
  const { state, connected } = useHubState();
  const s = state.scoreboard;
  const name = displayName(auth.profile);
  return (
    <div className="app portal">
      <header className="top">
        <span className="brand">LOS6</span>
        {auth.profile?.role === "admin" && <a href="/"><button>← Broadcast dashboard</button></a>}
        <span className="spacer" />
        <UserMenu auth={auth} />
      </header>

      <section className="panel hello">
        <Avatar url={auth.profile?.avatar_url} name={name} size={56} />
        <div>
          <h1>Welcome, {name}</h1>
          <p className="muted">You’re in as a spectator. Follow the matches here; predictions and Indie Coin are coming soon.</p>
        </div>
      </section>

      <section className="panel">
        <h2>
          Now playing
          <span className="hint"><span className={`dot ${connected ? "ok" : "bad"}`} style={{ display: "inline-block" }} /> {connected ? "live" : "offline"}</span>
        </h2>
        <div className="match">
          <div className="match-team" style={{ ["--c" as any]: s.colorA }}>
            <span className="match-name">{s.teamA}</span>
            <span className="match-score">{s.scoreA}</span>
          </div>
          <div className="match-mid">
            <span className="muted small">{s.title}</span>
            <span className="match-vs">vs</span>
            <span className="muted small">Best of {s.bestOf}</span>
          </div>
          <div className="match-team b" style={{ ["--c" as any]: s.colorB }}>
            <span className="match-score">{s.scoreB}</span>
            <span className="match-name">{s.teamB}</span>
          </div>
        </div>
      </section>
    </div>
  );
}

export function NoAccess({ auth }: { auth: Auth }) {
  return (
    <main className="login">
      <div className="login-card">
        <div className="login-brand">LOS6</div>
        <p className="error">{auth.error ?? "Your profile couldn’t be loaded."}</p>
        <button onClick={auth.signOut}>Sign out</button>
      </div>
    </main>
  );
}

function DiscordMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.9-9.7-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}
