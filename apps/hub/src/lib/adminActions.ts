// Copilot · Admin: everything beyond the broadcast, for full admins only.
//   read  (risk "safe")       looks things up and reports back; changes nothing
//   edit  (risk "sensitive")  adds or changes a record; ALWAYS asks Allow / Deny first
// There is deliberately no delete here: removing anything stays a manual click in its tab.
// Every call runs as the signed-in admin, so the database's own rules still apply.

import type { BroadcastAction } from "./actions";
import { displayName, supabase } from "./auth";
import { lockTeams, unlockTeams } from "./publishedTeams";
import { loadAllRegistrations } from "./registration";

const MAX = 7000; // characters per tool result, so answers stay quick and cheap
const out = (title: string, rows: unknown[], extra?: Record<string, unknown>) => {
  const body = JSON.stringify({ ...extra, count: rows.length, rows });
  return `${title}\n${body.length > MAX ? body.slice(0, MAX) + "… (cut short: ask for something narrower)" : body}`;
};
const q = (v: unknown) => String(v ?? "").trim().toLowerCase();
const has = (hay: (string | null | undefined)[], needle: string) => !needle || hay.some((h) => h?.toLowerCase().includes(needle));
const must = <T,>(r: { data: T | null; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};
/** Only the fields that were actually given (the model leaves the rest out). */
const given = (a: Record<string, unknown> | undefined, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => a?.[k] !== undefined && a?.[k] !== null && a?.[k] !== "").map((k) => [k, a![k]]));
const changed = (fields: Record<string, unknown>) => {
  if (!Object.keys(fields).length) throw new Error("Nothing to change: give at least one field.");
  return fields;
};

export function adminActions(me: { id: string | null }): BroadcastAction[] {
  return [
    // ------------------------------------------------------------ reads
    {
      id: "signups.read", label: "Look up sign-ups", risk: "safe",
      description: "Sign-ups with days, casting, transport, stay and WhatsApp. Optional name filter. Read-only.",
      params: [{ name: "name", type: "string", description: "Part of a name or Discord handle", optional: true }],
      run: async (a) => {
        const rows = (await loadAllRegistrations()).filter((r) => has([displayName(r.profile as never), r.profile?.username, r.aoe_name], q(a?.name)));
        return out("Sign-ups", rows.map((r) => ({
          user_id: r.user_id, name: displayName(r.profile as never), as: r.attend_as, days: r.days.map((d) => d.date.slice(5)).join(" "),
          casts: r.can_cast ? r.cast_sets : undefined, ride: r.needs_transport ? `needs from ${r.coming_from ?? "?"}` : r.offers_transport ? `offers ${r.offer_seats}` : undefined,
          stay: r.needs_accommodation ? `${r.stay_from}→${r.stay_to}` : undefined, whatsapp: r.phone ?? undefined, pledge: r.pledge_amount ? `${r.pledge_amount} ${r.pledge_currency}` : undefined,
        })));
      },
    },
    {
      id: "teams.read", label: "Look up the teams", risk: "safe", description: "Published teams with players, and whether they're locked. Read-only.",
      run: async () => {
        const t = must(await supabase.from("published_teams").select("data, published_at, locked_at").eq("id", 1).maybeSingle()) as { data: { teams?: { name: string; players: { name: string }[] }[] } | null; published_at: string | null; locked_at: string | null } | null;
        return out("Teams", (t?.data?.teams ?? []).map((x) => ({ team: x.name, players: x.players.map((p) => p.name) })), { published: !!t?.published_at, locked: !!t?.locked_at });
      },
    },
    {
      id: "schedule.read", label: "Look up the schedule", risk: "safe", description: "Event schedule items (not the match list), optionally for one day (YYYY-MM-DD). Read-only.",
      params: [{ name: "day", type: "string", description: "e.g. 2026-12-18", optional: true }],
      run: async (a) => {
        let s = supabase.from("schedule_items").select("id, day, starts, ends, title, kind, place, owner, notes, done").order("day").order("starts");
        if (a?.day) s = s.eq("day", String(a.day));
        return out("Schedule", must(await s) as unknown[]);
      },
    },
    {
      id: "fund.read", label: "Look up the event fund", risk: "safe", description: "Donations and pledges with totals in PKR. Optional donor filter. Read-only.",
      params: [{ name: "donor", type: "string", description: "Part of a donor name", optional: true }],
      run: async (a) => {
        const rows = (must(await supabase.from("donations").select("id, donor_name, amount, currency, rate_to_pkr, status, received_on, is_anonymous, on_stream, notes").order("received_on", { ascending: false })) as
          { donor_name: string; amount: number; rate_to_pkr: number | null; status: string }[]).filter((d) => has([d.donor_name], q(a?.donor)));
        const pkr = (s: string) => Math.round(rows.filter((d) => d.status === s).reduce((t, d) => t + Number(d.amount) * Number(d.rate_to_pkr ?? 1), 0));
        return out("Event fund", rows, { receivedPKR: pkr("received"), pledgedPKR: pkr("pledged") });
      },
    },
    {
      id: "food.read", label: "Look up food & stay", risk: "safe", description: "Meals (times, vendor, status, headcount, cost) and stays (status, dates, beds, guests). Read-only.",
      run: async () => {
        const meals = must(await supabase.from("meals").select("id, day, at, ends, title, place, vendor, status, headcount, cost, paid_by, public_note, hidden").order("day").order("at")) as unknown[];
        const stays = must(await supabase.from("stays").select("id, name, status, check_in, check_out, beds, paid_by, stay_guests(count)")) as unknown[];
        return out("Food & stay", [], { meals, stays });
      },
    },
    {
      id: "users.read", label: "Look up users", risk: "safe", description: "Everyone who has signed in, with their role (spectator, crew, admin). Optional name filter. Read-only.",
      params: [{ name: "name", type: "string", description: "Part of a name or Discord handle", optional: true }],
      run: async (a) => {
        const rows = (must(await supabase.from("profiles").select("id, username, display_name, nickname, role, last_sign_in_at").order("role")) as
          { username: string | null; display_name: string | null; nickname: string | null }[]).filter((p) => has([p.username, p.display_name, p.nickname], q(a?.name)));
        return out("Users", rows);
      },
    },
    {
      id: "checklist.read", label: "Look up the checklist", risk: "safe", description: "The organisers' to-do list. By default only what's not done. Read-only.",
      params: [{ name: "all", type: "boolean", description: "Include finished items", optional: true }],
      run: async (a) => {
        let s = supabase.from("checklist_items").select("id, category, title, owner, due, done, notes").order("position");
        if (!a?.all) s = s.eq("done", false);
        return out("Checklist", must(await s) as unknown[]);
      },
    },
    {
      id: "activity.read", label: "Look up Copilot activity", risk: "safe", description: "The last 30 things the assistants did (actions, outcomes, who allowed or denied). Read-only.",
      run: async () => out("Activity", must(await supabase.from("assistant_log").select("created_at, mode, action, args, risk, outcome, reply, profiles(username)").eq("kind", "action").order("created_at", { ascending: false }).limit(30)) as unknown[]),
    },

    // ------------------------------------------------------------ edits (always ask first; never delete)
    {
      id: "schedule.update", label: "Edit a schedule item", risk: "sensitive", description: "Change a schedule item's day, times, title, place, owner, notes or done.",
      params: [
        { name: "id", type: "string", description: "Item id from schedule.read" },
        { name: "day", type: "string", description: "YYYY-MM-DD", optional: true }, { name: "starts", type: "string", description: "HH:MM (24 h)", optional: true },
        { name: "ends", type: "string", description: "HH:MM (24 h)", optional: true }, { name: "title", type: "string", description: "Title", optional: true },
        { name: "place", type: "string", description: "Place", optional: true }, { name: "owner", type: "string", description: "Who handles it", optional: true },
        { name: "notes", type: "string", description: "Notes", optional: true }, { name: "done", type: "boolean", description: "Done", optional: true },
      ],
      run: async (a) => {
        const f = changed(given(a, ["day", "starts", "ends", "title", "place", "owner", "notes", "done"]));
        const r = must(await supabase.from("schedule_items").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("id").maybeSingle());
        if (!r) throw new Error(`No schedule item with id ${a?.id}. Look it up with schedule.read.`);
        return `Schedule item updated: ${Object.entries(f).map(([k, v]) => `${k} = ${v}`).join(", ")}.`;
      },
    },
    {
      id: "schedule.add", label: "Add a schedule item", risk: "sensitive", description: "Add an item to the event schedule.",
      params: [
        { name: "day", type: "string", description: "YYYY-MM-DD" }, { name: "starts", type: "string", description: "HH:MM (24 h)" },
        { name: "title", type: "string", description: "Title" },
        { name: "kind", type: "string", description: "Type", enum: ["arrival", "match", "showmatch", "meal", "break", "ceremony", "broadcast", "logistics", "other"] },
        { name: "ends", type: "string", description: "HH:MM", optional: true }, { name: "place", type: "string", description: "Place", optional: true },
        { name: "owner", type: "string", description: "Who handles it", optional: true }, { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        const row = given(a, ["day", "starts", "ends", "title", "kind", "place", "owner", "notes"]);
        const r = must(await supabase.from("schedule_items").insert(row).select("id").single()) as { id: string };
        return `Added "${row.title}" on ${row.day} at ${row.starts} (id ${r.id}).`;
      },
    },
    {
      id: "checklist.add", label: "Add a checklist item", risk: "sensitive", description: "Add a to-do to the organisers' checklist.",
      params: [
        { name: "title", type: "string", description: "What needs doing" }, { name: "category", type: "string", description: "Group, e.g. Broadcast", optional: true },
        { name: "owner", type: "string", description: "Who", optional: true }, { name: "due", type: "string", description: "YYYY-MM-DD", optional: true },
        { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        const row: Record<string, unknown> = { category: "General", ...given(a, ["title", "category", "owner", "due", "notes"]), created_by: me.id };
        must(await supabase.from("checklist_items").insert(row).select("id").single());
        return `Added to the checklist: "${row.title}".`;
      },
    },
    {
      id: "checklist.done", label: "Tick a checklist item", risk: "sensitive", description: "Mark a checklist item done or not done.",
      params: [{ name: "id", type: "string", description: "Item id from checklist.read" }, { name: "done", type: "boolean", description: "true = done" }],
      run: async (a) => {
        const done = a?.done !== false;
        const r = must(await supabase.from("checklist_items").update({ done, done_at: done ? new Date().toISOString() : null, done_by: done ? me.id : null }).eq("id", String(a?.id)).select("title").maybeSingle()) as { title: string } | null;
        if (!r) throw new Error(`No checklist item with id ${a?.id}. Look it up with checklist.read.`);
        return `"${r.title}" marked ${done ? "done" : "not done"}.`;
      },
    },
    {
      id: "fund.add", label: "Record a donation or pledge", risk: "sensitive", description: "Add an entry to the event fund ledger.",
      params: [
        { name: "donor_name", type: "string", description: "Donor" }, { name: "amount", type: "number", description: "Amount (more than 0)" },
        { name: "currency", type: "string", description: "3 letters, e.g. PKR, CAD, USD" },
        { name: "status", type: "string", description: "received or pledged", enum: ["received", "pledged"] },
        { name: "received_on", type: "string", description: "YYYY-MM-DD", optional: true },
        { name: "is_anonymous", type: "boolean", description: "Hide the name on stream", optional: true },
        { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        if (!(Number(a?.amount) > 0)) throw new Error("The amount must be more than 0.");
        const row: Record<string, unknown> = { ...given(a, ["donor_name", "amount", "status", "received_on", "is_anonymous", "notes"]), currency: String(a?.currency ?? "PKR").toUpperCase().slice(0, 3), source: "manual", created_by: me.id };
        must(await supabase.from("donations").insert(row).select("id").single());
        return `Recorded ${row.status} ${row.amount} ${row.currency} from ${row.donor_name}.`;
      },
    },
    {
      id: "fund.status", label: "Mark a donation received or pledged", risk: "sensitive", description: "Change one fund entry's status (e.g. a pledge has been paid).",
      params: [{ name: "id", type: "string", description: "Entry id from fund.read" }, { name: "status", type: "string", description: "received or pledged", enum: ["received", "pledged"] },
        { name: "received_on", type: "string", description: "YYYY-MM-DD (when received)", optional: true }],
      run: async (a) => {
        const r = must(await supabase.from("donations").update({ status: a?.status === "pledged" ? "pledged" : "received", ...given(a, ["received_on"]), updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("donor_name, amount, currency, status").maybeSingle()) as { donor_name: string; amount: number; currency: string; status: string } | null;
        if (!r) throw new Error(`No fund entry with id ${a?.id}. Look it up with fund.read.`);
        return `${r.donor_name}: ${r.amount} ${r.currency} is now ${r.status}.`;
      },
    },
    {
      id: "food.update", label: "Edit a meal", risk: "sensitive", description: "Change a meal's time, place, vendor, status, headcount, the note players see, or hide it from the food guide.",
      params: [
        { name: "id", type: "string", description: "Meal id from food.read" },
        { name: "at", type: "string", description: "HH:MM", optional: true }, { name: "ends", type: "string", description: "HH:MM", optional: true },
        { name: "place", type: "string", description: "Place", optional: true }, { name: "vendor", type: "string", description: "Vendor", optional: true },
        { name: "status", type: "string", description: "Status", optional: true, enum: ["idea", "quoted", "confirmed", "paid"] },
        { name: "headcount", type: "number", description: "People", optional: true }, { name: "public_note", type: "string", description: "Note shown to players", optional: true },
        { name: "hidden", type: "boolean", description: "Hide from the players' food guide", optional: true },
      ],
      run: async (a) => {
        const f = changed(given(a, ["at", "ends", "place", "vendor", "status", "headcount", "public_note", "hidden"]));
        const r = must(await supabase.from("meals").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("title").maybeSingle()) as { title: string } | null;
        if (!r) throw new Error(`No meal with id ${a?.id}. Look it up with food.read.`);
        return `${r.title} updated: ${Object.entries(f).map(([k, v]) => `${k} = ${v}`).join(", ")}.`;
      },
    },
    {
      id: "user.nickname", label: "Set someone's nickname", risk: "sensitive", description: "The name shown instead of their Discord name across the hub (empty = use Discord's).",
      params: [{ name: "user_id", type: "string", description: "From users.read or signups.read" }, { name: "nickname", type: "string", description: "Up to 40 characters, or empty" }],
      run: async (a) => {
        must(await supabase.rpc("admin_set_nickname", { target: String(a?.user_id), nick: String(a?.nickname ?? "").slice(0, 40) }));
        return a?.nickname ? `Nickname set to "${a.nickname}".` : "Nickname cleared.";
      },
    },
    {
      id: "user.role", label: "Change someone's role", risk: "sensitive", description: "Make someone broadcast crew or a spectator. Making admins isn't available here (Users tab only), and nobody can change their own role.",
      params: [{ name: "user_id", type: "string", description: "From users.read" }, { name: "role", type: "string", description: "New role", enum: ["spectator", "crew"] }],
      run: async (a) => {
        if (a?.role !== "crew" && a?.role !== "spectator") throw new Error("Only crew or spectator can be set here. Admins are made in the Users tab.");
        const role = a.role;
        if (String(a?.user_id) === me.id) throw new Error("You can't change your own role.");
        const r = must(await supabase.from("profiles").update({ role }).eq("id", String(a?.user_id)).neq("role", "admin").select("username, nickname, display_name").maybeSingle()) as { username: string | null; nickname: string | null; display_name: string | null } | null;
        if (!r) throw new Error("No change: that person is an admin (change admins in the Users tab) or wasn't found.");
        return `${r.nickname || r.display_name || (r.username ? "@" + r.username : "They")} is now ${role === "crew" ? "broadcast crew" : "a spectator"}.`;
      },
    },
    {
      id: "teams.lock", label: "Lock or unlock the teams", risk: "sensitive", description: "Lock the published teams (no changes until unlocked) or unlock them.",
      params: [{ name: "locked", type: "boolean", description: "true = lock, false = unlock" }],
      run: async (a) => {
        if (a?.locked === false) { await unlockTeams(); return "Teams unlocked: they can be changed in the Teams tab."; }
        await lockTeams(me.id);
        return "Teams locked.";
      },
    },
  ];
}
