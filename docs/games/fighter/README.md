# Wehle Warriors: the LOS6 fighter

*"Hum saare din khelte rehte hain, aap wehle ho!"* (Malik and Indy)

A 2D side-view fighting game for the hub: 1v1, best of 3 rounds, two health bars, a super meter. Every fighter is someone from the community whose **real voice clips** we have, and every special move is built around one of those clips: the line plays when the move fires.

- **Online:** 1v1 matches against anyone on the hub, with a central leaderboard and daily Indy Coin rewards.
- **Practice:** against a bot, any time.

The art is made in Nano Banana from the prompts in [sprite-prompts.md](sprite-prompts.md).

---

## 1. Controls

One player per device: practice against the bot, or play online. (There's no two-players-on-one-keyboard mode.)

| | Keyboard | Gamepad | Phone |
|---|---|---|---|
| Move, jump, crouch | arrow keys | stick or D-pad (A jumps) | left thumb |
| Light attack | A | X / Square | L |
| Heavy attack | S | Y / Triangle | H |
| Special | D | B / Circle | S |
| Block | hold back | hold back | hold back |

**Specials are simple on purpose:** Special alone, Special + forward, Special + down. No circle motions, so anyone at the venue can play in 10 seconds. The **super** is Special + Heavy together when the meter is full; the **taunt** is Light + Heavy.

## 1b. Online play

- **Quick match** pairs you with whoever else is waiting; **Play a friend** makes a room with a 4-letter code and a link (`/fight?room=CODE`) to send them. Each player picks a fighter (the same one is allowed: player 2 gets a different shade), the host picks the stage, both press Ready.
- **Rollback netcode** (`src/game/fight/rollback.ts`): each side plays on its own inputs at once and guesses the opponent's; when the real ones arrive and the guess was wrong, it rewinds and replays, invisibly. The simulation is deterministic, and both sides compare a fingerprint of the fight every second.
- **The connection** (`src/game/fight/net.ts`): the two browsers talk directly (WebRTC, using Google's public STUN servers to find each other), introduced through a Supabase realtime channel. If a direct link can't be made, the inputs go through Supabase instead, with more input delay. No login is needed.
- **Tested:** two browsers, a full match in a room and a quick match, direct link, the same fight on both sides; and a simulated network with lag, jitter and 25% lost packets, where both sides still ended identical.
- **Not yet:** a leaderboard and Indy Coin rewards (they need the players signed in, so results can't be faked).

## 2. The roster

Every fighter has 3 specials, a super, an intro, a victory line and a defeat line, all from their clips. The roster covers different play styles, so picking a fighter changes how you play.

### Launch roster (6)

#### Malik: "The Legend" (all-rounder)
The most clips of anyone, and the community's favourite, so he's the face of the game.

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Bakri le gaya koi** | Special | "Meri bakri le gaya koi!" | Throws a goat across the screen. A slow projectile that knocks down. |
| **Tarzan swing** | Special + forward | "What the hell?" | Swings in on a vine from the top of the screen and kicks. |
| **Machar** | Special + down | "Yaar kya zindagi hai… yeh machar!" | A cloud of mosquitoes that drifts forward and chips away at health. |
| **Super: Mera naam badal dena** | Special + Heavy | "Yeh game agar haar gaye na, mera naam badal dena!" | A furious rush of blows across the screen. |
| **Passive: Bemari jaldi nahi jaati** | automatic, once a match | "Main idhar hi hoon bhai. Bemari itni jaldi nahi jaati." | The first time he's knocked out, he gets back up with a sliver of health. |
| Intro | | "Hello. Ji…" | |
| Victory | | "Tech, please mujhe bataiye!" (the win chant) | |
| Defeat | | "Woh larka bohot yaad aata hai." | |
| Low health | | "Ndy bhai, score dekhiye… Ndy bhai…" (crying) | |
| Round start | | "Meri bakri ko jisne pakra hai, main usko nahi chhorunga!" | |
| Taunt | Light + Heavy | "Hum saare din khelte rehte hain. Aap wehle ho!" | |

#### MSultanr: "The Crash-out" (rushdown)
Fast and aggressive, with a rage meter that fills when he's hit.

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Yeh 1650 hai!** | Special | "Yeh saadhe solah sau hai!" | A jumping overhead slam; "1650" pops up on hit. |
| **2k2 jali** | Special + forward | "Itna jaldi 2k2 maine zindagi mein nahi dekha!" | A wave of fire along the ground. |
| **Rola** | Special + down | (a growl) | Spends the rage meter: faster and stronger for 5 seconds. |
| **Super: Main nahi khel raha!** | Special + Heavy | "Main nahi khel raha!" (cut clean) | Flips his gaming desk at the opponent. The screen shakes. |
| Intro | | a growl, or a line he records. Against Malik, Malik's "Sharam karo! Galat baat hai!" plays first, the rivalry intro. | |
| Rival win | | When Malik beats him: "Abhi Sultan bhai ko pela hai maine!" | |
| Victory | | "Yeh saadhe solah sau hai!" | |

#### Indy: "The Coin" (counter-puncher)
The Indy Coin's namesake. He wins by absorbing punishment and paying it back, and by shaking your hand.

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Indy Coin toss** | Special | (coin sound) | Two coins bouncing along the floor: low, block them crouching. |
| **Haan, tu aa na zara** | Special + forward | "Haan, tu aa na zara." | Offers a handshake. If it grabs, a slam. Can't be blocked: jump it. |
| **Paida hi is ke liye** | Special + down | "Main toh paida hi is cheez ke liye hoon." | A stance: takes up to 2 hits at half damage without flinching, stores the damage, then pays it back with one punch. |
| **Super: You poor person!** | Special + Heavy | "Bakriyan hi bakriyan… gareeb aadmi, you poor person!" | A goat stampede across the whole screen. |
| Intro | | "Aaja, aaja." | |
| Round start | | "Aa raha hai phir se mere upar." | |
| Taunt | Light + Heavy | "Aap na dekha karein na." | |
| Victory | | "O bari bakriyan bacha ke rakhi hain." | |
| Defeat | | "Chal yaar, main agli mein aata hoon. Mere kuch kaam hain." | |

#### Coach: "The Ignored" (trickster)

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Meri sun lo!** | Special | "Yaar meri sun lo, meri sun lo!" | A shout that travels as a sound wave and stuns briefly. |
| **Jhoot bola ja raha hai!** | Special + down | "Jhoot bola ja raha hai mere naam par!" | A counter: if he's hit during it, he blocks and strikes back. |
| **Ignored** | Special + forward | (silence) | He fades out for 2 seconds: projectiles pass through him and he walks through the opponent. |
| **Super: Top four, bottom four nahi hota** | Special + Heavy | the line, cut clean | The fighters swap sides and the opponent's controls are mirrored for 4 seconds. |
| Intro | | "Coach hai." (from the same clip) | |

#### The Ruler: "2,100 Elo" (grappler)
Big, slow, and strongest at the start of each round.

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Main loonga!** | Special | "Chup raho, chup raho, main loonga!" | A command grab: lunges, grabs and slams. Can't be blocked. |
| **Do bakriyan** | Special + forward | "Chal main tuhanu do bakriyan dinda, lai lo!" | Throws two goats at once, one high and one low. (Malik throws one. This is a running joke.) |
| **Roti** | Special + down | "Yaar, maine roti nahi khaai subah se!" | Eats a roti and heals a little. Can be hit while eating. |
| **Passive: 2,100 Elo** | automatic | | He deals more damage at the start of each round, and less as the round goes on. |
| Defeat | | Rafay's "Le li, le li!" | |

#### Zaryab: "Multan's finest" (brawler)

| Move | Input | Clip | What it does |
|---|---|---|---|
| **Maar maar maar!** | Special | "Maar, maar, maar, maar!" | A rapid flurry of punches. |
| **Mujhe maaro!** | Special + down | "Mujhe maaro!" | Taunts the opponent to hit him: for 1 second, any hit he takes fills his super meter instead of hurting. |
| **Charge** | Special + forward | (a shout) | A shoulder charge across the screen. |
| **Super: Chal beta, ghar ja** | Special + Heavy | "Chal beta, ghar ja." | If it lands on an opponent below 25% health, a kick that sends them flying off the screen and ends the round. Otherwise a strong kick. |

### Next two (once their photos arrive)

#### Drago: "The Trapper" (zoner)
| Move | Clip | What it does |
|---|---|---|
| **Idhar lagao!** | "Idhar lagao, idhar lagao, jahan scout khara hai!" | Places a trap on the ground where the opponent is standing; it goes off a second later. |
| **Wall kar!** | "Thora sa banda wall nahi kiya tune bhai." | Builds a palisade in front of him that blocks projectiles and takes 3 hits. |
| A third move | needs one more line | |

#### Jawad: "The Batsman" (keep-away)
| Move | Clip | What it does |
|---|---|---|
| **Chhakka** | "…chhakke pe chhakka maarte hain" | Hits a cricket ball across the screen; it bounces. |
| **Horse nahi hai idhar** | "Beta, horse nahi hai idhar." | An anti-air bat swing that knocks jumping opponents down. |
| **Super: 500 runs** | "20 overon mein 500 run…" | A storm of cricket balls across the screen. |

### Cameos (one clip each)
The people with only one clip appear around the fights instead of as fighters:

| Who | Clip | Where |
|---|---|---|
| **Sir Irtaza** | "Yellow wala pahar tor ke nikal gaya!" | The announcer, when a fighter breaks through a wall or a block. |
| **Rafay** | "Le li, le li!" | A cheer when someone wins without losing a round. |
| **Diabo** | "Tu mujhe guide kar!" | The voice of the tutorial. |
| **Faran** | "Don't kill me please." | Plays when a fighter is at 5% health. |
| **Oxygen** | "Ayy!" | In the crowd on the Arena stage; could become a fighter once he records more lines. |

Any fighter can be added later by recording 6–8 short lines.

---

## 3. Stages

The tournament's maps, side-view, as the backgrounds:

| Stage | From |
|---|---|
| **Lahore Fort** | the brand's Lahore backdrop: the home stage |
| **Arena** | stone walls all round, Oxygen in the crowd |
| **Black Forest** | dense trees, Drago's stage |
| **Arabia** | open desert, goats wandering in the back |
| **Tres Leches** | the coast |

---

## 4. Leaderboard and rewards

- **Rating:** online wins against people raise your rating. Bot matches are practice and don't count.
- **Leaderboards:** today, all time, by fighter (best Malik player, best Coach player, and so on), and by team supported.
- **Daily rewards in real Indy Coins** (amounts to be decided): the top 3 by rating gained that day, and a **bounty** for beating a real community member playing as themselves.
- **At the venue:** a mini tournament on the big screen during a break, with Indy Coins for the winner.

---

## 5. How it's built

**Built so far (Malik and Indy):** the page is `/fight` on the hub (`apps/hub/src/pages/fight`, the engine in `apps/hub/src/game/fight`). Practice against a bot (dummy, easy, normal, hard), or play online; keyboard, gamepad or phone buttons. The fighters are drawn in code until the sprite sheets arrive. The voice lines are cut by `videos/fighter/tools/cuts.mjs` from the game kit's clips.


- **Where:** the hub, at `/los6/fight`. Same logins and Indy Coin.
- **The engine:** a fixed 60 frames-a-second simulation in TypeScript, drawn on a canvas. Each move has hitboxes and timings defined per frame, like real fighters.
- **Online play:** fighting games need very quick reactions, so the two browsers connect **directly to each other** (WebRTC) with **rollback**, the technique modern fighters use: each side guesses the other's inputs and corrects instantly when they arrive. Supabase only handles finding an opponent and introducing the two browsers.
- **Data:** `fight_ratings`, `fight_matches` (players, fighters, rounds, result), daily awards.
- **Sound:** the clips are trimmed to the single line for each move and loudness-matched. The explicit clips are cut around the swearing.

## 6. What can be ready when

The event is 5 days away. A fighter is a big job, and the art is the slowest part.

**Before the 17th:**
- 4 fighters (Malik, MSultanr, Indy, Coach);
- one stage (Lahore Fort);
- practice against the bot, and online matches.

**During the event:** the other fighters as their art arrives, online play, the leaderboard and rewards.

**After the event:** more fighters, stages and modes.
