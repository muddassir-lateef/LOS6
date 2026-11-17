// The LOS6 prizes: gear donated by community members. `each` is the retail price in Canadian dollars
// (US-listed items converted; launch price for discontinued models); `now` is what it's realistically
// worth today (checked 2026-11-17 against Canadian stores and, for the old keyboards, used prices).
// Prizes are handed out across the tournament: most to players, some to spectators.
// Cutouts live in /brand/prizes/<slug>.webp (originals in brand-raw/prizes/).

export type PrizeKind = "mouse" | "keyboard" | "headset" | "mousepad" | "keypad";
/** draft: the top 3 teams pick in order; wheel: the weighted draw for the other players; caster / caster2: best and runner-up caster; coin: the coin champion. */
export type PrizePool = "draft" | "wheel" | "caster" | "caster2" | "coin";
export type Prize = {
  slug: string; name: string; brand: string; kind: PrizeKind; qty: number;
  /** Original price per item, CAD. */
  each: number;
  /** The US list price when the CAD value was converted from it. */
  usd?: number;
  /** What it's realistically worth today, CAD (checked 2026-11-17: current Canadian price, or used value for discontinued models). */
  now: number;
  /** No longer sold new (the value is its launch price; `now` is the used value). */
  discontinued?: true;
  /** Where it goes at the prize ceremony: the top 3 teams' draft, the weighted wheel, or a fixed award. */
  pool: PrizePool;
  donor: string;
  url: string;
  /** Accent for the card's glow, matched to the product. */
  tint: string;
  facts: string[];
};

export const PRIZES: Prize[] = [
  { slug: "deathadder-v3-pro", now: 117.99, pool: "draft", name: "DeathAdder V3 Pro Wireless", brand: "Razer", kind: "mouse", qty: 2, each: 219.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-deathadder-v3-pro", tint: "#44d62c", facts: ["63 g", "Focus Pro 30K sensor", "Up to 90 h battery"] },
  { slug: "k100-air", now: 414.99, pool: "draft", name: "K100 AIR Wireless", brand: "Corsair", kind: "keyboard", qty: 1, each: 414.99, donor: "Faisal", url: "https://www.corsair.com/us/en/p/keyboards/ch-913a01u-na/k100-air-wireless-rgb-ultra-thin-mechanical-gaming-keyboard-cherry-mx-ultra-low-profile-tactile-ch-913a01u-na", tint: "#ede81c", facts: ["Cherry MX Ultra Low Profile", "Up to 50 h with RGB", "Slipstream wireless + Bluetooth"] },
  { slug: "deathadder-v4-pro-niko", now: 220.99, pool: "draft", name: "DeathAdder V4 Pro, Niko Edition", brand: "Razer", kind: "mouse", qty: 1, each: 259.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-deathadder-v4-pro-niko-edition", tint: "#cfd4da", facts: ["57 g", "Focus Pro 45K Gen-2", "8K Hz polling, 150 h battery"] },
  { slug: "viper-v4-pro", now: 229.99, pool: "draft", name: "Viper V4 Pro Wireless", brand: "Razer", kind: "mouse", qty: 1, each: 229.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-viper-v4-pro", tint: "#44d62c", facts: ["Under 49 g", "Focus Pro 50K Gen-3", "Up to 180 h battery"] },
  { slug: "g502-x-plus-falcon", now: 219.99, pool: "draft", name: "G502 X Plus, Millennium Falcon Edition", brand: "Logitech G", kind: "mouse", qty: 1, each: 219.99, donor: "Indy", url: "https://www.logitech.com/blog/2023/10/09/blast-through-hyperspace-with-logitech-gs-return-of-the-jedi-themed-mouse-and-mousepad-collection/", tint: "#8fb8de", facts: ["HERO 25K sensor", "LIGHTSPEED wireless", "LIGHTFORCE hybrid switches"] },
  { slug: "vengeance-k95", now: 70, discontinued: true, pool: "draft", name: "Vengeance K95", brand: "Corsair", kind: "keyboard", qty: 1, each: 211.82, usd: 149.99, donor: "Indy", url: "https://www.corsair.com/us/en/p/keyboards/ch-9000020-na/vengeance-k95-fully-mechanical-gaming-keyboard-ch-9000020-na", tint: "#ede81c", facts: ["Cherry MX Red switches", "18 G-keys", "Brushed aluminium chassis"] },
  { slug: "blackwidow-ultimate-2014", now: 45, discontinued: true, pool: "wheel", name: "BlackWidow Ultimate 2014", brand: "Razer", kind: "keyboard", qty: 1, each: 197.70, usd: 139.99, donor: "Indy", url: "https://mysupport.razer.com/app/answers/detail/a_id/3612/", tint: "#44d62c", facts: ["Razer Green switches", "5 macro keys", "Green backlit keys"] },
  { slug: "void-v2-wireless", now: 169.99, pool: "caster", name: "Void v2 Wireless", brand: "Corsair", kind: "headset", qty: 1, each: 169.99, donor: "Faisal", url: "https://www.corsair.com/us/en/p/gaming-headsets/ca-9011379-ww/void-wireless-v2-gaming-headset-carbon-ca-9011379-ww", tint: "#ede81c", facts: ["50 mm drivers", "Up to 70 h battery", "Dolby Atmos"] },
  { slug: "g733", now: 149.99, pool: "caster2", name: "G733 Lightspeed", brand: "Logitech G", kind: "headset", qty: 1, each: 169.99, donor: "Faisal", url: "https://www.logitechg.com/en-us/shop/p/g733-rgb-wireless-headset", tint: "#00b8fc", facts: ["278 g", "29+ h battery", "DTS Headphone:X 2.0"] },
  { slug: "apex", now: 45, discontinued: true, pool: "wheel", name: "Apex", brand: "SteelSeries", kind: "keyboard", qty: 1, each: 141.21, usd: 99.99, donor: "Indy", url: "https://pangoly.com/en/product/steelseries-apex", tint: "#ff5200", facts: ["22 macro keys", "5-zone RGB lighting", "4 macro layers"] },
  { slug: "k552-kumara", now: 63.54, pool: "coin", name: "K552 Kumara", brand: "Redragon", kind: "keyboard", qty: 1, each: 63.54, usd: 44.99, donor: "Indy", url: "https://redragonshop.com/products/redragon-kumara-k552", tint: "#d6001c", facts: ["87-key tenkeyless", "Outemu mechanical switches", "Metal top plate"] },
  { slug: "gigantus-v2-3xl", now: 69.99, pool: "draft", name: "Gigantus V2 3XL", brand: "Razer", kind: "mousepad", qty: 1, each: 69.99, donor: "Faisal", url: "https://www.razer.com/gaming-mouse-mats/razer-gigantus-v2", tint: "#44d62c", facts: ["1200 × 550 mm", "4 mm thick foam", "Anti-slip rubber base"] },
  { slug: "k585-diti", now: 52.24, pool: "draft", name: "K585 DITI", brand: "Redragon", kind: "keypad", qty: 1, each: 52.24, usd: 36.99, donor: "Indy", url: "https://redragonshop.com/products/k585", tint: "#d6001c", facts: ["7 macro keys", "Magnetic wrist rest", "RGB, 16.8M colours"] },
  { slug: "hxsj-s700", now: 19.76, pool: "wheel", name: "S700 Wired RGB", brand: "HXSJ", kind: "mouse", qty: 1, each: 19.76, usd: 13.99, donor: "Indy", url: "https://gamakay.com/es/products/hxsj-s700-10-keys-wired-rgb-gaming-mouse-macro-programming-ergonomic-mice-with-6-adjustable-1200-12800dpi-rgb-light-effect-wide-compatibility", tint: "#22d3ee", facts: ["Up to 12,800 DPI", "10 programmable buttons", "13 RGB modes"] },
];

export const prizeImage = (slug: string) => `/brand/prizes/${slug}.webp`;
export const prizeValue = (p: Prize) => p.each * p.qty;
export const cad = (n: number) => `CA$${n.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const KIND_NAME: Record<PrizeKind, [string, string]> = {
  mouse: ["mouse", "mice"], keyboard: ["keyboard", "keyboards"], headset: ["headset", "headsets"], mousepad: ["mouse mat", "mouse mats"], keypad: ["gaming keypad", "gaming keypads"],
};

/** Totals for the showcase: count (with quantities), value, per donor, per kind. */
export function prizeTotals() {
  const count = PRIZES.reduce((a, p) => a + p.qty, 0);
  const value = PRIZES.reduce((a, p) => a + prizeValue(p), 0);
  const donors = [...new Set(PRIZES.map((p) => p.donor))].map((name) => {
    const list = PRIZES.filter((p) => p.donor === name);
    return { name, count: list.reduce((a, p) => a + p.qty, 0), value: list.reduce((a, p) => a + prizeValue(p), 0) };
  });
  const kinds = (Object.keys(KIND_NAME) as PrizeKind[]).map((k) => ({ kind: k, count: PRIZES.filter((p) => p.kind === k).reduce((a, p) => a + p.qty, 0) })).filter((k) => k.count);
  return { count, value, donors, kinds };
}

/** Where a unit goes: one of the pools, or not handed out at the ceremony. */
export type PoolChoice = PrizePool | "none";
export const POOL_NAME: Record<PoolChoice, string> = {
  draft: "Top 9 draft", wheel: "Prize wheel", caster: "Best caster", caster2: "Runner-up caster", coin: "Coin champion", none: "Not handed out",
};

// The admins' choices (table prize_pools, lib/prizePools.ts keeps this in step); a unit without one
// uses its `pool` above.
let chosen: Record<string, PoolChoice> = {};
export const setPoolChoices = (c: Record<string, PoolChoice>) => { chosen = c; };

/**
 * Every single item (a prize with qty 2 is two units, "<slug>#1" and "<slug>#2"), most valuable today
 * first, with the pool it's in now.
 */
export function prizeUnits() {
  return PRIZES.flatMap((p) => Array.from({ length: p.qty }, (_, i) => {
    const unit = `${p.slug}#${i + 1}`;
    return { unit, prize: p, pool: chosen[unit] ?? (p.pool as PoolChoice) };
  })).sort((a, b) => b.prize.now - a.prize.now);
}

