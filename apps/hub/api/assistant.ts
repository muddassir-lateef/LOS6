// Vercel function: POST /api/assistant. All the logic is in server/assistant.ts
// (shared with the dev server). Needs FIREWORKS_API_KEY in the Vercel project's
// environment variables (server-side; never VITE_-prefixed).
import { handleAssistant } from "../server/assistant.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request) {
  return handleAssistant(req, process.env);
}
