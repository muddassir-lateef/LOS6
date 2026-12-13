// Sound for the fight: the voice lines (clips in /fight/audio), sound effects and the announcer (/fight/sfx, made
// with ElevenLabs by videos/fighter/tools/sfx.mjs and announcer.mjs), the stage's loops (crowd, torches, dhol), and
// the music (/fight/music: menu theme, fight theme, victory sting, made with ElevenLabs Music by tools/music.mjs).
// If a sound file is missing, a synthesised stand-in plays. One voice line per fighter at a time.
import { FIGHTERS, LINES, STINGS } from "./fighters";
import { loadSoundConfig, soundConfig, soundUrl, type SoundKey } from "./soundConfig";
import type { GameEvent, GameState, Sfx } from "./types";

/** Sound files fetched ahead by the loading screen (preload.ts), by URL; decoded when sound starts. */
export const audioCache = new Map<string, ArrayBuffer>();

/** Every sound the game uses, by key ("music/menu", "audio/malik-goat", "sfx/hit-1", "custom/<id>"). */
function soundKeys(): SoundKey[] {
  const sfx = [...new Set(Object.values(FightAudio.FILES).flat()), ...FightAudio.OTHER] as string[];
  return [
    ...["menu", "fight", "victory", ...Object.values(STINGS)].map((id) => `music/${id}`),
    ...Object.keys(LINES).map((id) => `audio/${id}`),
    ...sfx.map((id) => `sfx/${id}`),
    ...Object.keys(soundConfig.custom).map((id) => `custom/${id}`),
  ];
}

/** Every sound file the game uses (replacements from the sound board included). Load the sound settings first. */
export function audioUrls(base: string) {
  return [...new Set(soundKeys().map((k) => soundUrl(base, k)).filter(Boolean))];
}

export type MixBus = "music" | "sfx" | "voice";
function loadMix(): Record<MixBus, number> {
  const d = { music: 0.05, sfx: 0.15, voice: 0.1 };
  try { return { ...d, ...JSON.parse(localStorage.getItem("ww-mix2") || "{}") }; } catch { return d; }
}

export class FightAudio {
  ctx: AudioContext | null = null;
  private clips = new Map<string, AudioBuffer>();
  private voice: [AudioBufferSourceNode | null, AudioBufferSourceNode | null] = [null, null];
  private master!: GainNode;
  /** The mixer: one volume each for music, sound effects and voices (0..1), saved in the browser. */
  private bus!: Record<MixBus, GainNode>;
  mix: Record<MixBus, number> = loadMix();
  setVolume(b: MixBus, v: number) {
    this.mix[b] = Math.max(0, Math.min(1, v));
    try { localStorage.setItem("ww-mix2", JSON.stringify(this.mix)); } catch { /* private mode */ }
    if (this.bus) this.bus[b].gain.value = this.mix[b];
  }
  muted = false;
  private files = new Map<string, AudioBuffer>();
  private loops: AudioBufferSourceNode[] = [];
  private lastCrowd = 0;

  constructor(private base: string) {}

  /** Each sound kind and the files it picks from at random. */
  static readonly FILES: Partial<Record<Sfx, string[]>> = {
    whoosh: ["whoosh-1", "whoosh-2"], hit: ["hit-1", "hit-2"], heavyHit: ["heavy-1", "heavy-2"], block: ["block"],
    goat: ["goat-1", "goat-2"], buzz: ["mosquitoes"], coin: ["coins"], ko: ["ko"], bell: ["bell"], stampede: ["stampede"],
    slam: ["slam"], absorb: ["absorb"], jump: ["jump"], land: ["land"], grab: ["grab"], vine: ["vine"], super: ["super"],
    release: ["release"], handshake: ["handshake"],
    gallop: ["polo-gallop"], lance: ["polo-swing"], whistle: ["polo-whistle"], chord: ["guitar-chord"], riff: ["guitar-riff"],
    guitarSmash: ["guitar-smash"], bugle: ["bugle"], drumroll: ["drumroll"], march: ["march"], salute: ["salute"], radio: ["radio"],
    trebuchet: ["trebuchet"], cannon: ["heavy-2"],
  };
  static readonly OTHER = ["crowd-loop", "torch-loop", "dhol-loop", "forest-loop", "desert-loop", "coast-loop", "cheer", "ooh", "roar", "pigeons",
    "ann-round-1", "ann-round-2", "ann-round-final", "ann-laro", "ann-ko", "ann-time", "ann-perfect", "ann-win-malik", "ann-win-indy", "ann-win-zaryab", "ann-win-msultanr", "ann-win-irtaza", "ann-title"];

  /** Call from a click or key press (browsers only allow sound after one). */
  async start() {
    if (this.ctx) { if (this.ctx.state === "suspended") await this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    await loadSoundConfig();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.bus = { music: this.ctx.createGain(), sfx: this.ctx.createGain(), voice: this.ctx.createGain() };
    for (const b of ["music", "sfx", "voice"] as const) { this.bus[b].gain.value = this.mix[b]; this.bus[b].connect(this.master); }
    const load = async (url: string, into: Map<string, AudioBuffer>, id: string) => {
      try {
        let data = audioCache.get(url)?.slice(0);
        if (!data) {
          const r = await fetch(url);
          if (!r.ok || !r.headers.get("content-type")?.includes("audio")) return;
          data = await r.arrayBuffer();
        }
        into.set(id, await this.ctx!.decodeAudioData(data));
      } catch { /* a missing file just falls back */ }
    };
    // the music first (the menu theme is wanted at once), then everything else; custom uploads go in with the
    // sound effects under their key ("custom/<id>")
    const keys = soundKeys();
    const into = (k: string): [Map<string, AudioBuffer>, string] => {
      const [dir, ...rest] = k.split("/"), id = rest.join("/");
      return dir === "music" ? [this.tracks, id] : dir === "audio" ? [this.clips, id] : dir === "custom" ? [this.files, k] : [this.files, id];
    };
    const music = Promise.all(keys.filter((k) => k.startsWith("music/")).map((k) => load(soundUrl(this.base, k), ...into(k))));
    void music.then(() => { if (this.want) this.scene(this.want); });
    await Promise.all([music, ...keys.filter((k) => !k.startsWith("music/")).map((k) => load(soundUrl(this.base, k), ...into(k)))]);
  }

  // ---- music: one track at a time, faded in and out
  private tracks = new Map<string, AudioBuffer>();
  private now: { id: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private want: "menu" | "fight" | null = null;
  private sceneTimer = 0;
  private introAt = 0;
  static readonly MUSIC = { menu: { volume: 0.4, loopEnd: 0 }, fight: { volume: 0.24, loopEnd: 117.3 } } as const;

  /** What should be playing: the menu theme, the fight theme, or nothing. */
  scene(id: "menu" | "fight" | null) {
    this.want = id;
    window.clearTimeout(this.sceneTimer);
    if (!id) { this.stopMusic(); return; }
    if (this.now?.id === id) return;
    // the menu theme waits for the intro (the announcer and Malik's humming) to finish
    const wait = id === "menu" ? Math.max(0, this.introAt + 8500 - Date.now()) : 0;
    if (wait) this.stopMusic();
    this.sceneTimer = window.setTimeout(() => { if (this.want === id) this.playMusic(id); }, wait);
  }

  private playMusic(id: "menu" | "fight") {
    const ctx = this.ctx, buf = this.tracks.get(id);
    if (!ctx || !buf || this.muted || this.now?.id === id) return;
    this.stopMusic();
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const { loopEnd } = FightAudio.MUSIC[id], volume = FightAudio.MUSIC[id].volume * (soundConfig.gains[`music/${id}`] ?? 1);
    if (loopEnd) src.loopEnd = loopEnd;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.2);
    src.connect(gain).connect(this.bus.music); src.start();
    this.now = { id, src, gain };
  }

  private stopMusic(fade = 0.8) {
    const ctx = this.ctx, cur = this.now;
    this.now = null;
    if (!ctx || !cur) return;
    cur.gain.gain.cancelScheduledValues(ctx.currentTime);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, ctx.currentTime);
    cur.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    try { cur.src.stop(ctx.currentTime + fade + 0.05); } catch { /* stopped */ }
  }

  /** The match is won: the fight theme stops and the victory sting plays. */
  victory(winner?: string) {
    this.want = null;
    this.stopMusic(0.4);
    // a winner with their own song (an ISPR song for Sir Irtaza) plays that with their win line instead
    const win = winner ? FIGHTERS[winner as keyof typeof FIGHTERS]?.lines.win : undefined;
    if (win && STINGS[win]) return;
    const ctx = this.ctx, buf = this.tracks.get("victory");
    if (!ctx || !buf || this.muted) return;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = 0.5 * (soundConfig.gains["music/victory"] ?? 1);
    src.connect(g).connect(this.bus.music); src.start(ctx.currentTime + 0.3);
  }

  /** The longest each long recording is allowed to ring (seconds); it fades out at the end. */
  static readonly MAX_LEN: Record<string, number> = { "guitar-riff": 0.9, "guitar-chord": 1.1, "guitar-smash": 1.6, "polo-gallop": 1.8, bugle: 1.8, march: 1.2, radio: 0.8, trebuchet: 2.2, salute: 0.7, "polo-swing": 0.5, drumroll: 1.5 };
  /** Play a sound file once (id: a file in /fight/sfx, or "custom/<id>"). */
  play(id: string, gain = 1, rate = 1, bus?: MixBus) {
    const ctx = this.ctx, buf = this.files.get(id);
    if (!ctx || !buf || this.muted) return false;
    return !!this.playBuffer(buf, id.startsWith("custom/") ? id : `sfx/${id}`, gain, rate, bus ?? (id.startsWith("ann-") ? "voice" : "sfx"), FightAudio.MAX_LEN[id]);
  }

  /** Play a buffer with the sound board's trims for its key: skip the start, stop at the cut (with a fade), volume. */
  private playBuffer(buf: AudioBuffer, key: SoundKey, gain: number, rate: number, bus: MixBus, defaultCut?: number) {
    const ctx = this.ctx!;
    const from = Math.max(0, Math.min(buf.duration - 0.05, soundConfig.starts[key] ?? 0));
    const cut = soundConfig.cuts[key] ?? defaultCut;
    const level = gain * (soundConfig.gains[key] ?? 1);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = level;
    src.connect(g).connect(this.bus[bus]); src.start(0, from);
    if (cut && buf.duration - from > cut) {
      const t = ctx.currentTime, fade = Math.min(0.25, cut / 3);
      g.gain.setValueAtTime(level, t + cut - fade);
      g.gain.linearRampToValueAtTime(0, t + cut);
      src.stop(t + cut + 0.02);
    }
    return src;
  }

  /** The announcer: "round-1", "laro", "ko", "win-malik"… */
  announce(id: string) { this.play(`ann-${id}`, 1.25); }

  /** The crowd reacts (at most every 0.8 s, so a combo doesn't stack them). */
  crowd(kind: "cheer" | "ooh" | "roar") {
    const now = this.ctx?.currentTime ?? 0;
    if (kind !== "roar" && now - this.lastCrowd < 0.8) return;
    this.lastCrowd = now;
    this.play(kind, kind === "roar" ? 0.7 : 0.45);
  }

  /** The stage's background loops: the crowd's murmur, the torches, a soft dhol. */
  private stageLoops: [string, number][] = [["crowd-loop", 0.32], ["torch-loop", 0.12], ["dhol-loop", 0.1]];
  /** The stage's own loops (stages.ts). */
  setStageLoops(loops: [string, number][]) { this.stageLoops = loops; }
  startLoops() {
    this.stopLoops();
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    for (const [id, gain] of this.stageLoops) {
      const buf = this.files.get(id);
      if (!buf) continue;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g).connect(this.bus.sfx); src.start(0, Math.random() * buf.duration);
      this.loops.push(src);
    }
  }
  stopLoops() {
    for (const l of this.loops) try { l.stop(); } catch { /* ended */ }
    this.loops = [];
  }

  /** The game's intro sound (Malik humming the AoE theme), played once when the game opens. */
  private introPlayed = false;
  intro() {
    if (this.introPlayed) return;
    this.introPlayed = true;
    this.introAt = Date.now();
    // the announcer calls the game's name, then Malik hums the AoE theme
    this.announce("title");
    setTimeout(() => this.line("game-intro", 0), 1700);
  }

  /** Seconds a clip lasts (for how long its caption stays up). */
  length = (id: string) => {
    const b = this.clips.get(id);
    if (!b) return 2;
    const left = b.duration - (soundConfig.starts[`audio/${id}`] ?? 0);
    return Math.min(left, soundConfig.cuts[`audio/${id}`] ?? left);
  };

  /** A song sting under a voice line (STINGS): the fight music dips while it plays. */
  private sting(id: string) {
    const ctx = this.ctx, buf = this.tracks.get(id);
    if (!ctx || !buf || this.muted) return;
    const src = ctx.createBufferSource(); src.buffer = buf;
    // on the voice channel: it belongs to the line (the music channel is kept low, which made the song inaudible)
    const g = ctx.createGain(); g.gain.value = 0.4 * (soundConfig.gains[`music/${id}`] ?? 1);
    src.connect(g).connect(this.bus.voice); src.start();
    const now = this.now;
    if (now) { now.gain.gain.setTargetAtTime(0.03, ctx.currentTime, 0.2); now.gain.gain.setTargetAtTime(FightAudio.MUSIC[now.id as "menu" | "fight"].volume, ctx.currentTime + buf.duration, 0.6); }
  }

  line(id: string, who: 0 | 1) {
    if (STINGS[id]) this.sting(STINGS[id]);
    const ctx = this.ctx, buf = this.clips.get(id);
    if (!ctx || !buf || this.muted) return;
    try { this.voice[who]?.stop(); } catch { /* already ended */ }
    this.voice[who] = this.playBuffer(buf, `audio/${id}`, 1.15, 1, "voice");
  }

  /** A sound the sound board chose, by key: a voice line ("audio/…"), a sound effect ("sfx/…") or an upload. */
  playKey(key: SoundKey, who: 0 | 1, asVoice: boolean) {
    if (!key) return;
    if (key.startsWith("audio/")) return this.line(key.slice(6), who);
    const ctx = this.ctx, id = key.startsWith("sfx/") ? key.slice(4) : key, buf = this.files.get(id);
    if (!ctx || !buf || this.muted) return;
    if (asVoice) { try { this.voice[who]?.stop(); } catch { /* ended */ } this.voice[who] = this.playBuffer(buf, key, 1.15, 1, "voice"); }
    else this.playBuffer(buf, key, 0.9, 1, "sfx", FightAudio.MAX_LEN[id]);
  }

  /** The fight's sound and voice events, with the sound board's choices for each move. */
  handle(e: GameEvent, s: GameState) {
    const who = e.who ?? 0;
    const pick = e.move ? soundConfig.moves[`${s.p[who].def}.${e.move}`] : undefined;
    if (e.kind === "move" && pick) {
      if (pick.sfx) this.playKey(pick.sfx, who, false);
      if (pick.line) this.playKey(pick.line, who, true);
    }
    if (e.kind === "sfx" && e.sfx && pick?.sfx === undefined) this.sfx(e.sfx);
    if (e.kind === "line" && e.line && pick?.line === undefined) this.line(e.line, who);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) { for (const v of this.voice) try { v?.stop(); } catch { /* ended */ } this.stopLoops(); this.stopMusic(0.1); }
    else if (this.want) this.playMusic(this.want);
  }

  sfx(kind: Sfx) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    // the generated sound, a random take with a little pitch variety
    const files = FightAudio.FILES[kind]?.filter((id) => this.files.has(id));
    if (files?.length) {
      const quiet = kind === "whoosh" || kind === "jump" || kind === "land" ? 0.55 : kind === "buzz" ? 0.5 : 0.9;
      this.play(files[Math.floor(Math.random() * files.length)], quiet, 0.94 + Math.random() * 0.12);
      return;
    }
    const t = ctx.currentTime;
    const out = this.bus.sfx;
    const noise = (dur: number, from: number, to: number, gain: number, type: BiquadFilterType = "bandpass") => {
      const len = Math.ceil(ctx.sampleRate * dur);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = ctx.createBufferSource(); s.buffer = b;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(f).connect(g).connect(out); s.start(t);
    };
    const tone = (type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t + delay); o.frequency.exponentialRampToValueAtTime(f1, t + delay + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + delay); g.gain.exponentialRampToValueAtTime(gain, t + delay + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      o.connect(g).connect(out); o.start(t + delay); o.stop(t + delay + dur + 0.05);
      return o;
    };
    switch (kind) {
      case "whoosh": noise(0.16, 800, 3000, 0.25); break;
      case "hit": noise(0.09, 2500, 600, 0.6); tone("sine", 180, 60, 0.12, 0.6); break;
      case "heavyHit": noise(0.16, 1800, 300, 0.8); tone("sine", 140, 40, 0.22, 0.9); break;
      case "block": tone("square", 900, 600, 0.06, 0.18); noise(0.05, 4000, 2000, 0.25); break;
      case "slam": tone("sine", 90, 30, 0.35, 1); noise(0.3, 600, 100, 0.6, "lowpass"); break;
      case "ko": tone("sine", 110, 30, 0.9, 1); noise(0.6, 900, 80, 0.7, "lowpass"); break;
      case "bell": for (const [f, d] of [[880, 0], [1320, 0], [880, 0.35]] as const) tone("triangle", f, f * 0.98, 0.8, 0.25, d); break;
      case "coin": tone("square", 1760, 1760, 0.06, 0.12); tone("square", 2637, 2637, 0.18, 0.12, 0.06); break;
      case "absorb": tone("sawtooth", 220, 440, 0.25, 0.12); break;
      case "goat": case "stampede": {
        // a bleat: a wobbling nasal tone
        const n = kind === "stampede" ? 4 : 1;
        for (let i = 0; i < n; i++) {
          const o = tone("sawtooth", 520 + i * 60, 470 + i * 50, 0.55, 0.12, i * 0.18);
          const lfo = ctx.createOscillator(); lfo.frequency.value = 18;
          const lg = ctx.createGain(); lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
          lfo.start(t + i * 0.18); lfo.stop(t + i * 0.18 + 0.6);
        }
        if (kind === "stampede") noise(1.2, 300, 120, 0.5, "lowpass");
        break;
      }
      case "buzz": {
        const o = tone("sawtooth", 620, 600, 1.2, 0.05);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 9;
        const lg = ctx.createGain(); lg.gain.value = 30; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + 1.3);
        break;
      }
    }
  }
}
