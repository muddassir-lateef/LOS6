# LOS6 skin for CaptureAge (CA:DE)

The tournament's look for CaptureAge: CaptureAge's own panels recoloured to dark walnut with
antique-gold rims and trim, team names and scores in Cinzel (the overlays' font), and the LOS6
crest between the two scores. Every live part (team colour bars, balance and economy bars,
player colours) works as in the default skin.

## Install
- On this PC: `python pack.py --install` copies `los6/` to `%AppData%\CaptureAge\skins\los6`.
- On another PC: CaptureAge → Settings → the `…` next to **Select skin** → **ZIP file** →
  `LOS6-CaptureAge-skin.zip`.

Then restart CaptureAge and pick **LOS6 · League of Shaheens VI** under Settings → **Select skin**.

## Change it
Edit `los6/skin.css`, run `python pack.py --install`: CaptureAge reloads the skin by itself when a
file in its skins folder changes. Errors show as yellow notices in CaptureAge.

Font: Cinzel, SIL Open Font License (`los6/fonts/OFL.txt`).
