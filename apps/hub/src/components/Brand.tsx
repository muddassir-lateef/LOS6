// League of Shaheens VI brand marks (artwork in /public/brand, sources in /brand).

/** The shield + falcon emblem. `size` is the width in px; it's a little taller than wide. */
export function Crest({ size = 32, className }: { size?: number; className?: string }) {
  const src = size <= 48 ? "/brand/logo-icon-96.webp" : size <= 96 ? "/brand/logo-icon-192.webp" : "/brand/logo-icon-384.webp";
  return (
    <img
      className={`crest ${className ?? ""}`}
      src={src}
      width={size}
      height={Math.round(size * 1.2)}
      alt="League of Shaheens"
      draggable={false}
    />
  );
}

/** The full logo with the "League of Shaheens VI" banner. */
export function Logo({ width = 220, className }: { width?: number; className?: string }) {
  return <img className={`logo ${className ?? ""}`} src="/brand/logo-full-512.webp" width={width} height={Math.round(width * 1.09)} alt="League of Shaheens VI" draggable={false} />;
}

export function Wordmark({ size = 22, sub }: { size?: number; sub?: boolean }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <Crest size={Math.round(size * 1.35)} />
      <span className="wordmark-stack">
        <span className="display wordmark-text">LOS6</span>
        {sub && <span className="wordmark-sub">League of Shaheens</span>}
      </span>
    </span>
  );
}

/** A brand glyph icon (castle, orb, scroll…) tinted with the current text colour. */
export function Glyph({ name, size = 22, className }: { name: string; size?: number; className?: string }) {
  return <span className={`glyph ${className ?? ""}`} aria-hidden="true" style={{ width: size, height: size, ["--g" as any]: `url(/brand/glyph-${name}.svg)` }} />;
}
