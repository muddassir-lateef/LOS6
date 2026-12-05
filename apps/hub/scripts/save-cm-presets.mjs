// Saves the LOS6 map-draft presets (lib/cmPresets.ts: Bo3 and the Bo5 Grand Final) to aoe2cm.net as new presets and
// prints their ids; put them in PRESET_IDS.maps and MAPS_BO5_PRESET_ID. Run again whenever the map pool changes.
// (The drafts the hub starts carry the whole preset with them; the saved id only groups them on aoe2cm.net.)
//   node scripts/save-cm-presets.mjs
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const { cmPreset } = await vite.ssrLoadModule("/src/lib/cmPresets.ts");
  for (const bestOf of [3, 5]) {
    const { presetId: _old, ...preset } = cmPreset("maps", bestOf);
    const r = await fetch("https://aoe2cm.net/api/preset/new", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ preset }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.status !== "ok") throw new Error(`Bo${bestOf}: aoe2cm.net answered ${r.status} ${JSON.stringify(j)}`);
    console.log(`Bo${bestOf}: ${j.presetId}  https://aoe2cm.net/preset/${j.presetId}  (${preset.pools[0].draftOptions.map((o) => o.name).join(", ")})`);
  }
} finally {
  await vite.close();
}
