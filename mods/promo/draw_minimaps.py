"""Draws minimap pictures, in the style of the map pack's previews (616 x 307 isometric diamonds, pixel terrain,
Town Center icons in player colours), for the two LOS6 maps that have none: Hideout and Land Nomad (The League's
pack doesn't include them). A schematic of what each map's script lays out for a 3v3 on a Normal map (200 x 200
tiles): the map is painted tile by tile, then projected into the game's isometric view without smoothing.
  Hideout     forest over the middle, each player in a clearing with one palisade ring 17 tiles out, gold, stone,
              berries and sheep inside; an open band about 20 tiles wide round the edge with a few small woods
  Land Nomad  all land, big forest clumps (17% of the map in 9), neutral gold, stone and berries spread around,
              no Town Centers: each player's three villagers at their spawn, far apart
Output: mods/promo/minimaps/<slug>.png      python mods/promo/draw_minimaps.py
"""
import math, random
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent / "minimaps"
N = 200
W, H = 616, 307
COLOURS = [(28, 60, 230), (225, 25, 25), (30, 190, 30), (240, 220, 20), (0, 205, 205), (175, 35, 200)]
GRASS = [(84, 148, 56), (92, 156, 60), (78, 140, 50), (100, 164, 66), (88, 150, 52)]
GRASS_LIGHT = [(122, 178, 84), (132, 186, 92), (116, 170, 78)]
FOREST = [(16, 86, 30), (22, 98, 36), (12, 74, 24), (26, 104, 40)]
PALISADE = (82, 52, 24)
GOLD, STONE, BERRY, SHEEP = (238, 200, 52), (150, 150, 146), (214, 70, 70), (246, 246, 240)

def canvas(rnd, palette):
    img = Image.new("RGB", (N, N))
    px = img.load()
    for y in range(N):
        for x in range(N):
            px[x, y] = palette[rnd.randrange(len(palette))]
    return img

def fill_disc(px, cx, cy, r, palette, rnd, keep=None):
    for y in range(max(0, int(cy - r)), min(N, int(cy + r) + 1)):
        for x in range(max(0, int(cx - r)), min(N, int(cx + r) + 1)):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r and (keep is None or keep(x, y)):
                px[x, y] = palette[rnd.randrange(len(palette))]

def clump(px, cx, cy, size, palette, rnd, keep=None):
    """A forest clump: overlapping discs, like the game's random clumps."""
    for _ in range(max(3, size // 6)):
        fill_disc(px, cx + rnd.uniform(-size / 3, size / 3), cy + rnd.uniform(-size / 3, size / 3), rnd.uniform(size / 5, size / 2.6), palette, rnd, keep)

def pile(px, cx, cy, n, colour, rnd):
    """A resource pile: n tiles next to each other."""
    x, y, done = int(cx), int(cy), 0
    while done < n:
        if 0 <= x < N and 0 <= y < N: px[x, y] = colour
        done += 1
        x += rnd.choice((-1, 0, 1)); y += rnd.choice((-1, 0, 1))

def iso(top: Image.Image) -> Image.Image:
    """Top-down tiles -> the isometric diamond (top corner = tile 0,0), nearest-neighbour like the game's minimap."""
    a, b = N / (2 * 308), N / (2 * 153.5)
    out = top.transform((W, H), Image.AFFINE, (a, b, -N / 2, -a, b, N / 2), resample=Image.NEAREST).convert("RGBA")
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon([(308, 0), (615, 153), (308, 306), (0, 153)], fill=255)
    clear = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    clear.paste(out, (0, 0), mask)
    return clear

def at(x, y):
    """A tile -> its pixel on the isometric picture."""
    return 308 + (x - y) * 308 / N, (x + y) * 153.5 / N

def town_centre(d, x, y, colour):
    """Like the previews' Town Center icon: a small fort in the player's colour, outlined black."""
    w, h = 11, 8
    d.polygon([(x - w, y), (x - w, y - h), (x - w + 3, y - h - 3), (x + w - 3, y - h - 3), (x + w, y - h), (x + w, y)], fill=colour, outline=(0, 0, 0))
    d.polygon([(x - 5, y - h - 3), (x - 5, y - h - 8), (x + 5, y - h - 8), (x + 5, y - h - 3)], fill=colour, outline=(0, 0, 0))
    for k in (-4, 0, 4): d.rectangle([x + k - 1, y - h - 10, x + k + 1, y - h - 8], fill=colour, outline=(0, 0, 0))
    d.rectangle([x - 3, y - 5, x + 3, y], fill=(16, 16, 16))

def villager(d, x, y, colour):
    d.ellipse([x - 3, y - 8, x + 3, y - 2], fill=colour, outline=(0, 0, 0))
    d.rectangle([x - 3, y - 2, x + 3, y + 4], fill=colour, outline=(0, 0, 0))

def hideout():
    rnd = random.Random(6)
    top = canvas(rnd, GRASS)
    px = top.load()
    border = 20
    inner = lambda x, y: border <= x < N - border and border <= y < N - border
    # the forest over the middle (inside the 20-tile border)
    for y in range(N):
        for x in range(N):
            if inner(x, y): px[x, y] = FOREST[rnd.randrange(len(FOREST))]
    # players on a circle (radius about 24% of the map), teammates side by side; each in a clearing
    spots = [(N / 2 + math.cos(math.tau * (i + 0.5) / 6) * 48, N / 2 + math.sin(math.tau * (i + 0.5) / 6) * 48) for i in range(6)]
    for (cx, cy) in spots:
        fill_disc(px, cx, cy, 21, GRASS, rnd)
        # a few small woods inside the clearing, away from the wall
        for _ in range(2):
            a = rnd.random() * math.tau
            clump(px, cx + math.cos(a) * 10, cy + math.sin(a) * 10, 5, FOREST, rnd)
        # the palisade: one ring, 17 tiles out
        for k in range(360):
            a = math.radians(k)
            x, y = int(round(cx + math.cos(a) * 17)), int(round(cy + math.sin(a) * 17))
            if 0 <= x < N and 0 <= y < N: px[x, y] = PALISADE
        # inside the wall: gold 5, stone 4, 6 berries, 4 sheep
        a = rnd.random() * math.tau
        pile(px, cx + math.cos(a) * 11, cy + math.sin(a) * 11, 5, GOLD, rnd)
        pile(px, cx + math.cos(a + 2) * 11, cy + math.sin(a + 2) * 11, 4, STONE, rnd)
        pile(px, cx + math.cos(a + 4) * 10, cy + math.sin(a + 4) * 10, 6, BERRY, rnd)
        for k in range(4): px[int(cx + 7 + k % 2), int(cy + k // 2)] = SHEEP
        # outside: the second gold and stone, beyond the wall
        pile(px, cx + math.cos(a + 1) * 26, cy + math.sin(a + 1) * 26, 4, GOLD, rnd)
        pile(px, cx + math.cos(a + 3) * 28, cy + math.sin(a + 3) * 28, 4, STONE, rnd)
    # the open band round the edge: a few small woods, some neutral gold
    for _ in range(14):
        side = rnd.randrange(4); t = rnd.uniform(10, N - 10); o = rnd.uniform(4, 15)
        x, y = [(t, o), (N - o, t), (t, N - o), (o, t)][side]
        clump(px, x, y, 7, FOREST, rnd, keep=lambda xx, yy: not inner(xx, yy))
    for _ in range(8):
        side = rnd.randrange(4); t = rnd.uniform(15, N - 15); o = rnd.uniform(6, 13)
        x, y = [(t, o), (N - o, t), (t, N - o), (o, t)][side]
        pile(px, x, y, 3, GOLD, rnd)
    pic = iso(top)
    d = ImageDraw.Draw(pic)
    for (x, y), c in sorted(zip(spots, COLOURS), key=lambda s: s[0][0] + s[0][1]):
        town_centre(d, *at(x, y), c)
    return pic

def land_nomad():
    rnd = random.Random(11)
    top = canvas(rnd, GRASS)
    px = top.load()
    for _ in range(26):  # hills: lighter grass patches
        clump(px, rnd.uniform(10, N - 10), rnd.uniform(10, N - 10), 9, GRASS_LIGHT, rnd)
    for _ in range(9):   # forest: 17% of the map in 9 big clumps
        clump(px, rnd.uniform(20, N - 20), rnd.uniform(20, N - 20), 34, FOREST, rnd)
    for _ in range(40):  # lone trees
        x, y = rnd.randrange(N), rnd.randrange(N); px[x, y] = FOREST[0]
    for _ in range(22): pile(px, rnd.uniform(8, N - 8), rnd.uniform(8, N - 8), 4, GOLD, rnd)
    for _ in range(18): pile(px, rnd.uniform(8, N - 8), rnd.uniform(8, N - 8), 3, STONE, rnd)
    for _ in range(18): pile(px, rnd.uniform(8, N - 8), rnd.uniform(8, N - 8), 6, BERRY, rnd)
    # spawns far apart (76+ tiles), at least 16 from the edge
    spawns = []
    while len(spawns) < 6:
        p = (rnd.uniform(22, N - 22), rnd.uniform(22, N - 22))
        if all(math.dist(p, q) > 62 for q in spawns): spawns.append(p)
    pic = iso(top)
    d = ImageDraw.Draw(pic)
    for (x, y), c in sorted(zip(spawns, COLOURS), key=lambda s: s[0][0] + s[0][1]):
        for k, (dx, dy) in enumerate(((-2.5, 0), (2.5, -1), (0, 2.5))):
            villager(d, *at(x + dx, y + dy), c)
    return pic

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for slug, f in (("hideout", hideout), ("land-nomad", land_nomad)):
        f().save(OUT / f"{slug}.png")
        print(OUT / f"{slug}.png")
