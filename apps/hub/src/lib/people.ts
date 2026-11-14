// People: the name everyone knows someone by ("Known as") and their cut-out photo.
//
// Known as is profiles.nickname. admin_set_alias (migration 0049) changes it AND the copies of the
// name the app keeps (published teams, game log, MVP votes), so it's the same everywhere: overlays,
// line-up, versus, player cards, casters, TVs, the app, recap and export.
//
// A photo is a cut-out (transparent background) made from a picture on a flat green background
// (the Gemini prompt in the crew guide) or an already transparent PNG. cutout() removes the green
// in the browser, trims it and shrinks it; it's stored in the public 'faces' bucket and copied into
// the published teams. Without a photo, the Discord picture or the first letter shows, as before.

import { supabase } from "./auth";
import type { PublishedTeam } from "./publishedTeams";
import { offerUndo } from "./undo";

export type Player = PublishedTeam["players"][number];

/** The best picture for a round badge: the cut-out, else the Discord picture. */
export const faceOf = (p: Pick<Player, "photo" | "avatar"> | null | undefined) => p?.photo ?? p?.avatar ?? null;

/** A published player by name (as shown in the game log, line-up and MVP votes). */
export function playerByName(teams: PublishedTeam[] | null | undefined, name: string | null | undefined): Player | null {
  const n = (name ?? "").trim().toLowerCase();
  if (!n) return null;
  for (const t of teams ?? []) for (const p of t.players) if (p.name.trim().toLowerCase() === n) return p;
  return null;
}
/** Their cut-out photo, if they have one. */
export const photoByName = (teams: PublishedTeam[] | null | undefined, name: string | null | undefined) => playerByName(teams, name)?.photo ?? null;

// ------------------------------------------------------------------ the cut-out

const load = (file: Blob) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => rej(new Error("That file isn't a picture this browser can open (use PNG, JPG or WebP)."));
  i.src = URL.createObjectURL(file);
});

/**
 * A picture on a green background (or a transparent PNG) → a trimmed cut-out, at most 640 px tall,
 * as WebP (PNG where the browser can't make WebP). Throws with plain words if it isn't either.
 */
export async function cutout(file: Blob): Promise<Blob> {
  const img = await load(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const W = Math.round(img.width * scale), H = Math.round(img.height * scale);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);
  URL.revokeObjectURL(img.src);
  const im = ctx.getImageData(0, 0, W, H);
  const d = im.data;

  // what's around the edge: green screen, already transparent, or neither
  let edge = 0, green = 0, clear = 0;
  const look = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    edge++;
    if (d[i + 3] < 32) clear++;
    else if (d[i + 1] > d[i] + 40 && d[i + 1] > d[i + 2] + 40) green++;
  };
  for (let x = 0; x < W; x += 4) { look(x, 0); look(x, H - 1); }
  for (let y = 0; y < H; y += 4) { look(0, y); look(W - 1, y); }
  if (green / edge > 0.6) {
    // key out the green: fully clear where it's strongly green, soft at the edges, and take the
    // green tint off hair and edges (despill)
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const spill = g - Math.max(r, b);
      if (spill <= 0) continue;
      const a = spill >= 90 ? 0 : spill <= 25 ? 1 : 1 - (spill - 25) / 65;
      d[i + 3] = Math.round(d[i + 3] * a);
      d[i + 1] = Math.max(r, b);
    }
  } else if (clear / edge < 0.6) {
    throw new Error("This picture has a normal background. Make the cut-out first (green background, see the prompt in the crew guide) or use a transparent PNG.");
  }

  // trim to the person, with a little room
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("Nothing was left after removing the background. Is the person on the green, not green themselves?");
  ctx.putImageData(im, 0, 0);
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const s2 = Math.min(1, 640 / ch);
  const out = document.createElement("canvas");
  out.width = Math.round(cw * s2); out.height = Math.round(ch * s2);
  const o = out.getContext("2d")!;
  o.imageSmoothingQuality = "high";
  o.drawImage(cv, x0, y0, cw, ch, 0, 0, out.width, out.height);
  const as = (type: string) => new Promise<Blob | null>((res) => out.toBlob(res, type, 0.9));
  const webp = await as("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  const png = await as("image/png");
  if (!png) throw new Error("Couldn't make the picture.");
  return png;
}

// ------------------------------------------------------------------ saving

/** Known as (empty = their Discord name again). Renames the stored copies too; offers Undo. */
export async function setAlias(userId: string, alias: string, was: string | null) {
  const { data, error } = await supabase.rpc("admin_set_alias", { target: userId, alias: alias.trim() });
  if (error) throw new Error(error.message);
  const name = String(data ?? alias);
  offerUndo(`Known as: ${name}`, async () => {
    const r = await supabase.rpc("admin_set_alias", { target: userId, alias: was ?? "" });
    if (r.error) throw new Error(r.error.message);
    dispatchEvent(new Event("los6:people"));
  });
  dispatchEvent(new Event("los6:people"));
  return name;
}

/** Makes the cut-out, uploads it and puts it everywhere. Offers Undo (back to the old one, or none). */
export async function setPhoto(userId: string, file: Blob, was: string | null, label: string) {
  const blob = await cutout(file);
  const path = `${userId}/${Date.now()}.${blob.type === "image/webp" ? "webp" : "png"}`;
  const up = await supabase.storage.from("faces").upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
  const url = supabase.storage.from("faces").getPublicUrl(path).data.publicUrl;
  const { error } = await supabase.rpc("admin_set_photo", { target: userId, url });
  if (error) throw new Error(error.message);
  offerUndo(`Photo for ${label}`, () => restorePhoto(userId, was));
  dispatchEvent(new Event("los6:people"));
  return url;
}

/** Takes the photo off (the file stays, so Undo can bring it back). */
export async function clearPhoto(userId: string, was: string | null, label: string) {
  const { error } = await supabase.rpc("admin_set_photo", { target: userId, url: "" });
  if (error) throw new Error(error.message);
  offerUndo(`Photo removed for ${label}`, () => restorePhoto(userId, was));
  dispatchEvent(new Event("los6:people"));
}

async function restorePhoto(userId: string, url: string | null) {
  const r = await supabase.rpc("admin_set_photo", { target: userId, url: url ?? "" });
  if (r.error) throw new Error(r.error.message);
  dispatchEvent(new Event("los6:people"));
}
