import { LogOut } from "lucide-react";
import { Crest } from "../components/Brand";
import { displayName, type Auth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import "../styles/theme.css";
import "./portal.css";
import { motion } from "../components/Motion";

export function Avatar({ url, name, size = 32 }: { url: string | null | undefined; name: string; size?: number }) {
  return url ? (
    <img className="avatar" src={url} alt="" width={size} height={size} />
  ) : (
    <span className="avatar avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function UserMenu({ auth, compact }: { auth: Auth; compact?: boolean }) {
  const name = displayName(auth.profile);
  return (
    <span className="user-menu">
      <Avatar url={auth.profile?.avatar_url} name={name} size={32} />
      {!compact && (
        <span className="user-name">
          {name}
          <small>{auth.profile?.role}</small>
        </span>
      )}
      <button className="btn btn-ghost btn-icon btn-sm" onClick={auth.signOut} title="Sign out" aria-label="Sign out">
        <LogOut size={16} />
      </button>
    </span>
  );
}

function HeroShell({ children }: { children: React.ReactNode }) {
  useTheme(); // apply saved theme before the app shell mounts
  return (
    <main className="hero-shell">
      <picture className="hero-bg" aria-hidden="true">
        <source media="(max-width: 700px)" srcSet="/img/hero-sm.webp" />
        <img src="/img/hero.webp" alt="" />
      </picture>
      <div className="hero-scrim" aria-hidden="true" />
      {children}
    </main>
  );
}

export function Login({ auth }: { auth: Auth }) {
  return (
    <HeroShell>
      <motion.div className="login-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <Crest size={64} />
        <h1 className="display login-title">LOS6</h1>
        <p className="login-tag">League of Shaheens · Season 6</p>
        <p className="login-place">Lahore · Age of Empires Pakistan · 4v4 LAN</p>
        <ul className="login-perks">
          <li>Follow every match live</li>
          <li>Bet Indie Coins on the games</li>
          <li>Vote in polls and climb the leaderboard</li>
        </ul>
        <button className="btn btn-lg btn-block discord-btn" onClick={auth.signIn}>
          <DiscordMark />
          Continue with Discord
        </button>
        {auth.error && <p className="error-text small" role="alert">{auth.error}</p>}
        <p className="muted xs">We only use your Discord name and avatar.</p>
      </motion.div>
    </HeroShell>
  );
}

export function Loading() {
  return (
    <HeroShell>
      <div className="loading-mark" role="status" aria-label="Loading">
        <Crest size={56} />
      </div>
    </HeroShell>
  );
}

/** Shown when the build has no Supabase settings (e.g. env vars not set on the host). */
export function ConfigError({ missing }: { missing: string[] }) {
  return (
    <HeroShell>
      <div className="login-card">
        <Crest size={48} />
        <h1 className="display login-title small-title">Setup needed</h1>
        <p className="login-place">This build was made without its Supabase settings:</p>
        <p className="mono small" style={{ color: "#f0c874" }}>{missing.join(", ")}</p>
        <p className="muted xs">Add them as environment variables on the host (e.g. Vercel → Settings → Environment Variables), then redeploy.</p>
      </div>
    </HeroShell>
  );
}

export function NoAccess({ auth }: { auth: Auth }) {
  return (
    <HeroShell>
      <div className="login-card">
        <Crest size={48} />
        <h1 className="display login-title small-title">Something went wrong</h1>
        <p className="error-text small">{auth.error ?? "Your profile couldn’t be loaded."}</p>
        <button className="btn btn-block" onClick={auth.signOut}>Sign out and try again</button>
      </div>
    </HeroShell>
  );
}

function DiscordMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.9-9.7-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}
