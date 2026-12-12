# Wehle Warriors: prompt sheet v2

Everything for the game, made from scratch, written so it works on **Nano Banana 2.1** as well as 3. Use this sheet instead of `sprite-prompts.md`.

**What changed from v1, and why:** on 2.1 the poses touched each other or were cut off. So:
- **At most 3 poses per image.** A 6-frame animation becomes two images (a and b).
- **A strict column layout:** the image is split into equal invisible columns, one pose centred in each, with a wide green gap between poses.
- **Smaller figures:** the character is drawn smaller in the frame, so kicks and outstretched arms stay inside their own column.
- **A tougher cutter on my side:** if two poses still touch, I can split them by column. Small touches are fine; only two poses overlapping each other is a problem.

---

## 0. How to work

**Where the photos are.** For the tournament players there are labelled team sheets: one image per team, each player named under his photo. Upload the team's sheet and say which man to use, e.g. "the man labelled **Zaryab**". The prompts below already do this.
- Zaryab: `D:\Projects\LOS6\videos\fighter\refs\zaryab\` (his own photos, not the team sheet)
- MSultanr: `…\fighter-refs\lahore-samurai.png`
- Sir Irtaza: `…\fighter-refs\quetta-kipchaks.png`
- The same folder has all six teams (for the crowd in section 7).
- Malik and Indy: your own pictures.

1. **Start with the fighter's model sheet** (section 4), attaching his photo. Regenerate until the face and clothes are right. Everything after that attaches **the model sheet**, not the photo.
2. **For every other image,** attach the **model sheet** and **one image you already approved** (the idle is best). That keeps his size and style steady.
3. **Build each prompt from four pieces, in this order:**
   1. the **STYLE LOCK** (section 1);
   2. the **LAYOUT LOCK** (section 2) with its blanks filled in;
   3. the **CHARACTER** block (section 3);
   4. the image's **FRAMES** text from the tables.
4. **Check it before moving on:**
   - the right number of poses, in a row, not overlapping;
   - nothing cut off at the edges;
   - the same face and clothes;
   - facing the way the prompt says.

   Regenerate if not. That's quicker than fixing it later.
5. **Name the files** as the tables say, e.g. `malik-02-walk-a.png`, and put everything in one folder (with subfolders per fighter if you like). Then tell me where it is.

---

## 1. STYLE LOCK (paste first, every time)

```
STYLE: 2D fighting-game sprite art in the style of classic 1990s–2000s arcade fighters, hand-drawn cartoon look. Bold, clean, even black outlines. Flat cel shading with exactly one darker shadow tone per colour, no gradients, no airbrushing, no painterly texture. Bright, saturated colours. Slightly exaggerated proportions: head a little large, hands and feet chunky, strong readable silhouettes. Match the attached reference images exactly in line thickness, shading, colours and the character's size.
BACKGROUND: one solid, flat, pure green colour (#00FF00) filling the whole image. No floor, no ground line, no shadow on the ground, no scenery, no motion blur, no speed lines, no dust, no glow, no sparks, no text, no letters, no numbers, no labels, no frame borders, no boxes, no watermark, no signature. Nothing green anywhere on the character.
```

(If someone's clothes have green in them, change `green` and `#00FF00` to `magenta` and `#FF00FF`, everywhere in that prompt. None of the current fighters needs it.)

## 2. LAYOUT LOCK (paste second, fill in the blanks)

```
LAYOUT (very important):
- The image is wide (16:9). It holds EXACTLY [N] poses of the SAME character, side by side in ONE horizontal row, in this order from left to right: frame 1, frame 2[, frame 3].
- Imagine the image divided into [N] equal vertical columns. Each pose is centred in its own column and stays completely inside it.
- Every pose is surrounded by empty green: a clear green gap of at least a quarter of a column between neighbouring poses. No hand, foot, leg, weapon, hair or prop may cross into another column. Poses never touch or overlap.
- Draw the character fairly small so every pose fits: standing upright he would be about 55% of the image height; no pose is wider than two thirds of its column.
- The whole body is visible in every pose (top of the head, both hands, both feet), with a green margin above and below of at least 12% of the image height. Nothing touches the image edges.
- All poses are the same size, and feet rest on the same invisible baseline (except poses that are in the air).
- Side view, the character FACING RIGHT in every pose [unless the frames say otherwise].
- Only this one character: no second person, no copies beyond the [N] poses, no extra props unless a frame mentions them.
```

## 3. CHARACTER blocks (paste third)

**Malik** (attach his model sheet):
```
CHARACTER: "Malik", a Pakistani man in his thirties with an energetic, expressive face. Short thick dark brown hair, swept back, slightly messy on top. A full, neatly trimmed dark beard and moustache. Thick dark eyebrows. He wears a charcoal grey two-button suit jacket (open, notched lapels), a black shirt with an open collar (no tie), charcoal grey suit trousers matching the jacket, and black leather dress shoes. No hat, no glasses, no jewellery. He must look IDENTICAL to the attached model sheet in every pose: same face, hair, beard, clothes and colours; do not add, remove or change anything.
```

**Indy** (attach his model sheet):
```
CHARACTER: "Indy", a Pakistani man in his forties with a cheerful, cheeky smile. Grey hair, short at the sides and swept back on top. A short, neat grey goatee beard and moustache. He wears a black two-button suit jacket (open), a white shirt, a dark maroon tie with thin diagonal stripes, a small red-and-white ribbon with a gold medal pinned on the left chest of the jacket, black suit trousers, black leather dress shoes, and a small round brown leather coin pouch hanging from the front of his belt. He must look IDENTICAL to the attached model sheet in every pose: same face, hair, beard, clothes and colours; do not add, remove or change anything.
```

**Zaryab, the tent-pegging rider** (attach his model sheet). Photos: `videos/fighter/refs/zaryab/` (face from the photo WITHOUT sunglasses; outfit, hairstyle and the horse from the photo with the horse):
```
CHARACTER: "Zaryab", a young Pakistani tent-pegging (neza bazi) rider in his late twenties, modern and stylish, broad-shouldered and sturdy with a full face, with a cool, proud, slightly bored look. Thick glossy black hair, short at the sides and styled up and back on top. A short, dense black beard and moustache, neatly shaped. Strong dark eyebrows, a hard sideways stare. No glasses. He wears a fitted black short-sleeved polo shirt with a dark grey collar and grey trim on the sleeves and a small gold embroidered crest on the left chest (no text, no letters, no logos), dark indigo jeans, a brown leather belt, and tall brown leather riding boots over the jeans. He carries a long bamboo lance (neza) with a polished steel tip, slung diagonally across his back on a strap, unless a frame says he holds it. He must look IDENTICAL to the attached model sheet in every pose: same face, hair, beard, clothes and colours; do not add, remove or change anything (except props a frame mentions).
```
When a frame shows **his horse**, add: `His horse: a lean chestnut-brown horse with a white blaze down its face, a dark mane, a white fluffy noseband and a decorated leather bridle with small silver ornaments and a red tassel; the same horse every time.`

**MSultanr, the raging guitarist** (attach his model sheet):
```
CHARACTER: "MSultanr", a Pakistani man in his early thirties: a rock band's guitarist with a short fuse, intense and easily angered. Short black hair, pushed up at the front. Large black rectangular glasses with thick frames. A short black beard and moustache. He wears a black long-sleeved button-up shirt (collar open one button, sleeves rolled to the elbow), black jeans and black trainers. A black-and-red electric guitar hangs on his back from a strap, unless a frame says he plays or swings it. He must look IDENTICAL to the attached model sheet in every pose: same face, hair, glasses, beard, clothes and colours; do not add, remove or change anything (except props a frame mentions).
```

**Sir Irtaza, the army man in a suit** (attach his model sheet):
```
CHARACTER: "Sir Irtaza", a stylish Pakistani gentleman in his late thirties with the upright bearing of an army officer: back straight, chin up, very disciplined, a little smug. Dark hair with grey streaks: short at the back and sides, longer on top and combed neatly straight back. NO bun, NO ponytail, NO knot, nothing tied at the back of the head. A full, well-groomed dark beard with grey in it. Black wayfarer-style sunglasses that he never takes off. He wears a navy blue double-breasted suit: the blazer with gold buttons, a small lapel pin and a red-and-navy striped pocket square, matching navy suit trousers, a crisp white shirt with an open collar (no tie), and polished black leather shoes. He must look IDENTICAL to the attached model sheet in every pose: same face, hair, beard, sunglasses, clothes and colours; do not add, remove or change anything (except props a frame mentions).
```

The **shared moves in 5.1** work for every fighter: paste them with the fighter's own CHARACTER block.

---

## 4. Model sheet (one per fighter; attach his PHOTO instead of a model sheet)

STYLE LOCK + LAYOUT LOCK with `[N]` = 3 + his CHARACTER block (replace "IDENTICAL to the attached model sheet" with "recognisably the man in the attached photo: same face shape, hairstyle, beard, skin tone"; for a team sheet, write "the man labelled **[NAME]** in the attached photo, ignore the other people"; take his face from the photo and his outfit from the CHARACTER block), then:

```
FRAMES: (1) standing relaxed, facing the viewer, arms at his sides; (2) standing in a fighting stance facing right, fists up, knees slightly bent; (3) standing relaxed in side view facing right.
```
Files: `malik-00-model.png`, `indy-00-model.png`, `zaryab-00-model.png`, `msultanr-00-model.png`, `irtaza-00-model.png`. Photos: `printouts/los6-game-kit/players/<name>/photo-cutout.png`, plus your own pictures of Malik and Indy.

---

## 5. Animations (every fighter)

Each row is one image. `[N]` = the number of frames in that row. Paste the FRAMES text after the CHARACTER block. File names: `<fighter>-<sheet>-<letter>.png`, e.g. `indy-04-light-a.png`.

### 5.1 The shared moves (same text for every fighter)

| File | N | FRAMES |
|---|---|---|
| `01-idle-a` | 2 | (1) fighting stance facing right, fists up in front of his chin, knees slightly bent, weight on the back foot; (2) the same stance with the shoulders a little lower and the chest slightly compressed, as if breathing out. |
| `01-idle-b` | 2 | (1) the same fighting stance with the shoulders back up to normal; (2) the same stance with the shoulders slightly higher, chest out, as if breathing in. |
| `02-walk-a` | 3 | Walking forward to the right in fighting stance, fists up: (1) right foot stepping forward; (2) feet passing each other; (3) left foot stepping forward. |
| `02-walk-b` | 3 | Walking forward to the right in fighting stance, fists up: (1) left foot planted, right foot lifting; (2) feet passing each other; (3) right foot landing in front. |
| `03-jump-a` | 2 | (1) crouching low, about to jump; (2) rising into the air, knees tucked up, fists up. |
| `03-jump-b` | 2 | (1) at the top of the jump, knees tucked, arms out for balance; (2) landing in a crouch, knees bent, one hand near the floor. |
| `04-light-a` | 2 | (1) fighting stance, about to throw a quick jab; (2) a quick straight jab with the front fist, arm half extended to the right. |
| `04-light-b` | 2 | (1) the jab at FULL extension, arm straight out to the right at shoulder height; (2) pulling the fist back to the guard. |
| `05-heavy-a` | 3 | A big kick: (1) winding up, leaning back, front knee lifting; (2) the kicking leg swinging forward; (3) the kick at FULL extension, leg straight out to the right at waist height, body leaning back for balance. |
| `05-heavy-b` | 2 | (1) the leg coming back down after the kick; (2) back in fighting stance. |
| `06-block` | 2 | (1) standing, both forearms raised in front of his face, blocking, braced; (2) crouching low, forearms raised in front of his face, blocking. |
| `07-hurt` | 3 | (1) hit in the face: head snapping back, eyes shut, mouth open; (2) staggering backwards, leaning back, arms out; (3) recovering, back into a wobbly guard. |
| `08-knockdown-a` | 3 | (1) flying backwards off his feet from a heavy blow, arms flung forward; (2) in the air, body almost horizontal, falling; (3) hitting the floor on his back, legs up. |
| `08-knockdown-b` | 2 | (1) lying flat on his back on the floor, dazed; (2) getting up on one knee, one hand on the floor. |
| `09-crouch` | 3 | (1) crouching low in guard, fists up; (2) crouching, throwing a quick low punch forward to the right; (3) crouching low, sweeping one leg straight out along the floor to the right. |
| `10-air` | 2 | (1) in mid-air, knees tucked, punching diagonally downward to the right; (2) in mid-air, kicking diagonally downward to the right with one leg straight. |
| `19-run-a` | 3 | Sprinting fast to the right, body leaning well forward, arms pumping: (1) right leg reaching forward; (2) right foot under his body, left knee coming forward; (3) both feet off the ground mid-stride. |
| `19-run-b` | 3 | Sprinting fast to the right, body leaning well forward, arms pumping: (1) left leg reaching forward; (2) left foot under his body, right knee coming forward; (3) pushing off hard with the left foot behind him. |
| `20-backstep` | 3 | A quick hop backwards to the left while still facing right: (1) pushing off, knees bent, fists up; (2) in the air moving backwards, leaning back, fists up; (3) landing in fighting stance. |
| `21-roll-a` | 3 | An evasive forward roll along the floor to the right: (1) ducking down low, leaning forward to dive; (2) curled into a tight ball, knees to chest, head tucked, rolling; (3) still in a tight ball, rotated a quarter turn further. |
| `21-roll-b` | 3 | (1) coming out of the roll, one foot planted, the other knee down, hands touching the floor; (2) rising up from one knee, fists coming up; (3) back in fighting stance. |
| `22-throw-a` | 3 | Throwing an INVISIBLE opponent (draw no second person): (1) lunging forward, both hands reaching out at chest height as if grabbing a collar; (2) fists closed, pulling them in toward his chest; (3) turning his hip, back half-turned, both fists up over his right shoulder as if lifting someone over. |
| `22-throw-b` | 2 | (1) bent forward, both fists driven down near the floor in front of him as if slamming someone down, shouting; (2) straightening up, dusting off his hands, a smirk. |
| `23-thrown` | 3 | Being thrown: (1) yanked forward off balance by the collar, arms flailing, shocked; (2) flipped upside down in the air, legs up, arms flailing; (3) falling flat on his back just above the floor, wincing. |

### 5.2 Malik's own moves

| File | N | FRAMES |
|---|---|---|
| `11-victory-a` | 3 | (1) both fists raised, shouting in triumph; (2) both arms up high, head thrown back, chanting; (3) one arm pointing up at the sky. |
| `11-victory-b` | 3 | (1) a hand on his chest, proud; (2) clapping his hands once, grinning; (3) standing tall, hands on hips, chin up. |
| `12-defeat-a` | 2 | (1) kneeling on both knees, shoulders slumped, staring at the floor in disbelief; (2) kneeling, holding his head in both hands, eyes shut, groaning. |
| `12-defeat-b` | 2 | (1) kneeling, looking up at the sky, arms raised and open in despair; (2) kneeling, head hanging, arms limp. |
| `13-intro-a` | 2 | (1) walking in, holding an old mobile phone to his ear as if answering "Hello?"; (2) lowering the phone, looking at the opponent with a frown. |
| `13-intro-b` | 2 | (1) putting the phone in his pocket; (2) settling into his fighting stance, fists up. |
| `14-taunt-a` | 2 | (1) pointing at the opponent with his right hand, laughing, head tilted back; (2) bent over laughing, one hand on his belly. |
| `14-taunt-b` | 2 | (1) standing up, wagging his finger, smug grin; (2) arms crossed over his chest, chin up. |
| `15-goat-a` | 3 | Goat throw: (1) holding a white goat in both arms against his chest; (2) lifting the goat high over his head with both hands; (3) leaning back, the goat over his head, about to throw. |
| `15-goat-b` | 3 | (1) throwing: arms coming forward, the goat leaving his hands toward the right; (2) arms extended forward, hands EMPTY, follow-through; (3) back in fighting stance. |
| `16-tarzan-a` | 3 | Tarzan swing: (1) grabbing a hanging jungle vine above him with one hand, about to jump; (2) swinging forward on the vine, legs tucked, the vine going straight up out of the top of his column; (3) swinging, both feet kicking forward to the right, still holding the vine. |
| `16-tarzan-b` | 3 | (1) letting go of the vine in mid-air, flying kick at full extension; (2) dropping down, knees bent; (3) landing in fighting stance. |
| `17-machar-a` | 3 | Annoyed by mosquitoes: (1) slapping the side of his own neck, annoyed face; (2) swatting at the air around his head with both hands; (3) waving both hands furiously in front of him. |
| `17-machar-b` | 3 | (1) pushing both hands forward to the right, as if shooing something away; (2) holding that pose, scowling; (3) back in fighting stance. |
| `18-super-a` | 3 | His super, "Mera naam badal dena!": (1) face red with fury, head thrown back, roaring, fists clenched at his sides; (2) crouching low, both fists pressed into the floor, gathering power; (3) leaping up, both arms thrown up to the sky, shouting, jacket flaring. |
| `18-super-b` | 3 | (1) landing in a wide stance, both palms thrust forward to the right as if unleashing something huge; (2) holding the push, shouting, leaning in; (3) pointing to the right where the attack went, laughing. |
| `18-super-c` | 2 | (1) arms crossed, smug grin, chin up; (2) back in his fighting stance. |

### 5.3 Indy's own moves

| File | N | FRAMES |
|---|---|---|
| `11-victory-a` | 3 | (1) offering a friendly handshake to the right, big smile; (2) tossing a gold coin up with his thumb; (3) catching the coin, grinning. |
| `11-victory-b` | 3 | (1) putting the coin in his pouch; (2) a polite little bow, hand on chest; (3) standing tall, hands on hips, smiling. |
| `12-defeat-a` | 2 | (1) sitting on the floor, legs out, rubbing his eyes with both fists, crying; (2) sitting, sobbing with his mouth wide open, tears streaming. |
| `12-defeat-b` | 2 | (1) sitting, head dropped, shoulders shaking; (2) sitting, wiping his nose with his sleeve, sniffling. |
| `13-intro-a` | 2 | (1) counting gold coins from his pouch in his hand, smiling; (2) tossing a coin and catching it. |
| `13-intro-b` | 2 | (1) putting the coins away in his pouch; (2) raising his fists into his fighting stance. |
| `14-taunt-a` | 2 | (1) leaning forward with a cheeky grin, beckoning with both hands "come here"; (2) one hand on his hip, beckoning with the other. |
| `14-taunt-b` | 2 | (1) waving the opponent over impatiently; (2) arms crossed, smirking. |
| `15-coins-a` | 3 | Coin toss: (1) reaching into his coin pouch; (2) a handful of gold coins in his hand, winding back; (3) flicking the coins forward to the right, low. |
| `15-coins-b` | 3 | (1) arm extended forward low, hand EMPTY, follow-through; (2) dusting his hands; (3) back in fighting stance. |
| `16-handshake-a` | 3 | The handshake grab: (1) stepping forward with a big friendly smile, right hand held straight out for a handshake; (2) gripping an invisible hand (draw no second person), pulling; (3) lifting both arms up over his head as if hoisting someone. |
| `16-handshake-b` | 3 | (1) slamming both arms down in front of him toward the floor; (2) standing up, brushing his jacket, satisfied; (3) back in fighting stance. |
| `17-absorb-a` | 3 | "Born for this": (1) planting his feet wide, puffing out his chest, arms spread wide, eyes shut; (2) braced like a wall, gritting his teeth; (3) the same braced pose, his whole body glowing with a soft golden outline. |
| `17-absorb-b` | 3 | (1) pulling one fist far back, winding up; (2) a huge straight punch to the right at full extension; (3) back in fighting stance. |
| `18-super-a` | 3 | His super: (1) putting two fingers in his mouth to whistle loudly; (2) pointing forward to the right with his whole arm, shouting; (3) folding his arms, grinning. |
| `18-super-b` | 2 | (1) laughing, one hand on his belly; (2) arms crossed, chin up, very smug. |

### 5.4 Zaryab's own moves (the tent-pegging rider)

Frames with the horse are wide: for those the LAYOUT LOCK's "no pose wider than two thirds of its column" still holds, so draw horse and rider smaller.

| File | N | FRAMES |
|---|---|---|
**Zaryab fights with the lance like a staff** (in the spirit of a staff fighter from 90s arcade fighters): in every fighting pose he holds the lance in BOTH hands, held diagonally across his body with the steel tip forward to the right, never slung on his back. These rows REPLACE the shared moves with the same file names.

| File | N | FRAMES |
|---|---|---|
| `01-idle-a` | 2 | (1) fighting stance facing right, knees bent, holding the long lance in both hands diagonally across his body, the steel tip forward and slightly up to the right, the butt end low behind him; (2) the same stance, shoulders a little lower, as if breathing out. |
| `01-idle-b` | 2 | (1) the same lance stance, shoulders back up; (2) the same stance, the lance tip bobbing slightly higher. |
| `02-walk-a` | 3 | Walking forward to the right in his lance stance, lance held ready in both hands: (1) right foot stepping forward; (2) feet passing; (3) left foot stepping forward. |
| `02-walk-b` | 3 | Walking forward to the right in his lance stance: (1) left foot planted, right foot lifting; (2) feet passing; (3) right foot landing in front. |
| `03-jump-a` | 2 | (1) crouching low, lance held in both hands, about to jump; (2) rising into the air, knees tucked, the lance held level above his knees. |
| `03-jump-b` | 2 | (1) at the top of the jump, knees tucked, lance level; (2) landing in a crouch, the lance butt touching the floor for balance. |
| `04-light-a` | 2 | (1) lance stance, pulling the lance back for a quick poke; (2) a quick poke with the lance tip straight forward to the right at chest height, half extended. |
| `04-light-b` | 2 | (1) the poke at FULL extension, arms forward, the lance level and pointing straight right; (2) pulling the lance back into his stance. |
| `05-heavy-a` | 3 | A big lance swing: (1) winding up, the lance swung back behind him over his right shoulder, body twisted; (2) swinging the lance round horizontally at waist height; (3) the swing at full extension, the lance held at its very end and sweeping straight out to the right, body leaning in. |
| `05-heavy-b` | 2 | (1) the lance coming back across his body after the swing; (2) back in his lance stance. |
| `06-block` | 2 | (1) standing, holding the lance horizontally in front of his face with both hands, braced; (2) crouching low, the lance held horizontally in front of him, braced. |
| `09-crouch` | 3 | (1) crouching low in his lance stance, the tip forward; (2) crouching, a quick low poke with the lance along the floor to the right; (3) crouching, sweeping the lance in a low wide arc along the floor to the right, at full extension. |
| `10-air` | 2 | (1) in mid-air, stabbing the lance diagonally downward to the right with both hands; (2) in mid-air, swinging the lance in a wide downward arc to the right. |
| `19-run-a` | 3 | Sprinting to the right, leaning forward, the lance held low in one hand trailing behind him: (1) right leg reaching forward; (2) right foot under his body; (3) both feet off the ground mid-stride. |
| `19-run-b` | 3 | Sprinting to the right, the lance trailing behind: (1) left leg reaching forward; (2) left foot under his body; (3) pushing off hard with the left foot. |
| `20-backstep` | 3 | A quick hop backwards to the left while still facing right, lance held ready: (1) crouched, pushing off; (2) clearly airborne, moving backwards; (3) landing in his lance stance. |
| `22-throw-a` | 3 | Throwing an INVISIBLE opponent with the lance (draw no second person): (1) lunging forward, hooking the middle of the lance forward at chest height as if catching someone's neck; (2) pulling the lance back toward himself, leaning back; (3) heaving the lance up and over his head, body twisting, as if flipping someone over. |
| `22-throw-b` | 2 | (1) slamming the lance down in front of him with both hands, shouting; (2) twirling the lance once and settling back into his stance. |
| `24-whirl-a` | 3 | The "whirlwind" special: (1) holding the lance at its middle in front of him, starting to spin it; (2) spinning the lance like a propeller in front of his body, the lance drawn as a blurred circle of the shaft (drawn as part of the figure, no separate effects); (3) still spinning it, stepping forward to the right. |
| `24-whirl-b` | 3 | (1) spinning the lance above his head like a helicopter, shouting; (2) stopping the spin and thrusting the lance forward to the right; (3) back in his lance stance. |
| `25-vault-a` | 3 | The "pole vault" special: (1) running forward and planting the lance butt into the floor in front of him; (2) vaulting up on the lance, his body swinging up and around it, legs forward; (3) at the top of the vault, both feet kicking forward to the right, still holding the lance. |
| `25-vault-b` | 2 | (1) dropping down with a flying kick to the right, the lance in one hand; (2) landing in his lance stance. |

**His own specials and the rest:**

| File | N | FRAMES |
|---|---|---|
| `11-victory-a` | 3 | (1) holding the lance upright beside him like a flagpole, chin up, proud; (2) raising the lance high over his head with one hand, shouting in triumph; (3) the lance on his shoulder, waving "bye-bye" with the other hand, smirking. |
| `11-victory-b` | 2 | (1) running a hand back through his hair, smug; (2) the lance planted on the ground, both hands resting on it, cocky. |
| `12-defeat-a` | 2 | (1) down on one knee, the lance lying on the floor, head down; (2) on one knee, his hair messed up, staring in disbelief. |
| `12-defeat-b` | 2 | (1) on one knee, fixing his hair, sulking; (2) on one knee, head hanging. |
| `13-intro-a` | 2 | (1) riding in on his horse (see the horse description), sitting tall, the lance upright; (2) swinging one leg over and jumping down from the horse (the horse behind him). |
| `13-intro-b` | 2 | (1) standing alone (no horse), pointing the lance at the opponent; (2) taking the lance in both hands and dropping into his lance stance. |
| `14-taunt-a` | 2 | (1) waving "bye-bye" with a smirk; (2) tapping his own chest: "hit me". |
| `14-taunt-b` | 2 | (1) arms spread wide, chin up, daring; (2) back in stance, smirking. |
| `15-neza-a` | 3 | "Maar maar maar!" with the lance: (1) in his lance stance, drawing the lance back; (2) a fast jab with the lance straight forward to the right at chest height, arms extended; (3) pulling the lance back for the next jab. |
| `15-neza-b` | 3 | (1) another fast jab to the right, lower; (2) a final big lunging thrust at full extension to the right, front knee bent; (3) back in his lance stance. |
| `16-charge-a` | 2 | The horse charge: (1) whistling loudly with two fingers in his mouth, looking back; (2) riding his horse at full gallop to the right, leaning forward low in the saddle, the lance lowered and pointing straight ahead like a tent-pegging run. |
| `16-charge-b` | 2 | (1) still galloping, all four hooves off the ground, the lance thrust forward at full reach; (2) standing alone (the horse gone), landing from the jump in his fighting stance. |
| `17-dare-a` | 3 | "Mujhe maaro!": (1) planting the lance upright in the ground beside him; (2) arms spread wide, chest out, leaning forward, shouting, the lance standing beside him; (3) the same dare pose, braced. |
| `17-dare-b` | 2 | (1) still braced, shouting; (2) pulling the lance out of the ground, back in stance. |
| `18-super-a` | 3 | "Chal beta, ghar ja!" on horseback: (1) his horse rearing up on its hind legs, him in the saddle with the lance raised high; (2) galloping hard to the right, the lance lowered forward; (3) at full gallop, the lance thrust forward at full reach, a wooden tent peg skewered on its steel tip. |
| `18-super-b` | 3 | (1) the horse slowing to a trot, him holding the lance high above his head with the tent peg still on the tip, triumphant; (2) still in the saddle, pointing the lance off to the right ("go home"), smirking; (3) standing alone (no horse), waving bye-bye, the lance on his shoulder. |

### 5.5 MSultanr's own moves (the raging guitarist)

| File | N | FRAMES |
|---|---|---|
| `11-victory-a` | 3 | (1) the electric guitar swung to the front, playing a power chord, head thrown back; (2) a rock-star leap with the guitar, legs bent; (3) one arm raised making the "rock horns" sign with his hand, shouting. |
| `11-victory-b` | 2 | (1) pushing his glasses up his nose with one finger, smirking; (2) pointing down at the defeated opponent. |
| `12-defeat-a` | 2 | (1) ripping off an over-ear gaming headset in rage; (2) smashing the headset down onto the floor. |
| `12-defeat-b` | 2 | (1) arms crossed, turned half away, sulking; (2) storming off to the left (facing LEFT in this frame), still angry. |
| `13-intro-a` | 2 | (1) swinging the guitar to the front, strumming one loud chord; (2) swinging the guitar onto his back. |
| `13-intro-b` | 2 | (1) cracking his knuckles, glaring over his glasses; (2) dropping into his fighting stance. |
| `14-taunt-a` | 2 | (1) shaking his fist at the opponent, shouting; (2) playing a mocking little riff on the guitar, sneering. |
| `14-taunt-b` | 2 | (1) stamping his foot, furious; (2) back in stance, scowling. |
| `15-slam-a` | 3 | "Yeh 1650 hai!": (1) crouching to jump; (2) jumping high, both fists together raised above his head; (3) at the top of the jump, about to smash down. |
| `15-slam-b` | 3 | (1) crashing down, both fists smashing into the floor; (2) crouched on impact; (3) standing up. |
| `16-chord-a` | 3 | The power chord: (1) swinging the guitar to the front; (2) raising his strumming hand high; (3) slamming down a huge power chord, leaning forward to the right, hair flying, mouth open roaring. |
| `16-chord-b` | 2 | (1) holding the chord, the guitar neck pointed to the right; (2) swinging the guitar onto his back. |
| `17-rola-a` | 3 | "Rola", the rage-up: (1) shaking, fists clenched, face going red; (2) roaring at the sky, veins showing, hair standing up; (3) red-faced fighting stance, steaming with anger. |
| `17-rola-b` | 2 | (1) the red-faced stance, glasses glinting; (2) the same, fists trembling. |
| `18-super-a` | 3 | "Main nahi khel raha!": (1) pulling the guitar off his back by the neck with both hands, furious; (2) raising the guitar high over his head like an axe; (3) smashing the guitar down in front of him to the right, rock-star style. |
| `18-super-b` | 3 | (1) the guitar body splintering on the floor, pieces flying, him still gripping the neck; (2) throwing the broken neck away over his shoulder; (3) arms crossed, turned away, sulking. |

### 5.6 Sir Irtaza's own moves (the army man in a suit)

| File | N | FRAMES |
|---|---|---|
| `11-victory-a` | 3 | (1) standing at attention, heels together, perfectly straight; (2) a crisp military salute; (3) holding the salute, chin up. |
| `11-victory-b` | 2 | (1) adjusting his sunglasses with one finger, smug; (2) hands clasped behind his back, chin up, inspecting the defeated opponent. |
| `12-defeat-a` | 2 | (1) sunglasses knocked crooked, shocked; (2) straightening the sunglasses, embarrassed. |
| `12-defeat-b` | 2 | (1) brushing dust off his blazer, sulking; (2) marching off to the left (facing LEFT in this frame), back straight, pretending it didn't happen. |
| `13-intro-a` | 2 | (1) marching in, arms swinging, knees high, like on parade; (2) stamping to a halt at attention. |
| `13-intro-b` | 2 | (1) a sharp salute at the opponent; (2) buttoning his blazer, dropping into his fighting stance. |
| `14-taunt-a` | 2 | (1) pointing at the opponent with a swagger stick (a short polished baton), lecturing; (2) checking his wristwatch, unimpressed. |
| `14-taunt-b` | 2 | (1) tucking the swagger stick under his arm; (2) back in stance. |
| `15-mic-a` | 3 | "So, Combo is almost dead!": (1) pulling out a microphone; (2) raising it to his mouth; (3) shouting into it toward the right like a drill command, leaning forward. |
| `15-mic-b` | 2 | (1) still shouting into the microphone; (2) back in stance, the microphone tucked away. |
| `16-cannon-a` | 3 | "Salute and fire": (1) snapping to attention, heels together; (2) a crisp military salute, chin up, while a small black-and-bronze cartoon field cannon on two wooden wheels rolls in BEHIND him, its barrel pointing to the right past his shoulder; (3) still saluting, unflinching, as the cannon fires to the right with a big white puff of cartoon smoke at its muzzle (no cannonball drawn). |
| `16-cannon-b` | 2 | (1) still saluting as the white smoke drifts, the cannon recoiling slightly behind him; (2) lowering the salute into his fighting stance, the cannon gone. |
| `17-breakthrough-a` | 3 | "Yellow wala pahar tor ke nikal gaya!": (1) crouching, shoulder lowered, bracing; (2) bursting forward to the right shoulder first, unstoppable, blazer flaring; (3) the shoulder impact, body fully extended. |
| `17-breakthrough-b` | 2 | (1) skidding to a stop, adjusting his sunglasses; (2) back in stance. |
| `18-super-a` | 3 | "Tayyari karo!": (1) raising binoculars to his sunglasses, spotting the target; (2) speaking into a field radio handset, giving coordinates; (3) pointing dramatically at the opponent, ordering "Fire!". |
| `18-super-b` | 3 | (1) a crisp salute as something falls from the sky off to the right; (2) standing at attention, unbothered, as dust blows past; (3) adjusting his sunglasses, smug. |

### 5.7 Props (no character in these)

Same STYLE LOCK; in the LAYOUT LOCK replace "of the SAME character" with "of the SAME object", and "Side view, the character FACING RIGHT" with "facing right". No CHARACTER block.

| File | N | FRAMES |
|---|---|---|
| `malik-p1-goat-a` | 2 | A white cartoon goat with small curved horns, curled up mid-air: (1) upright; (2) rotated a quarter turn. |
| `malik-p1-goat-b` | 2 | The same goat: (1) upside down; (2) rotated three quarters. |
| `malik-p3-spirit-a` | 3 | For Malik's super: a GIANT glowing golden spirit goat made of fire, charging to the right, with blazing orange-and-yellow flame fur, huge curved horns, white-hot eyes and flames streaming off its back (fire is part of the drawing; still no green anywhere): (1) front legs reaching forward; (2) legs together under the body; (3) back legs pushing off. |
| `malik-p3-spirit-b` | 3 | The same giant flaming spirit goat: (1) all four legs off the ground mid-leap; (2) lowering its horns for the ram; (3) bursting apart into a shower of golden sparks and flames. |
| `malik-p2-mosquitoes` | 3 | A small cloud of about ten cartoon mosquitoes with big eyes and long noses, buzzing: (1), (2), (3) the same swarm in slightly different shapes. |
| `indy-p1-coin` | 3 | A gold coin engraved with a small "I": (1) seen flat from the front; (2) turned at an angle, an oval; (3) edge-on, a thin vertical line. |
| `indy-p2-goat-a` | 3 | A white cartoon goat running to the right: (1) front legs reaching forward; (2) legs together under the body; (3) back legs pushing off. |
| `indy-p2-goat-b` | 3 | The same goat running: (1) all four legs off the ground; (2) front legs landing; (3) back legs coming forward. |
| `zaryab-p1-peg` | 3 | A wooden tent peg (a short, thick wooden stake with a pointed end and a flat top) flung through the air: (1), (2), (3) the same peg, rotated a little more each time. |
| `msultanr-p1-soundwave` | 3 | A blast of jagged red-and-yellow sound waves shaped like lightning-edged arcs, travelling to the right, from a loud guitar chord: (1) small; (2) bigger; (3) biggest, breaking apart. |
| `msultanr-p2-guitar-bits` | 3 | Splinters of a smashed black-and-red electric guitar flying apart: (1) the body cracking; (2) pieces and strings flying; (3) small pieces scattering. |
| `irtaza-p1-cannonball` | 3 | A heavy black iron cartoon cannonball flying to the right with a short trail of white smoke behind it: (1), (2), (3) the same ball, rotated a little more each time, the smoke trail flickering. |
| `irtaza-p2-soundwave` | 3 | Curved white sound-wave arcs travelling to the right, like a loud shout: (1) small; (2) bigger; (3) biggest and fading. |
| `irtaza-p3-shell` | 3 | For his super, an Age of Empires style trebuchet boulder falling from the sky (a cartoon stone, no explosives): (1) a big round boulder high up, falling; (2) the boulder lower, with a small trail; (3) the boulder hitting the ground in a cartoon cloud of dust. |

---

## 6. Menu art (the title, fighter select and VS screens)

These aren't animations, so each is a **single image**. Use the STYLE LOCK, but **not** the LAYOUT LOCK. Attach the fighter's model sheet where there's a fighter.

**6.1 Select-screen portrait** (one per fighter: `malik-m1-portrait.png`, `indy-m1-portrait.png`)
```
A dramatic fighting-game character-select portrait of [CHARACTER, from section 3]. Head, shoulders and upper chest, three-quarter view turned slightly toward the right, looking straight at the viewer with his signature expression (Malik: fierce and intense, eyebrows down; Indy: a cheeky confident grin; Zaryab: a cold, proud sideways stare; MSultanr: furious, glasses flashing; Sir Irtaza: smug, one eyebrow raised above his sunglasses). Strong rim light. Centred, filling about 80% of the image height, nothing cut off except below the chest. Portrait orientation (3:4). Solid flat green background (#00FF00).
```

**6.2 Health-bar face icon** (`malik-m2-face.png`, `indy-m2-face.png`)
```
A small square face icon of [CHARACTER]: just the head, facing right in three-quarter view, his signature expression, filling 85% of the image. Square (1:1). Solid flat green background (#00FF00).
```

**6.3 VS-screen hero pose** (`malik-m3-vs.png`, `indy-m3-vs.png`)
```
A full-body heroic fighting-game VS-screen pose of [CHARACTER], seen from slightly below, standing tall in a powerful stance facing right, fists clenched, jacket flaring, very confident. Whole body visible with a green margin all round; the figure fills about 85% of the image height. Portrait orientation (2:3). Solid flat green background (#00FF00).
```
Signature touches for the VS pose:
- **Malik:** his white goat under one arm.
- **Indy:** flipping a gold coin.
- **Zaryab:** the lance raised high, his horse rearing behind him.
- **MSultanr:** guitar held high by the neck, roaring.
- **Sir Irtaza:** a crisp salute, sunglasses gleaming.

The files follow the same pattern for every fighter: `<fighter>-m1-portrait.png`, `<fighter>-m2-face.png` and `<fighter>-m3-vs.png`.

**6.4 Backgrounds** (no green screen: full paintings, **16:9**, **no characters and no text**)
- `bg-title.png`:
  ```
  Title screen key art background for a comedic Pakistani arcade fighting game: Lahore Fort's Alamgiri Gate at dusk, glowing festival lights and bunting, kites in an orange-purple sky, a cheering crowd in silhouette at the bottom, dramatic light rays from behind the gate. Leave the centre-top area calm for a logo. Hand-drawn cartoon style with bold outlines, matching a 2D fighting game. No characters in the foreground, no text.
  ```
- `bg-select.png`:
  ```
  A fighting-game character-select screen background: an ornate Mughal-style hall with carved sandstone arches and gold filigree patterns, deep royal blue and gold colours, soft glowing lanterns, a polished floor. Symmetrical, decorative, a little darker in the middle where the fighters' cards will sit. Hand-drawn cartoon style with bold outlines. No characters, no text.
  ```
- `bg-vs.png`:
  ```
  A fighting-game VS-screen background split diagonally into two halves: the left half deep royal blue with gold sparks, the right half deep crimson with orange sparks, a bright jagged lightning seam down the middle, energy streaks radiating from the centre. Hand-drawn cartoon style. No characters, no text.
  ```

**6.5 Stage-select thumbnails:** nothing needed. The stage paintings you made are cropped for these.

---

## 7. The crowd: the tournament's players

The crowd behind the fighters is now made of **the 18 tournament players**, each cheering in his team's colours, on every stage.
- **The photos:** attach each player's photo (`printouts/los6-game-kit/players/<name>/photo-cutout.png`).
- **The prompt:** use the STYLE LOCK, plus the LAYOUT LOCK with `[N]` = 3, but **replace** its line "Side view, the character FACING RIGHT…" with **"FRONT VIEW, the person facing the viewer in every pose."** Then add:

```
CHARACTER: the man in the attached photo, as a cartoon: keep his face shape, hairstyle, beard and skin tone clearly recognisable. He wears [CLOTHES]. Around his neck he wears a [TEAM COLOUR] supporter's scarf.
FRAMES: a looping cheering animation, waist-up action but full body drawn: (1) [CHEER 1]; (2) [CHEER 2]; (3) [CHEER 3].
```
- **[CLOTHES]:** "exactly the clothes in the photo" (or a plain T-shirt and jeans if the photo shows little).
- **[CHEER 1–3]:** fill these from his row below.
- **Files:** `crowd-<name>.png`.

| Player | Team · [TEAM COLOUR] | [CHEER 1] / [CHEER 2] / [CHEER 3] |
|---|---|---|
| decade | Islamabad Tarkans · bright red | both fists up shouting / pointing forward / clapping above his head |
| tiger | Islamabad Tarkans · bright red | arms crossed nodding / one fist pump / clapping |
| zulqarnain | Islamabad Tarkans · bright red | waving both arms / jumping with fists up / clapping |
| combo | Karachi Berserkers · orange | fist pump / both arms up / clapping |
| alamdar | Karachi Berserkers · orange | cupping hands shouting / pointing / both fists up |
| captain-alex | Karachi Berserkers · orange | saluting / fist pump / both arms up |
| aqeel | Lahore Samurai · royal blue | calm thumbs up / pointing forward / both fists up |
| msultanr | Lahore Samurai · royal blue | playing air guitar / shouting angrily with fists / both fists up roaring |
| coach | Lahore Samurai · royal blue | eating from a bag of chips / looking confused / clapping with the chip bag under his arm |
| heavy-yagami | Multan Mamelukes · bright green (use the magenta background for him) | arms crossed / fist pump / both arms up |
| zaryab | Multan Mamelukes · bright green (magenta background) | twirling a tent-pegging lance / waving "bye-bye" / both fists up |
| diabo | Multan Mamelukes · bright green (magenta background) | laughing / clapping / both arms up |
| the-ruler | Peshawar Huskarls · bright yellow | adjusting a small gold crown on his head / fist pump / eating a round flatbread |
| dark | Peshawar Huskarls · bright yellow | arms crossed / fist pump / both arms up |
| lolzking | Peshawar Huskarls · bright yellow | laughing / pointing / both arms up |
| oxygen | Quetta Kipchaks · pink-magenta (use the green background) | calmly eating a snack / suddenly both arms up / shouting "Ayy!" with fists up |
| sir-irtaza | Quetta Kipchaks · pink-magenta | saluting / clapping smartly / both arms up |
| daburai-t | Quetta Kipchaks · pink-magenta | waving / fist pump / clapping |
| faisal | Show match Team Faisal · amber gold | waving both arms / fist pump / clapping above his head |
| maratib | Show match Team Faisal · amber gold | clapping / pointing forward / both arms up |
| ro | Show match Team Faisal · amber gold | fist pump / waving / both fists up shouting |
| sera | Show match Team Faisal · amber gold | cupping hands shouting / clapping / both arms up |
| adnan-raja | Show match Team Pawa · sky blue | arms crossed nodding / fist pump / both arms up |
| hanan | Show match Team Pawa · sky blue | waving both arms / clapping / jumping with fists up |
| mehar | Show match Team Pawa · sky blue | pointing forward / fist pump / clapping above his head |
| sam | Show match Team Pawa · sky blue | thumbs up / both fists up / clapping |

The cheers are friendly jokes about how they play, the same rule as the satire clips. Drop or change any one a player doesn't like.

**More crowd,** to mix in between the players: the 10 crowd characters you already made (the chai wala, the dhol player, the goat and the rest) still work, so there's no need to redo them.

---

## 8. Stages

The five stage paintings you already made are good. Keep them.

---

## 9. Image count

| What | Images |
|---|---|
| Malik: model sheet + animations + props | about 47 |
| Indy: model sheet + animations + props | about 45 |
| Zaryab: model sheet + animations | about 45 |
| MSultanr: model sheet + animations + props | about 46 |
| Sir Irtaza: model sheet + animations + props | about 48 |
| Menu art (3 per fighter + 3 backgrounds) | 18 |
| The crowd (18 players) | 18 |

If you have to prioritise, do the model sheets, then the shared moves (5.1), then each fighter's own moves, then the menu art, then the crowd.
