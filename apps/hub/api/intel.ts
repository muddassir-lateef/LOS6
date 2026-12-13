// Vercel function: POST /api/intel (the cabin screens' ladder data and AI briefs, for anyone). All the logic is in
// server/intel.ts (shared with the dev server). Needs SUPABASE_URL, SUPABASE_SECRET_KEY and FIREWORKS_API_KEY in the
// Vercel project's environment variables.
import { handleIntel } from "../server/intel.js";

// 2 minutes: the AI brief researches with tools, then a reasoning pass writes it (server/intel.ts BRIEF_BUDGET_MS).
// Needs Fluid compute (on by default for new Vercel projects; Hobby allows up to 300 s with it).
export const config = { maxDuration: 120 };

export async function POST(req: Request) {
  return handleIntel(req, process.env);
}
