import { useCallback, useEffect, useState } from "react";
import type { AoeAccount } from "../components/AccountPicker";
import { supabase } from "./auth";

export type DayPlan = { date: string; from: string; to: string };

export type Registration = {
  user_id: string;
  attend_as: "player" | "spectator";
  aoe_name: string | null;
  aoe_profile_id: number | null;
  aoe_accounts: AoeAccount[];      // up to 2, most active first (aoe_name/aoe_profile_id mirror the first)
  team_name: string | null;
  phone: string | null;
  can_cast: boolean;
  cast_sets: number | null;
  days: DayPlan[];
  needs_transport: boolean;
  coming_from: string | null;     // place name of the pickup point
  pickup_lat: number | null;
  pickup_lng: number | null;
  transport_notes: string | null;
  offers_transport: boolean;      // can drive others
  offer_seats: number | null;
  offer_from: string | null;      // place name of where they set off
  offer_lat: number | null;
  offer_lng: number | null;
  offer_notes: string | null;     // route, who they can/can't take, luggage, timing
  needs_accommodation: boolean;
  stay_from: string | null;
  stay_to: string | null;
  accommodation_notes: string | null;
  pledge_amount: number | null;   // optional pledge to the event fund (mirrored into donations as "pledged")
  pledge_currency: string | null;
  pledge_anonymous: boolean;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
};

/** The signed-in user's registration (undefined while loading, null if they haven't signed up). */
export function useMyRegistration(userId: string | undefined) {
  const [reg, setReg] = useState<Registration | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("registrations").select("*").eq("user_id", userId).maybeSingle();
    if (error) {
      setError(error.message);
      setReg(null);
    } else setReg((data as Registration) ?? null);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (r: Omit<Registration, "user_id" | "created_at" | "updated_at">) => {
    const row = { ...r, user_id: userId, updated_at: new Date().toISOString() };
    const { data, error } = await supabase.from("registrations").upsert(row).select().single();
    if (error) throw new Error(error.message);
    setReg(data as Registration);
    return data as Registration;
  };

  return { reg, error, save, reload: load };
}

/** Admin: everyone's registration joined with their Discord profile. */
export type RegistrationRow = Registration & {
  profile: { username: string | null; display_name: string | null; nickname: string | null; avatar_url: string | null; photo_url?: string | null } | null;
};

export async function loadAllRegistrations(): Promise<RegistrationRow[]> {
  const { data, error } = await supabase
    .from("registrations")
    .select("*, profile:profiles(username, display_name, nickname, avatar_url, photo_url)")
    .order("created_at");
  if (error) throw new Error(error.message);
  // a day saved in an older shape (just the date) mustn't break the lists
  return (data as RegistrationRow[]).map((r) => ({ ...r, days: (Array.isArray(r.days) ? r.days : []).map((d) => (typeof d === "string" ? { date: d, from: "", to: "" } : d)).filter((d) => d?.date) }));
}

/** Admin: overwrite someone else's sign-up, and optionally their nickname. */
/** keepPledge: false for the crew, who don't touch pledges (the database refuses them too). */
export async function adminSaveRegistration(userId: string, r: Omit<Registration, "user_id" | "created_at" | "updated_at">, nickname?: string | null, keepPledge = true) {
  // The form is opened with the admin list's row, which also carries the joined
  // `profile` and the row keys: send only real, editable columns.
  const { profile: _p, user_id: _u, created_at: _c, updated_at: _up, ...all } = r as Partial<RegistrationRow>;
  const fields: Record<string, unknown> = { ...all };
  if (!keepPledge) for (const k of Object.keys(fields)) if (k.startsWith("pledge_")) delete fields[k];
  const { error } = await supabase.from("registrations").update({ ...fields, updated_at: new Date().toISOString() }).eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (nickname !== undefined) {
    const { error: e2 } = await supabase.rpc("admin_set_nickname", { target: userId, nick: nickname ?? "" });
    if (e2) throw new Error(e2.message);
  }
}
