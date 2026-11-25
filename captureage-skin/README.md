# LOS6 layout for CaptureAge (CA:DE)

CaptureAge's normal look, with things moved or resized so they sit well with the stream's overlays and
cameras (the OBS game scenes: a camera left of the minimap, a big one bottom centre, one on the right above
the dashboard). Today: the dashboard is 85% size, anchored bottom right. Everything is in `los6/skin.css`.

## Install
- On this PC: `python pack.py --install` copies `los6/` to `%AppData%\CaptureAge\skins\los6`.
- On another PC: CaptureAge → Settings → the `…` next to **Select skin** → **ZIP file** →
  `LOS6-CaptureAge-skin.zip`.

Then pick **LOS6 layout** under Settings → **Select skin** (restart CaptureAge the first time).
**default** switches it off.

## Move something
1. CaptureAge → Settings → tick **Enable HTTP Server for skin debugging** → **Open Webpage**, and use the
   browser's inspector to find the element's class (e.g. `.Dashboard-dashboard`, `.Score-score`,
   `.Minimap-minimap`, `.Scoreboard-scoreboard`).
2. Add a rule to `los6/skin.css`: `transform: translate(…)` moves it, `scale(…)` with `transform-origin`
   resizes it, `display: none` hides it.
3. `python pack.py --install`: CaptureAge reloads the skin by itself.

The game's own minimap picture can't be moved (only CaptureAge's frame around it).
