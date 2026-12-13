// Wehle Warriors: shared types. The simulation (sim.ts) is a pure function of its state and the two players'
// inputs each frame, at a fixed 60 frames a second, so it can later be rolled back for online play.

export const FPS = 60;
export const STAGE_W = 1280; // the stage is one screen wide; walls at both ends
export const GROUND = 620; // y of the floor (y grows downwards)
export const WALL = 95; // how close to the screen edge a fighter can go

/** One frame of one player's buttons. */
export interface Input {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  light: boolean;
  heavy: boolean;
  special: boolean;
  taunt: boolean;
}
export const NO_INPUT: Input = { left: false, right: false, up: false, down: false, light: false, heavy: false, special: false, taunt: false };

export type FighterId = "malik" | "indy" | "zaryab" | "msultanr" | "irtaza";

/** How a hit must be blocked: high (standing or crouching), low (crouching only), overhead (standing only), or not at all. */
export type HitLevel = "mid" | "low" | "overhead" | "grab";

export interface HitBox {
  /** in front of the fighter's centre (flipped when facing left), and above the ground (negative = up) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HitDef {
  box: HitBox;
  damage: number;
  level: HitLevel;
  hitstun: number;
  blockstun: number;
  /** push on hit (and on block, halved) */
  push: number;
  knockdown?: boolean;
  /** launches the victim (vy) */
  launch?: number;
  /** hits during the same move after the first one (multi-hit) */
  rehitEvery?: number;
}

export interface ProjectileDef {
  kind: "goat" | "mosquito" | "coin" | "stampede" | "spirit" | "peg" | "chord" | "shout" | "cannonball" | "boulder";
  /** drops from the sky onto the opponent's position instead of flying from the thrower */
  fromSky?: boolean;
  /** spawn point in front of the fighter */
  x: number;
  y: number;
  vx: number;
  vy?: number;
  gravity?: number;
  /** bounces on the floor */
  bounce?: number;
  life: number;
  hit: HitDef;
  /** number of hits it can land before it's used up */
  hits: number;
  w: number;
  h: number;
}

/** A move: frame timings plus what happens on given frames. Frame numbers count from 0. */
export interface MoveDef {
  id: string;
  /** the animation shown (the sprite sheet name) */
  anim: Anim;
  frames: number;
  /** frames during which the hitbox is out, [first, last] */
  active?: [number, number];
  hit?: HitDef;
  /** frame on which a projectile is thrown */
  throwAt?: number;
  projectile?: ProjectileDef | ProjectileDef[];
  /** forward speed per frame during [from, to] */
  move?: { from: number; to: number; vx: number; vy?: number };
  /** the voice line (a clip id in /fight/audio) and its caption */
  line?: string;
  /** a sound effect when it starts */
  sfx?: Sfx;
  /** can be used in the air (jump attacks) */
  air?: boolean;
  /** super meter spent */
  cost?: number;
  /** special behaviour handled in sim.ts */
  kind?: "absorb" | "grab" | "rush" | "taunt" | "tarzan" | "rage";
  /** frames that can't be hit (passes through attacks) */
  invuln?: [number, number];
  /** frames where hits from an opponent in the air don't land (the anti-air's upper-body invincibility) */
  antiAirInvuln?: [number, number];
}

export type Anim =
  | "idle" | "walk" | "jump" | "crouch" | "light" | "heavy" | "crouchLight" | "crouchHeavy" | "airLight" | "airHeavy"
  | "block" | "crouchBlock" | "hurt" | "knockdown" | "getup" | "victory" | "defeat" | "intro" | "taunt"
  | "special1" | "special2" | "special3" | "special4" | "super" | "superHit" | "grabbed" | "grabSlam"
  | "run" | "backstep" | "roll" | "throw" | "dare";

export type Sfx = "whoosh" | "hit" | "heavyHit" | "block" | "goat" | "buzz" | "coin" | "ko" | "bell" | "stampede" | "slam" | "absorb"
  | "jump" | "land" | "grab" | "vine" | "super" | "release" | "handshake"
  | "gallop" | "lance" | "whistle" | "chord" | "riff" | "guitarSmash" | "bugle" | "drumroll" | "march" | "salute" | "radio" | "trebuchet" | "cannon";

export interface FighterDef {
  id: FighterId;
  name: string;
  title: string;
  /** placeholder art colours until the sprites arrive */
  colors: { body: string; trim: string; skin: string; hair: string; legs: string };
  walk: number;
  backWalk: number;
  jumpV: number;
  jumpX: number;
  /** body size, for hurtboxes */
  w: number;
  h: number;
  moves: Record<string, MoveDef>;
  /** which move each input does */
  map: {
    light: string;
    heavy: string;
    crouchLight: string;
    crouchHeavy: string;
    airLight: string;
    airHeavy: string;
    special: string;
    specialFwd: string;
    specialDown: string;
    /** back + Special (only some fighters) */
    specialBack?: string;
    super: string;
    taunt: string;
  };
  lines: { intro?: string; round?: string; round2?: string; win?: string; lose?: string; lowHp?: string; revive?: string; slam?: string;
    /** a throw lands */ throw?: string; /** hit by the opponent's super */ hurt?: string; /** won a round without losing health */ perfect?: string };
}

export interface Projectile {
  owner: 0 | 1;
  def: ProjectileDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  hitsLeft: number;
  facing: 1 | -1;
  /** frames until it can hit again (multi-hit) */
  cool: number;
  /** damage multiplier from the thrower's repeats (see FighterState.power) */
  power: number;
}

export type Phase = "intro" | "ready" | "fight" | "ko" | "roundEnd" | "matchEnd";

export interface FighterState {
  def: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  meter: number;
  /** what the fighter is doing */
  state: "idle" | "walk" | "run" | "prejump" | "jump" | "crouch" | "move" | "hitstun" | "blockstun" | "knockdown" | "getup" | "grabbed" | "ko" | "victory" | "defeat" | "intro";
  moveId: string | null;
  /** frames into the current state or move */
  t: number;
  /** frames left in hitstun / blockstun / knockdown */
  stun: number;
  crouching: boolean;
  /** hits already landed by the current move (for multi-hit timing) */
  lastHitT: number;
  hitsThisMove: number;
  /** Indy's absorb: damage stored */
  stored: number;
  absorbed: number;
  /** Malik's revive, once a match */
  reviveUsed: boolean;
  lowHpSaid: boolean;
  /** input edge detection */
  prev: Input;
  /** buffered button presses (frames left) */
  buf: { light: number; heavy: number; special: number };
  /** the direction held when the buffered button was pressed (a quick tap of down/forward + button still counts) */
  pressDown: boolean;
  pressFwd: boolean;
  pressBack: boolean;
  /** frames since each direction was last held (for specials: a tap just before the button counts) */
  dirDown: number;
  dirFwd: number;
  dirBack: number;
  /** MSultanr's rage ("Rola"): counts down through the rage, then the wait before it can be used again (see sim RAGE_*) */
  rage: number;
  /** frames left in which this fighter can't be thrown or grabbed (just got up, or just out of hit/blockstun) */
  noThrow: number;
  /** anti-spam: the special last used, how many times in a row, and when; power is the current move's damage
   *  multiplier (the same special again and again within 3 s gets weaker) */
  staleMove: string;
  staleN: number;
  staleAt: number;
  power: number;
  /** an air attack has been used in this jump (one a jump) */
  airUsed: boolean;
  /** the taunt has already paid its meter this round */
  tauntPaid: boolean;
  /** double-tap timers (frames left to tap again): forward runs, back backsteps */
  tapF: number;
  tapB: number;
  /** the jump's direction, chosen as it starts (-1, 0, 1) */
  jumpDir: number;
  /** a throw: +1 forward, -1 over the shoulder */
  throwDir: number;
  combo: number;
  wins: number;
}

export interface Line {
  /** clip id */
  id: string;
  who: 0 | 1;
  /** frame it started */
  at: number;
}

export interface GameEvent {
  kind: "sfx" | "line" | "hit" | "block" | "ko" | "round" | "fight" | "shake" | "flash" | "focus" | "move";
  /** focus, move: the move being performed (sfx, line: set when it's the sound of a move starting) */
  move?: string;
  sfx?: Sfx;
  line?: string;
  who?: 0 | 1;
  x?: number;
  y?: number;
  big?: boolean;
}

export interface GameState {
  frame: number;
  phase: Phase;
  phaseT: number;
  round: number;
  /** frames left on the round clock */
  clock: number;
  p: [FighterState, FighterState];
  proj: Projectile[];
  /** frames everything is frozen after a hit (hitstop) */
  freeze: number;
  /** winner of the last round (-1 = draw) and of the match */
  roundWinner: -1 | 0 | 1 | null;
  matchWinner: 0 | 1 | null;
  /** effects for the renderer and the sound, collected each frame */
  events: GameEvent[];
  rng: number;
  /** slow motion (the KO): frames left; the fight moves one frame in three */
  slow: number;
  /** rounds needed to win the match (2; the toss fight is a single round) */
  roundsToWin: number;
}

export const ROUND_SECONDS = 60;
export const MAX_HP = 1000;
/** one super stock; the meter holds up to three */
export const MAX_METER = 1000;
export const METER_CAP = 3000;
export const ROUNDS_TO_WIN = 2;
