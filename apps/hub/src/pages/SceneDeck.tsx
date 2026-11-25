// Live tab → Scenes: the one panel a volunteer needs. Scenes are grouped by the moment
// in the show; clicking one puts it on air and sets the mics for it (lib/sceneProfiles).
// Instant replay sits on top. Keyboard (changeable, lib/shortcuts.ts): 1–9 scenes, R instant replay, H save a clip.
// Every button runs a named action from lib/actions.ts.

import {
  Clapperboard, Coffee, Columns2, Film, Flag, Gamepad2, Headphones, Headset, Hourglass, LayoutGrid, ListChecks, ListOrdered, ListVideo,
  Map as MapIcon, Mic, MicOff, Music, PictureInPicture2, ScanFace, Radio, Settings2, Square, Swords, Timer, Trophy, Users as UsersIcon, Video, Volume2, VolumeX, Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { applySceneAudio, broadcastActions, sceneLabel, type ReplayControls } from "../lib/actions";
import type { HubConfig } from "../lib/cameras";
import { SCENE_PREFIX, type Obs } from "../lib/obs";
import { COMMS_SCENES } from "../lib/setup";
import { guessRole, ROLE_LABEL, roleOf, ROLES, SCENE_GROUPS, sceneAudio, type AudioRole } from "../lib/sceneProfiles";
import type { useHubState } from "../lib/state";
import { bindings, shortcutFor } from "../lib/shortcuts";
import { HelpLink } from "../components/HelpDrawer";

type Hub = ReturnType<typeof useHubState>;
type HL = Omit<ReplayControls, "items"> & { busy: boolean; lastLen: number; playing: unknown; items: (NonNullable<ReplayControls["items"]>[number] & { starred: boolean })[] };

const SCENE_ICON: Record<string, typeof Radio> = {
  "Starting Soon": Hourglass, Trailer: Clapperboard, Casters: Mic, "Casters + Teams": UsersIcon, Game: Gamepad2, "Game + PiP": PictureInPicture2, "Player Cams": ScanFace,
  "Team A": Headphones, "Team B": Headphones, "Room Cam": Video, "Both Teams": Columns2, Replay: Film, BRB: Coffee, Ending: Flag,
  Versus: Swords, Draft: ListChecks, Break: Timer, Standings: ListOrdered, "Map Pool": MapIcon, Champions: Trophy,
};
const ROLE_ICON: Record<AudioRole, [typeof Mic, typeof Mic]> = { casters: [Mic, MicOff], game: [Volume2, VolumeX], music: [Music, Music] };
const REPLAY_LENGTHS = [10, 20, 30];
const AUDIO_KIND = /^(wasapi_|coreaudio_|pulse_|alsa_|jack_|sndio_|ffmpeg_source|vlc_source)/;

/** canSetUp: may change which mics each scene uses and what each audio input is (admins). The crew just uses the deck. */
export function SceneDeck({ obs, hub, config, setConfig, hl, canSetUp = true }: { obs: Obs; hub: Hub; config: HubConfig; setConfig: (c: HubConfig) => void; hl: HL; canSetUp?: boolean }) {
  const { info } = obs;
  const [editing, setEditing] = useState<string | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const actions = useMemo(() => Object.fromEntries(broadcastActions({ obs, hub, config, replay: hl }).map((a) => [a.id, a])), [obs, hub, config, hl]);
  const run = (id: string, args?: Record<string, unknown>) => (id === "scene.go" && typeof args?.scene === "string" && setGoing(args.scene), actions[id].run(args)).then(() => setErr(null), (e) => setErr((e as Error).message ?? String(e)));

  // The deck: LOS6 scenes in show order by group, then anything else in OBS.
  const have = new Set(info.scenes.filter((s) => s.startsWith(SCENE_PREFIX)).map(sceneLabel));
  const groups = SCENE_GROUPS.map((g) => ({ ...g, scenes: g.scenes.filter((s) => have.has(s)) })).filter((g) => g.scenes.length);
  const grouped = new Set(groups.flatMap((g) => g.scenes));
  const others = info.scenes.filter((s) => !grouped.has(sceneLabel(s)) || !s.startsWith(SCENE_PREFIX));
  if (others.length) groups.push({ title: "Other scenes", hint: "Your own scenes in OBS", scenes: others.map((s) => (s.startsWith(SCENE_PREFIX) ? sceneLabel(s) : s)) });
  const order = groups.flatMap((g) => g.scenes);
  // The scene asked for lights up at once: OBS only reports the new scene partway through the
  // transition (a stinger's cut point), which looked like the deck was lagging. Safe: it goes back to
  // what OBS says is on air as soon as OBS confirms, or after 4 s if it never does.
  const [going, setGoing] = useState<string | null>(null);
  const actual = sceneLabel(info.program);
  useEffect(() => { if (going && (going === actual || going === info.program)) setGoing(null); }, [going, actual, info.program]);
  useEffect(() => { if (!going) return; const t = setTimeout(() => setGoing(null), 4000); return () => clearTimeout(t); }, [going]);
  const program = going ?? actual;
  const auto = config.autoAudio !== false;

  // Keyboard (Settings → Keyboard shortcuts): scenes 1–9, instant replay (slow), save a clip, stop, the corner.
  const latest = useRef({ order, run, hl });
  latest.current = { order, run, hl };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = shortcutFor(e);
      if (!id || id === "nextStep") return;
      e.preventDefault();
      const { run, hl, order } = latest.current;
      if (id === "clip") run("replay.clip");
      else if (id === "replay" || id === "replaySlow") run("replay.instant", { seconds: hl.lastLen, ...(id === "replaySlow" ? { slow: true } : {}) });
      else if (id === "stopReplay") hl.stop();
      else if (id === "corner") void hl.setPip?.(hl.pipOn === false);
      else { const s = order[Number(id.slice(5)) - 1]; if (s) run("scene.go", { scene: s }); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const [, keysChanged] = useState(0);
  useEffect(() => { const f = () => keysChanged((n) => n + 1); addEventListener("los6:keys", f); return () => removeEventListener("los6:keys", f); }, []);
  const kb = bindings();

  const setSceneRole = (scene: string, role: AudioRole, on: boolean) => {
    const next = { ...config, sceneAudio: { ...config.sceneAudio, [scene]: { ...config.sceneAudio?.[scene], [role]: on } } };
    setConfig(next);
    // Editing the scene that's on air: apply right away.
    if (scene === program) applySceneAudio(obs, next, scene).catch(() => {});
  };

  return (
    <section className="card live-scenes deck">
      <div className="card-head">
        <h2 className="card-title"><Clapperboard size={16} /> Scenes</h2>
        <HelpLink slug="on-air" label="Scenes and replays" />
        <span className="spacer" />
        <button className={`btn btn-sm toggle ${auto ? "btn-on" : ""}`} aria-pressed={auto} onClick={() => setConfig({ ...config, autoAudio: !auto })}
          title="When on, switching a scene also mutes and unmutes the mics for that scene">
          <span className="dot" /> Mics follow scenes
        </button>
        <button className="muted xs kbd-help linkish" onClick={() => dispatchEvent(new Event("los6:shortcuts"))} title="Every shortcut, and change them (?)">
          {kb.scene1 && kb.scene9 ? <><span className="kbd">{kb.scene1}</span>–<span className="kbd">{kb.scene9}</span> scene · </> : null}
          {kb.replay && <><span className="kbd">{kb.replay}</span> replay · </>}{kb.clip && <><span className="kbd">{kb.clip}</span> clip · </>}<span className="kbd">?</span> all keys
        </button>
      </div>
      <div className="card-body stack">
        {!info.slots.length && <p className="muted small">No LOS6 scenes in OBS yet. <>Open <b>Setup</b> and click <b>Build LOS6 scenes in OBS</b>.</></p>}

        {groups.map((g) => (
          <div key={g.title} className="deck-group">
            <div className="deck-group-head"><b>{g.title}</b><span className="muted xs">{g.hint}</span></div>
            <div className="scenes">
              {g.scenes.map((label) => {
                const i = order.indexOf(label);
                const isProg = label === program || (!going && !label.startsWith(SCENE_PREFIX) && info.program === label);
                const Icon = SCENE_ICON[label] ?? LayoutGrid;
                const want = sceneAudio(config, label);
                const ours = have.has(label);
                return (
                  <div key={label} className={`deck-scene ${isProg ? "is-program" : ""}`}>
                    <button className={`scene ${isProg ? "is-program" : ""}`} onClick={() => run("scene.go", { scene: label })} aria-label={`Put ${label} on air`}>
                      <span className="scene-top"><Icon size={18} />{i < 9 && <span className="kbd">{i + 1}</span>}</span>
                      <span className="scene-name">{label}</span>
                      {ours && (
                        <span className="deck-audio" aria-label={ROLES.map((r) => `${ROLE_LABEL[r]} ${want[r] ? "live" : "muted"}`).join(", ")}>
                          {ROLES.map((r) => { const [On, Off] = ROLE_ICON[r]; return <span key={r} className={want[r] ? "on" : "off"} title={`${ROLE_LABEL[r]}: ${want[r] ? "live" : "muted"}`}>{want[r] ? <On size={12} /> : <Off size={12} />}</span>; })}
                          {COMMS_SCENES[label] && <span className="on" title={`Team ${COMMS_SCENES[label]} comms`}><Headset size={12} /></span>}
                        </span>
                      )}
                      <span className="scene-state">{isProg ? "On air" : " "}</span>
                    </button>
                    {ours && canSetUp && (
                      <button className="btn btn-ghost btn-icon btn-sm deck-edit" aria-pressed={editing === label} onClick={() => setEditing(editing === label ? null : label)}
                        aria-label={`Audio for ${label}`} title={`Which mics are live on ${label}`}><Settings2 size={14} /></button>
                    )}
                  </div>
                );
              })}
            </div>
            {canSetUp && editing && g.scenes.includes(editing) && (
              <div className="deck-editor" role="group" aria-label={`Audio for ${editing}`}>
                <b>{editing}:</b>
                {ROLES.map((r) => {
                  const on = sceneAudio(config, editing)[r];
                  return (
                    <button key={r} className={`btn btn-sm toggle ${on ? "btn-on" : ""}`} aria-pressed={on} onClick={() => setSceneRole(editing, r, !on)}>
                      <span className="dot" /> {ROLE_LABEL[r]} {on ? "live" : "muted"}
                    </button>
                  );
                })}
                <button className="btn btn-sm btn-ghost" onClick={() => { const { [editing]: _, ...rest } = config.sceneAudio ?? {}; setConfig({ ...config, sceneAudio: rest }); }}>Reset</button>
              </div>
            )}
          </div>
        ))}

        {canSetUp && <details className="deck-roles" open={rolesOpen} onToggle={(e) => setRolesOpen((e.target as HTMLDetailsElement).open)}>
          <summary>Audio sources: which is which</summary>
          <p className="muted xs">Tell the hub what each OBS audio input is, once. Scenes then switch them by role. Team comms are part of the Team A/B scenes.</p>
          <div className="deck-roles-list">
            {info.audio.filter((a) => !a.name.startsWith("LOS6") && AUDIO_KIND.test(a.kind)).map((a) => (
              <label key={a.name} className="deck-role">
                <span title={a.name}>{a.muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {a.name}</span>
                <select className="select" value={roleOf(config, a)} aria-label={`Role of ${a.name}`}
                  onChange={(e) => setConfig({ ...config, audioRoles: { ...config.audioRoles, [a.name]: e.target.value as AudioRole | "none" } })}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  <option value="none">Leave alone</option>
                </select>
                {!config.audioRoles?.[a.name] && guessRole(a) !== "none" && <span className="muted xs">guessed</span>}
              </label>
            ))}
          </div>
        </details>}
        {err && <p className="error-text small" role="alert">{err}</p>}
      </div>
    </section>
  );
}

