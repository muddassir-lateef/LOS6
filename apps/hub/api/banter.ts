// Vercel function: POST /api/banter. All the logic is in server/banter.ts (shared with the dev server).
// Needs FIREWORKS_API_KEY and SUPABASE_SECRET_KEY (+ SUPABASE_URL) in the Vercel project's environment
// variables (server-side; never VITE_-prefixed). Without them it answers "off" and the page keeps its
// template banter.
import { handleBanter } from "../server/banter.js";

export const config = { maxDuration: 120 };

export async function POST(req: Request) {
  return handleBanter(req, process.env);
}
