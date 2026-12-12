// Vercel function: POST /api/turn (TURN credentials for the fighting game). The logic is in server/turn.ts (shared
// with the dev server). Needs CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_API_TOKEN in the Vercel project's
// environment variables.
import { handleTurn } from "../server/turn.js";

export async function POST(req: Request) {
  return handleTurn(req, process.env);
}
