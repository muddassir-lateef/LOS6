// The AI assistant in the browser: talks to POST /api/assistant (server/assistant.ts).
// Spectators: "Ask Shaheen" (components/AskShaheen.tsx), one call per question.
// Crew and admins: "Copilot" (pages/Copilot.tsx), which runs the tool loop here,
// because its tools drive OBS and the overlays from this browser.

import { supabase } from "./auth";
import type { ActionParam, BroadcastAction } from "./actions";

/** spectator: Ask Shaheen · crew: Copilot · admin: Copilot · Admin (reads everything, edits after Allow, never deletes) */
export type Mode = "spectator" | "crew" | "admin";
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMsg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };
export type Reply = { message: { role: "assistant"; content: string; tool_calls: ToolCall[] }; usage: { used: number; limit: number }; ms: number };

/** One model call. Throws with a message fit to show the person. */
export async function ask(mode: Mode, messages: ChatMsg[], context: unknown, tools?: ReturnType<typeof toolDefs>): Promise<Reply> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to use the assistant.");
  const r = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ mode, messages, context, tools }),
  }).catch(() => null);
  if (!r) throw new Error("No connection. Check the internet and try again.");
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? "The assistant couldn’t answer. Try again.");
  return body as Reply;
}

// ---------------------------------------------------------------- tools (Copilot)

/** Tool names can't contain dots: "scene.go" ⇄ "scene__go". */
export const toolName = (id: string) => id.replace(/\./g, "__");
export const actionId = (name: string) => name.replace(/__/g, ".");

const schema = (params: ActionParam[] = []) => ({
  type: "object",
  properties: Object.fromEntries(params.map((p) => [p.name, {
    type: p.type, description: p.description,
    ...(p.enum ? { enum: p.enum } : {}), ...(p.min !== undefined ? { minimum: p.min } : {}), ...(p.max !== undefined ? { maximum: p.max } : {}),
  }])),
  required: params.filter((p) => !p.optional).map((p) => p.name),
});

/** The actions as model tools. Sensitive ones say so, so the model knows a person will be asked. */
/** The server drops tools past this many (server/assistant.ts MAX_TOOLS), and the admin ones come last. */
export const MAX_TOOLS = 100;

export function toolDefs(actions: BroadcastAction[]) {
  if (actions.length > MAX_TOOLS) console.error(`Copilot has ${actions.length} tools; only the first ${MAX_TOOLS} reach the model. Raise MAX_TOOLS in src/lib/assistant.ts and server/assistant.ts.`);
  return actions.map((a) => ({
    type: "function" as const,
    function: {
      name: toolName(a.id),
      description: `${a.label}. ${a.description}${a.risk === "sensitive" ? " (Sensitive: the person is asked to Allow or Deny before it runs.)" : ""}`,
      parameters: schema(a.params),
    },
  }));
}

/** Writes one Copilot action to the activity log (best effort). */
export function logAction(entry: { mode?: Mode; action: string; args: unknown; risk: string; outcome: "done" | "failed" | "denied"; reply?: string }) {
  supabase.auth.getUser().then(({ data }) => {
    if (!data.user) return;
    supabase.from("assistant_log").insert({ user_id: data.user.id, mode: entry.mode ?? "crew", kind: "action", ...entry }).then(() => {});
  });
}
