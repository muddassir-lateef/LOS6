// Loaded by aoepak.com/players only when someone is signed in to the hub in this browser: if they're an admin
// or crew, the page's Refresh button runs the full sync (lib/communityAdmin.ts) instead of just reloading.
import { supabase } from "../lib/auth";
export { syncCommunity } from "../lib/communityAdmin";

export async function canSync() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data } = await supabase.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
  return data?.role === "admin" || data?.role === "crew";
}
