import { useAuth } from "./lib/auth";
import { Control } from "./pages/Control";
import { Loading, Login, NoAccess, Spectator } from "./pages/Portal";

/** Signed out → login. Admin → broadcast dashboard. Everyone else → spectator page. */
export function App() {
  const auth = useAuth();
  if (auth.loading) return <Loading />;
  if (!auth.session) return <Login auth={auth} />;
  if (!auth.profile) return <NoAccess auth={auth} />;
  const wantsSpectator = location.pathname.startsWith("/spectator");
  if (auth.profile.role === "admin" && !wantsSpectator) return <Control auth={auth} />;
  return <Spectator auth={auth} />;
}
