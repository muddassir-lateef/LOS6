// LOS6 event facts, in one place. Change dates here and the sign-up form,
// calendar and admin views all follow.

export const EVENT = {
  name: "League of Shaheens 6",
  city: "Lahore",
  /** Playing days, local time (PKT). */
  days: ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"],
  /** Rough day schedule: check-in 2 pm on the first day (play from ~3:30 pm), runs late each night. */
  firstDayStart: "14:00",
  dayStart: "11:00",
  dayEnd: "02:00", // past midnight
  /** Nights people may need a bed for (check-in / check-out bounds). */
  stayFrom: "2026-12-16",
  stayTo: "2026-12-21",
  /**
   * Where everyone is going. Set lat/lng (e.g. from a Google Maps link) and the
   * venue pin appears on the sign-up and admin maps; leave null to hide it.
   */
  venue: {
    name: "GG Gaming Zone",
    city: "Lahore",
    // from the venue's Google Maps pin
    lat: 31.4439501 as number | null,
    lng: 74.2775584 as number | null,
  },
};

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", o);
export const dayShort = (iso: string) => fmt(iso, { weekday: "short", day: "numeric", month: "short" });
export const dayLong = (iso: string) => fmt(iso, { weekday: "long", day: "numeric", month: "long" });
export const weekday = (iso: string) => fmt(iso, { weekday: "short" });
export const dayNum = (iso: string) => Number(iso.slice(8, 10));

/** Default hours for a day: the whole playing day. */
export const defaultHours = (iso: string) => ({ from: iso === EVENT.days[0] ? EVENT.firstDayStart : EVENT.dayStart, to: EVENT.dayEnd });

/** "HH:MM" → minutes since the day's start, treating times before 06:00 as after midnight. */
export const minutesOfDay = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h < 6 ? h + 24 : h) * 60 + m;
};

/**
 * The event day a moment belongs to (YYYY-MM-DD, Pakistan time). Nights run late, so a day
 * lasts until 4 am: a game at 1 am on the 18th counts for the 17th. Same rule in the database
 * (day_predictors, migration 0046).
 */
export const eventDay = (at: string | number = Date.now()) =>
  new Date((typeof at === "number" ? at : Date.parse(at)) - 4 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
