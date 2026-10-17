import { useId } from "react";

// Brand colours are fixed (they don't flip with the theme): Pakistan green shield, Mughal gold shaheen.
const GREEN_TOP = "#0f6b3f";
const GREEN = "#01411c";
const GOLD_HI = "#f7dc95";
const GOLD = "#d9a441";

/** LOS6 crest: a shaheen (falcon) head on a green heraldic shield. */
export function Crest({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} width={size} height={size * 1.15} viewBox="0 0 40 46" role="img" aria-label="League of Shaheens crest">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GREEN_TOP} />
          <stop offset="1" stopColor={GREEN} />
        </linearGradient>
        <linearGradient id={`${id}au`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GOLD_HI} />
          <stop offset="1" stopColor={GOLD} />
        </linearGradient>
      </defs>
      <path d="M20 1.5 37 7v14.5c0 11-7.3 18.8-17 23-9.7-4.2-17-12-17-23V7L20 1.5Z" fill={`url(#${id}g)`} stroke={`url(#${id}au)`} strokeWidth="1.6" />
      <path d="M20 4.6 34.2 9.2v12.3c0 9.3-6 15.9-14.2 19.7C11.8 37.4 5.8 30.8 5.8 21.5V9.2L20 4.6Z" fill="none" stroke={GOLD} strokeOpacity=".45" strokeWidth=".6" />
      <path
        fill={`url(#${id}au)`}
        d="M12.5 35.5Q10.6 29 12 22 13.8 15.6 19 13.3L25 12.8 28.5 14.2Q32.5 15.6 33.2 19.5 33.4 23 31.3 25 31.7 22.4 30 21.2L27 21.6Q26.5 26 23.5 30 20.2 33.6 18.8 37.6 15.4 37 12.5 35.5Z"
      />
      <path d="M22.4 15.3 28 14.7" stroke={GREEN} strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="25.3" cy="16.8" r="1.35" fill={GREEN} />
      <circle cx="25.7" cy="16.4" r=".4" fill={GOLD_HI} />
      <path d="M24.7 18.3C24.5 20.6 23.5 22.7 21.8 24.5" stroke={GREEN} strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M29.9 16.1Q31.2 16.9 31.3 18.8" stroke={GREEN} strokeWidth=".7" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Wordmark({ size = 22, sub }: { size?: number; sub?: boolean }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <Crest size={size * 1.3} />
      <span className="wordmark-stack">
        <span className="display wordmark-text">LOS6</span>
        {sub && <span className="wordmark-sub">League of Shaheens</span>}
      </span>
    </span>
  );
}
