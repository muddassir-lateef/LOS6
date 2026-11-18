// The help wiki's front door: "I'm a…". Each role has a Start here page and the few pages it needs,
// in reading order. The app remembers the signed-in person's role on this browser, so /help (no
// sign-in) opens on their own section. Pure, apart from the localStorage helpers (guarded).

export type HelpRole = "spectator" | "player" | "casting" | "crew" | "organiser";

export const HELP_ROLES: { id: HelpRole; label: string; hint: string; start: string; pages: string[] }[] = [
  { id: "spectator", label: "Spectator", hint: "Follow the matches, predict with Indy Coins, vote, share photos", start: "start", pages: ["predictions", "polls", "photos", "faq"] },
  { id: "player", label: "Player or captain", hint: "Your team, where to be, the draft, the rules", start: "players", pages: ["captains", "start", "predictions", "faq"] },
  { id: "casting", label: "Casting manager or caster", hint: "Who casts what, the desk, the tablet, the phone remote", start: "casting", pages: ["roles", "faq"] },
  { id: "crew", label: "Broadcast crew", hint: "The dashboard, running a match, replays, the TVs", start: "crew-job", pages: ["crew-morning", "dashboard", "match", "on-air", "trouble", "rules"] },
  { id: "organiser", label: "Organiser", hint: "Getting people in, the runbook, the referee, the awards", start: "org-people", pages: ["org-before", "org-test-day", "org-morning", "org-showmatch", "org-referee", "org-awards", "org-after"] },
];

/** The crew guide in two parts: read once before day 1, then the pages to keep open on the day. */
export const CREW_PARTS: { title: string; hint: string; slugs: string[] }[] = [
  { title: "Read once, before day 1", hint: "About 15 minutes.", slugs: ["crew-job", "dashboard", "rules", "roles", "copilot", "people"] },
  { title: "On the day", hint: "Keep it open; every card's ? opens its page too.", slugs: ["crew-morning", "match", "on-air", "graphics", "polls-crew", "media", "trouble"] },
];

const KEY = "los6.helpRole";

/** The app tells the wiki who this is (role, and player or spectator). */
export function rememberHelpRole(role: string, attendAs?: string | null) {
  const r: HelpRole = role === "admin" ? "organiser" : role === "crew" ? "crew" : role === "caster" ? "casting" : attendAs === "player" ? "player" : "spectator";
  try { localStorage.setItem(KEY, r); } catch {}
}
export function rememberedHelpRole(): HelpRole | null {
  try {
    const r = localStorage.getItem(KEY);
    return HELP_ROLES.some((x) => x.id === r) ? (r as HelpRole) : null;
  } catch { return null; }
}
export function chooseHelpRole(r: HelpRole) { try { localStorage.setItem(KEY, r); } catch {} }
