import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(() => {
  return {
    plugins: [react()],
    // Listen on the LAN so OBS / TVs on other machines can load overlays.
    server: { host: true, port: 5173 },
    // The map chunk (MapLibre, ~290 KB gz) is lazy-loaded only where a map is shown.
    build: { chunkSizeWarningLimit: 1100 },
  };
});
