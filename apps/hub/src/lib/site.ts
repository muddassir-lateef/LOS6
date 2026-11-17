// Where the LOS6 hub lives. On aoepak.com the whole hub sits under /los6 (aoepak.com itself is the
// Age of Empires Pakistan front page); old addresses without the prefix (los-6.vercel.app/public, dev on
// localhost) still work. Use these instead of location.origin / location.host for links to hub pages.
// (outside a browser, e.g. the test tools loading setup.ts, there's no location: plain paths)
const loc = typeof location === "undefined" ? { pathname: "/", origin: "", host: "" } : location;
export const BASE = /^\/los6(\/|$)/i.test(loc.pathname) ? "/los6" : "";
/** e.g. https://aoepak.com/los6 (or http://localhost:5173 in dev) */
export const SITE_URL = loc.origin + BASE;
/** e.g. aoepak.com/los6, for printing in text */
export const SITE_HOST = loc.host + BASE;
/** The public address, for things made to be shared or printed (QR codes, handbook, posters, OBS). */
export const PUBLIC_SITE = "https://www.aoepak.com/los6"; // aoepak.com redirects to www
export const PUBLIC_SITE_HOST = "aoepak.com/los6";
/** A hub page path with the prefix, e.g. page("/public") -> /los6/public */
export const page = (p: string) => BASE + p;
/** The current hub page path without the /los6 prefix, e.g. "/public" ("/" for the dashboard). */
export const appPath = () => location.pathname.replace(/^\/los6(?=\/|$)/i, "") || "/";
