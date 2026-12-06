// Vercel function: POST /api/intel (the cabin screens' ladder data and AI briefs, for anyone). All the logic is in
// server/intel.ts (shared with the dev server). Needs SUPABASE_URL, SUPABASE_SECRET_KEY and FIREWORKS_API_KEY in the
// Vercel project's environment variables.
import { handleIntel } from "../server/intel.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request) {
  return handleIntel(req, process.env);
}
