import { useState } from "react";
import { MotionRoot } from "./components/Motion";
import { PaperBackdrop } from "./components/Paper";
import { isCaster, isStaff, MISSING_CONFIG, useAuth } from "./lib/auth";
import { CastingPage } from "./pages/Casting";
import { useMyRegistration } from "./lib/registration";
import { Control } from "./pages/Control";
import { ConfigError, Loading, Login, NoAccess } from "./pages/Portal";
import { Register } from "./pages/Register";
import { Spectator } from "./pages/Spectator";
import { appPath } from "./lib/site";

/**
 * Signed out → login. Admin → broadcast dashboard. Crew → the same dashboard minus users, event fund and food & stay.
 * Casters → like everyone else, plus /casting (the casting desk) and /remote.
 * Everyone else → sign-up form the first time, then the spectator app.
 */
export function App() {
  return (
    <MotionRoot>
      <PaperBackdrop />
      <AppInner />
    </MotionRoot>
  );
}

function AppInner() {
  const auth = useAuth();
  const my = useMyRegistration(auth.profile?.id);
  const [editing, setEditing] = useState(() => location.hash === "#register");

  if (MISSING_CONFIG.length) return <ConfigError missing={MISSING_CONFIG} />;
  if (auth.loading) return <Loading />;
  if (!auth.session) return <Login auth={auth} />;
  if (!auth.profile) return <NoAccess auth={auth} />;

  // the casting desk: the casting manager, crew and admins
  if (appPath().startsWith("/casting") && isCaster(auth.profile)) return <CastingPage auth={auth} />;
  const wantsSpectator = appPath().startsWith("/spectator");
  // Crew are treated like admins here: straight to the dashboard, sign-up optional.
  const isAdmin = isStaff(auth.profile);
  if (isAdmin && !wantsSpectator && !editing) return <Control auth={auth} reg={my.reg} onEditRegistration={() => setEditing(true)} />;

  if (my.reg === undefined) return <Loading />;
  const closeForm = () => {
    setEditing(false);
    if (location.hash === "#register") history.replaceState(null, "", location.pathname);
  };
  // Admins aren't forced through sign-up, but can fill it in (e.g. if they're also playing).
  if (editing || (!my.reg && !isAdmin)) {
    return (
      <Register
        auth={auth}
        existing={my.reg}
        onSave={async (d) => {
          await my.save(d);
          closeForm();
        }}
        onCancel={my.reg || isAdmin ? closeForm : undefined}
      />
    );
  }
  return <Spectator auth={auth} reg={my.reg} onEditRegistration={() => setEditing(true)} />;
}
