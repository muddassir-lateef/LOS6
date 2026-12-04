// Vercel function: POST /api/community-sync ("Sync everything" on aoepak.com/players, for anyone). All the logic
// is in server/communitySync.ts (shared with the dev server). Needs SUPABASE_URL and SUPABASE_SECRET_KEY in the
// Vercel project's environment variables.
import { handleCommunitySync } from "../server/communitySync.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request) {
  return handleCommunitySync(req, process.env);
}
