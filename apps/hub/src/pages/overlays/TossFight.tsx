// /overlay/tossfight: the OBS "Toss Fight" scene. Follows the latest toss fight on its own (the crew start it on the
// draft page): the live fight from the spectator view (/fight?watch=<room>, about 1.5 s behind), then the result.
// ?practice=1 follows practice toss fights instead (for testing the scene).
import { useEffect, useState } from "react";
import { supabase } from "../../lib/auth";
import { page } from "../../lib/site";
import { tossResult, type TossFight } from "../../lib/tossFights";
import { useHubState } from "../../lib/state";

export function TossFightOverlay() {
  const practice = new URLSearchParams(location.search).get("practice") === "1";
  const [fight, setFight] = useState<TossFight | null>(null);
  // the crew can pin a toss fight here from the draft page (Show on stream), whatever set is on air; else the newest
  const pin = useHubState().state.show.tossShow ?? null;
  useEffect(() => {
    let alive = true;
    const newest = () => supabase.from("toss_fights").select("*").eq("practice", practice).neq("status", "void")
      .order("created_at", { ascending: false }).limit(1)
      .then(({ data }) => { if (alive) setFight((data?.[0] as TossFight) ?? null); });
    const load = async () => {
      if (pin) {
        const { data } = await supabase.from("toss_fights").select("*").eq("id", pin).maybeSingle();
        if (data && (data as TossFight).status !== "void") { if (alive) setFight(data as TossFight); return; }
      }
      await newest();
    };
    void load();
    const ch = supabase.channel("toss-overlay").on("postgres_changes", { event: "*", schema: "public", table: "toss_fights" }, () => void load()).subscribe();
    const poll = window.setInterval(load, 5000);
    return () => { alive = false; window.clearInterval(poll); void supabase.removeChannel(ch); };
  }, [practice, pin]);

  const won = fight ? tossResult(fight) : null;
  const winner = fight?.winner ? (fight.winner === "a" ? fight.team_a : fight.team_b) : null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", overflow: "hidden", fontFamily: "Cinzel, serif" }}>
      {fight ? (
        <iframe key={fight.room} title="Toss fight" src={`${page("/fight")}?watch=${fight.room}`} allow="autoplay"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#ffe08a", fontSize: 56, textShadow: "0 4px 0 #000" }}>Toss fight · coming up</div>
      )}
      {fight && (
        <div style={{ position: "absolute", top: "13%", left: "50%", transform: "translateX(-50%)", padding: "6px 22px", borderRadius: 999,
          background: "rgba(0,0,0,0.6)", color: "#ffe7a8", fontSize: 22, letterSpacing: "0.08em", whiteSpace: "nowrap" }}>
          TOSS FIGHT · {fight.team_a} vs {fight.team_b} · the winner chooses host or guest
        </div>
      )}
      {(won || (fight?.status === "decided" && winner)) && (
        <div style={{ position: "absolute", left: "50%", bottom: "16%", transform: "translateX(-50%)", padding: "16px 34px", borderRadius: 16,
          background: "linear-gradient(180deg, rgba(40,26,8,0.94), rgba(10,6,2,0.94))", border: "2px solid #e2b33c", color: "#fff3d6", textAlign: "center", boxShadow: "0 10px 40px rgba(0,0,0,0.6)" }}>
          <div style={{ fontSize: 40, fontWeight: 900, color: "#ffe08a" }}>{winner} wins the toss fight</div>
          <div style={{ fontSize: 24, marginTop: 6, fontFamily: "Inter, sans-serif" }}>
            {won ? `They chose to be the ${fight!.choice}: ${won.host} hosts the draft` : "Choosing host or guest…"}
          </div>
        </div>
      )}
    </div>
  );
}
