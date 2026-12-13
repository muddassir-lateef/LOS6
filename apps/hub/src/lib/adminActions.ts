// Copilot · Admin: everything beyond the broadcast, for full admins only.
//   read  (risk "safe")       looks things up and reports back; changes nothing
//   edit  (risk "sensitive")  adds or changes a record; ALWAYS asks Allow / Deny first
// There is deliberately no delete here: removing anything stays a manual click in its tab.
// Every call runs as the signed-in admin, so the database's own rules still apply.

import type { BroadcastAction } from "./actions";
import { displayName, isFundKeeper, supabase } from "./auth";
import { byCategory, cleanExpense, linkFields, linkOf, loadExpenses, nightlyFor, nightsBetween, parseAmount, typeOf, type Booking, type Expense } from "./expenses";
import { lockTeams, unlockTeams } from "./publishedTeams";
import { loadAllRegistrations } from "./registration";
import { setAlias } from "./people";
import { restoreTossFight, settleTossFight, type TossFight } from "./tossFights";
import { playerStatus, restorePcSetup, setPcSetup, type PcSetup } from "./pcSetups";
import { offerUndo } from "./undo";
import { showTeamsNow } from "./showTeams";
import { INVITE_HOURS, INVITE_ROLE, inviteUrl, makeInvite, type InviteRole } from "./invites";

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

const bookingFor = (e: Expense, bookings: Booking[]) => { const l = linkOf(e); return l ? bookings.find((b) => b.id === l.id) : undefined; };
const bookingById = (id: string, bookings: Booking[]) => {
  const b = bookings.find((x) => x.id === id.trim());
  if (!b) throw new Error(`No meal, stay or deal with id ${id}. Look up the bookings with expenses.read (add a deal with deal.add first if it's something else).`);
  return b;
};

export function adminActions(me: { id: string | null }): BroadcastAction[] {
  // the event fund is for its two keepers only (lib/auth FUND_KEEPERS): the others get no fund tools or totals
  const keeper = isFundKeeper(me);
  const all: BroadcastAction[] = [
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
      id: "coins.race", label: "The coin race", risk: "safe", description: "Indy Coin standings for the coin champion prize: rank, prize rank (eligible only), coins, right calls, why someone can't win, and whether the final whistle has been blown. Read-only.",
      run: async () => {
        const rows = must(await supabase.rpc("coin_standings_staff", { n: 15 })) as unknown[];
        const race = must(await supabase.from("coin_race").select("frozen_at").eq("id", 1).maybeSingle()) as { frozen_at: string | null } | null;
        return out("Coin race", rows, { final_whistle: race?.frozen_at ?? null });
      },
    },
    {
      id: "castervote.read", label: "The caster votes", risk: "safe", description: "The two caster votes: round 1 picks the best caster, round 2 (a separate vote, the best caster left out) the runner-up. Which round it is, whether it's closed, open or revealed, the best caster once round 2 has started, and both rounds' counts. Read-only.",
      run: async () => {
        const st = must(await supabase.from("caster_award").select("status, round, best").eq("id", 1).maybeSingle()) as { status: string; round: number; best: string | null } | null;
        const r1 = must(await supabase.rpc("best_caster_results", { p_round: 1 })) as { user_id: string; name: string; votes: number }[];
        const r2 = st?.round === 2 ? must(await supabase.rpc("best_caster_results", { p_round: 2 })) as unknown[] : [];
        return out("Caster votes", [{ round: 1, count: r1 }, { round: 2, count: r2 }], { round: st?.round ?? 1, status: st?.status ?? "closed", best_caster: r1.find((x) => x.user_id === st?.best)?.name ?? null });
      },
    },
    {
      id: "tossfights.read", label: "Look up the toss fights", risk: "safe", description: "The toss fights (the Wehle Warriors match before a set's draft; the winner chooses host or guest): set, teams, status (waiting, decided, chosen, void), winner, choice, disputed, practice. Newest first. Read-only.",
      run: async () => {
        const rows = must(await supabase.from("toss_fights").select("id, series_id, practice, team_a, team_b, status, winner, choice, disputed, created_at").order("created_at", { ascending: false }).limit(20)) as TossFight[];
        const codes = new Map(((must(await supabase.from("series").select("id, code")) as { id: string; code: string }[]) ?? []).map((r) => [r.id, r.code]));
        return out("Toss fights", rows.map((r) => ({ id: r.id, set: codes.get(r.series_id), practice: r.practice || undefined, a: r.team_a, b: r.team_b, status: r.status, winner: r.winner ? (r.winner === "a" ? r.team_a : r.team_b) : undefined, choice: r.choice ?? undefined, disputed: r.disputed || undefined })));
      },
    },
    {
      id: "tossfights.settle", label: "Settle a toss fight by hand", risk: "sensitive", description: "For a no-show, a dispute or a technical problem: sets the toss fight's winner (a or b, from tossfights.read) and their choice (host or guest). The crew then start the draft from it.",
      params: [
        { name: "id", type: "string", description: "The toss fight's id (tossfights.read)" },
        { name: "winner", type: "string", description: "Which team won", enum: ["a", "b"] },
        { name: "choice", type: "string", description: "What the winner chose", enum: ["host", "guest"] },
      ],
      run: async (a) => {
        const old = must(await supabase.from("toss_fights").select("*").eq("id", String(a?.id)).maybeSingle()) as TossFight | null;
        if (!old) return "No toss fight with that id.";
        const w = a?.winner === "b" ? "b" : "a", c = a?.choice === "guest" ? "guest" : "host";
        await settleTossFight(old.id, w, c);
        offerUndo(`Toss fight settled: ${w === "a" ? old.team_a : old.team_b} won, chose ${c}`, () => restoreTossFight(old));
        return `Settled: ${w === "a" ? old.team_a : old.team_b} won the toss fight and chose ${c}.`;
      },
    },
    {
      id: "pcsetup.read", label: "Look up who is set up on which cabin PC", risk: "safe", description: "PC setup (dashboard → PC setup): every tournament player's own setup on the cabin PCs (A1… in Cabin A, B1… in Cabin B). Each player needs one PC in each cabin. Lists who's ready in both, who still needs Cabin A or B, and reported problems. Read-only.",
      run: async () => {
        const rows = (must(await supabase.from("pc_setups").select("user_id, pc, status, note, updated_at")) as PcSetup[]) ?? [];
        const pub = must(await supabase.from("published_teams").select("data").eq("id", 1).maybeSingle()) as { data: { teams?: { name: string; players: { user_id: string; name: string }[] }[] } } | null;
        const players = (pub?.data?.teams ?? []).flatMap((t) => t.players.map((p) => ({ ...p, team: t.name })));
        return out("PC setup", players.map((p) => {
          const st = playerStatus(rows, p.user_id);
          return { player: p.name, team: p.team, cabinA: st.a, cabinB: st.b, needs: st.missing.map((c) => `Cabin ${c}`), problems: st.problems.map((r) => `${r.pc}: ${r.note ?? "problem"}`) };
        }));
      },
    },
    {
      id: "pcsetup.set", label: "Mark a player's setup on a cabin PC", risk: "sensitive", description: "Records that a player is set up on a cabin PC (their account, hotkeys and settings), reports a problem there, or clears it. player: their name as in pcsetup.read; pc: the PC label (A1…A5, B1…B5).",
      params: [
        { name: "player", type: "string", description: "The player's name (pcsetup.read)" },
        { name: "pc", type: "string", description: "The PC, e.g. A2 or B4" },
        { name: "status", type: "string", description: "done (set up), problem, or clear", enum: ["done", "problem", "clear"] },
        { name: "note", type: "string", description: "For a problem: what's wrong", optional: true },
      ],
      run: async (a) => {
        const pub = must(await supabase.from("published_teams").select("data").eq("id", 1).maybeSingle()) as { data: { teams?: { players: { user_id: string; name: string }[] }[] } } | null;
        const want = String(a?.player ?? "").trim().toLowerCase();
        const p = (pub?.data?.teams ?? []).flatMap((t) => t.players).find((x) => x.name.toLowerCase() === want) ?? (pub?.data?.teams ?? []).flatMap((t) => t.players).find((x) => x.name.toLowerCase().includes(want));
        if (!p || !want) return `No tournament player called ${a?.player}.`;
        const pc = String(a?.pc ?? "").toUpperCase().trim();
        if (!/^[AB]\d+$/.test(pc)) return "The PC should be like A2 or B4.";
        const to = a?.status === "clear" ? null : a?.status === "problem" ? "problem" : "done";
        const old = await setPcSetup(p.user_id, pc, to, a?.note ? String(a.note) : null);
        offerUndo(`${p.name} on ${pc}: ${to ?? "cleared"}`, () => restorePcSetup(p.user_id, pc, old));
        return `${p.name} on ${pc}: ${to === "done" ? "set up" : to === "problem" ? "problem noted" : "cleared"}.`;
      },
    },
    {
      id: "fightsounds.read", label: "Look up the fight game's sound changes", risk: "safe", description: "The sound board's changes to the Wehle Warriors game (/fight?sounds): replaced files, trims (start, cut), volumes, uploaded sounds, and moves whose sound effect or voice line was swapped. Read-only.",
      run: async () => {
        const row = must(await supabase.from("fight_config").select("data, updated_at").eq("id", "sounds").maybeSingle()) as { data: Record<string, Record<string, unknown>>; updated_at: string } | null;
        const d = row?.data ?? {};
        return out("Fight sounds", [{ updated: row?.updated_at, replaced: Object.keys(d.files ?? {}), starts: d.starts, cuts: d.cuts, volumes: d.gains, uploads: Object.values(d.custom ?? {}).map((c) => (c as { label: string }).label), moves: d.moves }]);
      },
    },
    {
      id: "fightsounds.reset", label: "Reset the fight game's sounds", risk: "sensitive", description: "Undoes sound board changes in the Wehle Warriors game. what: 'all' (everything back to the game's own sounds), or one key from fightsounds.read: a sound ('sfx/guitar-riff', 'audio/malik-goat') or a move ('malik.goat').",
      params: [{ name: "what", type: "string", description: "'all', a sound key or a move key" }],
      run: async (a) => {
        const what = String(a?.what ?? "");
        const row = must(await supabase.from("fight_config").select("data").eq("id", "sounds").maybeSingle()) as { data: Record<string, Record<string, unknown>> } | null;
        const old = row?.data ?? {};
        const next: Record<string, Record<string, unknown>> = JSON.parse(JSON.stringify(old));
        if (what === "all") for (const k of ["files", "starts", "cuts", "gains", "moves"]) next[k] = {};
        else {
          let hit = false;
          for (const k of ["files", "starts", "cuts", "gains", "moves"]) if (next[k] && what in next[k]) { delete next[k][what]; hit = true; }
          if (!hit) return `Nothing changed for ${what}.`;
        }
        must(await supabase.from("fight_config").update({ data: next, updated_at: new Date().toISOString() }).eq("id", "sounds"));
        offerUndo(`Fight sounds reset: ${what}`, async () => { must(await supabase.from("fight_config").update({ data: old }).eq("id", "sounds")); });
        return what === "all" ? "All fight sounds are back to the game's own." : `Reset ${what}.`;
      },
    },
    {
      id: "castervote.set", label: "Open, close or reveal the current caster vote", risk: "sensitive", description: "For the round on now (round 1 best caster, round 2 runner-up): open: everyone can vote; closed: voting stops; revealed: the result shows in the app and on the Champions scene.",
      params: [{ name: "status", type: "string", description: "New state", enum: ["open", "closed", "revealed"] }],
      run: async (a) => {
        const s = ["open", "closed", "revealed"].includes(String(a?.status)) ? String(a?.status) : "closed";
        const st = must(await supabase.from("caster_award").select("round").eq("id", 1).maybeSingle()) as { round: number } | null;
        must(await supabase.rpc("set_caster_award", { p_status: s }));
        return `The ${st?.round === 2 ? "runner-up" : "best"} caster vote is ${s} now.`;
      },
    },
    {
      id: "castervote.runnerup", label: "Start the runner-up caster vote", risk: "sensitive", description: "Round 2: opens a separate vote for the runner-up caster, with the best caster left out. Only once round 1 is revealed. best: the best caster's name (round 1's winner; the crew's pick if round 1 tied).",
      params: [{ name: "best", type: "string", description: "The best caster's name, as in castervote.read" }],
      run: async (a) => {
        const st = must(await supabase.from("caster_award").select("status, round").eq("id", 1).maybeSingle()) as { status: string; round: number } | null;
        if (st?.round === 2) throw new Error("The runner-up vote has already started.");
        if (st?.status !== "revealed") throw new Error("Reveal the best caster vote (round 1) first.");
        const r1 = must(await supabase.rpc("best_caster_results", { p_round: 1 })) as { user_id: string; name: string }[];
        const want = String(a?.best ?? "").trim().toLowerCase();
        const best = r1.find((x) => x.name.toLowerCase() === want) ?? r1.find((x) => x.name.toLowerCase().includes(want));
        if (!want || !best) throw new Error(`Who's the best caster? One of: ${r1.map((x) => x.name).join(", ")}.`);
        must(await supabase.rpc("set_caster_round", { p_round: 2, p_best: best.user_id }));
        return `The runner-up caster vote is open, with ${best.name} (best caster) left out.`;
      },
    },
    {
      id: "prizes.read", label: "Who has won which prize", risk: "safe", description: "Prize ceremony awards so far: item, winner, how (draft, wheel, caster, caster2, coin) and the draft pick number. Read-only.",
      run: async () => out("Prize awards", must(await supabase.from("prize_awards").select("unit, winner, category, pick_no, awarded_at").order("awarded_at")) as unknown[]),
    },
    {
      id: "signups.lock", label: "Open or close sign-ups", risk: "sensitive", description: "Close or reopen player sign-ups or spectator sign-ups (separately). Closed: nobody new can sign up as that; editing an existing sign-up still works. Admins only.",
      params: [{ name: "kind", type: "string", description: "Which sign-ups", enum: ["players", "spectators"] }, { name: "closed", type: "boolean", description: "true to close, false to reopen" }],
      run: async (a) => {
        const k = a?.kind === "spectators" ? "spectators" : "players";
        must(await supabase.from("signup_locks").update({ [k]: a?.closed === true, updated_at: new Date().toISOString() }).eq("id", 1).select());
        return `${k === "players" ? "Player" : "Spectator"} sign-ups are ${a?.closed === true ? "closed" : "open"} now.`;
      },
    },
    {
      id: "casting.read", label: "Who casts which series", risk: "safe", description: "The casters set up for each series (casting desk), by series code. Read-only.",
      run: async () => {
        const rows = must(await supabase.from("series_casters_named").select("series_id, name, position").order("position")) as { series_id: string; name: string }[];
        const ser = must(await supabase.from("series").select("id, code, label, starts_at").order("position")) as { id: string; code: string; label: string; starts_at: string | null }[];
        return out("Casting", ser.map((x) => ({ series: x.code, label: x.label, starts: x.starts_at, casters: rows.filter((r) => r.series_id === x.id).map((r) => r.name) })));
      },
    },
    {
      id: "casting.set", label: "Put a caster on a series (or take them off)", risk: "sensitive",
      description: "Add or remove one caster for a series on the casting desk. Use casting.read for series codes and users.read for user ids. Someone who plays in that series can't be added.",
      params: [
        { name: "series", type: "string", description: "Series code, e.g. G3" },
        { name: "user_id", type: "string", description: "The person's user id" },
        { name: "remove", type: "boolean", description: "true to take them off", optional: true },
      ],
      run: async (a) => {
        const ser = must(await supabase.from("series").select("id, code").eq("code", String(a?.series ?? "")).maybeSingle()) as { id: string; code: string } | null;
        if (!ser) throw new Error("No series with that code.");
        const uid = String(a?.user_id ?? "");
        if (a?.remove === true) {
          must(await supabase.from("series_casters").delete().eq("series_id", ser.id).eq("user_id", uid).select());
          return `Taken off ${ser.code}.`;
        }
        const teams = (must(await supabase.from("published_teams").select("data").eq("id", 1).maybeSingle()) as { data: { teams?: { players: { user_id: string }[] }[] } | null } | null)?.data?.teams ?? [];
        const full = must(await supabase.from("series").select("*").eq("id", ser.id).maybeSingle()) as { team_a: number | null; team_b: number | null } | null;
        const showPlayers = (full as { stage?: string; team_a: number | null } | null)?.stage === "show" && (full?.team_a ?? 100) >= 100 ? showTeamsNow().flatMap((t) => t.players.map((p) => p.user_id)) : [];
        if (showPlayers.includes(uid) || [full?.team_a, full?.team_b].some((t) => t !== null && t !== undefined && t < 100 && teams[t]?.players.some((p) => p.user_id === uid))) throw new Error(`They play in ${ser.code}, so they can't cast it.`);
        const pos = (must(await supabase.from("series_casters").select("position").eq("series_id", ser.id)) as { position: number }[]).reduce((m, r) => Math.max(m, r.position + 1), 0);
        must(await supabase.from("series_casters").insert({ series_id: ser.id, user_id: uid, position: pos }).select());
        return `Added to ${ser.code}. Check the casting desk for "plays right before/after" warnings.`;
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
      id: "expenses.read", label: "Look up expenses & bookings", risk: "safe",
      description: "Money out (PKR): payments, and bookings = every meal / stay / deal we agreed to pay for, with agreed, paid and left. Also totals: spent, still owed, received, pledged, free, and per type vs budget. Optional filters. Read-only.",
      params: [
        { name: "category", type: "string", description: "Type, e.g. Food, Beds, Equipment", optional: true },
        { name: "search", type: "string", description: "Part of the item / booking name, who, or notes", optional: true },
        { name: "since", type: "string", description: "YYYY-MM-DD: only payments from this date on", optional: true },
      ],
      run: async (a) => {
        const { rows, budget, bookings } = await loadExpenses();
        const fund = keeper ? must(await supabase.from("donations").select("amount, rate_to_pkr, status")) as { amount: number; rate_to_pkr: number | null; status: string }[] : [];
        const pkr = (s: string) => Math.round(fund.filter((d) => d.status === s).reduce((t, d) => t + Number(d.amount) * Number(d.rate_to_pkr ?? 1), 0));
        const spent = Math.round(rows.reduce((t, e) => t + e.amount, 0));
        const owed = Math.round(bookings.reduce((t, b) => t + Math.max(b.left ?? 0, 0), 0));
        const cat = q(a?.category), text = q(a?.search);
        const inCat = (c: string) => !cat || has([c, typeOf(c, budget)], cat);
        const payments = rows
          .filter((e) => inCat(e.category) && has([e.item, e.paid_by, e.notes, bookingFor(e, bookings)?.label], text) && (!a?.since || e.spent_on >= String(a.since)))
          .map((e) => ({ id: e.id, spent_on: e.spent_on, item: e.item, amount: e.amount, type: e.category, for: bookingFor(e, bookings)?.label ?? null, paid_by: e.paid_by, notes: e.notes }));
        const owedTo = bookings
          .filter((b) => inCat(b.category) && has([b.label, b.who, b.notes], text))
          .map((b) => ({ kind: b.kind, id: b.id, name: b.label, who: b.who, type: b.category, agreed: b.agreed, paid: Math.round(b.paid), left: b.left == null ? null : Math.round(b.left), status: b.status, notes: b.notes }));
        return out("Expenses (PKR)", payments, {
          spentPKR: spent, stillOwedPKR: owed, ...(keeper ? { receivedPKR: pkr("received"), pledgedPKR: pkr("pledged"), freeAfterPayingEverythingPKR: pkr("received") - spent - owed } : {}),
          byType: byCategory(rows, budget, bookings).map((c) => ({ type: c.category, paid: Math.round(c.spent), agreed: Math.round(c.agreed), budget: c.budget })),
          bookings: owedTo,
        });
      },
    },
    {
      id: "food.read", label: "Look up food & stay", risk: "safe", description: "Meals (times, vendor, status, headcount, agreed cost, notes) and stays (status, host, dates, beds, price, notes, guests). Paid / left per meal and stay is in expenses.read. Read-only.",
      run: async () => {
        const meals = must(await supabase.from("meals").select("id, day, at, ends, title, place, vendor, status, headcount, cost, paid_by, public_note, notes, hidden").order("day").order("at")) as unknown[];
        const stays = must(await supabase.from("stays").select("id, name, status, host_name, check_in, check_out, beds, price_per_night, extra_cost, paid_by, notes, stay_guests(count)")) as unknown[];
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
      id: "expenses.add", label: "Record a payment", risk: "sensitive",
      description: "Add a payment out of the event fund (PKR). If it pays for a meal, stay or deal, give its id as for_id (from expenses.read bookings) so paid / left update; the type then defaults to that booking's.",
      params: [
        { name: "item", type: "string", description: "What it was, e.g. HDMI cables, Venue advance" }, { name: "amount", type: "number", description: "Rupees, more than 0" },
        { name: "for_id", type: "string", description: "Id of the meal / stay / deal it pays for (bookings in expenses.read)", optional: true },
        { name: "category", type: "string", description: "Type: a budget line from expenses.read (Food, Beds, Gaming zone, Equipment…) or a short new one", optional: true },
        { name: "spent_on", type: "string", description: "YYYY-MM-DD (default today)", optional: true },
        { name: "paid_by", type: "string", description: "Who paid", optional: true }, { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      preview: (a) => `Add payment: ${a.item} · Rs ${Number(parseAmount(a.amount)).toLocaleString("en-PK")}${a.for_id ? " · for a booking" : ""}${a.category ? ` · ${a.category}` : ""}${a.spent_on ? ` · ${a.spent_on}` : ""}${a.paid_by ? ` · paid by ${a.paid_by}` : ""}`,
      run: async (a) => {
        const { bookings } = await loadExpenses();
        const b = a?.for_id ? bookingById(String(a.for_id), bookings) : null;
        const row = cleanExpense({ ...a, category: a?.category || b?.category || "Other" });
        const r = must(await supabase.from("expenses").insert({ ...row, ...linkFields(b), created_by: me.id }).select("id").single()) as { id: string };
        const after = b ? (await loadExpenses()).bookings.find((x) => x.id === b.id) : null;
        const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
        return `Recorded ${rs(Number(row.amount))} for "${row.item}" (${row.category}), id ${r.id}.${after ? ` ${after.label}: paid ${rs(after.paid)}${after.left != null ? `, ${rs(after.left)} left` : ""}.` : ""}`;
      },
    },
    {
      id: "expenses.update", label: "Edit a payment", risk: "sensitive",
      description: "Change a payment's item, amount, type, date, who paid, notes, or which meal / stay / deal it's for (for_id; \"none\" unlinks it).",
      params: [
        { name: "id", type: "string", description: "Payment id from expenses.read" },
        { name: "item", type: "string", description: "Item", optional: true }, { name: "amount", type: "number", description: "Rupees", optional: true },
        { name: "for_id", type: "string", description: "Booking id from expenses.read, or none", optional: true },
        { name: "category", type: "string", description: "Type", optional: true }, { name: "spent_on", type: "string", description: "YYYY-MM-DD", optional: true },
        { name: "paid_by", type: "string", description: "Who paid", optional: true }, { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        const f: Record<string, unknown> = cleanExpense(given(a, ["item", "amount", "category", "spent_on", "paid_by", "notes"]), true);
        let forNote = "";
        if (a?.for_id) {
          const b = q(a.for_id) === "none" ? null : bookingById(String(a.for_id), (await loadExpenses()).bookings);
          Object.assign(f, linkFields(b));
          forNote = b ? `for = ${b.label}` : "no longer linked to a booking";
        }
        changed(f);
        const r = must(await supabase.from("expenses").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("item").maybeSingle()) as { item: string } | null;
        if (!r) throw new Error(`No payment with id ${a?.id}. Look it up with expenses.read.`);
        const parts = Object.entries(f).filter(([k]) => !k.endsWith("_id")).map(([k, v]) => `${k} = ${v}`);
        return `${r.item} updated: ${[...parts, forNote].filter(Boolean).join(", ")}.`;
      },
    },
    {
      id: "deal.add", label: "Add a deal", risk: "sensitive",
      description: "Record something we agreed to pay for that isn't a meal or stay (venue booking, equipment hire, transport…), with the agreed amount in PKR. Payments then point at it with for_id.",
      params: [
        { name: "title", type: "string", description: "What, e.g. Venue booking" }, { name: "agreed", type: "number", description: "Agreed amount in rupees (0 if not settled yet)" },
        { name: "vendor", type: "string", description: "Who it's with", optional: true },
        { name: "category", type: "string", description: "Type: a budget line from expenses.read, or a short new one", optional: true },
        { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        const agreed = parseAmount(a?.agreed);
        if (!String(a?.title ?? "").trim()) throw new Error("Give the deal a name.");
        if (!(agreed >= 0)) throw new Error("Give the agreed amount in rupees.");
        const row = { title: String(a!.title).trim(), agreed, vendor: String(a?.vendor ?? "").trim() || null, category: String(a?.category ?? "").trim() || "Other", notes: String(a?.notes ?? "").trim() || null, created_by: me.id };
        const r = must(await supabase.from("deals").insert(row).select("id").single()) as { id: string };
        return `Added deal "${row.title}" (${row.category}): Rs ${agreed.toLocaleString("en-PK")} agreed${row.vendor ? ` with ${row.vendor}` : ""}, id ${r.id}.`;
      },
    },
    {
      id: "deal.update", label: "Edit a deal", risk: "sensitive", description: "Change a deal's name, who it's with, type, agreed amount or notes.",
      params: [
        { name: "id", type: "string", description: "Deal id (kind deal in expenses.read bookings)" },
        { name: "title", type: "string", description: "Name", optional: true }, { name: "vendor", type: "string", description: "Who", optional: true },
        { name: "category", type: "string", description: "Type", optional: true }, { name: "agreed", type: "number", description: "Agreed rupees", optional: true },
        { name: "notes", type: "string", description: "Notes", optional: true },
      ],
      run: async (a) => {
        const f = changed(given(a, ["title", "vendor", "category", "agreed", "notes"]));
        if (f.agreed !== undefined) { const n = parseAmount(f.agreed); if (!(n >= 0)) throw new Error(`"${f.agreed}" isn't an amount.`); f.agreed = n; }
        const r = must(await supabase.from("deals").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("title").maybeSingle()) as { title: string } | null;
        if (!r) throw new Error(`No deal with id ${a?.id}. Look it up with expenses.read.`);
        return `${r.title} updated: ${Object.entries(f).map(([k, v]) => `${k} = ${v}`).join(", ")}.`;
      },
    },
    {
      id: "stay.update", label: "Edit a stay", risk: "sensitive",
      description: "Change accommodation: status, host, price per night or the agreed total for the whole stay (sets the price per night), fees or internal notes. Its agreed amount is nights × price + fees.",
      params: [
        { name: "id", type: "string", description: "Stay id from food.read or expenses.read" },
        { name: "status", type: "string", description: "Status", optional: true, enum: ["shortlist", "booked", "paid", "dropped"] },
        { name: "host_name", type: "string", description: "Host", optional: true },
        { name: "price_per_night", type: "number", description: "Rupees per night", optional: true },
        { name: "total", type: "number", description: "Agreed total for the whole stay in rupees (instead of a nightly price)", optional: true },
        { name: "extra_cost", type: "number", description: "Cleaning / service fees in rupees", optional: true },
        { name: "notes", type: "string", description: "Internal notes", optional: true },
      ],
      run: async (a) => {
        const f = changed(given(a, ["status", "host_name", "price_per_night", "extra_cost", "notes", "total"]));
        for (const k of ["price_per_night", "extra_cost", "total"]) if (f[k] !== undefined) { const n = parseAmount(f[k]); if (!(n >= 0)) throw new Error(`"${f[k]}" isn't an amount.`); f[k] = n; }
        if (f.total !== undefined) {
          const s = must(await supabase.from("stays").select("check_in, check_out, extra_cost").eq("id", String(a?.id)).maybeSingle()) as { check_in: string | null; check_out: string | null; extra_cost: number } | null;
          if (!s) throw new Error(`No stay with id ${a?.id}. Look it up with food.read.`);
          f.price_per_night = nightlyFor(Number(f.total), nightsBetween(s.check_in, s.check_out), Number(f.extra_cost ?? s.extra_cost ?? 0));
          delete f.total;
        }
        const r = must(await supabase.from("stays").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("name").maybeSingle()) as { name: string } | null;
        if (!r) throw new Error(`No stay with id ${a?.id}. Look it up with food.read.`);
        return `${r.name} updated: ${Object.entries(f).map(([k, v]) => `${k} = ${v}`).join(", ")}.`;
      },
    },
    {
      id: "food.update", label: "Edit a meal", risk: "sensitive", description: "Change a meal's time, place, vendor, status, headcount, agreed cost (PKR), internal notes, the note players see, or hide it from the food guide.",
      params: [
        { name: "id", type: "string", description: "Meal id from food.read" },
        { name: "at", type: "string", description: "HH:MM", optional: true }, { name: "ends", type: "string", description: "HH:MM", optional: true },
        { name: "place", type: "string", description: "Place", optional: true }, { name: "vendor", type: "string", description: "Vendor", optional: true },
        { name: "status", type: "string", description: "Status", optional: true, enum: ["idea", "quoted", "confirmed", "paid"] },
        { name: "headcount", type: "number", description: "People", optional: true }, { name: "public_note", type: "string", description: "Note shown to players", optional: true },
        { name: "hidden", type: "boolean", description: "Hide from the players' food guide", optional: true },
        { name: "cost", type: "number", description: "Agreed total with the restaurant, rupees", optional: true },
        { name: "notes", type: "string", description: "Internal notes (players don't see these)", optional: true },
      ],
      run: async (a) => {
        const f = changed(given(a, ["at", "ends", "place", "vendor", "status", "headcount", "public_note", "hidden", "cost", "notes"]));
        if (f.cost !== undefined) { const n = parseAmount(f.cost); if (!(n >= 0)) throw new Error(`"${f.cost}" isn't an amount.`); f.cost = n; }
        const r = must(await supabase.from("meals").update({ ...f, updated_at: new Date().toISOString() }).eq("id", String(a?.id)).select("title").maybeSingle()) as { title: string } | null;
        if (!r) throw new Error(`No meal with id ${a?.id}. Look it up with food.read.`);
        return `${r.title} updated: ${Object.entries(f).map(([k, v]) => `${k} = ${v}`).join(", ")}.`;
      },
    },
    {
      id: "user.nickname", label: "Set someone's Known as name", risk: "sensitive", description: "The name everyone knows them by, shown instead of their Discord name everywhere: overlays, versus, line-up, player cards, casters, TVs, the app, recap. It also renames them in the published teams, the game log and MVP votes (empty = use Discord's). Undoable.",
      params: [{ name: "user_id", type: "string", description: "From users.read or signups.read" }, { name: "nickname", type: "string", description: "Up to 40 characters, or empty" }],
      run: async (a) => {
        const id = String(a?.user_id);
        const was = (must(await supabase.from("profiles").select("nickname").eq("id", id).maybeSingle()) as { nickname: string | null } | null)?.nickname ?? null;
        const name = await setAlias(id, String(a?.nickname ?? "").slice(0, 40), was);
        return a?.nickname ? `Known as "${name}" everywhere now (teams, game log and MVP votes too).` : `Back to their Discord name: ${name}.`;
      },
    },
    {
      id: "user.role", label: "Change someone's role", risk: "sensitive", description: "For someone already signed in (otherwise invite.make): make them broadcast crew, the casting manager (runs the casting desk, gets the phone remote; its role value is caster) or a spectator. The casters themselves are set on the casting desk, not by role. Making admins isn't available here (Users tab only), and nobody can change their own role.",
      params: [{ name: "user_id", type: "string", description: "From users.read" }, { name: "role", type: "string", description: "New role", enum: ["spectator", "caster", "crew"] }],
      run: async (a) => {
        if (a?.role !== "crew" && a?.role !== "spectator" && a?.role !== "caster") throw new Error("Only crew, caster or spectator can be set here. Admins are made in the Users tab.");
        const role = a.role;
        if (String(a?.user_id) === me.id) throw new Error("You can't change your own role.");
        const r = must(await supabase.from("profiles").update({ role }).eq("id", String(a?.user_id)).neq("role", "admin").select("username, nickname, display_name").maybeSingle()) as { username: string | null; nickname: string | null; display_name: string | null } | null;
        if (!r) throw new Error("No change: that person is an admin (change admins in the Users tab) or wasn't found.");
        return `${r.nickname || r.display_name || (r.username ? "@" + r.username : "They")} is now ${role === "crew" ? "broadcast crew" : role === "caster" ? "a casting manager" : "a spectator"}.`;
      },
    },
    {
      id: "invites.read", label: "Look up invite links", risk: "safe", description: "Invite links of the last two weeks: role, who it's for, waiting / used (by whom) / expired. Read-only.",
      run: async () => {
        const since = new Date(Date.now() - 14 * 864e5).toISOString();
        const rows = must(await supabase.from("invites").select("role, note, created_at, expires_at, used_at, used_by, profiles:used_by(nickname, display_name, username)").gte("created_at", since).order("created_at", { ascending: false })) as unknown[];
        return out("Invite links", rows);
      },
    },
    {
      id: "invite.make", label: "Make an invite link", risk: "sensitive",
      description: "A one-time link (48 hours) that gives whoever opens it a role when they sign in with Discord: casting manager (role value caster), broadcast crew or admin. Give the link back to the user to send. Players, spectators and casters need no link.",
      params: [
        { name: "role", type: "string", description: "Role the link gives", enum: ["caster", "crew", "admin"] },
        { name: "note", type: "string", description: "Who it's for, e.g. \"Ali, observer\"", optional: true },
      ],
      preview: (a) => `Invite link: ${INVITE_ROLE[a?.role as InviteRole] ?? String(a?.role)}${a?.note ? ` for ${a.note}` : ""} (works once, ${INVITE_HOURS} hours)`,
      run: async (a) => {
        const role = a?.role;
        if (role !== "caster" && role !== "crew" && role !== "admin") throw new Error("Role must be caster (casting manager), crew or admin.");
        const inv = await makeInvite(role, a?.note ? String(a.note) : null);
        return `Invite link (${INVITE_ROLE[role].toLowerCase()}${inv.note ? `, for ${inv.note}` : ""}; works once, ${INVITE_HOURS} hours): ${inviteUrl(inv.code)}`;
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
  return keeper ? all : all.filter((x) => !x.id.startsWith("fund."));
}
