# The agent: Copilot

Copilot is the crew's assistant in the broadcast dashboard. The crew types what they want ("put M3 on the
scoreboard and open a who-wins prediction") and Copilot calls the same named actions the dashboard's buttons
use. The model is DeepSeek, served by Fireworks (`MODEL` in `apps/hub/server/assistant.ts`).

![Copilot asking for Allow before a sensitive action](screenshots/copilot-allow.png)

## Tools

- **Where they are declared.** Each tool is a `BroadcastAction` (type in `apps/hub/src/lib/actions.ts`): an `id`
  such as `scene.go`, a label, a description, typed `params` (string, number or boolean, with enums and
  min/max), a `risk`, an optional `preview(args)` in plain words, and `run(args)`. They are declared in 26 files
  under `apps/hub/src` (the largest are `lib/actions.ts` and `lib/adminActions.ts`). `pages/Copilot.tsx`
  assembles them per session.
- **How many.** 121 distinct tool ids: 72 safe and 49 sensitive. One session sees fewer. OBS tools are only
  offered while OBS is connected, admin tools only to admins, and any area switched off in the dashboard's
  feature switches drops out (`toolOn`).
- **To the model.** `toolDefs` (`lib/assistant.ts`) turns each action into a function schema (`scene.go` becomes
  `scene__go`) and appends "Sensitive: the person is asked to Allow or Deny" to sensitive ones, so the model
  knows. Both the browser and the server cap a request at `MAX_TOOLS` = 100, and the `feat` and `feat2` test
  suites fail if the admin set grows past it.

## Risk levels

`Risk` is `"safe" | "sensitive"`, declared on every tool.

- **safe** runs straight away: scenes, replays, lower thirds, showing a poll, and most reads.
- **sensitive** pauses the loop: going live, recording a game result, settling a prediction (coins move),
  team, role and money edits, creating automations, undoing a change.
- **Not exposed:** deleting a poll, a recorded game or a user. Those stay buttons with their own confirm.
  `user.role` refuses to make or change an admin. Two sensitive tools come close:
  - `checkpoint.run` can delete a saved checkpoint, and lets an admin load one over the live event. A real
    load first saves the current state as a checkpoint, so the load can be undone.
  - `invite.make`, in Copilot · Admin only, can create a one-time invite link for any staff role, admin
    included.

The gate runs in the browser, so it is not the security boundary. Tools call Supabase as the signed-in
person, so row-level security decides what any tool can actually change, exactly as for that person's buttons.

## The loop and Allow / Deny

`send()` in `pages/Copilot.tsx` runs up to 8 model rounds per message. Each round sends the conversation, a
fresh LIVE CONTEXT (what is on air, the series, polls, the game log, automations, timing limits) and the tool
list. For each tool call:

1. An unknown or unavailable tool is answered with "Not available".
2. A sensitive tool shows an Allow / Deny card: the tool's `preview` of the exact change, or its raw arguments.
   The loop waits on a promise until a person presses one.
3. Deny returns "Denied: the person chose not to do this. Don't retry unless they ask again." to the model.
4. Allow (or a safe tool) runs the action inside `asSource("copilot")`, so its Undo entry and the shared
   `activity_log` row are tagged as Copilot's.

The result text goes back to the model as the tool message. After each round the loop waits 400 ms so the
next round's LIVE CONTEXT includes the change. If a model call fails, that turn is dropped from the history.
Anything already done stays done and undoable.

**Automations** (`lib/automations.ts`) run the same actions without anyone typing. A database claim
(`automation_claim`) makes each run fire once across every open dashboard. Sensitive steps ask Allow on the
dashboard running them, and are skipped after 2 minutes with no answer. Changes made by an automation do not
trigger other automations.

## Logging: `logAction`

Every tool outcome is written to `assistant_log` (migration 0033) by `logAction` in `lib/assistant.ts`. A row
holds who (`user_id`), `mode` (crew or admin), `action`, `args`, `risk`, `outcome` (`done`, `failed` or
`denied`) and, on failure, the error in `reply`. Automations log the same way. The server adds one `chat` row
per model call: prompt, reply (or the tool names called), and tokens in, out and cached. RLS lets everyone
insert only their own rows. People read their own rows and staff read all of them, including through the
`activity.read` tool.

## Why the loop runs in the browser

The tools drive OBS over obs-websocket on the venue network, and the dashboard's live state. A Vercel
function cannot reach a PC on a LAN in Lahore. So the server does one model call per request. It keeps:

- the Fireworks key;
- sign-in and a per-person daily limit (`assistant_tick`: 400 calls for crew and admins, 40 for spectators);
- the role check: Copilot needs crew, Copilot · Admin needs a full admin, and spectators never get tools;
- the persona, the rules and the fixed event facts. These are placed first and kept identical between calls
  so the provider can cache them;
- retrieval;
- size limits on everything the browser sends (last 30 messages, clipped text, validated tool names).

## Retrieval: keywords and synonyms, no vector store

`helpForAI` (`apps/hub/src/help/index.ts`) scores the 34 help-wiki pages the person may read. A word in the
title scores 6, in the keywords 4, in the summary 3, and in the body up to 4. A table of 61 everyday and
Roman Urdu words ("khana", "paisa", "bet") adds the words the pages use, at half weight. The top 3 pages,
within 7,000 characters, go into the prompt with an index of every page. The `/help` search box uses the
same scorer, so people and the model find the same page. The corpus is small and curated in the repo, so
this is predictable, testable and needs nothing extra to host. A vector store would add an embedding
pipeline for no gain at this size.

## The second agent: scouting briefs

`apps/hub/server/intel.ts` runs a server-side tool loop for the team cabins' scouting screens. It does up to 3
research rounds of up to 8 calls each, with 10 read-only tools (`lib/intelTools.ts`), within a 60-second
budget. Then a final pass writes the brief with tools off. Briefs are cached by a hash of their facts, so the
model runs again only after real news (a draft, a game, a crew note). Only the server's service role can
write them (migration 0094).

## How it was tested

The `feat` suite (`apps/hub/tests/suites/feat.mjs`) sends 6 plain-language requests through the real
`handleAssistant` and model, and checks that each picks the expected tool. It also checks the tool count
against `MAX_TOOLS` and that Copilot's changes reach the activity log tagged `copilot`.
