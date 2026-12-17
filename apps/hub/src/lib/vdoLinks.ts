// Every VDO.Ninja link as one text file (Setup → Camera links → Download all links): each camera grouped by room
// with where it stands, then the sound and program links. The links carry the room password: crew only.

import { casterMicPushUrl, commsPushUrl, monitorPushUrl, monitorViewUrl, pushUrl, type Camera, type HubConfig } from "./cameras";

/** Where each LOS6 camera goes (players on the middle three of a cabin's five PCs: lib/seats.ts). */
const WHERE: Record<string, string> = {
  a1: "on the monitor of PC A2 (the team's 2nd best)",
  a2: "on the monitor of PC A3 (the captain) · its MIC carries Team A's voices",
  a3: "on the monitor of PC A4 (the 3rd)",
  b1: "on the monitor of PC B2 (the team's 2nd best)",
  b2: "on the monitor of PC B3 (the captain) · its MIC carries Team B's voices",
  b3: "on the monitor of PC B4 (the 3rd)",
  wallA: "the cabin's one room camera: far end of the glass, looking back along it toward the door (the whole team side-on)",
  wallB: "the cabin's one room camera: far end of the glass, looking back along it toward the door (the whole team side-on)",
};

export function vdoLinksText(cfg: HubConfig, now = new Date()): string {
  const L: string[] = [];
  const bar = "=".repeat(60);
  const cam = (c: Camera) => L.push(`${c.name}${WHERE[c.id] ? `\n  where: ${WHERE[c.id]}` : ""}\n  ${pushUrl(c, cfg)}\n`);
  L.push(
    "LOS6 · VDO.Ninja links",
    `Made ${now.toLocaleString("en-GB", { timeZone: "Asia/Karachi" })} (Lahore time)`,
    "",
    "Open each link on the device that IS that camera (phone, laptop or the PC with the webcam), allow the camera",
    "(and mic where asked), and leave the tab open. OBS picks them up by itself after Setup → Rebuild.",
    "These links carry the room password: share them only with the crew setting up the cameras.",
    "",
  );
  const vdo = cfg.cameras.filter((c) => c.kind === "vdo");
  const rooms = [...new Set(vdo.map((c) => c.room ?? "Other"))];
  for (const room of rooms) {
    L.push(bar, room.toUpperCase(), bar, "");
    vdo.filter((c) => (c.room ?? "Other") === room).forEach(cam);
  }
  L.push(bar, "SOUND AND PROGRAM", bar, "");
  for (const cm of cfg.comms ?? []) {
    if (cm.source === "custom") L.push(`Team ${cm.team} comms (its own device: pick the mic, or Discord's sound)\n  ${commsPushUrl(cm, cfg)}\n`);
    else if (cm.source === "discord") L.push(`Team ${cm.team} comms: no link, it's the stream PC's Discord (the crew joins Team ${cm.team}'s voice channel there).\n`);
    else L.push(`Team ${cm.team} comms: no link of its own, it comes from the ${cfg.cameras.find((c) => c.id === cm.cameraId)?.name ?? cm.cameraId} link above (keep that device's mic on).\n`);
  }
  L.push(`Caster mic over VDO.Ninja (skip it when the casters' mic goes straight into OBS)\n  ${casterMicPushUrl(cfg)}\n`);
  if (cfg.monitor) {
    L.push(`Program monitor: open on the OBS PC with OBS Virtual Camera started (the program picture, no sound)\n  ${monitorPushUrl(cfg)}\n`);
    L.push(`Program monitor, watch link (e.g. on the casters' PC; picture only)\n  ${monitorViewUrl(cfg)}\n`);
  }
  return L.join("\n").replace(/\r?\n/g, "\r\n");
}

/** Save the text file in the browser. */
export function downloadVdoLinks(cfg: HubConfig) {
  const url = URL.createObjectURL(new Blob([vdoLinksText(cfg)], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "LOS6-vdo-ninja-links.txt" });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
