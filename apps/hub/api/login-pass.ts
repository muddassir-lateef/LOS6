// Vercel function: POST /api/login-pass (QR sign-in). All the logic is in server/loginPass.ts (shared with the
// dev server). Needs SUPABASE_URL and SUPABASE_SECRET_KEY in the Vercel project's environment variables.
import { handleLoginPass } from "../server/loginPass.js";

export async function POST(req: Request) {
  return handleLoginPass(req, process.env);
}
