# Balance guide

This guide helps balance the game. It has two parts:

1. **Truths**: what should hold in the game, how to check it, and whether it held the last time.
2. **Formulas**: how the numbers depend on each other, to find out which one to change when a truth is broken.

The design behind the truths is in `designerGuide.md`. Names in `CODE` are constants in `game/src/sim/`. When a
number here differs from the code, the code is right and this guide needs an update.

## How to use it

**Checking (a playtest session).** Run the checks, fill in the result and the date, and report what is broken. Change no
balance: that is a separate decision. For a truth that is "not measured", write a check first. Play several
games with different seeds, because single games differ a lot.

**Balancing.** Pick a broken truth. Use its formula for a first estimate of the new number, change it, and run the check
again. A check decides, not the formula: bots and the map do things a formula leaves out. Then run the other
checks too, since one number often moves several truths.

**Changing the game.** A change that moves a truth updates its row here, in the same pull request.

The start zone is called Meadows in the game, the average zone Midland, and the warzone Frozen Hell.

**Zones before the mixed world.** Balance each zone in its own world (start, average and warzone) first, and the mixed
world only after that. The mixed world puts the three zones side by side, so in it the zones affect each other: players
and bots walk from one zone into the next, and a game's pay depends on the zone it is in. Balancing it first would mix up
a zone's own numbers with what its neighbours do to it. Once each zone holds its truths on its own, what still breaks in
the mixed world comes from the zones meeting, and is balanced there.

Bots are the players in these checks. They show what the numbers do, not whether it is fun, and humans may play better.

# Truths

**From** says where a truth comes from: *decided* by the designer, or *proposed*: inferred from the design or the code, and
still to be confirmed or scrapped. Commands run in `game/`; `x.test.ts` means `npx vitest run test/x.test.ts`.

## Shacks and money

| # | Truth | From | Check | Last result |
| --- | --- | --- | --- | --- |
| S1 | In the start zone with 40 players, three cobblers in good spots pay their builders back and a fourth does not | decided | `npm run tune:villages` (real play), `npm run tune:cobblers` (always 3 or 4 of them) | With upkeep (2026-12-26): **holds in real play** for three: +386 each when bots build up to three (12 games of 20 min). With up to four they still make +198, but then only 2.8 stand on average; by estimate four that all stand about break even (−10). **Not in `tune:cobblers`**, which is stricter: −62 to −73 with three, −165 to −177 with four (20 games each). See *Upkeep of shops*. Before upkeep, at random places: held (2026-12-24, 10 games, with storm kites, before there were three smithies and bowyers): +107 and −41. Without kites: +32 and −53. When lightning aimed at buildings: +27 and −92. Without thieves, same games: +73 and −45. Before that **borderline** (2026-12-22, 16 games, with the hidden crown): a third about breaks even (it loses 12 coins), a fourth loses 97. An earlier run, before the crown, gave +91 and −27: each cobbler earns the same as in other runs with the crown (40 a minute), but it stood only 9.6 min before it burned. It was broken by the second storm, until the builder's share went from 10% to 17%. With the vehicle shop but no crown (2026-12-23, 10 games): 36 and −68, against 93 and −15 on the same seeds without it. Cobblers burned a little sooner (10.6 against 12.2 min); whether that is chance or the extra building is not known |
| S2 | In every zone the shops that bots build pay their builders back, whatever the kind (`playersPer` in `zones.ts`: at the start 3 cobblers, 3 smithies, 3 bowyers and 1 market; in the average zone 4, 4, 3 and 2; in Frozen Hell 4, 4, 4 and 2) | proposed (it was decided that a third smithy or bowyer does not pay; there are more now, for the sake of more villages) | `ZONE=average npm run tune:villages` (or `start`, `warzone`): the profit of a shop over its life | With upkeep (2026-12-25, 12 games of 20 min a zone): holds at the start (a bowyer barely: +50) and in Frozen Hell (bowyer +144). **Broken in the average zone for the bowyer**: −96; the other kinds pay there. See *Upkeep of shops*. Before upkeep, with light and big storms (2026-12-24, 12 games of 20 min): holds, for a bowyer barely: see *Storms*. In the warzone it about breaks even (−7), and that was before it had five devil totems. Without storm kites: barely at the start and in the average zone (2026-12-24, bots, 12 to 16 games of 20 to 30 min). Start: cobbler +342, market +2208, smithy +211, bowyer +73. Average: +71, +682, +129, +45. Frozen Hell, with packs of devils: +297, +784, +195, +28 (with the war before that: +668, +2035, +1043, +284) With storm kites, but two smithies and two bowyers (2026-12-24, 8 games in the average zone, `shackIncome.test.ts`): 3.4 smithies and 2.4 bowyers would pay |
| S3 | When a shack is lost, players get the chance to replace it before a bot does | decided | `shacks.test.ts` | Holds (2026-12-22): bots leave its place open for 3 min |
| S4 | Wrecking a shack pays less than building one costs | proposed | `zones.test.ts` | Holds (2026-12-22): 200 against 400 |
| S5 | One player can pull a light storm, a big one takes four on the same side, and two sides of the same size hold each other | decided; the numbers behind it proposed | `kites.test.ts` | Holds (2026-12-24) |
| S8 | No building draws lightning away from another: each under a storm runs the same risk, whatever stands around it | decided | `storm.test.ts` | Holds (2026-12-24) |
| S9 | Storms destroy only shops: lightning does no harm to waypoints, teleporters, town squares and monuments | decided | `upkeep.test.ts` | Holds (2026-12-25) |
| S10 | A shop that storms are pulled away from stands for as long as its upkeep is paid (unless someone wrecks it) | decided | `upkeep.test.ts`; `SET='{"storms":[]}' npm run tune:villages` | Holds (2026-12-25): without storms in the start zone, none of 10 shops fell apart |
| S6 | Bought boots are worth their price: most of the living wear them | proposed | `npm run tune:cobblers` | Holds at the start with three cobblers (2026-12-22): 85%. Other zones: not measured by a check |
| S7 | In the warzone, a shop pays its builder back only if they have it protected (a protect contract for another player) | proposed | `JOBS=8 node scripts/contract-effects.mjs warzone` | **No longer** (2026-12-24): with villages and one devil totem every kind pays without protection (see S2), and bots did not pay for it. Since there are five devil totems they do again; whether it is worth it was not measured again. Before, yes, a little (2026-12-23): +12 and +68 coins a shop after paying for protection (9 and 8 games), against −204 and −209 without contracts (8 games each). In the average zone protection costs more than it saves |
| V1 | In the start zone there are usually three villages, spread over the map, of different owners, and no village sells nearly everything | decided (three, spread out); the rest proposed | `npm run tune:villages` | **Not yet.** With upkeep (2026-12-25, 12 games of 20 min): three or more 25% of the time (0 to 56% per game), two or more 70% (36 to 100%), 1.9 on average; with three, the closest two are 104 m apart; the best selling village sold 58%. Before upkeep: **not yet** (2026-12-24, bots, 16 games of 30 min, without storm kites; with light and big storms, 12 games of 20 min: 34%, and two or more 79%): three or more 28% of the time (10 to 50% per game), two or more 78%; 2.0 on average. With three, the closest two are 94 m apart (random places: 66 m, the best possible: 135 m). The best selling village sold 43%. Before (two smithies and bowyers, 75 m apart), same games: three or more 12%, two or more 65% of the time (23 to 88% per game), 1.7 on average; the best selling village sold 46%; with storm kites added to that, same games: two or more 70% of the time (31 to 98%), 1.8 on average, 52%. When lightning aimed at buildings, same games: 70% (29 to 99%). Without thieves, 8 games: 83% (63 to 100%), 2.0 on average, 109 m to the next; the best selling village sold 51%. When bots built where they happened to be: 13% of the time |
| V2 | There are two villages or more most of the time in every zone | decided | `ZONE=average npm run tune:villages` (or `warzone`) | With upkeep (2026-12-25, bots, 12 games of 20 min): holds, in Frozen Hell barely. 70% of the time at the start, 74% in the average zone (3 or more: 35%), 54% in Frozen Hell (3 or more: 4%; 13 to 83% per game); 12 other games there, before the mixed world was merged, gave 64%. Before upkeep: held (2026-12-24, bots, 12 games of 20 min): 80% of the time in the average zone (3 or more: 29%), 66% in Frozen Hell with packs of devils (3 or more: 24%; 32 to 100% per game). It was 85% and 47% there when villages were at war and there was one devil totem. With bots building in villages but no more shops than before: 57% and 33% |
| V3 | In Frozen Hell packs of devils raid villages: most packs of bots get to one, and bring shops down. Nothing schedules a raid | decided | `ZONE=warzone npm run tune:villages` | Holds (2026-12-24, bots, 12 games of 20 min): 17 packs a game of 27 min, of 2.2 devils (35% of 3 or more); 75% get where they go; 1.2 buildings lost a minute, nearly all to devils. Only 0.5 of 9.4 kills a minute are of someone of another village. The biggest village has 20 of the 29 who belong to one |

## Games and pay

| # | Truth | From | Check | Last result |
| --- | --- | --- | --- | --- |
| G1 | More risk, more reward: in the same zone, a more dangerous type of game earns more a minute | decided | `node scripts/activity-share.mjs warzone` (or `average`) | **Broken in the warzone** (2026-12-24, 16 games of 10 min, bots): after what others take, dangerous activities leave 99 coins a minute, risky ones 334 and safe ones 150. A devil's quest itself pays well (about 590); gangs, guarding and survivals do not. **In the average zone** (16 games) dangerous ones leave 82, risky ones 146 and safe ones 74. See *The mix of activities* |
| G2 | The same game earns more in a more dangerous zone, also after what dying costs there | proposed | none yet | Not measured. (`zones.test.ts` checks only that the multipliers go up) |
| G3 | A bloom supports 4 to 5 players; with more, each earns clearly less | decided | `blooms.test.ts` | Holds (2026-12-22). Measured: 221 coins a minute each with 5 players, 140 with 8. In the average zone with 40 players, its one bloom holds 3.5 of them on average (6 games, bots); without the hidden crown it was 7.0 |
| G4 | Deer take three players to surround (alone it takes sneaking up while they have their backs to you, with a bow or a spear) | decided | `herding.test.ts` | Holds (2026-12-22) |
| G5 | Several players have a chance to win a game: its outcome is not clear from the start | decided | none yet | Not measured |
| G6 | Each game is what its type says: solo, cooperative or competitive (see Measuring the type of a game in `designerGuide.md`) | decided | none yet | Broken for keep-up when last measured: cooperative only for the second player |
| G7 | Dangerous : risky : safe, in the time players spend, is 0 : 10 : 90 at the start, 1 : 1 : 2 in the average zone and 2 : 1 : 1 in the warzone | decided | `node scripts/activity-share.mjs start` (or `average`, `warzone`) | Holds, roughly (2026-12-24, bots, 16 games of 10 min in each zone): 0 : 10 : 90 at the start, 25 : 25 : 50 in the average zone. Warzone, with five devil totems and one survival: 50 : 19 : 31 (10 games of 5 min). See *The mix of activities* |
| G8 | Beating another player makes no new coins: friends gain nothing by killing each other | decided | `zeroSum.test.ts` | Holds (2026-12-24). Before, kills in the warzone made about 2400 new coins a minute |

## Danger and death

| # | Truth | From | Check | Last result |
| --- | --- | --- | --- | --- |
| D1 | Players do not kill each other in the start zone, and often do in the warzone | decided | `zones.test.ts` | **Nearly** (2026-12-22, bots, 12 games of 3 min at the start): nobody kills on purpose, but bots that hunt deer shot 1 player by accident. `zones.test.ts` leaves the deer out |
| D2 | Bots attack only when the kill pays | decided | `payingKills.test.ts` | Holds (2026-12-22) |
| D3 | A ghost walks to one or two revival totems before it is back | proposed | `revive.test.ts` | Holds (2026-12-22) with 40 bots |
| D4 | Death costs more time the more dangerous the zone | decided | none yet | Not measured. The distance to a totem does go up: 28, 40 and 58 m |
| D5 | A devil does not have its victims after it | decided | `node scripts/activity-share.mjs warzone` | Holds (2026-12-24): with law totems, someone is out for revenge on a devil 8% of its quest in the warzone and 3% in the average zone, for an earlier kill without a quest (3 to 5% before them), against 21% when its victims could swear revenge |

## Gear

| # | Truth | From | Check | Last result |
| --- | --- | --- | --- | --- |
| E1 | No strength is permanent: whatever makes you stronger wears out or is lost on death | decided | none (a rule to check by reading) | Holds (2026-12-22): boots, bikes, zeppelins and weapons all go. Clothes and songs stay, but are only for looks |
| E2 | Sprint boots get you there sooner, but over a longer way no further than walking | proposed | `boots.test.ts` | Holds (2026-12-22) |
| E3 | Under a storm cloud only sprint boots get you out of a lightning circle in time | proposed | `storm.test.ts` | Holds (2026-12-22) |
| E5 | A zeppelin costs more than anyone earns while it lasts: it is for showing off (user) | decided | by the sums under *Zeppelin* | Holds on paper (2026-12-23) for one average player in the start zone. Not measured in the zones that pay more, nor for four aboard on devil's quests |
| E4 | Every weapon is worth buying for someone: none is best at everything | proposed | none yet | Not measured |

# Formulas

These give a first estimate, a value to start from. Each section names the test that settles its numbers, where there is one.

## The crowd and the map

- A public game has **N = 40** players (`PUBLIC_PLAYERS`), humans and bots together. The number of games
  does not grow with the crowd: more players should mean a bigger map, not fuller games.
- The map wraps around: its area is A = (2 · `halfSize`)². Start zone: 260 m × 260 m. Average and warzone:
  320 m × 320 m.
- The mixed world has the three zones side by side, each a square of 320 m × 320 m: average, start, average, warzone,
  1280 m east-west and 320 m north-south. Each square has its zone's games, as in that zone's own world. A public mixed
  game has 100 players (`MIXED_PUBLIC_PLAYERS`): 160 would match 40 per zone, but a game has at most 100.

## Movement and stamina

Let s be a skill rank (0..8). The budget is 12 points over Sight, Sixth sense and Running.

| What | Formula | Rank 0 → 8 |
| --- | --- | --- |
| Walking speed W | 4.2 m/s | |
| Sprint speed S | 6.2 + 0.4 · running | 6.2 → 9.4 m/s |
| Stamina bar B | 3 + 0.8 · running (seconds of sprint) | 3 → 9.4 s |
| Flower sight | 20 + 4 · sight | 20 → 52 m |
| Pigeon sight | 28 + 6 · sight | 28 → 76 m |
| Totem sight | 28 + 2 · sight | |
| Sixth sense range | 16 + 5 · sixth sense | |
| Sixth sense bar | 8 + sixth sense, refilling at 0.3 + 0.05 · sixth sense per second | |

Other speeds are multipliers of W:
- Sneaking ×0.8, walking backwards ×0.95, swinging or drawing ×0.5, behind a shield ×0.45.
- A ghost moves at ×1.5.
- Uphill: ÷ (1 + 0.9 · rise). Downhill: × min(1.15, 1 − 0.1 · rise).

A jump costs no stamina. It goes v² / 2g ≈ 0.95 m high and lasts 2v / g ≈ 0.69 s.

## Boots

Every pair of boots is bought at a cobbler and lasts `BOOT_LIFE` = 300 s, or until you die. Then you are back
in free plain shoes.

| Boots | Price | Stamina |
| --- | --- | --- |
| Plain shoes | free | 0.4 · B, refilling at 0.5 s/s, only while standing still |
| Runner boots | 105 | B, refilling at 1 s/s, only while standing still |
| Sprint boots | 115 | B, refilling at R while moving too, but slowed to 0.6 · W until full |
| Skates | 125 | No sprint. Speed builds from 0.75 · W to 2 · W in 4 s going straight; turning loses it (0.65 per radian) |
| Quiet boots | 125 | Sneak at full W for 0.5 s/s; refills at 0.3 s/s when not sneaking |

**Sprint boots' refill R.** R is set so that a sprint gets you there sooner, but never further than walking.
Sprinting for t seconds, then refilling for t / R at speed w · W, covers the same ground as walking the whole
time:

S · t + w · W · t / R = W · (t + t / R), so **R = W · (1 − w) / (S − W)**

At Running 4 that is about 0.47 s/s. The test is `boots.test.ts`.

**What one player spends on boots**, wearing them all the time: price / `BOOT_LIFE` = 105 / 5 = 21 coins a
minute.

## Weapons

Every hit kills, unless a raised shield faces it. Prices: sword 10, bow 20, longbow 45, spear 50, shield 50,
sword and shield 60, crossbow 60, axe 70. A weapon wears out after `WEAPON_LIFE` = 300 s, but not during a swing or a duel. On death a weapon drops with chance `WEAPON_SURVIVAL` = 0.5 (it lies there for 60 s, and stays as worn as it was);
otherwise it breaks.

How bots fare against an archer (bot against bot, one life each, 40 fights a pair, 2026-12-23), before and after they
learned to sneak, zigzag and raise their shield. "Unaware" archers pick flowers until they see the bot in front of them.

| Wins of | Unaware archer: before | after | Alert archer: before | after |
| --- | --- | --- | --- | --- |
| Sword, spear or axe | 21–23 | 26–33 | 1–6 | 1–6 |
| Sword and shield | 21 | 24–28 | 1–3 | 5–10 |

An archer who knows about you and backs off while shooting beats a blade; coming unseen is what wins. Bots raise a shield in time
with a chance of their reflex (0.7 on average) per attack: blocking every time, the sword and shield won 39 of 40, also against
alert archers. A human who holds the shield up in time gets close to that. Its levers: the price (60),
`SWORD_SHIELD_LOWER` and `SHIELD_SPEED`.

Arrows fly in a curve to the aimed distance d, clamped between 6 m and the bow's reach:
- flight time T = (d − 0.65) / speed
- upward speed = (target height − launch height + ½ g T²) / T

## Income

Everything a game pays is **base × zone multiplier** for its type of game (`zonePay`).

| Source | Base | Type |
| --- | --- | --- |
| Flower | 10 | solo safe |
| Pigeon: perched / in flight | 10 / 20 | solo safe |
| Keep-up catch | 10 × min(streak + 1, 3), to both the passer and the catcher | cooperative safe |
| Deer killed | 60, to every player within 22 m and every archer whose shot it dodged in the last 2 s | cooperative safe |
| Hidden crown | 20 every 2 s for the wearer while someone else is within 45 m of them, double with one within 6 m, nothing after 8 s in one place. With bots, each player earns about 250 a minute with 2 players, 70 with 4 and 50 with 8, and keeps the crown for 58, 53 and 42 s. Outside the start zone whoever takes it also takes what it paid the one before | competitive safe at the start; competitive risky elsewhere |
| Mushroom | 50 to whoever finishes picking it first (5 s) | competitive safe |
| Kill on a devil's quest | from the victim: 20% of their coins, at least 20 and at most 100 (see *Theft*) | competitive dangerous |
| Angel kills or disarms a devil | from the devil: 60 | competitive dangerous |
| Revenge kill, or for a law totem | from the killer: 150 | competitive dangerous |
| Survival | 10 every 10 s per living member (300 s). Whoever kills a member takes what it paid them so far, up to 120 | competitive dangerous |
| Duel | from the loser: 150 | competitive dangerous |
| Lightning glass | 30 a piece, where a bolt struck | competitive safe |
| A devil brings down a shack | 200, everywhere | (not scaled) |

"From" someone means zero sum: it moves coins, never more than the loser has. The multiplier counts for the 20% too: in the warzone a devil takes 40%, at most 200.

Herding: a deer is cornered when the widest gap between the players within 22 m is under 150°, and breaks out again at 178°. *n* players leave a gap of at
least 360° / *n*, so two (180°) never corner it and three (120°) can.

| Multiplier | Start | Average | Warzone |
| --- | --- | --- | --- |
| Solo safe | 1 | 1.5 | 3 |
| Cooperative safe | 1 | 1.5 | 2.5 |
| Competitive safe | 1 | 1.5 | 2.5 |
| Competitive risky | 1 | 1 | 2 |
| Competitive dangerous | 1 | 1 | 2 |

Rule: the first zone where a type of game appears pays ×1; more danger pays more. A shack's wrecking pay (200)
stays below its cost (400), or friends could build shacks for each other to wreck.

Rough benchmark: an average player earns about 400 coins in three minutes (from the comment on `SHACK_COST`).
That is about 130 a minute; it has not been measured.

## The mix of activities

**In the warzone**

The aim is dangerous : risky : safe = 2 : 1 : 1, in the time players spend (ghosts and errands left out). Measured with 40 bots
(2026-12-24, games of 10 minutes; the shares vary by a few points between runs):

| | Games | Dangerous | Risky | Safe |
| --- | --- | --- | --- | --- |
| Kills zero sum, nothing else changed | 8 | 49% | 0% | 51% |
| + 4 crowns instead of 2, and risky; bots pick pockets | 8 | 45% | 20% | 35% |
| + 1 keep-up field instead of 2, and keener thieves | 8 | 50% | 21% | 29% |
| + lower pay for safe games | 16 | 50% | 20% | 30% |
| + packs of devils (2 totems instead of 6) and law totems | 12 | 54% | 18% | 28% |
| **+ 5 devil totems and 1 survival instead of 2 and 3 (now)** | 10 (of 5 min) | 50% | 19% | 31% |
| Before that lower pay, also without the herd | 8 | 56% | 24% | 20% |

Bots choose by distance, not by pay, so the pay does not move these shares. It would move people. What an activity leaves a player a
minute, after what others take: dangerous 99, risky 334, safe 150 (it was 111, none and 310). So:

- **Safe games** went from ×4 and ×3.5 to ×3 and ×2.5. Flowers now leave 224 a minute, against 215 in the average zone. At ×2.5 it was 172: too little for the danger.
- **Devils** keep about 590 a minute on their quest, or about 200 with the walk to the totem included. Gangs, guards and survivors earn little. Kills cannot simply pay more, since the coins come from other players.
- **The crown** pays best of all (about 490). It draws up to 8 players each, who share it.

**Devils against survivals.** Decided: in the warzone players spend twice as much time on devil quests as on survivals. Each counts with
all it draws: the walk to the totem and the wait there, and for survivals the gangs that hunt them, for devils who defends a village.
Measured with 40 bots (2026-12-24, games of 5 minutes, so give or take some points):

| Devil / survival totems | Games | Devils : survivals | Dangerous : risky : safe |
| --- | --- | --- | --- |
| 2 / 3 (before) | 5 | 42 : 58 | 50 : 19 : 31 |
| 4 / 2 | 5 | 49 : 51 | 58 : 14 : 28 |
| 4 / 1 | 5 | 54 : 46 | 50 : 19 : 30 |
| **5 / 1 (now)** | 10 | 68 : 32 | 50 : 19 : 31 |
| 6 / 1 | 5 | 77 : 23 | 47 : 17 : 36 |

The villages take it (5 games of 20 min each, same seeds, 2 / 3 against 5 / 1): two or more villages 52% against 55% of the time, 1.4
buildings lost a minute in both, and every kind of shop still pays (cobbler +212 against +1161, market +1198 and +1933, smithy +142 and
+609, bowyer +12 and +306; so few games say that they pay, not how much more). Packs: 19 against 33 a game; 74% against 62% get where they go.
With three devil totems or more, bots pay for protection of their shops again (`PROTECT_DEVILS` in `ai.ts`): guards take about 3% of all time.

**At the start** (called Meadows) all risky time is bots picking pockets. `thieves` 1 gives 19% risky, 0.5 gives 13% and 0.35 (now) 10%. There
are about 5 thefts a minute among 40 players. It was 0 : 0 : 100.

**In the average zone** it was 9 : 0 : 91. Crowns became risky there and bots pick pockets (`thieves` 0.5). More danger costs shops:
devils are paid to wreck them. "Pay" is how many shops of a kind pay their builders back (S2, 6 games; two should).

| Devil / angel / survival totems | Dangerous : risky : safe | Smithies that pay | Bowyers that pay |
| --- | --- | --- | --- |
| 1 / 1 / 0, crowns safe, no thieves (before) | 9 : 0 : 91 | 2.7 | 2.4 |
| 2 / 2 / 1 | 22 : 26 : 53 | 1.5 | 1.4 |
| 1 / 2 / 2 | 34 : 23 : 43 | 2.6 | 3.1 |
| 1 / 1 / 2, and more than twice as keen on duels | 43 : 22 : 36 | 3.2 | 3.1 |
| 1 / 2 / 1 | 29 : 25 : 46 | 2.6 | 1.8 |
| **1 / 1 / 1 (now)** | 25 : 25 : 50 (16 games) | 4.0 | 2.2 |

A survival brings gangs along, so one more totem adds about 9% of survivals and gangs. The crown pays ×1 there now instead of ×1.5, since that is the pay of risky games.

Levers: the numbers of games in `zones.ts`, `thieves`, `STEAL_WISH`, and the multipliers. To try other numbers of games: `GAMES='{"herds":0}' node scripts/activity-share.mjs warzone`.

## Flower blooms and crowds

Flowers only grow on the ground a bloom newly reaches, at its front edge. A bloom with radius R = 20 m that travels at
v = `BLOOM_SPEED` = 1.5 m/s reaches 2 · R · v = 60 m² a second. One flower sprouts there every `FLOWER_GROW_SECONDS` =
0.9 s, so 1 / 0.9 ≈ 1.1 a second, or one per 54 m². One player picks about 0.24 a second (`PICK_TIME` = 2 s, and the
walk to the next), so a bloom supports 1.1 / 0.24 ≈ **4.6 players**. With k players, each earns about
20 · 60 · min(0.24, 1.1 / k) coins a minute at ×1.

The speed does not change how many players a bloom supports, but how dense its flowers are. Nobody picking, a bloom
has π · R / (2 · v · 0.9) of them: 23 at 1.5 m/s, 35 at 1 m/s, 17 at 2 m/s. Too slow, and a quiet bloom is
a carpet of flowers; too fast, and pickers (who walk 4.2 m/s, and stand still 2 s for each flower) fall behind.

Measured with bots (one bloom, 6 games of 4 minutes, the last 3 counted; 2026-12-22), coins a minute for each player at ×1:

| Players | 1 | 3 | 5 | 8 | 10 | Flowers, nobody picking |
| --- | --- | --- | --- | --- | --- | --- |
| Before (0.5 m/s, grew back anywhere inside) | 307 | 273 | 237 | 160 | 131 | 16 |
| 1 m/s | 346 | 331 | 256 | 158 | 129 | 71 |
| 1.5 m/s | 309 | 297 | 241 | 154 | 127 | 48 |
| 2 m/s | 221 | 225 | 204 | 145 | 118 | 35 |
| 3 m/s | 95 | 74 | 79 | 66 | 61 | 24 |

These speeds were measured with a flower every 0.45 s, 0.8 s to pick and 10 coins each. That gave too many flowers
(the designer, 2026-12-22), so there are half as many now, each worth twice as much and taking longer to pick. A smaller
bloom would not help: the same flowers on less ground stand closer together. Measured the same way, at 1.5 m/s and 20 coins:

| Players | 1 | 3 | 5 | 8 | 10 | Flowers, nobody picking |
| --- | --- | --- | --- | --- | --- | --- |
| Every 0.9 s, 1.6 s to pick | 349 | 319 | 226 | 138 | 115 | 23 |
| **Every 0.9 s, 2 s to pick** | 274 | 294 | 221 | 140 | 112 | 23 |
| Every 0.9 s, 2.4 s to pick | 218 | 254 | 213 | 140 | 113 | 23 |
| Every 1.2 s, 2.4 s to pick | 266 | 229 | 161 | 100 | 81 | 17 |

At 1.6 s a pick, four players already share too few flowers (each earns 67% of what each of two does).

(Still earlier, flowers that grew back at once gave 236 with 10 players: crowding cost almost nothing.)

Bots avoid a bloom with more than four players, themselves included (`BLOOM_COMFORT`; it was five until 2026-12-22). In full games of 40 (6 games of 8 minutes per zone), that took
the average bloom from 3.6 to 2.5 players at the start, 7.9 to 3.7 in the average zone and 9.7 to 4.6 in the warzone.
(That was with the slow blooms. With the numbers of now, 3 games of 7 minutes: 1.8, 2.8 and 3.1 players per bloom, and
17 to 20 flowers in it.)

The test is `blooms.test.ts`.

## Theft

A pickpocket takes loot(have, t) = max(0, min(have, 50 · t, max(10 · t, round(0.1 · have · t)))). Here t is
the zone's multiplier for risky games: 1 in the start and average zones, 2 in the warzone. So it is 10% of the
victim's coins, at least 10 and at most 50, and never more than they have.

## Market prices

price = round(25 · 2^tier · 1.2^owned), where owned counts every item you own already, clothes and songs
together.

## Shacks and the cobbler economy

- A shack costs C = `SHACK_COST` = 400.
- Its builder gets f = `SHACK_SHARE` = 17% of what others spend there: breaking even takes C / f ≈ 2350 coins
  of sales. At a smithy or bowyer it is `WEAPON_SHARE` = 75%, so ≈ 530 coins.
- Its owner pays u = `SHOP_UPKEEP` = 8 coins a minute (see *Upkeep of shops*).
- It takes 3 blows or arrows to bring one down. In the start zone, one lightning bolt burns it down.

**How long a shack lasts in the start zone (L).** A storm has radius r = 20 m and sweeps at v = 1.6 m/s. A
shack it passes over is usually burned: it lands some 8 bolts under it at random, and each burns down whatever stands
within 8 m. So L is about the time m storms take to sweep the whole map:

L ≈ A / (2 r v m) = 260² / (2 · 20 · 1.6 · 2) ≈ 530 s ≈ 9 min, with m = 2

Measured in a full game (`npm run tune:cobblers`, 2026-12-22): **10 to 12 min**. With one storm, as it was before, it was
21 min (estimate: 18). With nobody around (`storm.test.ts` with `TUNE=1`) it is 12 min at the start, and 40 min in the average zone,
which has one storm. The warzone has none: there devils bring shacks down. With kites and the
lightning of now (2026-12-24): 12 min with `tune:cobblers`, 11 and 21 min with nobody around.

**What a cobbler earns.** Everyone wants to wear boots. If a share b of the N players is in bought boots, the
start zone spends

R = b · N · price / `BOOT_LIFE` coins a minute

on boots. Split evenly over n cobblers, one cobbler earns its builder

**profit(n) = (f · R / n − u) · L − C**

So the number of cobblers that still pays is n* = f · R · L / (C + u · L). The numbers below are from before upkeep, so with u = 0; for what it does, see *Upkeep of shops*. The aim is **3 < n* < 4**: three cobblers pay,
a fourth does not. Three for 40 players is therefore enough (`playersPer` in `src/buildings`). Bots build up to that number, and leave
the place of a lost one open for `REBUILD_WAIT` = 3 min, about what it takes to earn a shack, so humans can be first. They buy
runner boots as soon as they are in plain shoes, can pay and have a cobbler within 80 m.

Estimate, with b = 0.8 (measured), N = 40, price = 105 and `BOOT_LIFE` = 5 min: R = 0.8 · 40 · 105 / 5 ≈ 670 a minute.

- With one storm (L = 21 min) and a share of 10%: n* = 0.1 · 670 · 21 / 400 ≈ 3.5, as intended.
- With two storms (L = 10 to 12 min) that became 0.1 · 670 · 10 / 400 ≈ 1.7. Measured: profit(3) ≈ −153, profit(4) ≈ −208.
- **Now, with two storms and a share of 17%: n* = 0.17 · 670 · 11.5 / 400 ≈ 3.3.** Measured (2026-12-22, 16 games of 45
  minutes): 40.3 coins a minute with 3 cobblers and 31.2 with 4, L ≈ 11.5 min, so **profit(3) ≈ +65 and profit(4) ≈ −40**.
  At 20% a fourth would pay too (+24, 16 other games).

Why the share, and not the storms: milder storms are less of a reason to fly kites together. Dearer boots would be felt by everyone who plays. The share only changes what building pays.

**The other shacks.** R is the coins spent a minute at all of a kind that players built, L how long one lasts, and
n* = f · R · L / C how many would pay. Measured 2026-12-22 with `shackIncome.test.ts` (games of 30 minutes; single games
differ a lot, so use at least 8):

| 16 games a zone | Start: R, L | n* | Average: R, L | n* | Bots build |
| --- | --- | --- | --- | --- | --- |
| Cobbler | 690, 10 min | 3.0 | 611, 11 min | 2.9 | 3 |
| Market | 504, 12 min | 2.7 | 442, 9 min | 1.6 | 1 |
| Smithy | 130, 11 min | 2.6 | 127, 9 min | 2.1 | 2 (start: now 3) |
| Bowyer | 115, 12 min | 2.7 | 119, 10 min | 2.3 | 2 (start: now 3) |

(For the cobbler at the start, the longer S1 check is the better measurement.) A second run of 16 games in the average zone, after bots
changed how they use lightning rods, gave: cobbler 2.9, market 2.1, smithy 1.7, bowyer 2.4. So a second smithy there about breaks even;
if it should clearly pay, make blades slightly dearer.

**How smithies and bowyers came to pay.** With a share of 17% and weapons that did not wear out, n* was 0.2 in the average zone.
About three quarters of the players there carry a weapon, but one lasted until its owner died: about 7 minutes. Two changes did it:

- Weapons wear out after 5 minutes, which more than doubled what is spent on them.
- Their builder's share is 75%: the smith keeps most of what their weapons sell for.

Prices did not change. Dearer weapons alone would have to cost some three times more, about 30% of an armed player's income,
which would take the profit out of the dangerous games. With prices up 30% on top of the two changes, a third smithy paid too (n* 3.0 to 3.2).

In the warzone L is 2 to 3 minutes, since devils are paid to bring shacks down: n* is 0.3 to 0.8 there for every kind (8 games).
Levers for that: what a devil gets for a shack (200), and the hits it takes (3).

The measurements with one storm and a share of 10%, which set the boot prices: at runner boots for 125 (10 games of 45 minutes each, 134 cobblers burned), each builder earned 26.4
coins a minute with 3 cobblers and 21.2 with 4, with L = 20.9 min. So profit(3) ≈ +151 and profit(4) ≈ +42:
too much. The prices were lowered by about a sixth for that. At runner boots for 105 (10 games each, 136 burned):
22.3 coins a minute with 3 cobblers and 17.7 with 4, L = 20.6 min, so **profit(3) ≈ +60 and profit(4) ≈ −35**.
That puts n* at about 3.5.

The test is `npm run tune:cobblers` (`scripts/tune-cobblers.mjs`, which plays `cobblers.test.ts` games five at a
time, in about 1.5 minutes). It plays the start zone with 40 bots and 3, then 4, cobblers that are rebuilt whenever
lightning burns one, in good spots: of 10 places near games the one with the most customers, as bots choose. It measures each builder's coins a minute and the shacks' life, and checks that 3 pay and
4 do not.

Levers: the boot prices and `BOOT_LIFE` (R), the storm's speed, size and bolt rate (L), and
`SHACK_SHARE` (also for markets) and `SHACK_COST` (for every kind of shack).

**Upkeep of shops** (`rules/shops.ts`; 2026-12-25). The owner of a shop pays `SHOP_UPKEEP` = 8 coins a minute for it, straight from their pocket. Decided: shops have
upkeep, it is flat (it does not rise with time or with the number of shops), and it comes from the owner's pocket. The 8 is proposed. An owner who cannot pay is warned, and the shop
falls apart after `SHOP_GRACE` = 60 s. Neutral shops pay nothing; the shops of someone who left the game fall apart (proposed).

- **What it costs.** Over the 11 minutes or so a shop lasts in the start zone that is some 90 coins on top of the 400 it costs to build.
- **Three cobblers still pay in real play** (S1; Meadows, 12 games of 20 minutes, 2026-12-26). When bots build up to 3, 2.2 stand on average and earn 76 coins a minute for 11.5 minutes: +386. Up to 4:
  2.8 stand and earn 62 for 11.1 minutes: +198. Together they earn some 170 a minute however many there are, so with n that all stand, profit(n) ≈ (170 / n − 8) · 11.3 − 400: about +150 for three
  and −10 for four (an estimate).
- **In `tune:cobblers` they do not**: −62 to −73 with three and −165 to −177 with four (20 games each). Without the upkeep that would be about +10 and −95. The spot is not the reason: at random places
  it was −54 and −157. That check is stricter than the game: a burned cobbler is back at once, so there are always 3 or 4; they ask hardly more than the usual price (1.02 times against 1.05; at 5% dearer
  an owner keeps 29% more of a sale); they are in no town (5% more); and they last 9 minutes instead of 11.
- **A bowyer in Midland no longer pays**: −96 over 6 minutes, of which 48 is upkeep. So on these numbers it would fall short without upkeep too.
- **It does not bring shops down.** Only 0 to 0.008 shops a minute fall apart for it. In the start zone without storms there were 10 shops and none ever fell apart: a bowyer, the shop
  that earns least, still makes 27 coins a minute.
  That is as intended (decided): storms wander over the whole zone, so every shop gets its turn unless players pull them away with kites, and a shop they keep safe may stand for as
  long as its upkeep is paid.
- **Bots do not count it when they decide whether to build.** What they expect to earn is on the low side already; when they counted it, there were too few shops in Frozen Hell for two villages.

Measured with `npm run tune:villages` (40 bots, 12 games of 20 minutes, unless it says 24; before the mixed world was merged, except *now*). *Counted*: with upkeep, when bots still counted it before building.
*Now*: they do not. Profits are over a shop's life, after upkeep:

| | Two villages or more | Cobbler | Market | Smithy | Bowyer |
| --- | --- | --- | --- | --- | --- |
| Meadows, no upkeep | 74% | +532 | +1369 | +282 | +270 |
| Meadows, counted | 74% | +454 | +1444 | +364 | −23 |
| **Meadows, now** | 70% ± 6 | +386 | +1516 | +261 | +50 |
| Midland, no upkeep | 87% | +218 | +1315 | +258 | +95 |
| Midland, counted | 75% | +138 | +542 | +305 | −22 |
| **Midland, now** | 74% ± 6 | +81 | +767 | +128 | −96 |
| Frozen Hell, no upkeep (villages: 24 games; profits: seeds 1–12) | 53% ± 4 | +311 | +1062 | +214 | +154 |
| Frozen Hell, no upkeep (seeds 13–24) | | +387 | +1223 | +289 | +177 |
| Frozen Hell, counted (24 games) | 37% ± 5 | | | | |
| **Frozen Hell, now** (seeds 1–12) | 54% ± 6 | +450 | +578 | +260 | +144 |
| Frozen Hell, now, but before the mixed world (seeds 13–24) | 64% ± 5 | +372 | +1314 | +292 | +235 |

The number of villages hardly changed: only in Midland (87% to 74%) is the difference about twice its error.

**Protecting a shop.** A contract to protect pays the protector w coins a minute, and the builder a stake K if the shop goes down. With
e the coins a shop earns a minute, L how long one lasts and u the share of the time it is protected:

profit = (e − u · w) · L + K · (chance that it was protected when it fell) − C

That is for one protector, as bots want it. With n of them (the creator sets how many can take it) w and K both count n times.
Without protection that is e · L − C, so protecting pays when it makes L enough longer. Measured with 40 bots, games of 30 minutes (2026-12-23,
`scripts/contract-effects.mjs`; K = 200, 3 minutes a contract):

| | L | e | Paid for protection, per shop | Profit | Coins a minute, each player | Deaths a minute, each |
| --- | --- | --- | --- | --- | --- | --- |
| Warzone, no contracts (8 games) | 2.0 min | 98 | 0 | −204 | 183 | 0.35 |
| Warzone, w = 60 (8 games) | 5.2 min | 92 | 111 | −33 | 175 | 0.34 |
| **Warzone, w = 50** (9 games) | 4.8 min | 101 | 68 | +12 | 174 | 0.34 |
| Warzone, no contracts, other seeds (8 games) | 2.1 min | 90 | 0 | −209 | 176 | 0.36 |
| **Warzone, w = 50**, other seeds (8 games) | 6.2 min | 93 | 111 | +68 | 166 | 0.33 |
| Average zone, no contracts (4 games) | 8.0 min | 75 | 0 | +202 | 72 | 0.12 |
| Average zone, w = 60 (4 games) | 11.1 min | 78 | 344 | +128 | 68 | 0.14 |

- In the warzone, a protected shop lasts 7 to 9 min and one without 3 to 4; they are protected two thirds of the time.
- In the average zone protection only costs the builder, so bots buy it only where there are three or more devil totems (`PROTECT_DEVILS`).
- **Protecting is poorly paid**: at w = 50 a protector keeps 22 to 28 coins a minute after lost stakes, while an average player in the warzone earns
  about 180. Bots take it anyway (`PROTECT_WAGE` = 20). A human would want more, or do it next to another game close by.
  The builder cannot pay much more: at w = 60 the shop already loses a little.
- Levers: w and K (`BOT_PROTECT`), what a devil gets for a shack (200), the hits it takes (3), and the builder's share.

These are transfers: coins that contracts move from one to another are not in the coins a minute.

## Prices and villages

- **Prices.** An owner asks x times the usual price P (`price`, up to `PRICE_MAX` = 2). The goods cost (1 − f) · P, with f the builder's
  share, so the owner keeps (x − 1 + f) · P of a sale: at the usual price f · P, as before. At a cobbler (f = 17%), 10% dearer means
  59% more for every pair sold, so it is worth it only while fewer than 37% of the customers stay away.
- **Customers.** To a bot a shop at x times the usual price is (x − 1) · P / `WALK_COIN` meters further away, with `WALK_COIN` = 0.5 coins
  a meter (130 coins a minute at 4.2 m/s). For boots, 10% is 21 m. Bots go at most 80 m for boots or clothes.
- **How many villages.** Bots build shops of a kind at least 95 m apart (`SAME_KIND`) and up to `playersPer`, so three cobblers are three places. Bots
  choose the place with the most customers that are not closer to another shop, and count each shop that stands there as 40% more earned
  (`COMPANY`). At 12%, more shops stood alone (2.4 against 1.3 of 7) and there were two villages only 50% of the time.
- **Three villages.** With two smithies and two bowyers, the third place was usually a cobbler alone: the other shops went to the two bigger
  villages. So the start zone has three of each. The storms are not what was in the way: without them there were three villages only 33% of the
  time. The price: a smithy earned +580 over its life and now +211, a bowyer +354 and now +73 (decided: that is fine). A bot on its way gives up
  when someone else has built the same kind of shop close by. Tried and dropped: a shop that stands alone counts as 2.5 times as much earned. That
  gave three villages 44% of the time, but a village may well grow before the next one starts (decided).
- **Nothing stops one player from owning all the villages.** That is fine for now (decided): games at the village are to make owning one take time.
- **Roads** helped as long as lightning aimed at buildings (83% against 62% of the time two villages): the waypoint on the square drew bolts away from
  the shops. Now nothing does, and only 0.13 players are on a road at a time.

- **Do roads bring customers? Hardly** (2026-12-24, start zone, 12 games of 20 min). Bots do lay them: 57% of the villages have a road, and 46% of the
  trips to a shop go to a place with one. But only 1% of the trips go along a road, which then saves 4 m, and almost nobody picks another shop for it (9% of
  that 1%: a handful of trips). Shops sell about as much without roads (`ROADS=off`). A road counts for a customer (`shopDistance`), but it is worth too
  little: d meters of it save 0.2 · d, less the 3 m by which it must win (`route`), so 30 m makes up for a detour of 3 m. And they lead to one
  game, while customers come from all sides. A bot that picks a place or sets a price does not count roads at all (`takings`).
- **Town squares** (`buildings/townSquare.ts`). The 5% is decided; the cost (200), the reach (20 m) and the distance (50 m) are proposed. A village with
  one shop of each kind earns its owners about 330 coins a minute, so the 5% is 16: together they have the square back in 12 minutes, an owner of
  one shop alone much later. The 5% is new coins. Bots give 94 to 99% of the villages one. Before and after, on the same seeds (12 games at the
  start, 8 in the others, of 20 min), two villages or more: start 77% and 82% of the time, average zone 83% and 80%, Frozen Hell 59% and 56%. Three
  or more: 26% and 34%, 36% and 45%, 17% and 6% (that last one may be chance, or villages that can no longer start within 50 m of a square).

Measured with `npm run tune:villages` (2026-12-24, 8 games of 30 minutes unless it says 16, 40 bots; single games differ a lot, from 23 to 99%):

| | Two villages or more | Shops (alone) | Boots | Clothes | Smithy | Bowyer |
| --- | --- | --- | --- | --- | --- | --- |
| Price asked, against the usual | | | 1.06 | 1.01 | 1.15 | 1.14 |
| Three smithies and bowyers, 95 m apart, without storm kites (16 games) | 78% | 7.3 (2.1) | +342 | +2208 | +211 | +73 |
| Storm kites, with two of each, 75 m apart (16 games) | 70% | 6.3 (1.3) | +627 | +3320 | +802 | +468 |
| Before both: two of each, 75 m apart, no kites (16 games) | 65% | 6.0 (1.4) | +406 | +2091 | +580 | +354 |
| Lightning aims at buildings, bots pick pockets (16 games) | 70% | 6.2 (1.5) | +496 | +2439 | +565 | +450 |
| Before lightning changed and bots stole: bots build in villages | 83% | 6.7 (1.0) | +710 | +3946 | +1467 | +644 |
| ...but lay no roads (`ROADS=off`) | 62% | 6.2 (1.6) | +377 | +1715 | +564 | +588 |
| Bots build where they are (`VILLAGES=off`) | 13% | 6.4 (5.0) | +141 | +1371 | +785 | +269 |

With the light and big storms of now: see *Storms*.

The last four columns are the profit of one shop over its life (11 to 16 minutes). A second market did not bring more villages, so one is still enough.
In a new game the first village stands after 1.3 to 3.6 minutes and the second mostly after 2.4 to 8.7 (8 games; once 17).

## Villages in the other zones, and raids

**The average zone.** With villages but the usual number of shops there were two or more only 57% of the time. Each lost shop leaves its place open
for 3 minutes, so with one lost every 40 seconds several are always missing. Measured (8 to 12 games of 20 minutes):

| Cobblers, smithies, bowyers, markets | Two villages or more | Three or more | Smithy | Bowyer |
| --- | --- | --- | --- | --- |
| 3, 2, 2, 1 | 57% | 12% | +575 | +400 |
| 3, 3, 3, 1 | 58% | 11% | +110 | +28 |
| 3, 3, 3, 2 | 62% | 6% | +138 | −1 |
| 4, 4, 4, 2 | 79% | 37% | +94 | −33 |
| **4, 4, 3, 2 (now)** | 80% | 29% | +129 | +45 |

**Frozen Hell: raids** (`rules/packs.ts`, and `raids.ts` for bots). Villages were at war there at first: killing someone of another village paid, and
bots of a village were called up for a raid every 45 seconds. That was scrapped as too artificial. Now a devil totem takes everyone who stands at it when
someone presses E, and packs go where the most buildings are for the walk. Measured (12 games of 20 minutes, 2026-12-24):

| | Two villages or more | Three or more | Packs a game, size | Get there | Buildings lost a minute |
| --- | --- | --- | --- | --- | --- |
| War, scheduled raids, 1 devil totem | 85% | 47% | 10 raids | 4 of 10 | |
| Packs, called with a countdown of 25 s, 2 devil totems | 63% | 18% | 16.8, 2.6 | 80% | 1.55 |
| + law totems | 59% | 20% | 16.9, 2.3 | 79% | 1.42 |
| **No countdown: at once, with who is there (now)** | 66% | 24% | 17.0, 2.2 | 75% | 1.20 |

- A game varies a lot (32 to 100% with two villages or more), so differences of a few points between the last three mean nothing.
- **Raids cost villages.** Levers to get more of them: the number of devil totems and `PACK_TOTEM_RESPAWN` (60 s), what a building pays (200, shared), and `PACK_SECONDS` (120).
- For bigger packs: `PACK_WAIT` (20 s) and `PACK_ENOUGH` (4), how long and for how many bots wait.
- With fewer than three devil totems, bots do not pay for protection of their shops (S7).

**The law** (`rules/revenge.ts`). In the warzone 1.1 law totems a minute come up; 0.9 are taken, and 0.6 of those end with the killer dead. In the average
zone (8 games, before devil totems took groups): 0.4, 0.3 and 0.25. It pays what a revenge does (150, from the killer), so it makes no new coins.

## Monuments

- Cost: `MONUMENT_COST` · h² = 500 · h² for h meters (3 to 12): 4500 to 72000 coins. At the benchmark of about 400
  coins in three minutes, that is 34 minutes to 9 hours of income (coins are kept between games). Decided: monuments are very expensive. The numbers are proposed.
- Hits: `MONUMENT_HITS` · h = 10 · h: 30 to 120. Coins lost per hit go up with the size: 50 · h.
- It earns nothing but donations, which only move coins between players. The devil's pay (200) stays far below the cost.
- Not playtested.

## Roads and teleporters

Estimates only: nothing here was tuned with a simulation yet.

**When a road pays off for its builder.** L meters of road cost L · `ROAD_METER_COST` + a waypoint (30) per piece. Walking them
saves t = (L / `WALK_SPEED`) · (1 − 1 / `ROAD_SPEED`) = L · 0.048 s. At about 130 coins a minute (see Income) that is worth 0.10 coins
per meter. With pieces of 40 m a road costs 1.75 coins per meter, so it pays its builder back after about **17 walks**; for everyone
together sooner.

**Upkeep.** Storms no longer burn waypoints (decided); they need upkeep instead (decided), at `UPKEEP_EVERY` = 1 coin every 20 s after the first
5 minutes (`UPKEEP_FREE`). The numbers are proposed. That is 3 coins a minute, or 30 in 10 minutes: what a waypoint costs, in about the time
it used to stand before it burned. It is 2% of the income of an average player (130 a minute), and pays off when a piece of 40 m is walked about every 80 s,
by anyone (a walk saves some 4 coins).

- The coins paid ahead are safe from devils and thieves, also for a rich player who wants to hide them. Only someone else can bring the waypoint down to
  get them out, or whoever paid by leaving the game.

**When a pair of teleporters pays off.** It costs 3000. A trip saves at most the walk across half the map, 160 m or 38 s: about 80 coins.
So it takes about **37 trips**: something for a rich player, or for a group.

**No farming.** What a devil gets stays under the price: 15 < 30 for a waypoint, 200 < 1500 for a teleporter.

## Revival totems and ghosts

- **How many totems.** count = max(1, round(0.44² · A / d²)), where d is the zone's `reviveDistance`. A ghost
  at a random spot is then about d from the nearest totem. That gives 17 at the start (d = 28), 12 in the
  average zone (d = 40) and 6 in the warzone (d = 58).
- **Charges.** A totem that moves on gets ⌈K · ghosts / totems⌉ charges, with K = 12. Here ghosts is the
  number of ghosts averaged over 45 s. By Little's law, ghosts / totems is about how many ghosts reach a totem
  during one ghost's walk. K is large because the ghosts of one fight all head for the same totem.
- The test is `npm run tune:revive`, which prints the totems walked to per revival.

## Storms

- Two kinds (`STORMS` in `sim/storm.ts`; the kites they take and where they are: decided, the rest proposed). The start zone has two light ones and a big one,
  the average zone and the warzone a big one each.

| | Kites to pull it | Radius | Speed | A bolt every | Over a building for |
| --- | --- | --- | --- | --- | --- |
| Light | 1 | 10 m | 3 m/s | 4.2 s | 7 s |
| Big | 4 | 25 m | 1 m/s | 2.6 s | 50 s |
| Before that, the only kind | 2 | 20 m | 1.6 m/s | 2.6 s | 25 s |

- Both are slower than W, so you can always walk out from under them. Legs of 50–130 m.
- A bolt is marked 1.2 s before it lands, and the next one comes 0.6–2.2 s later at a big storm, 2–4 s at a light one. When someone is under the cloud 32% of the bolts are aimed
  at one of them, the others land anywhere under it. Aimed at someone, bolts come as often as when there was one every 6 s and 70% were aimed.
- **Only shops burn** (decided, 2026-12-25): lightning does no harm to waypoints, teleporters, town squares and monuments. Waypoints have upkeep instead (see *Roads and teleporters*). Before, a bolt
  burned a waypoint, and took one hit from a town square or a monument.
- **Bolts are never aimed at a building** (decided). A shop of radius 1.3 m burns when a bolt lands within 8 m of its wall: (8 + 1.3)² / 25² = 14% of the
  bolts of a big storm over it, and most of those of a light one, each shop for itself. With the one kind of before, 8 m kept lightning as effective as when it aimed: a cobbler on its own lasts 10.1 min (9.8 before; 13.1 with 7 m,
  10.9 with 9 m, but then shops in villages last only 7 to 10 min).
- A bolt kills within 4.5 m. From the middle you get away by moving 4.5 m in 1.2 s (3.75 m/s, more after a reaction). The ground
  under the cloud is wet, and only sprint boots grip there: others do not make it in time.
- **Kites.** Each pulls with 1 towards its flier. A light storm follows a sum of 0.5: one kite, and one straight across from it holds it back. A big one follows
  3.2: four kites up to 74° apart, five against one, but not three. Pulling pays nothing (decided): the reward is the shops that are saved, 400 coins each.
- Bots pull storms away from the village their shops are in, and help others with a chance of 0.9 × their teamwork: at a big storm from 120 m.

Measured with `npm run tune:villages` (2026-12-24, 12 games of 20 minutes in each zone, 40 bots; before: the same games with the one kind, two in the start zone, one in the
average zone, none in the warzone). **The warzone still had two devil totems then, not five**, so there only the difference says something:

| | Start: before, now | Average: before, now | Warzone: before, now |
| --- | --- | --- | --- |
| Two villages or more | 82%, 79% | 79%, 80% | 58%, 55% |
| Three or more | 39%, 34% | 37%, 38% | 12%, 7% |
| A cobbler lasts (min), profit | 14.3 +608, 10.8 +425 | 7.6 +147, 9.7 +289 | 6.5 +253, 5.0 +153 |
| A market | 22.8 +2925, 18.9 +2148 | 8.0 +876, 9.3 +815 | 8.1 +964, 5.8 +498 |
| A smithy | 14.3 +507, 12.1 +455 | 8.8 +308, 8.7 +305 | 5.4 +180, 5.0 +120 |
| A bowyer | 14.4 +161, 11.3 +128 | 6.8 −16, 7.8 +14 | 5.3 +14, 5.2 −7 |
| Killed by lightning a minute | 1.9, 2.5 | 0.8, 1.3 | 0, 0.95 |
| Shops burned a minute, light and big | 0.36 and 0.25 | 0.25 | 0.18 |
| A big storm is pulled (by) | 35% of the time (6.3) | 13% (5.5) | 3% (4.6) |
| ...has too few kites | 22% | 17% | 8% |

- Shops in the start zone last some 20% less long than before. If that is too harsh: one light storm there instead of two.
- A light storm is pulled 8% of the time, by one bot: it is gone again before most owners get there.
- In the warzone bots seldom pull the storm.
- Measured before only shops could burn, and before upkeep: for those, see *Upkeep of shops*.
- Bots react after 0.15–0.6 s.

## Zeppelin

- Price 5000, lasts 1800 s or 20 arrows. At 400 coins in 3 minutes (what an average player earns) it takes 38 minutes to earn, and
  it lasts 30: in that time the same player earns about 4000, and being aboard does not help with most games.
- No survivors aboard: 10 coins every 10 s, out of reach of nearly everyone, would be 1800 coins in 30 minutes for each of four (twice that in Frozen Hell).
- The builder of the vehicle shop gets 17% of it: 850 coins, twice what the shop cost. The buyer and the builder together still lose 4150.
- An archer who never misses needs 20 shots: with a bow well under a minute.

## Bike

- Price 60, falls apart after 600 s.
- Top speed 10 m/s, at least 0.35 of that while turning: 10 · |move| · max(0.35, cos(off)).
- Speeds up at 4 m/s², brakes at 12, coasts down at 3.
