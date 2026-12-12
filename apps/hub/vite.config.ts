import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev only: serves POST /api/assistant and /api/login-pass like the Vercel functions do, with the same
 * code (server/assistant.ts, server/loginPass.ts). Server secrets come from the monorepo's root .env
 * (FIREWORKS_API_KEY) and never reach the browser bundle (only VITE_* does).
 */
function assistantApi(mode: string): Plugin {
  return {
    name: "los6-assistant-api",
    configureServer(server) {
      const env = { ...loadEnv(mode, "../..", ""), ...loadEnv(mode, process.cwd(), "") };
      const route = (path: string, module: string, fn: string) => server.middlewares.use(path, async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request("http://localhost" + path, {
            method: req.method, headers: req.headers as Record<string, string>,
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          });
          const handler = (await server.ssrLoadModule(module))[fn] as (r: Request, e: Record<string, string>) => Promise<Response>;
          const response: Response = await handler(request, env);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: (e as Error).message }));
        }
      });
      route("/api/assistant", "/server/assistant.ts", "handleAssistant");
      // QR sign-in (server/loginPass.ts): needs SUPABASE_SECRET_KEY, already in the root .env
      route("/api/login-pass", "/server/loginPass.ts", "handleLoginPass");
      // aoepak.com/players "Sync everything" (server/communitySync.ts): same key
      route("/api/community-sync", "/server/communitySync.ts", "handleCommunitySync");
      // the cabin screens' ladder data and AI briefs (server/intel.ts): same key, plus FIREWORKS_API_KEY
      route("/api/intel", "/server/intel.ts", "handleIntel");
      // the fighting game's TURN credentials (server/turn.ts): CLOUDFLARE_TURN_KEY_ID / _API_TOKEN
      route("/api/turn", "/server/turn.ts", "handleTurn");
    },
  };
}

/**
 * Three pages: index.html is the Age of Empires Pakistan front page (aoepak.com), players.html its players
 * page (aoepak.com/players), los6.html is the LOS6 hub,
 * served for every other address (aoepak.com/los6/..., and old addresses like /public or /overlay/...). In
 * production vercel.json does the routing; this does the same in dev.
 */
function hubPages(): Plugin {
  return {
    name: "los6-hub-pages",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = (req.url ?? "/").split("?")[0];
        const isFile = /\.[a-z0-9]+$/i.test(path) || /^\/(@|src\/|node_modules\/|api\/|cm-api\/)/.test(path);
        // files under /los6/ (e.g. OBS loading /los6/brand/los6-trailer.mp4) are the root files
        if (/^\/los6\/.+\.[a-z0-9]+$/i.test(path)) { req.url = req.url!.replace(/^\/los6/i, ""); return next(); }
        // aoepak.com/players: the Pakistani players page
        if (path === "/players" || path === "/players/") { req.url = "/players.html"; return next(); }
        if (path !== "/" && path !== "/index.html" && !isFile) req.url = "/los6.html" + (req.url!.includes("?") ? req.url!.slice(req.url!.indexOf("?")) : "");
        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  return {
    plugins: [react(), assistantApi(mode), hubPages()],
    // Listen on the LAN so OBS / TVs on other machines can load overlays.
    server: {
      host: true, port: 5173,
      // test output (screenshots, the throwaway OBS's settings) changes constantly during test runs
      watch: { ignored: ["**/tests/.out/**"] },
      // Same as the /cm-api rewrite in vercel.json: aoe2cm.net's API for creating drafts.
      proxy: {
        "/cm-api": {
          target: "https://aoe2cm.net", changeOrigin: true, rewrite: (p) => p.replace(/^\/cm-api/, "/api"),
          // localhost cookies (every dev app shares them) are too big for aoe2cm's server
          configure: (proxy) => proxy.on("proxyReq", (req) => req.removeHeader("cookie")),
        },
      },
    },
    // The map chunk (MapLibre, ~290 KB gz) is lazy-loaded only where a map is shown.
    build: { chunkSizeWarningLimit: 1100, rollupOptions: { input: { home: "index.html", players: "players.html", los6: "los6.html" } } },
  };
});
