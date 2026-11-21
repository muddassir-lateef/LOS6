// Which site the suites drive: the dev server by default, or another (e.g. the live site) with
// LOS6_SITE=https://www.aoepak.com or `npm run test:ui -- --site=https://www.aoepak.com all`.
// at("/x") gives the hub page /los6/x on that site (paths that already start with /los6 are kept).
export const SITE = (process.env.LOS6_SITE || "http://localhost:5173").replace(/\/+$/, "").replace(/\/los6$/i, "");
// "/__blank" is where suites set localStorage before opening a page (sign in as someone, skip the
// tour). It must not run the app, or the app still loading can write the old session back over the
// new one: a static file on the same site (same origin, same storage) loads instantly and runs nothing.
const BLANK = "/brand/favicon-32.png";
export const at = (path = "/") => SITE + (path === "/__blank" ? BLANK : /^\/los6(?=[/?#]|$)/i.test(path) ? path : "/los6" + path);
/** A path or href on the page without the /los6 prefix ("/los6/help/x" -> "/help/x"), to compare. */
export const bare = (p) => (p ?? "").replace(/^\/los6(?=[/?#]|$)/i, "") || "/";
