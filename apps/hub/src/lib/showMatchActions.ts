// Copilot · the show match (crew and admins): read the two show teams, and set one (its name, its four
// players from the signed-up spectators, its captain). Setting asks Allow first and offers Undo.

import type { BroadcastAction } from "./actions";
import { displayName } from "./auth";
import { loadAllRegistrations } from "./registration";
import { saveShowTeams, SHOW_SIZE, showTeamsNow, type ShowTeam } from "./showTeams";

const norm = (s: string) => s.trim().toLowerCase();

export function showMatchActions(): BroadcastAction[] {
  return [
    {
      id: "show.read", label: "Look up the show match teams", risk: "safe",
      description: `The show match's two teams (spectators, ${SHOW_SIZE}v${SHOW_SIZE}, best of 3): names, players, captains, and how many signed-up spectators could still be picked. Read-only.`,
      run: async () => {
        const teams = showTeamsNow();
        const regs = await loadAllRegistrations();
        const taken = new Set(teams.flatMap((t) => t.players.map((p) => p.user_id)));
        const free = regs.filter((r) => r.attend_as === "spectator" && !taken.has(r.user_id)).map((r) => displayName(r.profile));
        return `Show teams\n${JSON.stringify({ teams: teams.map((t) => ({ name: t.name, captain: t.players.find((p) => p.user_id === t.captain)?.name ?? null, players: t.players.map((p) => p.name) })), spectatorsStillFree: free.slice(0, 60) })}`;
      },
    },
    {
      id: "show.team", label: "Set a show match team", risk: "sensitive",
      description: `Set show team 1 or 2: its name, its players (up to ${SHOW_SIZE}, by name, from the signed-up spectators; replaces the list) and/or its captain (one of its players). Fields not given stay as they are. A player moved here leaves the other team.`,
      params: [
        { name: "team", type: "number", description: "1 or 2", min: 1, max: 2 },
        { name: "name", type: "string", description: "Team name", optional: true },
        { name: "players", type: "string", description: `Comma-separated names, up to ${SHOW_SIZE}`, optional: true },
        { name: "captain", type: "string", description: "The captain's name (one of the team's players)", optional: true },
      ],
      preview: (a) => `Show team ${a?.team}${a?.name ? ` "${a.name}"` : ""}${a?.players ? `: ${a.players}` : ""}${a?.captain ? `, captain ${a.captain}` : ""}`,
      run: async (a) => {
        const k = Number(a?.team) - 1;
        if (k !== 0 && k !== 1) throw new Error("team must be 1 or 2.");
        const teams: ShowTeam[] = showTeamsNow().map((t) => ({ ...t, players: [...t.players] }));
        if (a?.name) teams[k].name = String(a.name).slice(0, 40);
        if (a?.players) {
          const regs = (await loadAllRegistrations()).filter((r) => r.attend_as === "spectator");
          const wanted = String(a.players).split(",").map((x) => x.trim()).filter(Boolean);
          if (wanted.length > SHOW_SIZE) throw new Error(`A show team has ${SHOW_SIZE} players; ${wanted.length} were given.`);
          const players = wanted.map((w) => {
            const hits = regs.filter((r) => [displayName(r.profile), r.profile?.username ?? "", r.profile?.display_name ?? ""].some((n) => norm(n) === norm(w)));
            const loose = hits.length ? hits : regs.filter((r) => norm(displayName(r.profile)).includes(norm(w)));
            if (loose.length !== 1) throw new Error(loose.length ? `"${w}" matches ${loose.length} spectators (${loose.slice(0, 4).map((r) => displayName(r.profile)).join(", ")}): say which.` : `No signed-up spectator called "${w}".`);
            const r = loose[0];
            return { user_id: r.user_id, name: displayName(r.profile), avatar: r.profile?.avatar_url ?? null, photo: r.profile?.photo_url ?? null };
          });
          teams[k].players = players;
          teams[1 - k].players = teams[1 - k].players.filter((p) => !players.some((x) => x.user_id === p.user_id));
        }
        if (a?.captain) {
          const c = teams[k].players.find((p) => norm(p.name) === norm(String(a.captain))) ?? teams[k].players.find((p) => norm(p.name).includes(norm(String(a.captain))));
          if (!c) throw new Error(`${a.captain} isn't on ${teams[k].name}.`);
          teams[k].captain = c.user_id;
        }
        await saveShowTeams(teams, `Show team ${k + 1} set (Copilot)`);
        const t = showTeamsNow()[k];
        return `${t.name}: ${t.players.map((p) => p.name + (p.user_id === t.captain ? " (captain)" : "")).join(", ") || "no players yet"}.`;
      },
    },
  ];
}
