import { createClient, type Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { isNetError, makeNetFetch } from "./net";
import { appPath, SITE_URL } from "./site";

// Baked in at build time (Vite). Missing on a host = env vars not set before the build.
const SUPABASE_URL: string | undefined = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const MISSING_CONFIG = [!SUPABASE_URL && "VITE_SUPABASE_URL", !SUPABASE_KEY && "VITE_SUPABASE_PUBLISHABLE_KEY"].filter(Boolean) as string[];

// Placeholder values keep the module loadable so the app can explain the problem instead of crashing.
// Its fetch holds changes while the server can't be reached and sends them when it's back (lib/net.ts).
export const supabase = createClient(SUPABASE_URL || "https://missing-config.invalid", SUPABASE_KEY || "missing", {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: makeNetFetch(SUPABASE_URL || "https://missing-config.invalid", SUPABASE_KEY || "missing") },
});

/**
 * spectator: everyone who signs in.
 * crew: the broadcast crew. Everything admins have except users, the event fund (and prizes) and food & stay.
 * admin: everything.
 * The database agrees: is_admin() is true for crew too, is_full_admin() only for admins.
 */
export type Role = "spectator" | "caster" | "crew" | "admin";
/** Admin or crew: gets the dashboard. */
/** The casting manager (role value "caster"), and crew and admins: the casting desk and the phone remote. */
export const isCaster = (p: { role: Role } | null | undefined) => p?.role === "caster" || p?.role === "crew" || p?.role === "admin";
/** What each role is called in the app (the casting manager's role value is "caster"). */
export const ROLE_LABEL: Record<Role, string> = { spectator: "Spectator", caster: "Casting manager", crew: "Broadcast crew", admin: "Admin" };
export const isStaff = (p: { role: Role } | null | undefined) => p?.role === "crew" || p?.role === "admin";
/** Admins only: users, event fund, food & stay. */
export const isFullAdmin = (p: { role: Role } | null | undefined) => p?.role === "admin";
/** The two organisers who keep the event fund (Aqeel and Decade): only they see the Event fund tab and Copilot's
 *  fund tools. Other admins don't. */
export const FUND_KEEPERS: readonly string[] = ["b48173a0-b484-4b18-ab5a-61defa1b2db4", "c8e7f4d3-2fcf-4e09-ac73-9945dbd5aac8"];
export const isFundKeeper = (p: { id?: string | null } | null | undefined) => !!p?.id && FUND_KEEPERS.includes(p.id);

export type Profile = {
  id: string;
  discord_id: string | null;
  username: string | null;
  display_name: string | null;
  nickname?: string | null;       // set by admins; shown instead of the Discord name
  avatar_url: string | null;
  role: Role;
  last_sign_in_at?: string | null;
};

export type Auth = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  error: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Reads the profile again (e.g. after an invite link changed the role). */
  refreshProfile: () => Promise<void>;
};

export function useAuth(): Auth {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Errors from Discord/Supabase come back on the redirect URL.
  useEffect(() => {
    const q = new URLSearchParams(location.search + location.hash.replace(/^#/, "&"));
    const e = q.get("error_description") || q.get("error");
    if (e) {
      setError(e.replace(/\+/g, " "));
      history.replaceState(null, "", location.pathname);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_IN") {
        try {
          const back = sessionStorage.getItem("los6.returnTo");
          sessionStorage.removeItem("los6.returnTo");
          if (back && back !== "/" && back.startsWith("/")) {
            // a page with its own bundle (e.g. /remote) needs a real load; the dashboard's tabs (/#…) don't
            if (back.replace(/^\/los6(?=\/|$)/i, "").split(/[?#]/)[0].replace(/^$/, "/") !== "/" && appPath() === "/") location.replace(back);
            else history.replaceState(null, "", back);
          }
        } catch {}
      }
      setSession(s);
      if (!s) {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    (async () => {
      // The profile row is created by a trigger on sign-up; retry briefly in case we beat it.
      // A connection blip (venue wifi) is waited out too: 1 s, 2 s, 4 s, 8 s ... (about 30 s in all).
      for (let i = 0, blips = 0; i < 5 && !cancelled; ) {
        const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
        if (error) {
          if (isNetError(error) && blips < 6) {
            await new Promise((r) => setTimeout(r, Math.min(8000, 1000 * 2 ** blips++)));
            continue;
          }
          setError(error.message);
          break;
        }
        if (data) {
          setProfile(data as Profile);
          break;
        }
        i++;
        await new Promise((r) => setTimeout(r, 400));
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // A role change (an admin in Users, an invite link, Copilot) reaches the open app at once: no reload.
  // Realtime only tells each person about their own row (RLS); a reconnect reads it again.
  const refreshProfile = useCallback(async () => {
    if (!uid) return;
    const { data } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (data) setProfile(data as Profile);
  }, [uid]);
  useEffect(() => {
    if (!uid) return;
    let first = true;
    const ch = supabase.channel("my-profile-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${uid}` },
        (e) => setProfile((p) => (p ? { ...p, ...(e.new as Partial<Profile>) } : p)))
      .subscribe((s) => { if (s === "SUBSCRIBED") { if (!first) void refreshProfile(); first = false; } });
    return () => { supabase.removeChannel(ch); };
  }, [uid, refreshProfile]);

  const signIn = useCallback(async () => {
    setError(null);
    try { sessionStorage.setItem("los6.returnTo", location.pathname + location.search + location.hash); } catch {}
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      // Always come back to the site root: Supabase only accepts redirect URLs on its
      // allow-list and silently falls back to the project's Site URL (localhost in dev)
      // for anything else, e.g. a deep path or a Vercel preview address.
      // The page the person started from is restored after login.
      options: { redirectTo: SITE_URL + "/" },
    });
    if (error) setError(error.message);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return { loading, session, profile, error, signIn, signOut, refreshProfile };
}

/** Names made only of spaces or invisible characters don't count. */
const real = (s?: string | null) => (s && /[\p{L}\p{N}]/u.test(s) ? s.trim() : null);
export const displayName = (p: Pick<Profile, "username" | "display_name" | "nickname"> | null) =>
  real(p?.nickname) ?? real(p?.display_name) ?? real(p?.username?.replace(/#0$/, "")) ?? "Unknown";
