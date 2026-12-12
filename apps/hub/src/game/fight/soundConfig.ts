// The sound settings staff make on the sound board (/fight?sounds), stored in Supabase (fight_config 'sounds', see
// migration 0103) so every game picks them up when it loads: replacement files, trims, volumes, new uploads, and
// which sound and voice line each move plays. Sound only: nothing here touches the fight simulation.
import { supabase } from "../../lib/auth";

/** A sound's key: "sfx/<id>", "audio/<voice line id>", "music/<id>" or "custom/<id>" (a new upload). */
export type SoundKey = string;
export interface MoveSound { sfx?: SoundKey; line?: SoundKey }
export interface SoundConfig {
  files: Record<SoundKey, string>;
  starts: Record<SoundKey, number>;
  cuts: Record<SoundKey, number>;
  gains: Record<SoundKey, number>;
  custom: Record<string, { url: string; label: string }>;
  /** "<fighter>.<move>": what plays when the move starts ("" = nothing; missing = the default) */
  moves: Record<string, MoveSound>;
}

export const emptyConfig = (): SoundConfig => ({ files: {}, starts: {}, cuts: {}, gains: {}, custom: {}, moves: {} });
const tidy = (d: Partial<SoundConfig> | null | undefined): SoundConfig => ({ ...emptyConfig(), ...(d ?? {}) });

/** The settings in use (loaded once by the loading screen; the sound board edits a copy). */
export let soundConfig: SoundConfig = emptyConfig();
let loading: Promise<SoundConfig> | null = null;

/** Fetch the saved settings (once; later calls reuse it). A failure just means the defaults. */
export function loadSoundConfig(force = false): Promise<SoundConfig> {
  if (loading && !force) return loading;
  loading = (async () => {
    try {
      const { data } = await supabase.from("fight_config").select("data").eq("id", "sounds").maybeSingle();
      soundConfig = tidy(data?.data as Partial<SoundConfig>);
    } catch { /* offline: the defaults */ }
    return soundConfig;
  })();
  return loading;
}

/** Save the settings for everyone (staff only: the database refuses anyone else). */
export async function saveSoundConfig(cfg: SoundConfig) {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from("fight_config").upsert({ id: "sounds", data: cfg, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null });
  if (error) throw new Error(error.message);
  soundConfig = tidy(cfg);
}

/** Upload a sound file; returns its public URL. */
export async function uploadSound(file: File, name: string): Promise<string> {
  const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${name.replace(/[^a-z0-9-]/gi, "-")}-${Date.now().toString(36)}.${ext}`;
  const up = await supabase.storage.from("fight-sounds").upload(path, file, { contentType: file.type || "audio/mpeg", cacheControl: "31536000", upsert: false });
  if (up.error) throw new Error(up.error.message);
  return supabase.storage.from("fight-sounds").getPublicUrl(path).data.publicUrl;
}

/** Where a built-in sound's file is: the replacement if there is one, else the file shipped with the game. */
export function soundUrl(base: string, key: SoundKey, cfg: SoundConfig = soundConfig): string {
  if (cfg.files[key]) return cfg.files[key];
  if (key.startsWith("custom/")) return cfg.custom[key.slice(7)]?.url ?? "";
  return `${base}/fight/${key}.mp3`;
}
