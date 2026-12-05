// Feature switches (Settings → Features): what this event uses. A switched-off feature's cards,
// buttons, Copilot tools, reminders and screens go away everywhere: the dashboard, the spectator
// app, the venue TVs and the break screen. Kept in the shared overlay state (public), so every
// screen reads the same switches. All on by default.

import type { HubState } from "./state";

export type FeatureKey = "clipOfDay" | "mvp" | "photos" | "predictor" | "remote" | "simulator";
export const FEATURES: { key: FeatureKey; label: string; hint: string }[] = [
  { key: "clipOfDay", label: "Clip of the day", hint: "The vote on today's starred clips, and playing the winner." },
  { key: "mvp", label: "MVP votes", hint: "A vote for each series' MVP; the tournament MVP; on the break screen and the casters' page." },
  { key: "photos", label: "Crowd photos", hint: "Spectators share photos from the app; approved ones show on the TVs and the break screen." },
  { key: "predictor", label: "Predictor of the day", hint: "Crowning the day's best predictor, streaks in the app, the break screen corner." },
  { key: "remote", label: "Phone replay remote", hint: "/remote: crew run replays from their phones." },
  { key: "simulator", label: "Simulator button", hint: "Live → Simulator: rehearse sets and try the cabin screens' intelligence, then put the event back. Switch it off when the tournament starts (a simulation still running keeps its bar, so it can be ended)." },
];
export type Features = Record<FeatureKey, boolean>;
export const ALL_ON: Features = { clipOfDay: true, mvp: true, photos: true, predictor: true, remote: true, simulator: true };

/** Is this feature on? */
export const featureOn = (s: Pick<HubState, "features"> | null | undefined, k: FeatureKey) => s?.features?.[k] !== false;

/** Copilot / Ctrl+K / Next step tools that belong to a feature (hidden when it's off). */
export const FEATURE_TOOLS: Record<string, FeatureKey> = {
  "clips.vote": "clipOfDay", "clips.winner": "clipOfDay",
  "mvp.open": "mvp",
  "photos.read": "photos", "photos.review": "photos",
  "predictor.crown": "predictor", "predictor.read": "predictor",
  "mvp.read": "mvp",
};
export const toolOn = (s: Pick<HubState, "features">, id: string) => !FEATURE_TOOLS[id] || featureOn(s, FEATURE_TOOLS[id]);
