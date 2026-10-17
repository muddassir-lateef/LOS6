import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { stateHub } from "./server/stateHub.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "VITE_");
  return {
    plugins: [react(), stateHub({ url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_PUBLISHABLE_KEY })],
    // Listen on the LAN so OBS / TVs on other machines can load overlays.
    server: { host: true, port: 5173 },
    // The map chunk (MapLibre, ~290 KB gz) is lazy-loaded only where a map is shown.
    build: { chunkSizeWarningLimit: 1100 },
  };
});
