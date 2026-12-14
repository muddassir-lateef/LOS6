// Copilot: a scene's audio plan (the scene pane's "Audio on this scene", lib/sceneProfiles.ts). Reads it, or
// sets a role (caster mics / game sound / music) live or muted on a scene, or one input always live / always
// muted / back to its role there. Written to the shared hub config, so every dashboard (and the next cut to
// that scene) uses it at once.
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import type { HubConfig } from "./cameras";
import { FADES, REPLAY_LABEL, ROLE_LABEL, ROLES, sceneAudio, sceneGroups, sceneFade, sceneTransition, TRANSITION_LABEL, type AudioRole, type SceneTransition } from "./sceneProfiles";
import { offerUndo } from "./undo";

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
    description: "A scene's sound and transition (Live → Sound, the scene pane). do=read: a scene's plan (roles, single inputs, levels, fade, transition); do=role: caster mics / game sound / music live or muted on that scene; do=input: one OBS input always live, always muted, or back to its role on that scene; do=level: an input's level on that scene in dB (-60 to +10; empty = leave its fader alone); do=fade: how long its sounds take to come up and go down (0, 500, 1000, 2000, 3000 ms); do=transition: how it comes on air (stinger, fade, cut; Replay always cuts). scene=all applies level/fade/transition to every scene. Saved for every dashboard; used on every cut to the scene. Undoable.",
    params: [
      { name: "do", type: "string", description: "What to do", enum: ["read", "role", "input", "level", "fade", "transition"] },
      { name: "scene", type: "string", description: "The scene's name, e.g. Standings, Game, Champions" },
      { name: "role", type: "string", description: "do=role: which", optional: true, enum: ["casters", "game", "music"] },
      { name: "input", type: "string", description: "do=input: the OBS input's exact name", optional: true },
      { name: "set", type: "string", description: "role: live / muted; input: live / muted / role (back to its role)", optional: true, enum: ["live", "muted", "role"] },
      { name: "value", type: "string", description: "level: dB (empty = leave alone); fade: ms; transition: stinger / fade / cut", optional: true },
    ],
    preview: (a) => a?.do === "read" ? `Read ${a?.scene}'s audio` : a?.do === "role" ? `${a?.scene}: ${ROLE_LABEL[a?.role as AudioRole] ?? a?.role} ${a?.set}` : `${a?.scene}: ${a?.input} ${a?.set === "role" ? "back to its role" : `always ${a?.set}`}`,
    run: async (a) => {
      const scene = String(a?.scene ?? "").trim();
      if (!scene) throw new Error("Say which scene.");
      const what = String(a?.do ?? "read");
      if (what === "read") {
        const want = sceneAudio(config, scene);
        const ins = Object.entries(config.sceneInputs?.[scene] ?? {});
        const vols = Object.entries(config.sceneVolumes?.[scene] ?? {});
        return `${scene}: ${ROLES.map((r) => `${ROLE_LABEL[r]} ${want[r] ? "live" : "muted"}`).join(", ")}.${ins.length ? ` Single inputs: ${ins.map(([n, v]) => `${n} always ${v ? "live" : "muted"}`).join(", ")}.` : ""}${vols.length ? ` Levels: ${vols.map(([n, v]) => `${n} ${v} dB`).join(", ")}.` : ""} Fade ${sceneFade(config, scene)} ms. Transition: ${scene === REPLAY_LABEL ? "cut (always)" : TRANSITION_LABEL[sceneTransition(config, scene)]}.${config.autoAudio === false ? " (Mics follow scenes is OFF: nothing switches by itself.)" : ""}`;
      }
      if (what === "level" || what === "fade" || what === "transition") {
        const scenes = /^(all|every)/i.test(scene) ? sceneGroups(config).flatMap((g) => g.scenes) : [scene];
        const raw = String(a?.value ?? "").trim();
        let change: (c: HubConfig) => HubConfig, text: string;
        if (what === "level") {
          const input = String(a?.input ?? "").trim();
          if (!input) throw new Error("Say the input.");
          const db = raw === "" ? null : Math.max(-60, Math.min(10, Math.round(Number(raw.replace(/db$/i, "")) * 2) / 2));
          if (db !== null && !Number.isFinite(db)) throw new Error("The level is a number of dB, e.g. -18.");
          change = (c) => { const sv = { ...c.sceneVolumes }; for (const s of scenes) { const cur = { ...sv[s] }; if (db === null) delete cur[input]; else cur[input] = db; sv[s] = cur; } return { ...c, sceneVolumes: sv }; };
          text = `${scenes.length > 1 ? "Every scene" : scene}: ${input} ${db === null ? "level left alone" : `at ${db} dB`}`;
        } else if (what === "fade") {
          const ms = FADES.reduce((b, f) => (Math.abs(f - Number(raw)) < Math.abs(b - Number(raw)) ? f : b), 0);
          change = (c) => ({ ...c, sceneFades: { ...c.sceneFades, ...Object.fromEntries(scenes.map((s) => [s, ms])) } });
          text = `${scenes.length > 1 ? "Every scene" : scene}: fade ${ms / 1000} s`;
        } else {
          const t = raw.toLowerCase() as SceneTransition;
          if (!["stinger", "fade", "cut"].includes(t)) throw new Error("Say stinger, fade or cut.");
          change = (c) => ({ ...c, sceneTransitions: { ...c.sceneTransitions, ...Object.fromEntries(scenes.filter((s) => s !== REPLAY_LABEL).map((s) => [s, t])) } });
          text = `${scenes.length > 1 ? "Every scene" : scene}: ${TRANSITION_LABEL[t]}${scenes.includes(REPLAY_LABEL) ? " (Replay still always cuts)" : ""}`;
        }
        let before: HubConfig | null = null;
        await saveShared((c) => { before = c; return change(c); });
        offerUndo(text, () => { if (before) void saveShared(() => before!); });
        return `${text}, from the next cut to it.`;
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
