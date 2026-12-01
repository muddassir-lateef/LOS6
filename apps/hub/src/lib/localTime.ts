// Event times are Lahore time (PKT, UTC+5). Visitors abroad also see each time in their own time zone (read
// from the browser), next to the PKT time; they can turn that off. Nobody in a UTC+5 zone gets it (same clock).
// Try it from Pakistan with ?tz=Europe/London (or any IANA zone) on the page's address.
import { useSyncExternalStore } from "react";

export const PK_TZ = "Asia/Karachi";
const EVENT_DAY = new Date("2026-12-17T12:00:00+05:00");

const override = (() => { try { return new URLSearchParams(location.search).get("tz"); } catch { return null; } })();
const valid = (tz: string | null) => { if (!tz) return false; try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
export const viewerTz: string = valid(override) ? override! : (Intl.DateTimeFormat().resolvedOptions().timeZone || PK_TZ);

const offsetOf = (tz: string, d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
/** the visitor's clock differs from Lahore's (during the event) */
export const abroad = offsetOf(viewerTz, EVENT_DAY) !== offsetOf(PK_TZ, EVENT_DAY);

/** "London (GMT)" */
export const tzLabel = (() => {
  const city = viewerTz.split("/").pop()!.replace(/_/g, " ");
  const short = new Intl.DateTimeFormat("en-US", { timeZone: viewerTz, timeZoneName: "short" }).formatToParts(EVENT_DAY).find((p) => p.type === "timeZoneName")?.value;
  return short && short !== city ? `${city} (${short})` : city;
})();

const parts = (d: Date, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour), m: Number(p.minute), wd: p.weekday };
};
const clock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;

/**
 * The visitor's time for a moment: "8:30 am", with the weekday when it falls on another day than in Lahore
 * ("Wed 11:30 pm").
 */
export function myTime(d: Date) {
  const me = parts(d, viewerTz), pk = parts(d, PK_TZ);
  return `${me.day !== pk.day ? `${me.wd} ` : ""}${clock(me.h, me.m)}`;
}

const KEY = "los6.myTime";
let on = (() => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } })();
const subs = new Set<() => void>();
const setOn = (v: boolean) => { on = v; try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* private window */ } subs.forEach((f) => f()); };

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Show the visitor's own time next to PKT? On by default abroad; remembered per browser, shared by the page. */
export function useMyTime() {
  const v = useSyncExternalStore(subscribe, () => on);
  return { abroad, show: abroad && v, on: v, setOn, tzLabel };
}
