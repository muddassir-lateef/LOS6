// The server's clock, so poll countdowns agree on every phone, PC and overlay even when a device's
// clock is off. Measured with server_now() (migration 0050) when the page opens and every 10 min:
// offset = server time − the middle of the round trip. serverNow() is Date.now() corrected by it.
import { supabase } from "./auth";

let offset = 0;
let started = false;

async function sync() {
  try {
    const t0 = Date.now();
    const { data, error } = await supabase.rpc("server_now");
    const t1 = Date.now();
    if (error || !data || t1 - t0 > 3000) return; // a slow answer would only blur it
    offset = Date.parse(String(data)) - (t0 + t1) / 2;
  } catch {}
}

/** Now, by the server's clock (ms). */
export function serverNow() {
  if (!started && typeof window !== "undefined") {
    started = true;
    void sync();
    setInterval(sync, 10 * 60_000);
  }
  return Date.now() + offset;
}
