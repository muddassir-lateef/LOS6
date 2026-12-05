// One map in full (lib/mapDetails.ts) on the public site: the annotated picture, what's yours round your base, what's
// nobody's, the terrain, what changes from game to game, how LOS6 differs from the standard map, and tips.
import { X } from "lucide-react";
import { useEffect } from "react";
import { mapDetail } from "../lib/mapDetails";
import { findMap, KIND_LABEL } from "../lib/maps";
import { MapCallouts } from "./MapCallouts";
import { MapFacts } from "./MapFacts";
import { MapTipsList } from "./MapTipsList";
import { TIP_TEASERS } from "../lib/mapTips";

export function MapDetailView({ slug, onClose }: { slug: string; onClose: () => void }) {
  const m = mapDetail(slug);
  const pool = findMap(m?.name);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  if (!m) return null;
  return (
    <div className="mdv-back" role="dialog" aria-modal="true" aria-label={m.name} onClick={onClose}>
      <article className="mdv" onClick={(e) => e.stopPropagation()}>
        <button className="mdv-x" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <header className="mdv-head">
          <span className={`pub-map-kind k-${pool?.kind ?? "open"}`}>{pool ? KIND_LABEL[pool.kind] : ""}</span>
          <h2>{m.name}</h2>
          <p>{pool?.hook}</p>
        </header>
        <MapCallouts m={m} dark className="mdv-pic" />
        <p className="mdv-start"><b>Start:</b> {m.start}</p>
        <div className="mdv-cols">
          <MapFacts m={m} headClass="mdv-h" />
        </div>
        <div className="mdv-cols">
          <section><h3>The land</h3><ul>{m.terrain.map((t) => <li key={t}>{t}</li>)}</ul></section>
          <section><h3>Changes game to game</h3><ul>{m.varies.map((t) => <li key={t}>{t}</li>)}</ul></section>
        </div>
        <p className="mdv-los6"><span className="mdv-was"><b>{m.los6.by}:</b> {m.los6.was}</span><b>Ours:</b> {m.los6.ours}</p>
        {m.tips.length > 0 && <section className="mdv-tips"><h3>Tips</h3><MapTipsList m={m} open={TIP_TEASERS[m.slug] ?? []} hide /></section>}
        <p className="mdv-note">From the map's script in the LOS6 Map Pack, for a 3v3 on a Normal map. "Close" is a short walk from your Town Center; "far away" is out towards the other players or the edge.</p>
      </article>
    </div>
  );
}
