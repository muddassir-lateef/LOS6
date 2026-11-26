// Copilot: a scene's audio plan (the scene pane's "Audio on this scene", lib/sceneProfiles.ts). Reads it, or
// sets a role (caster mics / game sound / music) live or muted on a scene, or one input always live / always
// muted / back to its role there. Written to the shared hub config, so every dashboard (and the next cut to
// that scene) uses it at once.
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import type { HubConfig } from "./cameras";
import { ROLE_LABEL, ROLES, sceneAudio, type AudioRole } from "./sceneProfiles";

async function saveShared(change: (c: HubConfig) => HubConfig) {
  const { data, error } = await supabase.from("hub_config").select("config").eq("id", 1).maybeSingle();
  if (error || !data) throw new Error("Couldn't read the settings: " + (error?.message ?? "none yet"));
  const next = change(data.config as HubConfig);
  const { error: e2 } = await supabase.from("hub_config").update({ config: next, updated_at: new Date().toISOString() }).eq("id", 1);
  if (e2) throw new Error(e2.message);
  return next;
}

export function sceneAudioActions(config: HubConfig): BroadcastAction[] {
  return [{
    id: "scene.audio", label: "A scene's audio", risk: "sensitive",
    description: "What's live on a scene when it goes on air (the scene pane, Live). do=read: a scene's plan (roles and any single-input settings); do=role: set caster mics / game sound / music live or muted on that scene; do=input: one OBS input always live, always muted, or back to its role on that scene. Saved for every dashboard; used on every cut to the scene (if Mics follow scenes is on).",
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["read", "role", "input"] },
      { name: "scene", type: "string", description: "The scene's name, e.g. Standings, Game, Champions" },
      { name: "role", type: "string", description: "do=role: which", optional: true, enum: ["casters", "game", "music"] },
      { name: "input", type: "string", description: "do=input: the OBS input's exact name", optional: true },
      { name: "set", type: "string", description: "role: live / muted; input: live / muted / role (back to its role)", optional: true, enum: ["live", "muted", "role"] },
    ],
    preview: (a) => a?.do === "read" ? `Read ${a?.scene}'s audio` : a?.do === "role" ? `${a?.scene}: ${ROLE_LABEL[a?.role as AudioRole] ?? a?.role} ${a?.set}` : `${a?.scene}: ${a?.input} ${a?.set === "role" ? "back to its role" : `always ${a?.set}`}`,
    run: async (a) => {
      const scene = String(a?.scene ?? "").trim();
      if (!scene) throw new Error("Say which scene.");
      const what = String(a?.do ?? "read");
      if (what === "read") {
        const want = sceneAudio(config, scene);
        const ins = Object.entries(config.sceneInputs?.[scene] ?? {});
        return `${scene}: ${ROLES.map((r) => `${ROLE_LABEL[r]} ${want[r] ? "live" : "muted"}`).join(", ")}.${ins.length ? ` Single inputs: ${ins.map(([n, v]) => `${n} always ${v ? "live" : "muted"}`).join(", ")}.` : ""}${config.autoAudio === false ? " (Mics follow scenes is OFF: nothing switches by itself.)" : ""}`;
      }
      const set = String(a?.set ?? "");
      if (what === "role") {
        const r = String(a?.role ?? "") as AudioRole;
        if (!ROLES.includes(r) || (set !== "live" && set !== "muted")) throw new Error("Say the role (casters, game, music) and live or muted.");
        await saveShared((c) => ({ ...c, sceneAudio: { ...c.sceneAudio, [scene]: { ...c.sceneAudio?.[scene], [r]: set === "live" } } }));
        return `${scene}: ${ROLE_LABEL[r]} ${set} from the next cut to it.`;
      }
      const input = String(a?.input ?? "").trim();
      if (!input || !["live", "muted", "role"].includes(set)) throw new Error("Say the input and live, muted or role.");
      await saveShared((c) => {
        const cur = { ...c.sceneInputs?.[scene] };
        if (set === "role") delete cur[input]; else cur[input] = set === "live";
        return { ...c, sceneInputs: { ...c.sceneInputs, [scene]: cur } };
      });
      return set === "role" ? `${scene}: ${input} follows its role again.` : `${scene}: ${input} is always ${set} there.`;
    },
  } as BroadcastAction];
}
