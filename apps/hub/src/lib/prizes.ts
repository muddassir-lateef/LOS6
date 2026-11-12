// The LOS6 prizes: gear donated by community members. Values are the original retail
// prices in Canadian dollars (US-listed items converted), as given by the organisers.
// Prizes are handed out across the tournament: most to players, some to spectators.
// Cutouts live in /brand/prizes/<slug>.webp (originals in brand-raw/prizes/).

export type PrizeKind = "mouse" | "keyboard" | "headset" | "mousepad" | "keypad";
export type Prize = {
  slug: string; name: string; brand: string; kind: PrizeKind; qty: number;
  /** Original price per item, CAD. */
  each: number;
  /** The US list price when the CAD value was converted from it. */
  usd?: number;
  donor: string;
  url: string;
  /** Accent for the card's glow, matched to the product. */
  tint: string;
  facts: string[];
};

export const PRIZES: Prize[] = [
  { slug: "deathadder-v3-pro", name: "DeathAdder V3 Pro Wireless", brand: "Razer", kind: "mouse", qty: 2, each: 219.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-deathadder-v3-pro", tint: "#44d62c", facts: [] },
  { slug: "k100-air", name: "K100 AIR Wireless", brand: "Corsair", kind: "keyboard", qty: 1, each: 414.99, donor: "Faisal", url: "https://www.corsair.com/us/en/p/keyboards/ch-913a01u-na/k100-air-wireless-rgb-ultra-thin-mechanical-gaming-keyboard-cherry-mx-ultra-low-profile-tactile-ch-913a01u-na", tint: "#ffd200", facts: [] },
  { slug: "deathadder-v4-pro-niko", name: "DeathAdder V4 Pro, Niko Edition", brand: "Razer", kind: "mouse", qty: 1, each: 259.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-deathadder-v4-pro-niko-edition", tint: "#44d62c", facts: [] },
  { slug: "viper-v4-pro", name: "Viper V4 Pro Wireless", brand: "Razer", kind: "mouse", qty: 1, each: 229.99, donor: "Faisal", url: "https://www.razer.com/gaming-mice/razer-viper-v4-pro", tint: "#44d62c", facts: [] },
  { slug: "g502-x-plus-falcon", name: "G502 X Plus, Millennium Falcon Edition", brand: "Logitech G", kind: "mouse", qty: 1, each: 219.99, donor: "Indy", url: "https://www.logitech.com/blog/2023/10/09/blast-through-hyperspace-with-logitech-gs-return-of-the-jedi-themed-mouse-and-mousepad-collection/", tint: "#7f9bb8", facts: [] },
  { slug: "vengeance-k95", name: "Vengeance K95", brand: "Corsair", kind: "keyboard", qty: 1, each: 211.82, usd: 149.99, donor: "Indy", url: "https://www.corsair.com/us/en/p/keyboards/ch-9000020-na/vengeance-k95-fully-mechanical-gaming-keyboard-ch-9000020-na", tint: "#ffd200", facts: [] },
  { slug: "blackwidow-ultimate-2014", name: "BlackWidow Ultimate 2014", brand: "Razer", kind: "keyboard", qty: 1, each: 197.70, usd: 139.99, donor: "Indy", url: "https://mysupport.razer.com/app/answers/detail/a_id/3612/", tint: "#44d62c", facts: [] },
  { slug: "void-v2-wireless", name: "Void v2 Wireless", brand: "Corsair", kind: "headset", qty: 1, each: 169.99, donor: "Faisal", url: "https://www.corsair.com/us/en/p/gaming-headsets/ca-9011379-ww/void-wireless-v2-gaming-headset-carbon-ca-9011379-ww", tint: "#ffd200", facts: [] },
  { slug: "g733", name: "G733 Lightspeed", brand: "Logitech G", kind: "headset", qty: 1, each: 169.99, donor: "Faisal", url: "https://www.logitechg.com/en-us/shop/p/g733-rgb-wireless-headset", tint: "#00b8fc", facts: [] },
  { slug: "apex", name: "Apex", brand: "SteelSeries", kind: "keyboard", qty: 1, each: 141.21, usd: 99.99, donor: "Indy", url: "https://pangoly.com/en/product/steelseries-apex", tint: "#ff5200", facts: [] },
  { slug: "k552-kumara", name: "K552 Kumara", brand: "Redragon", kind: "keyboard", qty: 1, each: 63.54, usd: 44.99, donor: "Indy", url: "https://redragonshop.com/products/redragon-kumara-k552", tint: "#e0262b", facts: [] },
  { slug: "gigantus-v2-3xl", name: "Gigantus V2 3XL", brand: "Razer", kind: "mousepad", qty: 1, each: 54.99, donor: "Faisal", url: "https://www.razer.com/gaming-mouse-mats/razer-gigantus-v2", tint: "#44d62c", facts: [] },
  { slug: "k585-diti", name: "K585 DITI", brand: "Redragon", kind: "keypad", qty: 1, each: 52.24, usd: 36.99, donor: "Indy", url: "https://redragonshop.com/products/k585", tint: "#e0262b", facts: [] },
  { slug: "hxsj-s700", name: "HXSJ S700 Wired RGB", brand: "HXSJ", kind: "mouse", qty: 1, each: 19.76, usd: 13.99, donor: "Indy", url: "https://gamakay.com/es/products/hxsj-s700-10-keys-wired-rgb-gaming-mouse-macro-programming-ergonomic-mice-with-6-adjustable-1200-12800dpi-rgb-light-effect-wide-compatibility", tint: "#b04cff", facts: [] },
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
