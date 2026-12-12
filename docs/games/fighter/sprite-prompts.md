# Sprite prompts for Wehle Warriors (v1)

> **Superseded by [sprite-prompts-v2.md](sprite-prompts-v2.md)**, which works on Nano Banana 2.1 too (at most 3 poses per image, a column layout, plus menu art and the player crowd). Kept for reference.

How to make each fighter's sprite sheets in Nano Banana, so they come out consistent enough for a game. I then cut the frames out, remove the green, line them up on the same baseline and pack them for the game.

## The workflow, per fighter

1. **The model sheet first.** Attach the person's photo and generate the character's model sheet (prompt A). Regenerate until the face is right and the costume is what you want. **This picture is the reference for everything after it.**
2. **Then the animation sheets.** For every sheet (prompt B), attach **the model sheet** (not the photo) and paste the style lock, the character block and that sheet's line from the table.
3. **Check each sheet** before moving on: same face, same costume colours, same size, facing right, exactly the number of frames asked for. Regenerate the ones that drift.
4. **Name the files** `<fighter>-<NN>-<sheet>.png`, e.g. `malik-01-idle.png`, and put them in `D:\Projects\LOS6\videos\fighter\<fighter>\`. I'll take it from there.

**If a sheet keeps drifting,** ask for fewer frames (e.g. 4 instead of 6). I can add in-between frames in code.

---

## The style lock (paste at the start of every prompt)

If the person's clothes have green in them, change both `green` and `#00FF00` in it to `magenta` and `#FF00FF`, so the background can still be removed cleanly.

```
STYLE LOCK — 2D fighting game sprite art. Hand-drawn cartoon style with bold clean black outlines, flat cel shading with one shadow tone, bright saturated colours, exaggerated proportions (head slightly large, hands and feet chunky). Side view, character FACING RIGHT. Full body visible, nothing cropped. Solid pure green background (#00FF00), completely flat, no gradient, no floor, no shadow on the ground, no text, no labels, no numbers, no frame borders, no watermark.
```

## Prompt A: the model sheet (attach the person's photo)

```
[STYLE LOCK]

Turn the man in the attached photo into a 2D fighting game character. Keep his face clearly recognisable: face shape, hairstyle, beard or stubble, glasses if he has them, skin tone.

[CHARACTER BLOCK]

Model sheet on the green background: the same character 4 times in a row, all at the same height — (1) standing facing right, (2) facing the viewer, (3) fighting stance facing right, (4) a close-up of his face showing his signature expression. Evenly spaced, not touching.
```

## Prompt B: an animation sheet (attach the model sheet)

```
[STYLE LOCK]

The character from the attached model sheet — identical face, costume, colours and proportions.

[CHARACTER BLOCK]

Sprite sheet: EXACTLY [N] frames of the "[ANIMATION]" animation, in ONE horizontal row, left to right in order. Each frame is the same size, the character is the same scale in every frame, his feet on the same invisible baseline near the bottom (except airborne frames), evenly spaced with clear green space between frames, none touching or overlapping. [FRAME DESCRIPTION]
```

---

## The sheets every fighter needs

| # | Sheet | Frames | Frame description to paste |
|---|---|---|---|
| 01 | idle | 4 | fighting stance facing right, breathing: shoulders slightly rise and fall across the frames, a small bounce |
| 02 | walk | 6 | walking forward to the right in fighting stance, a full step cycle |
| 03 | jump | 4 | crouch to take off, rising with knees tucked, at the peak, landing in a crouch |
| 04 | light attack | 4 | a quick jab with the front hand: wind-up, arm fully extended, holding, pulling back |
| 05 | heavy attack | 5 | a big kick or swing: wind-up, lunging, full extension, follow-through, recovering |
| 06 | block | 2 | arms raised guarding the face, the second frame braced a little lower as if absorbing a hit |
| 07 | hurt | 3 | knocked back by a hit: head snapping back, leaning back, recovering |
| 08 | knockdown | 5 | hit hard: flying back, airborne horizontal, hitting the ground, lying flat, starting to get up |
| 09 | crouch | 2 | crouching low in guard, then a low kick from the crouch |
| 10 | victory | 6 | the character's victory celebration (see their block) |
| 11 | intro | 4 | the character's entrance pose (see their block) |
| 12 | special 1 | 6 | see the character's block |
| 13 | special 2 | 6 | see the character's block |
| 14 | special 3 | 6 | see the character's block |
| 15 | super | 8 | see the character's block |
| 16 | crouch attacks | 4 | crouching low: a quick low punch, back to the crouch, a wind-up, then a low sweeping kick along the floor at full extension |
| 17 | air attacks | 3 | in mid-air with knees tucked, then a jumping punch angled downwards, then a jumping kick angled downwards |
| 18 | defeat | 4 | beaten: shoulders dropping, head down, hands on knees, slumped and exhausted |
| 19 | taunt | 4 | see the character's block |

Projectiles and props (goat, coins, mosquitoes, fire, cricket ball, desk, trap, wall) are separate small sheets, listed in each character's block. **Effects** such as hit sparks, dust and glows I make in code.

---

## The character blocks

### Malik ("The Legend")
**Photo:** attach your picture of Malik for the model sheet.

```
CHARACTER BLOCK — "Malik", a warm, loud community legend. He wears EXACTLY the clothes he is wearing in the photo — same garments, same colours, same patterns, same accessories; do not add armour, turbans or costume pieces that are not in the photo. If the photo only shows his upper body, continue the outfit naturally below the waist in the same style. Expressive eyebrows, big theatrical gestures. Signature expression: outraged disbelief, mouth open.
```

| Sheet | Frame description |
|---|---|
| 10 victory | raising both arms and chanting with his head thrown back, then pointing at the sky, then a proud chest-out pose |
| 11 intro | waving a hand at the camera like answering a phone call ("Hello. Ji…"), then settling into his stance |
| 12 special 1: goat throw | lifting a white goat over his head with both hands, winding back, throwing it forward to the right, follow-through, empty hands, back to stance |
| 13 special 2: Tarzan swing | grabbing a vine above him, swinging forward feet first through the air, a flying kick at full extension, letting go, landing |
| 14 special 3: mosquitoes | slapping at his own neck and arms in annoyance, then furiously waving both hands forward as if shooing something away |
| 15 super | red with rage, clenching fists, then a rush of 4 different punches and kicks, ending with both fists raised in triumph |
| 19 taunt | pointing at the opponent and laughing, one hand on his belly ("Aap wehle ho!") |
| prop: goat | 4 frames: a small white goat curled mid-air, spinning (4 rotations), facing right |
| prop: mosquito cloud | 4 frames: a small swarm of cartoon mosquitoes, buzzing in slightly different shapes |

### MSultanr ("The Crash-out")
**Photo:** `players/msultanr/photo-cutout.png` in the game kit.

```
CHARACTER BLOCK — "MSultanr", a fiery young gamer with black-framed glasses and a beard. Costume: a royal blue Ottoman-sultan style long coat over a gamer t-shirt, a small red fez, gold trim, a gaming headset around his neck, sneakers. Always slightly tense, jaw clenched. Signature expression: furious, glasses flashing.
```

| Sheet | Frame description |
|---|---|
| 10 victory | pushing his glasses up his nose, smirking, then flexing, then pointing down at the defeated opponent |
| 11 intro | putting on his headset, cracking his knuckles, glaring forward |
| 12 special 1: 1650 slam | jumping high, both fists together above his head, crashing down in an overhead slam, impact crouch, standing up |
| 13 special 2: 2k2 fire | stamping the ground hard with one foot, both palms pushed forward low, holding the pose |
| 14 special 3: rola | shaking with rage, steam rising from his head, hair standing up, a red glow, roaring |
| 15 super: desk flip | a gaming desk with a monitor and keyboard appears in front of him, he grabs it, flips it forward to the right with both hands, the desk flying, follow-through, arms wide |
| prop: flying desk | 4 frames: a small desk with monitor and keyboard tumbling through the air, rotating |
| prop: fire wave | 4 frames: a low wave of orange flames along the ground, flickering |

### Indy ("The Coin")
**Photo:** attach your picture of Indy for the model sheet.

```
CHARACTER BLOCK — "Indy", cheerful and cheeky. He wears EXACTLY the clothes he is wearing in the photo — same garments, same colours, same patterns, same accessories; do not add costume pieces that are not in the photo. If the photo only shows his upper body, continue the outfit naturally below the waist in the same style. The only extra: a small leather coin pouch on his belt, which his coin moves come from. Easygoing, grinning. Signature expression: a cheeky grin with one eyebrow raised.
```

| Sheet | Frame description |
|---|---|
| 10 victory | offering a handshake ("well played"), then tossing a gold coin and catching it, then a polite bow |
| 11 intro | counting coins from his purse, then putting them away and raising his fists |
| 12 special 1: coin toss | reaching into his purse, flicking a handful of gold coins forward to the right low, follow-through |
| 13 special 2: the handshake | stepping forward with a big friendly smile and his hand held straight out for a handshake, then gripping, lifting both arms high over his head, slamming down, standing up satisfied |
| 14 special 3: born for this | planting his feet, puffing his chest out, arms wide, eyes shut, bracing like a wall, then glowing gold, then a huge straight punch |
| 15 super: goat stampede | whistling with two fingers in his mouth, then pointing forward, then folding his arms and grinning while (separately) goats run past |
| 18 defeat | sitting on the floor with his legs out, crying: rubbing his eyes with both fists, then sobbing with his mouth wide open, tears streaming, then head dropped, shoulders shaking |
| 19 taunt | leaning forward with a cheeky grin, beckoning the opponent with both hands ("come here"), then one hand on his hip still beckoning with the other, then waving him over impatiently ("Kahan ja raha hai, Babloo? Aaja.") |
| prop: coin | 4 frames: a single gold coin with a small "I" engraved, spinning |
| prop: running goat | 6 frames: a white goat running to the right, a full gallop cycle |

### Coach ("The Ignored")
**Photo:** `players/coach/photo-cutout.png` in the game kit.

```
CHARACTER BLOCK — "Coach", a calm man with short dark hair and stubble. Costume: a sports coach's outfit with an Age of Empires twist — a navy tracksuit jacket over a light chainmail shirt, a whistle on a cord, a clipboard tucked under one arm, a small baseball cap. Unbothered half-smile. Signature expression: calm, slightly confused half-smile.
```

| Sheet | Frame description |
|---|---|
| 10 victory | checking his clipboard, nodding to himself, then blowing his whistle and pointing forward |
| 11 intro | walking in looking at his clipboard, looking up, surprised anyone is there |
| 12 special 1: shout | cupping his hands around his mouth, leaning forward and shouting, sound coming out, holding the shout |
| 13 special 2: counter | arms crossed defensively, then instantly swinging the clipboard forward like a bat |
| 14 special 3: ignored | standing with hands in pockets, whistling, looking away innocently (the game fades him out) |
| 15 super | blowing the whistle very hard, cheeks puffed, then spinning on the spot with the clipboard held out, then pointing in two directions at once, confused |
| prop: sound wave | 4 frames: curved white sound wave arcs moving right, growing |

### The Ruler ("2,100 Elo")
**Photo:** `players/the-ruler/photo-cutout.png` in the game kit.

```
CHARACTER BLOCK — "The Ruler", a big, heavy-set, confident man. Costume: a king — a heavy Teutonic-knight breastplate over a royal red tunic, a fur-trimmed cape, a gold crown slightly too small for his head, big gauntlets. Huge and slow. Signature expression: smug, chin up.
```

| Sheet | Frame description |
|---|---|
| 10 victory | adjusting his crown, then both arms raised, then sitting on an invisible throne, legs crossed |
| 11 intro | marching in with his cape flowing, slamming his fists together |
| 12 special 1: grab | lunging forward with both arms reaching, grabbing, lifting high over his head, slamming down, standing up |
| 13 special 2: two goats | holding a goat under each arm, then throwing both forward, one high and one low |
| 14 special 3: roti | pulling a round flatbread (roti) from his cape, tearing it, eating it happily, chewing |
| 15 super | beating his chest, charging forward, grabbing, spinning around three times holding the opponent, throwing them |
| prop: goat | the same goat prop as Malik's, so they match |

### Zaryab ("Multan's finest")
**Photo:** `players/zaryab/photo-cutout.png` in the game kit.

```
CHARACTER BLOCK — "Zaryab", a quick, cocky young fighter. Costume: a Mameluke warrior (he's from Multan Mamelukes) — a sand-coloured tunic with a turquoise sash, light scale armour on the shoulders, a curved scimitar sheathed on his back (never drawn), wrapped forearms. Bouncy and restless. Signature expression: a cocky smirk.
```

| Sheet | Frame description |
|---|---|
| 10 victory | waving goodbye at the camera with a smirk, then turning his back and walking away |
| 11 intro | bouncing on his toes, rolling his shoulders, beckoning the opponent with two fingers |
| 12 special 1: flurry | a rapid flurry of punches, arms blurring forward, 6 different punch frames |
| 13 special 2: hit me | arms spread wide, chest out, leaning forward, mouth open shouting, daring the opponent |
| 14 special 3: charge | lowering his shoulder and charging forward to the right, full speed, shoulder impact |
| 15 super: go home | a huge spinning kick, his leg at full extension, then pointing off-screen to the right with a smirk |

### Drago ("The Trapper"), later
**Need:** a clear photo of Drago.

```
CHARACTER BLOCK — "Drago", a crafty builder. Costume: an engineer's outfit — a leather apron over a work shirt, a tool belt with stakes and a mallet, goggles on his forehead, a rolled blueprint. Signature expression: a sly, scheming grin.
```

Sheets: the standard set, plus "planting a stake in the ground and hammering it" (trap), "hammering a wooden palisade into place" (wall), and props: a ground trap and a 3-stake palisade.

### Jawad ("The Batsman"), later
**Need:** a clear photo of Jawad.

```
CHARACTER BLOCK — "Jawad", a laid-back cricket-mad dad. Costume: cricket whites with a green Pakistan-style sweater vest, batting pads on his legs, a cricket bat, a sun hat. Signature expression: deadpan, unimpressed.
```

Sheets: the standard set, plus "a cover drive hitting a ball forward" (special 1), "an upward bat swing" (anti-air), "a frenzy of batting swings" (super), and a prop: a red cricket ball spinning.

---

## Stage backgrounds

Wide side-view backgrounds, 3 separate layers so they can scroll at different speeds:

```
2D fighting game stage background, side view, hand-drawn cartoon style with bold outlines matching the characters, wide 16:9. [STAGE]. Leave the bottom fifth as a clear, flat walkable ground strip. No characters, no text. 
```

| Stage | [STAGE] |
|---|---|
| Lahore Fort | the walls and gate of Lahore Fort at dusk, warm sky, festival lights, a crowd silhouette in the distance |
| Arena | a stone-walled arena from Age of Empires II, banners, a cheering crowd on the walls |
| Black Forest | a dense dark forest clearing, tall pines, shafts of light |
| Arabia | open desert with scattered rocks, palms, a few goats in the distance |
| Tres Leches | a sunny coast with sea in the background and a sandy beach |

For layers, generate the same stage three times: "only the sky and far background", "only the middle buildings and trees on green", "only the ground strip on green".

---

## Where the finished sheets go

Put each fighter's sheets in `D:\Projects\LOS6\videos\fighter\<fighter>\` named `<fighter>-<NN>-<sheet>.png`. I cut the frames out, remove the green, line them up on one baseline, and put them in the game (`apps/hub/public/fight/sprites/<fighter>/`). The game switches from the drawn placeholder to the sprites by itself, one fighter at a time, as soon as a fighter's sheets are in.

---

## The stage crowd

The crowd behind the railing (like the spectators in the old arcade fighters). Until these exist the game draws simple figures. Each sheet is **one person** with a short **4-frame cheering loop**. The game puts many copies along the railing, shades them for distance, and makes them cheer faster on big hits and KOs. The railing hides their legs, so the lower body can be simple.

Use this instead of the fighters' style lock (the crowd **faces the viewer**, not right):

```
STYLE LOCK — 2D fighting game background spectator sprite, matching hand-drawn cartoon style with bold clean black outlines, flat cel shading with one shadow tone, bright saturated colours. FRONT VIEW, the person FACING THE VIEWER. Full body visible, nothing cropped. Solid pure green background (#00FF00), completely flat, no gradient, no floor, no shadow, no text, no watermark.

Sprite sheet: EXACTLY 4 frames of the same person in ONE horizontal row, a looping cheering animation, same size and same scale in every frame, feet on the same invisible baseline, evenly spaced with clear green space between frames, none touching. [PERSON]
```

| # | [PERSON] |
|---|---|
| C01 | A middle-aged Pakistani uncle in a white shalwar kameez and a grey waistcoat, clapping above his head, then shouting with both fists up |
| C02 | A young man in a royal blue and gold team jersey, jumping with both arms in the air, then pointing forward, cheering |
| C03 | A teenage boy waving a small green and white Pakistan flag side to side, grinning |
| C04 | A young woman in a maroon kameez with a dupatta over her shoulders, cheering with one fist raised, then clapping |
| C05 | A chai wala with a dented steel kettle in one hand and small glass cups in the other, lifting them as he cheers |
| C06 | A dhol player with a big dhol hanging at his belly, beating it with two sticks, head bobbing |
| C07 | A young man holding his phone up sideways to film the fight, then lowering it to shout |
| C08 | An old man with a white beard and a walking stick, shaking the stick in the air, outraged, then laughing |
| C09 | A gamer with headphones around his neck and a black hoodie, fist-pumping, then both hands on his head in shock |
| C10 | A white goat standing on its hind legs, bleating with its mouth wide open, front hooves waving (it's Malik's goat) |

Name them `crowd-C01.png` … `crowd-C10.png` and put them in `D:\Projects\LOS6\videos\fighter\crowd\`. More people can be added any time; the more different people, the less you notice the copies.

**Later, a fun extra:** cameos of community members in the crowd (Sultan raging, Coach eating chips, Oxygen booming…), made the same way from their photos.

---

## King of Fighters moves: one pose per image (works with Nano Banana 2.1)

Sheets 20–24 for both fighters, plus two optional ones for Malik. **Every frame is its own image**: one character, centred, with plenty of empty green around him. That avoids the poses touching or being cut off, which happens when a model packs several poses into one image. I join the frames into sheets.

### How to make each frame

1. Start a new image for every frame.
2. **Attach two pictures:** the fighter's **model sheet** (for the face and clothes), and **the frame you just made** (for the size and style; for frame 1, attach his idle sheet instead).
3. Paste the **frame prompt** below. Replace `[CHARACTER]` with his block and `[POSE]` with the frame's line from the tables.
4. Check it before moving on:
   - one person only, nothing touching the edges;
   - the same face and clothes;
   - the same size as the previous frame;
   - facing right.

   Regenerate if not. It's quicker than fixing it later.
5. Name it `<fighter>-<sheet number>-<sheet name>-<frame>.png`, e.g. `malik-20-run-1.png`, `malik-20-run-2.png`… and put them all in one folder.

### The frame prompt (paste this, filled in)

```
Create ONE single game sprite frame.

ART STYLE: 2D fighting game sprite, hand-drawn cartoon style with bold clean black outlines (same thickness as the attached reference images), flat cel shading with one darker shadow tone, bright saturated colours, slightly exaggerated proportions (head a little large, hands and feet chunky). Match the attached reference images exactly in style, line weight, shading, colours and the character's size.

THE CHARACTER: [CHARACTER]
He must look IDENTICAL to the attached model sheet: same face, same hair, same beard, same clothes, same colours, same accessories. Do not add, remove or change any clothing item.

THE POSE: [POSE]
Side view, the character FACING RIGHT (his chest and face toward the right side of the image).

COMPOSITION (very important):
- Exactly ONE character in the image. No second person, no copies, no extra poses, no props unless the pose says so.
- His WHOLE body is visible: top of the hair, both hands, both feet. Nothing cut off by the image edges.
- Leave a wide empty margin on ALL four sides: at least 15% of the image width on the left and right, at least 10% of the image height above his head and below his feet.
- The character is centred horizontally. He is the same size as in the attached reference frame: standing upright he would fill about 70% of the image height.
- Square image (1:1).

BACKGROUND: one solid flat pure green colour (#00FF00) filling the entire background. No gradient, no floor, no ground line, no shadow on the ground, no motion blur, no speed lines, no dust, no effects, no text, no labels, no numbers, no border, no watermark. Nothing green on the character himself.
```

(If his clothes ever have green in them, change both `green` and `#00FF00` to `magenta` and `#FF00FF`.)

### The character blocks (paste in place of [CHARACTER])

**Malik:**
```
"Malik", a Pakistani man in his thirties with an energetic, expressive face. Short thick dark brown hair, swept back and slightly messy on top. A full, neatly trimmed dark beard and moustache. Thick dark eyebrows. He wears a charcoal grey two-button suit jacket, open, with notched lapels; a black shirt with an open collar (no tie); charcoal grey suit trousers matching the jacket; black leather dress shoes. No hat, no glasses, no jewellery.
```

**Indy:**
```
"Indy", a Pakistani man in his forties with a cheerful, cheeky smile. Grey hair, short at the sides and swept back on top, with darker grey at the temples. A short neat grey goatee beard and moustache. He wears a black two-button suit jacket (open), a white shirt, a dark maroon tie with thin diagonal stripes, a small red-and-white ribbon with a gold medal pinned on the left chest of the jacket, black suit trousers, black leather dress shoes, and a small round brown leather coin pouch hanging from the front of his belt.
```

### The poses (paste in place of [POSE], one frame at a time)

**20 · run** (6 frames: a full sprinting cycle)
| Frame | [POSE] |
|---|---|
| 1 | Sprinting forward to the right, body leaning well forward, right leg reaching forward with the heel about to touch the ground, left leg pushing off behind, left arm swinging forward with a fist, right arm back. |
| 2 | Sprinting: the right foot flat on the ground under his body, knee bent taking his weight, left knee coming forward, arms passing his sides. |
| 3 | Sprinting: pushing off hard with the right foot behind him, left knee driving up high in front, right arm forward, left arm back, body leaning forward. |
| 4 | Sprinting, both feet OFF the ground for a moment: left leg reaching forward, right leg trailing behind bent, arms wide in mid-swing. |
| 5 | Sprinting: the left foot flat on the ground under his body, knee bent, right knee coming forward. |
| 6 | Sprinting: pushing off with the left foot behind him, right knee driving up in front, left arm forward, right arm back. |

**21 · backstep** (3 frames: a quick hop backwards, still facing right)
| Frame | [POSE] |
|---|---|
| 1 | Starting to hop backwards: knees bent, pushing off from the balls of his feet, upper body leaning back slightly, fists up in guard in front of his face. |
| 2 | In mid-air moving backwards: both feet off the ground, knees bent, leaning back, fists still up in guard. |
| 3 | Landing from the hop in a low fighting stance: knees bent, feet apart, fists up in guard, still facing right. |

**22 · roll** (6 frames: an evasive forward roll along the floor)
| Frame | [POSE] |
|---|---|
| 1 | Ducking down low and leaning forward, about to dive into a forward roll, arms tucked in. |
| 2 | Curled into a tight ball rolling forward on the floor: knees to chest, head tucked down, arms wrapped around his shins, his back curved toward the top of the image. |
| 3 | Still curled into a tight ball, rotated a quarter turn further: now his back is toward the left side of the image, as if mid-somersault. |
| 4 | Coming out of the roll: uncurling, one foot planted on the floor, the other knee down, hands touching the floor. |
| 5 | Rising up from one knee, pushing up with his legs, fists coming up. |
| 6 | Back in his fighting stance: knees slightly bent, fists up in guard. |

**23 · throw** (5 frames; there is no second person: he grabs and throws an invisible opponent)
| Frame | [POSE] |
|---|---|
| 1 | Lunging forward with both hands reaching out at chest height, fingers open, as if grabbing someone's collar in front of him. |
| 2 | Hands closed into fists at chest height in front of him, pulling them in toward his chest, as if dragging someone close; knees bent, determined face. |
| 3 | Turning his hip into the throw: body twisted, back half-turned, both fists up over his right shoulder, as if lifting someone over his hip and back. |
| 4 | Slamming downward: bent forward at the waist, both fists driven down in front of him low near the floor, as if smashing someone onto the ground; fierce shouting face. |
| 5 | Straightening up from the throw, dusting his hands off, a satisfied smirk. |

**24 · thrown** (3 frames: being thrown by the opponent)
| Frame | [POSE] |
|---|---|
| 1 | Grabbed by the collar and yanked forward off balance: leaning forward, arms flailing, shocked face with mouth open. |
| 2 | Flipped upside down in mid-air: his body horizontal-to-upside-down, legs up toward the top of the image, arms flailing, shouting. |
| 3 | Falling flat on his back in mid-air just above the ground, arms and legs up, wincing. |

**Malik only, optional** (they replace frames he currently borrows)

**18 · defeat** (4 frames)
| Frame | [POSE] |
|---|---|
| 1 | Kneeling on both knees, shoulders slumped, staring at the ground in disbelief. |
| 2 | Kneeling, both hands holding his head, eyes shut, mouth open in a groan. |
| 3 | Kneeling, looking up to the sky with both arms raised and open in despair. |
| 4 | Kneeling, head hanging down, arms limp at his sides. |

**19 · taunt** (4 frames)
| Frame | [POSE] |
|---|---|
| 1 | Standing, pointing at the opponent with his right hand, laughing with his head tilted back. |
| 2 | Bent over laughing, one hand on his belly, the other still pointing forward. |
| 3 | Standing up straight, wagging his finger, a smug grin. |
| 4 | Arms crossed over his chest, chin up, smug. |

**Frame budget:** 23 frames per fighter for sheets 20–24, and 8 more for Malik's optional ones. If you're short on generations, do **22 roll** and **23 throw** first: those are the stand-ins that look most wrong in the game now.

Put the frames in one folder and tell me where it is. I'll remove the green, size-match the frames to the rest of the fighter, join them into sheets, and wire them in.
