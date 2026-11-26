import { LogOut } from "lucide-react";
import { useState } from "react";
import { Crest, Logo } from "../components/Brand";
import { displayName, type Auth, ROLE_LABEL } from "../lib/auth";
import { useTheme } from "../lib/theme";
import "../styles/theme.css";
import "./portal.css";
import { motion } from "../components/Motion";
import { INVITE_ROLE, pendingInvite, useInviteInfo } from "../lib/invites";
import { useFace } from "../lib/faces";

/** A round picture: their uploaded photo if they have one (Teams → People), else the Discord picture, else the first letter. */
export function Avatar({ url, name, size = 32, id }: { url: string | null | undefined; name: string; size?: number; id?: string | null }) {
  // an old Discord picture can stop loading: show the first letter instead of a broken image
  const [bad, setBad] = useState<string | null>(null);
  const face = useFace({ url, name, id });
  if (face && bad !== face) return <img className="avatar avatar-photo" src={face} alt="" width={size} height={size} onError={() => setBad(face)} />;
  return url && bad !== url ? (
    <img className="avatar" src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBad(url)} />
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
          <small>{auth.profile ? ROLE_LABEL[auth.profile.role] : ""}</small>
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
      <span className="hero-skyline" aria-hidden="true" />
      <motion.img
        className="hero-falcon" src="/brand/falcon-flight-480.webp" alt="" aria-hidden="true"
        initial={{ x: "110vw", y: 0, opacity: 0 }}
        animate={{ x: "-40vw", y: [0, -26, -6, -34], opacity: [0, 0.9, 0.9, 0] }}
        transition={{ duration: 28, repeat: Infinity, ease: "linear", delay: 1.2, repeatDelay: 6 }}
      />
      {children}
    </main>
  );
}

export function Login({ auth }: { auth: Auth }) {
  return (
    <HeroShell>
      <motion.div className="login-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <Corners />
        <motion.div initial={{ opacity: 0, scale: 0.85, rotate: -4 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ delay: 0.15, type: "spring", stiffness: 220, damping: 16 }}>
          <Logo width={190} />
        </motion.div>
        <h1 className="sr-only">League of Shaheens VI</h1>
        <p className="login-tag">17–20 December 2026 · Lahore</p>
        <InviteLine />
        <span className="ornament" />
        <p className="login-place">Lahore · Age of Empires Pakistan · 3v3 LAN</p>
        <ul className="login-perks">
          <li>Follow every match live</li>
          <li>Bet Indy Coins on the games</li>
          <li>Vote in polls and climb the leaderboard</li>
        </ul>
        <button className="btn btn-lg btn-block discord-btn" onClick={auth.signIn}>
          <DiscordMark />
          Continue with Discord
        </button>
        {auth.error && <p className="error-text small" role="alert">{auth.error}</p>}
        <details className="login-help">
          <summary>Can’t remember your Discord login?</summary>
          <ol>
            <li>Open the <b>Discord app</b> on your phone (you’re probably still logged in there).</li>
            <li>Tap your profile picture → <b>Account</b>. Your <b>email</b> and username are shown there.</li>
            <li>Come back, press <b>Continue with Discord</b>, enter that email and tap <b>Forgot your password?</b> Discord emails you a reset link.</li>
          </ol>
          <p><b>Signed up before? The easy way:</b> ask an admin for your <b>sign-in QR code</b>. Scan it with your phone camera and you're in your own account, no Discord needed.</p>
        </details>
        <p className="muted xs">We only use your Discord name and avatar.</p>
        <a className="xs" href="/guide">Event info, rules and what to bring (no sign-in needed)</a>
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
        <Corners />
        <Crest size={48} />
        <h1 className="display login-title small-title">Setup needed</h1>
        <p className="login-place">This build was made without its Supabase settings:</p>
        <p className="mono small" style={{ color: "var(--accent-text)" }}>{missing.join(", ")}</p>
        <p className="muted xs">Add them as environment variables on the host (e.g. Vercel → Settings → Environment Variables), then redeploy.</p>
      </div>
    </HeroShell>
  );
}

export function NoAccess({ auth }: { auth: Auth }) {
  return (
    <HeroShell>
      <div className="login-card">
        <Corners />
        <Crest size={48} />
        <h1 className="display login-title small-title">Something went wrong</h1>
        <p className="error-text small">{auth.error ?? "Your profile couldn’t be loaded."}</p>
        <button className="btn btn-primary btn-block" onClick={() => location.reload()}>Try again</button>
        <button className="btn btn-block" onClick={auth.signOut}>Sign out and try again</button>
      </div>
    </HeroShell>
  );
}

/** Came with an invite link: which role it gives, or why it won't work (used, expired). */
function InviteLine() {
  const code = pendingInvite();
  const info = useInviteInfo(code);
  if (!code || !info) return null;
  if (info.status === "ok" && info.role)
    return <p className="login-invite" role="status">You’re invited as <b>{INVITE_ROLE[info.role].toLowerCase()}</b>. Continue with Discord to join: nothing else to fill in.</p>;
  const why = info.status === "used" ? "has already been used" : info.status === "expired" ? "has expired" : "isn’t valid";
  return <p className="login-invite is-bad" role="alert">This invite link {why}. Ask the organiser for a new one, or sign in as usual.</p>;
}

/** Gold manuscript corner ornaments for a card. */
function Corners() {
  return (
    <>
      {(["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((c) => (
        <span key={c} className={`card-corner card-corner-${c}`} aria-hidden="true" />
      ))}
    </>
  );
}

function DiscordMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.9-9.7-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}
