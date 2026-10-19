// Remote OBS PCs running the LOS6 Connector (public/downloads/LOS6-Connector.cmd).
// The connector keeps its tunnel address + OBS password in obs_hosts (admins only).

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./auth";
import type { ObsConnection } from "./obs";

export type ObsHost = { id: string; name: string; approved: boolean; url: string | null; password: string | null; last_seen: string };

/** Seen in the last minute (the connector reports every 15 s). */
export const isOnline = (h: ObsHost) => !!h.url && Date.now() - new Date(h.last_seen).getTime() < 60_000;

export const toConnection = (h: ObsHost): ObsConnection => ({
  host: (h.url ?? "").replace(/^https:/, "wss:"),
  port: 443,
  password: h.password ?? "",
  remote: h.id,
});

async function fetchHost(id: string): Promise<ObsHost | null> {
  const { data } = await supabase.from("obs_hosts").select("*").eq("id", id).maybeSingle();
  return (data as ObsHost) ?? null;
}

/** Current address of a remote OBS PC (it changes when the connector restarts). */
export async function resolveRemote(id: string): Promise<ObsConnection | null> {
  const h = await fetchHost(id);
  return h && isOnline(h) ? toConnection(h) : null;
}

export function useObsHosts() {
  const [hosts, setHosts] = useState<ObsHost[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("obs_hosts").select("*").eq("approved", true).order("name");
    if (error) setError(error.message);
    else { setError(null); setHosts(data as ObsHost[]); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);
  const claim = async (code: string) => {
    const { data, error } = await supabase.rpc("obs_claim", { p_code: code.replace(/\D/g, "") });
    if (error) throw new Error(error.message);
    await load();
    return data as string;
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("obs_hosts").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await load();
  };
  return { hosts, error, claim, remove, reload: load };
}
