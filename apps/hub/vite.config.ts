import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev only: serves POST /api/assistant like the Vercel function does, with the same
 * code (server/assistant.ts). Server secrets come from the monorepo's root .env
 * (FIREWORKS_API_KEY) and never reach the browser bundle (only VITE_* does).
 */
function assistantApi(mode: string): Plugin {
  return {
    name: "los6-assistant-api",
    configureServer(server) {
      const env = { ...loadEnv(mode, "../..", ""), ...loadEnv(mode, process.cwd(), "") };
      server.middlewares.use("/api/assistant", async (req, res) => {
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request("http://localhost/api/assistant", {
            method: req.method, headers: req.headers as Record<string, string>,
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          });
          const { handleAssistant } = await server.ssrLoadModule("/server/assistant.ts");
          const response: Response = await handleAssistant(request, env);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: (e as Error).message }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  return {
    plugins: [react(), assistantApi(mode)],
    // Listen on the LAN so OBS / TVs on other machines can load overlays.
    server: {
      host: true, port: 5173,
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
    build: { chunkSizeWarningLimit: 1100 },
  };
});
