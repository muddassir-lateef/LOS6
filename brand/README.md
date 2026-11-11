# LOS6 brand assets

Generated from `brand-raw/` (Nano Banana, green screen; kept locally, not in git) by keying out the green,
un-mixing edge colours, splitting multi-asset sheets, and tracing to SVG (vtracer, cutout mode).

- `svg/`   traced vector versions (one per source image)
- `parts/` individual pieces cut from the sheets (SVG)
- `report.json` processing log (size, split counts)

| # | File | Notes |
|---|------|-------|
| 01 | logo-full | Main logo with VI (source was on parchment, not green) |
| 01b | logo-full-no-vi | Same logo without the VI |
| 02 | logo-icon | Shield + falcon, no text |
| 03 | logo-falcon-head | Falcon head only |
| 04 | logo-horizontal | Wide lockup |
| 05 | logo-small | Simplified for small sizes |
| 06 / 07 | logo-mono-ink / logo-mono-ivory | Single colour (ivory is for dark backgrounds) |
| 08 | logo-gold | All gold |
| 09 | logo-badge-round | "Lahore 2026" round badge |
| 10 | logo-mirrored | Facing right, with an empty name banner |
| 11 | logo-full-body | Falcon perched on the VI shield |
| 12–16 | falcon-flight / dive / landing / screech / wing | Poses for animation |
| 17 | feathers | parts: feather-1…6 |
| 18–29 | scoreboard, lower-third, ribbon-banner, corners, camera-frame, team-plate, team-pennants, vs, live-tag, timer-plate, victory-seal, divider | Overlay pieces (corners and pennants also split into parts) |
| 30 / 31 | starting-soon / brb | Screens |
| 32 / 33 | icons-tiles / icons-glyphs | parts: home, predictions, polls, leaderboard, profile, live, schedule, teams, casting, transport, accommodation, prize-pool |
| 34 / 35 | coin / coin-pouch | Indie Coin |
| 36 | medals | parts: gold, silver, bronze |
| 37 | badges | parts: first-prediction, hot-streak, top-10, caster, early-bird, champion |
| 38 | trophy | |
| 39 | map-pins | parts: venue, falcon, shield |
| 40 | units | parts: knight, archer, war-elephant, monk, trebuchet, camel-rider, crossbowman, king |
| 41 | resources | parts: food, wood, gold, stone |
| 42–45 | crossed-swords, trebuchet, castle, lahore-skyline | |
| 46 / 47 | flourishes / flourishes-gold | parts: flourish-1…8 |
| 48 | ornament-corners | parts: top-left, top-right, bottom-left, bottom-right |
| 49 | ornament-headers | parts: header-1…4 |
| 51 | wax-seals | parts: oxblood, gold, ink |
| 57–61 | lahore-fort, badshahi-mosque, walled-city, mughal-arch, lanterns-torches | Mughal Lahore scene layers. Kept as keyed WebP (too detailed to trace) in `apps/hub/public/brand/lahore/` (57b → fort-road, 58b → mosque-card, 59b → city-gate, 60b → arch-ivory) |
| 62–73 | team-lahore … team-peshawar, then the same with -badge | Team crests: emblem (no text) and badge (name banner) per city. Keyed WebP in `apps/hub/public/brand/teams/` (`<city>.webp`, `<city>-badge.webp`; Multan was shot on magenta). Picked by the city in the team name (`lib/teamLogos.tsx`). Other generations kept in `brand-raw/teamlogos/` |
| (wiki) | map icons | The nine pool maps' in-game previews (transparent diamonds) from the AoE2 wiki (static.wikia.nocookie.net, `Rm_<map>.png`), trimmed to WebP in `apps/hub/public/brand/maps/`. Not ours: game art, credit Age of Empires II |

Not generated yet: 50 ink-marks, 52–56 social and merch templates.
