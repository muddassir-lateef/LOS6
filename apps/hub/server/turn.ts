// POST /api/turn: short-lived TURN credentials for the fighting game's direct link (Cloudflare Realtime TURN).
// Players whose networks can't connect directly (carrier-grade NAT, common on mobile) then relay through a nearby
// Cloudflare city instead of the far-away Supabase relay. The key stays on the server: CLOUDFLARE_TURN_KEY_ID and
// CLOUDFLARE_TURN_API_TOKEN in the environment (never VITE_-prefixed). Credentials expire after a few hours.
type Env = Record<string, string | undefined>;

export async function handleTurn(_req: Request, env: Env): Promise<Response> {
  const id = env.CLOUDFLARE_TURN_KEY_ID, token = env.CLOUDFLARE_TURN_API_TOKEN;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (!id || !token) return json({ iceServers: [] });
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 4 * 3600 }),
    });
    if (!r.ok) return json({ iceServers: [], error: `turn ${r.status}` }, 502);
    const d = (await r.json()) as { iceServers?: RTCIceServer[] | RTCIceServer };
    const list = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
    return json({ iceServers: list });
  } catch {
    return json({ iceServers: [], error: "turn unreachable" }, 502);
  }
}
