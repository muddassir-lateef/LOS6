// Team logos (brand-raw 62–73, keyed to /brand/teams/). Picked by the city in the
// team's name, so "Lahore Samurai" gets the Lahore logo wherever the name shows up
// (builder, player app, scoreboard, broadcast scenes) without storing anything extra.

const CITIES = ["lahore", "quetta", "multan", "islamabad", "karachi", "peshawar"] as const;

/** emblem: the shield without text (small sizes, next to a name); badge: with the name banner. */
export function teamLogo(name: string | null | undefined, kind: "emblem" | "badge" = "emblem"): string | null {
  const n = (name ?? "").toLowerCase();
  const city = CITIES.find((c) => n.includes(c));
  return city ? `/brand/teams/${city}${kind === "badge" ? "-badge" : ""}.webp` : null;
}

/** The team's crest as an <img>, or nothing for a team without one. */
export function TeamCrest({ name, kind = "emblem", className, size }: { name: string | null | undefined; kind?: "emblem" | "badge"; className?: string; size?: number }) {
  const src = teamLogo(name, kind);
  return src ? <img className={className} src={src} alt="" style={size ? { height: size, width: "auto" } : undefined} /> : null;
}

/** A team's name for links ("Multan Mamelukes" → "multan-mamelukes"): the team books' QR codes use it. */
export const teamSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
