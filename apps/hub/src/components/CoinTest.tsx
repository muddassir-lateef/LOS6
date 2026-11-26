// Every Indy Coin effect, to try on this screen: the stake and vote sounds, the 3D payout shower (big and
// small), the loss clink and the coin flip. Plays here only and changes nothing (no coins move). Used by the
// dashboard's Coin race card (a "Test coin effects" button) and the app's ?cointest.
import { IndyCoin, coinShower } from "./IndyCoin";
import { fx } from "../lib/coinFx";
import { useState } from "react";

export function CoinTest({ className = "sp-coin-test" }: { className?: string }) {
  const [flip, setFlip] = useState(0);
  return (
    <div className={className} role="group" aria-label="Try the coin effects">
      <button className="btn btn-sm" onClick={() => fx.stake()}>Stake sound</button>
      <button className="btn btn-sm" onClick={() => fx.reward()}>Vote +10 sound</button>
      <button className="btn btn-sm btn-primary" onClick={() => coinShower(640)}>Payout shower</button>
      <button className="btn btn-sm" onClick={() => coinShower(25, "Small win")}>Small shower</button>
      <button className="btn btn-sm" onClick={() => fx.lose()}>Loss sound</button>
      <button className="btn btn-sm" onClick={() => { fx.flip(); setFlip((n) => n + 1); }}>Coin flip</button>
      <IndyCoin size={40} flipKey={flip} quiet />
    </div>
  );
}
