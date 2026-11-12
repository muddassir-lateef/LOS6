import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(() => {
  return {
    plugins: [react()],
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
