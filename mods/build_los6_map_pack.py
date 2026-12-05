"""Builds the LOS6 Map Pack (mods/LOS6 Map Pack/): the ten LOS6 random maps, standard 3-villager versions.

  From the game install (the official ladder versions):  Arabia, Arena, Black Forest, Hideout, Land Nomad
  From The League map pack (by Zetnus), with The League's 9-villager start switched off:
                                                         Frontline, Grand Bara, Menindee, Team Acropolis, Tres Leches
  Previews: The League pack's minimap pictures (616 x 307); Hideout and Land Nomad (not in that pack) get the
  game's own map icons.

Each script gets a short LOS6 header (map, author, version note). Re-run after a game patch:
  python mods/build_los6_map_pack.py
"""
import json, re, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
GAME = Path(r"C:\Program Files (x86)\Steam\steamapps\common\AoE2DE\resources\_common\drs\gamedata_x2")
ICONS = GAME.parent.parent / "wpfg" / "resources" / "mapicons"
# maps not in The League pack: the game's own icon as the preview
GAME_ICON = {"Hideout": "rm_hideout.png", "Land Nomad": "rm_land_nomad.PNG"}
LEAGUE = ROOT.parent / "514154_The League Map Pack" / "resources" / "_common" / "random-map-scripts"
OUT = ROOT / "LOS6 Map Pack"
RMS = OUT / "resources" / "_common" / "random-map-scripts"

# name in the pack -> (source, file, author)
MAPS = {
    "Arabia":             ("game",   "Arabia.rms",              "Forgotten Empires"),
    "Arena":              ("game",   "Arena.rms",               "Forgotten Empires"),
    "Black Forest":       ("game",   "Black_Forest.rms",        "Forgotten Empires"),
    "Hideout":            ("game",   "hideout.rms2",            "Forgotten Empires"),
    "Land Nomad":         ("game",   "LandNomad.rms",           "Forgotten Empires"),
    "Frontline":          ("league", "TL Frontline.rms",        "Forgotten Empires"),
    "Grand Bara":         ("league", "TL Grand Bara.rms",       "Chrazini"),
    "Menindee":           ("league", "TL Menindee.rms",         "Captain Kniples the Fourth"),
    "Team Acropolis":     ("league", "TL Team Acropolis.rms",   "scripter64"),
    "Tres Leches":        ("league", "TL Tres Leches.rms",      "Dragonmilk"),
}

def standard(text: str, name: str) -> str:
    """The League's versions: drop the 9-villager switch (every 9-villager block is `if 9_VIL_START … else … endif`)."""
    n = len(re.findall(r"^\s*#define\s+9_VIL_START\s*$", text, flags=re.M))
    if n != 1:
        raise SystemExit(f"{name}: expected one '#define 9_VIL_START', found {n}")
    text = re.sub(r"^\s*#define\s+9_VIL_START\s*$", "/* LOS6: The League's 9-villager start switched off (standard 3-villager game) */", text, flags=re.M)
    # anything else The League forced must not be live: a forced lobby check, or an active tribute/sling change
    live = [l for l in strip_comments(text).splitlines() if re.search(r"WRONG_LOBBY_SETTINGS|effect_\w+\s+MOD_RESOURCE\s+(TRIBUTE_INEFFICIENCY|46)\b", l)]
    if live:
        raise SystemExit(f"{name}: still has League-only rules: {live[:3]}")
    return text

def strip_comments(text: str) -> str:
    return re.sub(r"/\*.*?\*/", "", text, flags=re.S)

def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    RMS.mkdir(parents=True)
    for name, (src, file, author) in MAPS.items():
        path = (GAME if src == "game" else LEAGUE) / file
        text = path.read_text(encoding="utf-8", errors="replace")
        if src == "league":
            text = standard(text, name)
        note = "official version from the game" if src == "game" else "from The League 2026 map pack (Zetnus), 9-villager start switched off"
        head = f"/* LOS6 Map Pack - {name} by {author} - {note} - League of Shaheens VI */\n"
        (RMS / f"LOS6 {name}.rms").write_text(head + text, encoding="utf-8", newline="\r\n")
        shutil.copyfile(ICONS / GAME_ICON[name] if name in GAME_ICON else LEAGUE / f"TL {name}.png", RMS / f"LOS6 {name}.png")
        print(f"  LOS6 {name}.rms  ({src}, {len(text):,} chars)")
    # the Mod Centre picture, rendered by promo/render.mjs (promo/promo.html)
    thumb = ROOT / "promo" / "thumbnail.png"
    if thumb.exists():
        shutil.copyfile(thumb, OUT / "thumbnail.png")
    else:
        print("  no promo/thumbnail.png yet: run node mods/promo/render.mjs, then build again")
    credits = "; ".join(f"{n} by {a}" for n, (_, _, a) in MAPS.items())
    (OUT / "info.json").write_text(json.dumps({
        "Author": "League of Shaheens VI",
        "CacheStatus": 0,
        "Description": "The ten random maps of the League of Shaheens VI (LOS6) 3v3 tournament in Lahore, standard 3-villager versions: "
                       + ", ".join(MAPS) + ". Maps: " + credits
                       + ". Frontline, Grand Bara, Menindee, Team Acropolis and Tres Leches come from The League 2026 map pack by Zetnus (with its 9-villager start switched off). Thank you to every map author.",
        "Title": "LOS6 Map Pack",
    }, indent=2), encoding="utf-8")
    print(f"Built {OUT}")

if __name__ == "__main__":
    main()
