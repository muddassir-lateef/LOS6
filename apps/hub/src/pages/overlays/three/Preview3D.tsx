// /overlay/3d?scene=battlefield|banners|trophy|towers: each 3D scene on its
// own with sample data, for checking the look and for exporting video
// (scripts/render-3d.mjs). ?t=<ms> freezes a frame.

import { useEffect, useState } from "react";
import { Stage } from "../Overlays";
import { VersusBanners } from "./Banners";
import { Battlefield3D } from "./Battlefield";
import { StandingsTowers, type TowerTeam } from "./Towers";
import { TrophyReveal } from "./Trophy";

const SAMPLE: TowerTeam[] = [
  { name: "Team A", color: "#3b82f6", value: 9 },
  { name: "Team B", color: "#ef4444", value: 6 },
  { name: "Team C", color: "#22a06b", value: 7 },
  { name: "Team D", color: "#d4a017", value: 3 },
  { name: "Team E", color: "#8b5cf6", value: 4 },
];

export function Preview3D() {
  const q = new URLSearchParams(location.search);
  const scene = q.get("scene") ?? "battlefield";
  const colorA = q.get("a") ?? "#3b82f6";
  const colorB = q.get("b") ?? "#ef4444";
  const [key, setKey] = useState(0);
  const [teams, setTeams] = useState(SAMPLE);
  // click to replay intros / shuffle the standings
  useEffect(() => {
    const onClick = () => {
      setKey((k) => k + 1);
      setTeams((ts) => ts.map((t) => ({ ...t, value: Math.round(Math.random() * 10) })));
    };
    addEventListener("click", onClick);
    return () => removeEventListener("click", onClick);
  }, []);

  if (scene === "trophy") return <Stage solid><TrophyReveal playKey={key} color={q.get("color") ?? colorA} /></Stage>;
  if (scene === "banners") return <Stage><VersusBanners colorA={colorA} colorB={colorB} playKey={key} /></Stage>;
  if (scene === "towers") return <Stage><StandingsTowers teams={teams} /></Stage>;
  return <Stage solid><Battlefield3D intensity={Number(q.get("intensity") ?? 1)} vignette={q.get("vignette") !== "0"} /></Stage>;
}
