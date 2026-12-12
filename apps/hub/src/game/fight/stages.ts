// The stages: painted backgrounds (/fight/stages/<id>.webp, made in Nano Banana), named after the tournament's maps,
// each with its own life in the air, birds, crowd and sound.
export interface StageDef {
  id: "lahore" | "arena" | "forest" | "desert" | "coast";
  name: string;
  /** Lahore: the animated crowd stands behind the painted wall; this is where the wall's top is (0-1 of the height) */
  wallY?: number;
  crowd?: boolean;
  kites?: boolean;
  birds: "pigeons" | "gulls" | "crows" | null;
  particles: "dust" | "leaves" | "sand" | "spray";
  /** background sound loops and their volumes */
  loops: [string, number][];
}

export const STAGES: StageDef[] = [
  { id: "lahore", name: "Lahore Fort", wallY: 0.765, crowd: true, kites: true, birds: "pigeons", particles: "dust", loops: [["crowd-loop", 0.32], ["dhol-loop", 0.1]] },
  { id: "arena", name: "Arena", birds: "pigeons", particles: "dust", loops: [["crowd-loop", 0.42]] },
  { id: "forest", name: "Black Forest", birds: "crows", particles: "leaves", loops: [["forest-loop", 0.45]] },
  { id: "desert", name: "Arabia", birds: null, particles: "sand", loops: [["desert-loop", 0.45]] },
  { id: "coast", name: "Tres Leches", birds: "gulls", particles: "spray", loops: [["coast-loop", 0.45]] },
];

export const stageById = (id: string | undefined) => STAGES.find((s) => s.id === id) ?? STAGES[0];
export const randomStage = () => STAGES[Math.floor(Math.random() * STAGES.length)];
