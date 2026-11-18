// Crowd photo wall (migration 0045: table crowd_photos, public bucket "crowd"). Spectators
// upload from the spectator app (shrunk in the browser first), the crew approve or reject
// them (Live → Graphics → Crowd photos, or Copilot), and approved ones rotate on the venue
// TVs and the break screen. Reviewing can be undone.

import { useEffect, useState } from "react";
import type { BroadcastAction } from "./actions";
import { supabase } from "./auth";
import { readFailed, everyWhileShown } from "./net";
import { offerUndo } from "./undo";

export type Photo = { id: string; user_id: string; path: string; caption: string | null; status: "pending" | "approved" | "rejected"; created_at: string; reviewed_at: string | null };

export const photoUrl = (path: string) => supabase.storage.from("crowd").getPublicUrl(path).data.publicUrl;

/** Live photos: approved only (public), or every one this person may see (staff: all). */
export function usePhotos(which: "approved" | "all" = "approved", limit = 60, userId?: string | null) {
  const [rows, setRows] = useState<Photo[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      let q = supabase.from("crowd_photos").select("*").order("created_at", { ascending: false }).limit(limit);
      if (which === "approved") q = q.eq("status", "approved");
      if (userId) q = q.eq("user_id", userId);
      q.then(({ data, error }) => { if (readFailed(error, load)) return; if (alive && data) setRows(data as Photo[]); });
    };
    load();
    const ch = supabase.channel("photos-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "*", schema: "public", table: "crowd_photos" }, load)
      .subscribe((s) => s === "SUBSCRIBED" && load());
    // the TVs also re-read now and then, in case realtime missed one
    const stop = everyWhileShown(load, 60_000);
    return () => { alive = false; stop(); supabase.removeChannel(ch); };
  }, [which, limit, userId]);
  return rows;
}

/** Shrinks a photo to at most 1600 px on the long side, as WebP (JPEG if the browser can't). */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error("That file isn’t a photo this browser can open.");
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.85));
  return blob ?? await new Promise<Blob>((r, x) => c.toBlob((b) => (b ? r(b) : x(new Error("Couldn’t prepare the photo."))), "image/jpeg", 0.85));
}

export async function uploadPhoto(file: File, caption: string, userId: string) {
  const blob = await shrink(file);
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from("crowd").upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { error } = await supabase.from("crowd_photos").insert({ path, caption: caption.trim().slice(0, 80) || null });
  if (error) {
    await supabase.storage.from("crowd").remove([path]);
    throw new Error(error.message);
  }
}

/** Takes back your own photo while it's still waiting (row and file). */
export async function withdrawPhoto(p: Photo) {
  const { error } = await supabase.from("crowd_photos").delete().eq("id", p.id);
  if (error) throw new Error(error.message);
  await supabase.storage.from("crowd").remove([p.path]);
}

/** Approve / reject (or hide an approved one = reject). Offers an undo. */
export async function reviewPhoto(p: Pick<Photo, "id" | "status" | "caption">, status: Photo["status"], me: string | null) {
  const now = new Date().toISOString();
  const { error } = await supabase.from("crowd_photos").update({ status, reviewed_by: me, reviewed_at: now }).eq("id", p.id);
  if (error) throw new Error(error.message);
  offerUndo(`Photo${p.caption ? ` “${p.caption}”` : ""} ${status === "approved" ? "approved" : status === "rejected" ? "rejected" : "sent back to waiting"}`, async () => {
    const r = await supabase.from("crowd_photos").update({ status: p.status, reviewed_by: p.status === "pending" ? null : me, reviewed_at: p.status === "pending" ? null : now }).eq("id", p.id);
    if (r.error) throw new Error(r.error.message);
  });
}

/** Copilot: how many photos wait, and approve or reject one (Allow first). */
export function photoActions(me: string | null): BroadcastAction[] {
  return [
    { id: "photos.read", label: "Crowd photos waiting", risk: "safe",
      description: "Crowd photos spectators uploaded: how many wait for review, how many are on the wall, and the waiting ones (id, caption, when). Copilot can't see the pictures themselves.",
      run: async () => {
        const { data, error } = await supabase.from("crowd_photos").select("id, caption, status, created_at").order("created_at", { ascending: false }).limit(60);
        if (error) throw new Error(error.message);
        const rows = data as Photo[];
        const wait = rows.filter((r) => r.status === "pending");
        return `${wait.length} waiting, ${rows.filter((r) => r.status === "approved").length} on the wall, ${rows.filter((r) => r.status === "rejected").length} rejected.\n`
          + wait.map((r) => `${r.id} “${r.caption ?? ""}” ${new Date(r.created_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" })}`).join("\n");
      } },
    { id: "photos.review", label: "Approve or reject a crowd photo", risk: "sensitive",
      description: "Put a crowd photo on the wall (approve), keep it off (reject), or take one off the wall (reject). You can't see the picture: only do this when the person has looked at it and asks. Can be undone.",
      params: [
        { name: "id", type: "string", description: "Photo id from photos.read" },
        { name: "status", type: "string", description: "approved or rejected", enum: ["approved", "rejected"] },
      ],
      run: async (a) => {
        const { data, error } = await supabase.from("crowd_photos").select("id, status, caption").eq("id", String(a?.id ?? "")).maybeSingle();
        if (error || !data) throw new Error(`No photo with id ${a?.id}.`);
        const status = a?.status === "approved" ? "approved" : "rejected";
        await reviewPhoto(data as Photo, status, me);
        return `Photo ${status}.`;
      } },
  ];
}
