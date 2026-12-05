import { Suspense, useEffect, useState } from "react";
import { MotionRoot } from "./components/Motion";
import { PaperBackdrop } from "./components/Paper";
import { isCaster, isStaff, MISSING_CONFIG, useAuth, type Auth, type Profile } from "./lib/auth";
import { useMyRegistration } from "./lib/registration";
import { ConfigError, Loading, Login, NoAccess } from "./pages/Portal";
import { appPath } from "./lib/site";
import { lazyNamed } from "./lib/lazyRetry";
import { forgetInvite, INVITE_ROLE, pendingInvite, redeemInvite, takeInviteFromUrl } from "./lib/invites";
import { rememberHelpRole } from "./help/roles";
import { InviteNotice } from "./components/InviteNotice";

// an invite link (?invite=…) is kept through the Discord sign-in (lib/invites.ts)
takeInviteFromUrl();

// Each screen is its own download: a spectator's phone never loads the crew dashboard, and the other way round.
const Control = lazyNamed(() => import("./pages/Control"), "Control");
const Spectator = lazyNamed(() => import("./pages/Spectator"), "Spectator");
const CastingPage = lazyNamed(() => import("./pages/Casting"), "CastingPage");
const Register = lazyNamed(() => import("./pages/Register"), "Register");
const ScoutPage = lazyNamed(() => import("./pages/Scout"), "ScoutPage");
const FantasyPage = lazyNamed(() => import("./pages/Fantasy"), "FantasyPage");
const TeamRoomPage = lazyNamed(() => import("./pages/TeamRoom"), "TeamRoomPage");

/**
 * Signed out → login. Admin → broadcast dashboard. Crew → the same dashboard minus users, event fund and food & stay.
 * Casters → like everyone else, plus /casting (the casting desk) and /remote. The sign-up form is optional for them.
 * Everyone else → sign-up form the first time, then the spectator app.
 * Someone who came with an invite link gets its role first (no form, no reload), then lands as above.
 */
export function App() {
  return (
    <MotionRoot>
      <PaperBackdrop />
      <Suspense fallback={<Loading />}>
        <AppInner />
      </Suspense>
    </MotionRoot>
  );
}

function AppInner() {
  const auth = useAuth();
  const my = useMyRegistration(auth.profile?.id);
  const [editing, setEditing] = useState(() => location.hash === "#register");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [redeeming, setRedeeming] = useState(() => !!pendingInvite());
  const uid = auth.profile?.id;
  // signed in with an invite waiting: apply it, then show the screen for the new role
  useEffect(() => {
    const code = pendingInvite();
    if (!uid || !code) { if (!code) setRedeeming(false); return; }
    redeemInvite(code)
      .then(async (role) => {
        await auth.refreshProfile();
        setNote({ ok: true, text: role === "spectator" ? "You're signed in." : `Welcome! You're in as ${INVITE_ROLE[role].toLowerCase()}.` });
      })
      .catch((e: Error) => setNote({ ok: false, text: e.message }))
      .finally(() => { forgetInvite(); setRedeeming(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);
  // the help wiki (no sign-in) opens on this person's own section
  useEffect(() => { if (auth.profile) rememberHelpRole(auth.profile.role, my.reg?.attend_as); }, [auth.profile, my.reg?.attend_as]);

  if (MISSING_CONFIG.length) return <ConfigError missing={MISSING_CONFIG} />;
  if (auth.loading) return <Loading />;
  if (!auth.session) return <Login auth={auth} />;
  if (!auth.profile) return <NoAccess auth={auth} />;
  if (redeeming) return <Loading />;
  return (
    <>
      <Screen auth={auth as Auth & { profile: Profile }} my={my} editing={editing} setEditing={setEditing} />
      {note && <InviteNotice ok={note.ok} text={note.text} onClose={() => setNote(null)} />}
    </>
  );
}

function Screen({ auth, my, editing, setEditing }: { auth: Auth & { profile: Profile }; my: ReturnType<typeof useMyRegistration>; editing: boolean; setEditing: (v: boolean) => void }) {
  // the casting desk: the casting manager, crew and admins
  if (appPath().startsWith("/casting") && isCaster(auth.profile)) return <CastingPage auth={auth} />;
  // the Crowd Scouting Report: anyone signed in, crew too
  if (appPath().startsWith("/scout")) return <ScoutPage auth={auth} />;
  // the fantasy league: anyone signed in
  if (appPath().startsWith("/fantasy")) return <FantasyPage auth={auth} />;
  // a team's own room: its next match, intel on its opponents, its private notes and plans (players of the teams; staff preview)
  if (appPath().startsWith("/team-room")) return <TeamRoomPage auth={auth} />;
  const wantsSpectator = appPath().startsWith("/spectator");
  // Crew are treated like admins here: straight to the dashboard, sign-up optional.
  const isAdmin = isStaff(auth.profile);
  if (isAdmin && !wantsSpectator && !editing) return <Control auth={auth} reg={my.reg} onEditRegistration={() => setEditing(true)} />;

  if (my.reg === undefined) return <Loading />;
  const closeForm = () => {
    setEditing(false);
    if (location.hash === "#register") history.replaceState(null, "", location.pathname);
  };
  // Admins, crew and casting managers aren't forced through sign-up, but can fill it in (e.g. if they're also playing).
  const mustSignUp = auth.profile.role === "spectator";
  if (editing || (!my.reg && mustSignUp)) {
    return (
      <Register
        auth={auth}
        existing={my.reg}
        onSave={async (d) => {
          await my.save(d);
          closeForm();
        }}
        onCancel={my.reg || !mustSignUp ? closeForm : undefined}
      />
    );
  }
  return <Spectator auth={auth} reg={my.reg} onEditRegistration={() => setEditing(true)} />;
}
