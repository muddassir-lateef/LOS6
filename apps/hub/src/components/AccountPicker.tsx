// Pick up to two AoE2 accounts by searching aoe2companion (public API, CORS-open).
// Results are sorted by games played; after choosing a main account we suggest
// the alt accounts aoe2companion has linked to it.

import { Check, ExternalLink, Search, Star, X } from "lucide-react";
import { useEffect, useState } from "react";
import "./account-picker.css";

export type AoeAccount = {
  profileId: number;
  name: string;
  country: string | null;
  games: number;
  avatar: string | null;
  teamRating: number | null;
  soloRating: number | null;
};

export const MAX_ACCOUNTS = 2;
const API = "https://data.aoe2companion.com/api";
const DEFAULT_AVATAR = "fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb"; // Steam's "no avatar"

type ApiProfile = { profileId: number; name: string; country: string | null; games: string | number | null; avatarhash: string | null };
type ApiProfileFull = ApiProfile & {
  linkedProfiles?: ApiProfile[];
  leaderboards?: { leaderboardId: string; rating: number | null }[];
};

const toAccount = (p: ApiProfile, extra: Partial<AoeAccount> = {}): AoeAccount => ({
  profileId: p.profileId,
  name: p.name,
  country: p.country,
  games: Number(p.games ?? 0),
  avatar: p.avatarhash && p.avatarhash !== DEFAULT_AVATAR ? p.avatarhash : null,
  teamRating: null,
  soloRating: null,
  ...extra,
});

export const profileUrl = (id: number) => `https://www.aoe2companion.com/profile/${id}`;
const flag = (cc: string | null) => (cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

function AccountAvatar({ a, size = 36 }: { a: Pick<AoeAccount, "avatar" | "name">; size?: number }) {
  return a.avatar ? (
    <img className="ap-avatar" src={`https://avatars.steamstatic.com/${a.avatar}_medium.jpg`} alt="" width={size} height={size} loading="lazy" />
  ) : (
    <span className="ap-avatar ap-avatar-fallback" style={{ width: size, height: size }}>{a.name.slice(0, 1).toUpperCase()}</span>
  );
}

async function details(id: number): Promise<ApiProfileFull | null> {
  try {
    const r = await fetch(`${API}/profiles/${id}`);
    return r.ok ? ((await r.json()) as ApiProfileFull) : null;
  } catch {
    return null;
  }
}

export function AccountPicker({ value, onChange }: { value: AoeAccount[]; onChange: (v: AoeAccount[]) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AoeAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linked, setLinked] = useState<AoeAccount[]>([]);
  const [adding, setAdding] = useState<number | null>(null);
  const full = value.length >= MAX_ACCOUNTS;

  // search-as-you-type, most active accounts first
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setError(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      setError(null);
      try {
        const r = await fetch(`${API}/profiles?search=${encodeURIComponent(term)}&page=1`);
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as { profiles: ApiProfile[] };
        setResults(j.profiles.map((p) => toAccount(p)).sort((a, b) => b.games - a.games).slice(0, 8));
      } catch {
        setError("Couldn’t reach aoe2companion. Try again in a moment.");
      } finally {
        setBusy(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [q]);

  // alt accounts aoe2companion links to the main one
  const mainId = value[0]?.profileId;
  useEffect(() => {
    if (!mainId) return setLinked([]);
    details(mainId).then((d) =>
      setLinked((d?.linkedProfiles ?? []).filter((p) => Number(p.games ?? 0) > 0).map((p) => toAccount(p)).sort((a, b) => b.games - a.games)),
    );
  }, [mainId]);

  const add = async (a: AoeAccount) => {
    if (full || value.some((v) => v.profileId === a.profileId)) return;
    setAdding(a.profileId);
    // ratings are only on the full profile; save them with the sign-up (handy for balancing teams)
    const d = await details(a.profileId);
    const rating = (id: string) => d?.leaderboards?.find((l) => l.leaderboardId === id)?.rating ?? null;
    const acc = { ...a, teamRating: rating("rm_team"), soloRating: rating("rm_1v1") };
    setAdding(null);
    // keep the most active account first (it becomes the "main")
    onChange([...value, acc].sort((x, y) => y.games - x.games));
    setQ("");
    setResults([]);
  };

  const remove = (id: number) => onChange(value.filter((v) => v.profileId !== id));
  const suggestions = linked.filter((l) => !value.some((v) => v.profileId === l.profileId));

  return (
    <div className="ap">
      {value.length > 0 && (
        <ul className="ap-chosen">
          {value.map((a, i) => (
            <li key={a.profileId} className="ap-card">
              <AccountAvatar a={a} />
              <div className="ap-card-main">
                <span className="ap-name">{a.name} {flag(a.country)} {i === 0 && <span className="pill pill-accent ap-main"><Star size={11} /> Main</span>}</span>
                <span className="muted xs">
                  {a.games.toLocaleString()} games{a.teamRating ? ` · TG ${a.teamRating}` : ""}{a.soloRating ? ` · 1v1 ${a.soloRating}` : ""}
                </span>
              </div>
              <a className="btn btn-ghost btn-icon btn-sm" href={profileUrl(a.profileId)} target="_blank" rel="noreferrer" aria-label={`Open ${a.name} on aoe2companion`}><ExternalLink size={15} /></a>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(a.profileId)} aria-label={`Remove ${a.name}`}><X size={16} /></button>
            </li>
          ))}
        </ul>
      )}

      {!full && suggestions.length > 0 && (
        <div className="ap-linked">
          <span className="muted xs">Linked to your account on aoe2companion. Also yours?</span>
          <div className="ap-linked-row">
            {suggestions.slice(0, 3).map((a) => (
              <button type="button" key={a.profileId} className="ap-suggest" disabled={adding !== null} onClick={() => add(a)}>
                <AccountAvatar a={a} size={24} /> {a.name} <span className="muted xs">{a.games} games</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {full ? (
        <p className="muted xs ap-note"><Check size={13} /> {MAX_ACCOUNTS} accounts added (the maximum). Remove one to change it.</p>
      ) : (
        <div className="ap-search">
          <Search size={16} className="ap-search-icon" aria-hidden="true" />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
            placeholder={value.length ? "Add your other account (optional)" : "Search your AoE2 name"} aria-label="Search AoE2 accounts" />
          {busy && <span className="ap-spin" aria-hidden="true" />}
          {(results.length > 0 || error || (q.trim().length >= 2 && !busy)) && (
            <ul className="ap-results" role="listbox">
              {error && <li className="ap-empty error-text">{error}</li>}
              {!error && results.length === 0 && <li className="ap-empty muted">No accounts found for “{q.trim()}”.</li>}
              {results.map((a) => {
                const picked = value.some((v) => v.profileId === a.profileId);
                return (
                  <li key={a.profileId}>
                    <button type="button" role="option" aria-selected={picked} disabled={picked || adding !== null} onClick={() => add(a)}>
                      <AccountAvatar a={a} size={32} />
                      <span className="ap-res-main">
                        <b>{a.name} {flag(a.country)}</b>
                        <span className="muted xs">{a.games.toLocaleString()} games · ID {a.profileId}</span>
                      </span>
                      {adding === a.profileId ? <span className="ap-spin ap-spin-inline" /> : picked ? <Check size={16} /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
