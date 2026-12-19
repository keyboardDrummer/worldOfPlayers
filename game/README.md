# Flower hunt and Pigeon shoot prototype

A playable 3D prototype of the first two sport games in the [design doc](../docs/game-design.md#sport-games):

- **Flower hunt**. Flowers are hidden in a hunt area; claim it and pick as many as you can before the timer
  runs out, while other players walk in and interfere.
- **Pigeon shoot**. Pigeons sit in the trees of a large wooded area; borrow a catapult and hit as many as you
  can before the timer runs out, without scaring them all off.

After every game its area appears somewhere else in a generated landscape of hills, streams, bridges, boulders
and woods.

Built with [three.js](https://threejs.org/), TypeScript and Vite. It runs in the browser; there is no server.

## Play

```sh
cd game
npm install
npm run dev      # open the printed URL
```

`npm run build` writes a static site to `game/dist/` that can be hosted anywhere. The `Flower hunt` GitHub
workflow tests every pull request and, on `main`, publishes the game to GitHub Pages (turn Pages on in the
repository settings with **GitHub Actions** as the source).

## Multiplayer

Multiplayer is hosted in a browser, so there is no game server to run. The start screen offers two kinds of game.

**Public game** (the default). Everyone who picks it plays together in public game 1, which always has 40
players: AI players fill the places humans do not take, so each human who joins replaces an AI player, and
each human who leaves is replaced by one. When 40 humans play, newcomers go to public game 2, and so on.
Players only meet players on the same build of the game: after an update, whoever loads the page plays the
new version with the others who did, while games on the old version play on until their players leave. (Pull
request previews are separate builds too.)

**Private game**: alone, or with friends.

1. Start a game and click **Invite friends** (bottom right). Copy the link.
2. Friends open the link, pick a name and skills, and click **Join game**.

The host's browser runs the game, including the AI players. Guests connect to the host peer to peer over
WebRTC ([PeerJS](https://peerjs.com/)), send their input 30 times a second, and receive the game state: all of
it when they join, then only what changed, 20 times a second (10 with more than 30 players, fewer when the
host's upload cannot keep up). The landscape is not sent: every browser generates it from the same seed. Up
to 12 players fit in a private game; if its host closes the tab, the game ends.

### Who hosts a public game

A public game is a well-known PeerJS id per build and game number; whoever holds the id hosts the game. The
first player to find it free takes it. Every guest reports its frame rate, whether its tab is visible, its
cores, device and connection type, and the host measures its round trip; from that the host ranks who would
host best next, and every guest knows that order. Then:

- The host hands over to the best guest when that guest has been clearly better (1.5 times the score) for
  about 15 seconds, at most once every 90 seconds; when the host's tab goes into the background (a hidden tab
  stops running the game, which would freeze it for everyone); and when the host closes the page.
- If the host disappears without handing over, the guest first in line takes over from its copy of the game,
  which holds everything needed to carry on (ids, AI personalities, who is who); the next in line waits a few
  seconds longer, in case the first is gone too. The others reconnect to the same id and keep their players,
  Prestige included.
- A guest that drops out keeps its place for 20 seconds, to come back.

Handing over pauses the game for about a second; taking over after a crash takes about 5 seconds (longer if
the signaling server has not yet noticed that the old host is gone).

The host sends every guest the changes: about 4 kB, 10 times a second, with 40 players. With many human guests
that needs a good upload (about 1.7 MB/s for 39 guests), which is why the host is chosen and replaced by how well
it keeps up.

### Signaling server

A signaling server introduces the browsers to each other; after that, traffic goes directly between them. By
default the free public PeerJS server is used. To use your own, run
[peerjs-server](https://github.com/peers/peerjs-server) (`npx peerjs --port 9000`) and either build with
`VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE` and `VITE_PEER_KEY`, or add
`?peerHost=…&peerPort=…&peerPath=…&peerSecure=…` to the page URL. Invite links keep these settings. For trying
out public games with few browsers, add `?publicSize=3` (2 to 100 players): such games are separate from the
normal ones.

PeerJS relays connections through its public TURN servers when two browsers cannot reach each other directly.

### Controls

| Key | Action |
| --- | --- |
| WASD | Move (arrow keys also turn the camera) |
| Mouse | Look around: click to lock the mouse, or drag. Wheel zooms |
| Shift | Sprint (Running skill), costs stamina |
| Space | Jump, about a meter high; costs a little stamina. On a keep-up field, the only way to touch a ball |
| E (hold) | Start a hunt or shoot at its totem, or borrow a catapult there; get a ball at a keep-up post; take a totem's quest; revive as a ghost (or take revenge at a judge totem); pick a flower; open or close a weapon shack, or a shop as a ghost |
| F or click | Attack with what you carry, raise the shield (hold to keep it up), or sling a stone (catapult), toward where the camera looks |
| Mouse up, or R / V | Look up (and down). Past level the camera stops sinking and tilts up, so you can aim up into the trees |
| Q | Sixth sense: a light beam marks the nearest flower. On a revenge: a compass to your killer. As a ghost: sense the way to a revival totem |
| T | Totem finding spell: pick any totem (cheaper) or a devil, angel or survival totem (1/2/3/5; 4 is friends), and a compass leads you to the nearest one for a while. As a ghost who can take revenge: the way to a judge totem |
| G | Sense your friends: whether they are in this game, and a compass to each of them (also T, then 4) |
| B | Rituals (keep still): call for a duel with anyone or friends only (1/2), or during a duel sense your opponent |
| M | Music on or off |
| N | Radio: the next song you own (Shift+N: the one before) |
| H / P | Manual (abilities, keys, the games and scoring; also on the start screen) / pause (pause only works when playing alone) |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| One game per arena | There are six hunt spots on the map, each with its own game. A flower totem (a stone pedestal with a basket of flowers on top), a ring on the ground show where they are (there is no light beam: you find them yourself, with the map). The ring and a band around the pedestal are green when free, pink while a hunt runs |
| Arenas in the world | Hunt areas are picked from the landscape: dry, not too steep, with bushes. There is no fence, and the flower totem is in the middle. After its hunt a spot moves 55 to 120 m away, keeping its distance from the other spots |
| No edge of the world | The map wraps around: walk off the east edge and you come back in from the west, and the same for north and south. Hills, streams and groves continue seamlessly across, and distances, fights, arrows, bot paths and both maps all take the short way around |
| Claiming an arena | Press E at the flower totem. It is free for all: there are no teams |
| Claimed until it ends or times out | A hunt lasts 90 s, ends early when no flowers are left, and stops when nobody has been in the hunt area for 15 s. The player who started it has no special role after that |
| Arenas stay open | Anyone can walk in during a hunt and pick flowers. Sprinting over a flower in the open tramples it |
| Rewards | Everyone earns 10 Prestige per flower they pick, whoever started the hunt |
| No killing in sports | Flower hunts have no contact between players. Fighting happens through the quest totems instead |
| Main skills: Sight, Sixth sense: quests, Running | 12 skill points to spend before playing. Sight sets how far you see flowers (and bush-hidden ones) and notice totems, Sixth sense the size and refill speed of the Sixth sense bar and the reach of its spells, Running sprint speed and stamina |
| Prestige visible on every player | Shown on name tags and the leaderboard |
| Death and the ghost walk | Anyone hit by a sword or an arrow becomes a ghost where they fell. Ghosts drift through the living, cannot pick or fight, and find their way (Sixth sense helps) to one of the revival totems (twelve on the usual map, so the nearest is about 40 m away); each has a few charges, and moves elsewhere when they run out. A revived player cannot be hit for 3 s |

## Pigeon shoot

| Rule | In the prototype |
| --- | --- |
| Arenas | There are six shoot spots on the map, each with a pigeon totem in the middle (a big pigeon on a perch, with a catapult leaning against it) and a blue ring, orange while a shoot runs (no light beam). They are much larger than flower hunt areas (34 to 42 m across the middle, against 20 to 26), because you shoot from a distance, and are picked where there are enough trees. After its shoot a spot moves to another patch of trees. Shoot areas may overlap the edge of a flower hunt area, but their markers stay apart |
| Starting and joining | Press E at the pigeon totem to start a 75 s shoot. Anyone without gear presses E there to borrow a catapult for a running shoot. The catapult goes back when you walk out of the area or the shoot ends |
| Pigeons | 18 pigeons sit on top of the tree crowns, up to two per tree. Sprinting within 10 m, walking within 3.5 m, a stone or arrow passing close, or a hit on a neighbour makes them fly up: usually to another tree in the area, but 30% leave for good |
| Catapult | Quick to draw (0.45 s, a shot a second). The stone flies in an arc and is at the height you aim for when it gets there. Stones are harmless to players: the sport stays a sport, and the bow stays a devil's weapon. A devil's bow can shoot pigeons too |
| Aiming | The heading is yours; look up to tilt the shot (a crosshair shows where it goes). When a pigeon is close to your line of aim, the shot goes to its height (where a flying one will be by then) |
| Rewards | 10 Prestige for a pigeon in a tree, 20 for one in flight, to whoever hits it |
| Main skills: Ranged attack, Sneaking, Sight | **Sight** sets how far away you can make out a pigeon among the leaves (14 m plus 3 m per rank; one in flight is always easy to see). There are no Ranged attack or Sneaking skills yet: aiming is up to you, and sneaking means walking slowly instead of sprinting |
| Interference | Sprint through the trees to scare the pigeons off, or shoot them first |

## Keep-up

A second sport game, next to the flower hunts. Six keep-up fields stand on open grass (as many as hunt and shoot spots), each marked by a post
with a beach ball on top: violet when free, magenta while balls are in the air.

| Rule | In the prototype |
| --- | --- |
| Get a ball | Press E at the post. It tosses a ball up, to come down just in front of you; jump into it to serve it. The first touch pays nothing yet |
| Jump to touch | You only touch a ball by jumping into it (Space, about a meter high, a little stamina). Standing, it falls past you. One ball per jump |
| Touch | A ball you touch flies off toward where you face. On a keep-up field your character faces where the camera looks, so the mouse aims |
| Too far to catch yourself | Every touch sends the ball about 12 m in an arc of under 2 s. Whoever touched it last cannot touch it again, so you always need someone else |
| Bounces scatter | A bounce veers up to about 23° off where you face and flies 8 to 16 m, so the catcher has to read it and run |
| Catch | Pays the passer and the catcher the same: 10 Prestige each, ×2 for the second catch in a row, then ×3 at most. Each ball keeps its own streak |
| Several balls | The post hands out a ball every 1.2 s, so a crowd can keep several up at once. Two players can manage one, maybe two |
| Reserve | A post holds 12 balls. A ball that touches the ground is gone. When the last one is down, the post moves somewhere else, with a fresh 12 |
| Arenas stay open | Anyone except the last toucher may catch, including passers-by, and a devil can cut the catcher down |
| No landing mark | Nothing marks where a ball comes down: you read its flight. Each ball casts a shadow straight below it |

Bots play it too. The balls in the air are shared out among the bots on the field: the one coming down first
goes to the nearest bot, the next to the nearest of the others, and so on. A bot runs to where its ball comes
down, turns toward whoever stands about a pass away, and jumps a little late: at about the last moment a jump still
meets the ball, so it touches the ball low. A human who jumps in time meets it higher up and steals the catch. With more than two bots they compete: a bot without a ball races
another for one half the time, and otherwise plays for the return, a pass away from where a ball will be
caught. They get another ball from the post while there are fewer than one per two players. Bots never wait for
a human: a human who gets to the ball or the post first simply plays it. Bots misjudge where a ball lands by up
to about a meter and a half (less with good Sight, more when careless), and correct much of that as it comes
down: they catch nearly every ball, but now and then one gets past them. Keep-up needs company, so bots rarely start at an empty field; a human at a field draws
them in. The numbers live in the keep-up section at the top of `src/sim/sim.ts`.

## Totems and fights

Everyone carries a weapon, a sword or a bow (every other player gets each), from the start and again after every
revival. Anyone can kill anyone, but a kill only pays during a quest that rewards it. The sword combo is a slash from the right (raised for 0.4 s: the telegraph), a quicker backhand from the left, then an overhead finisher with more reach; each strike lunges forward. The bow takes 1 s to draw, and its arrow flies in an arc under gravity, lobbed to come down at the distance of whoever is closest to your aim. Arrows can sail over heads and stop at trees, boulders and the ground. A borrowed catapult takes the weapon's place until it goes back. Weapon shacks sell others and the shield (see below).

| Totem | What it does |
| --- | --- |
| Devil (red) | Press E for a 60 s quest in which every kill pays 40 Prestige. Devils wear little red horns |
| Angel (gold) | Press E for a 60 s quest in which every devil you kill pays 60 Prestige. Angels wear a halo |
| Survival (orange) | Press E to call for a survival: 15 s later, everyone within 6 m without a quest must stay alive for 5 minutes (see Survival) |
| Revival (cyan) | Only ghosts see it. A ghost presses E to come back. It has a few charges (the orbs circling it) and moves elsewhere when they run out |
| Judge (black robe, white wig, scales) | Only ghosts see it. A ghost who can take revenge comes back to life here (see Revenge). Two on the map, half the devil totems; no charges: it never runs out or moves |

### Revenge

Revenge is only reachable from the ghost world. Whoever kills you, a ghost can go to a judge totem instead of a
revival totem (T senses the way, for 8) and press E there: it comes back to life with a 5 minute revenge quest on
its killer, with a first 8 s glimpse of where they are. After that, Q (Sixth sense, 4) shows a compass to the
killer for 8 s. Killing the killer pays 250 Prestige; nobody else counts. The killer gets no revenge for that
kill (a later kill is a fresh one). The chance is gone when the ghost comes back at a revival totem, or when the
killer leaves; losing a duel gives none, since both agreed to it. Avengers wear the red headband, like duelists.
Bots take revenge too: a ghost bot rolls once per death whether it wants it (fighters most), then heads for a judge
totem it knows or senses the way to one, and on the revenge only goes after its killer, sensing them when the trail
goes cold. The numbers live in the "revenge" block at the top of `src/sim/sim.ts`.

### Survival

A survival is a quest for a group. Someone presses E at a survival totem, which starts a 15 s gathering: a ring
shows around the totem, it is seen from three times as far as a totem, and bots within 70 m hear the call. When
the countdown runs out, everyone alive and without a quest within 6 m of the totem is in the group (nobody: it
fizzles), and the totem moves elsewhere for 120 s. For 5 minutes every member alive earns 10 Prestige every 10 s
(300 for lasting it out); dying puts you out, the others carry on. Anyone outside the group who kills a member
gets a 120 bounty, with or without a quest (a devil gets its kill on top); killing a groupmate pays nothing.
Survivors carry a little orange flame, and at the start and every 45 s they light up for 6 s: a beam of light
over them and a compass and map ring for everyone else, so they can be hunted. A survival totem is a quest totem
for the finding spell (T, then 5).

Bots join a gathering they notice (guardians most), and on a survival they stick together: a human member leads
if there is one, otherwise one bot; the others follow and fight off anyone within 12 m, holding back attacks
when a groupmate is in the line of fire and getting out of their groupmates' way. A cautious leader moves 45 m
away after every light-up and lies low in a bush; a bold one gathers flowers. Bots outside the group put
survivors first, and form **gangs** (`AIDirector.gangs`): bots within 100 m of where the survivors were last
seen roll once to join (fighters most) until the gang outnumbers the group by one. What one member sees, the
gang knows. The gang waits at a rally point 28 m from the survivors and attacks when it outnumbers them there
(or after 90 s, if it at least matches them), and regroups when it is outnumbered. The numbers live in the
"survival" block at the top of `src/sim/sim.ts` and at the top of `src/sim/ai.ts`.

### Duels

A duel starts with a ritual instead of a totem: press **B** and keep still for 3 s (moving, attacking or being hit
breaks it off). Rituals cost Sixth sense, paid when you start one: 3 for the duel ritual, 4 for the compass ritual. You then look for a duel. When someone else does too, wherever they are, both of you get a sword and a
duel of 10 minutes. **Friends only** limits the match to your friends who also look for a duel. Whoever kills the other
takes 150 Prestige from them, so a duel is zero sum (coins are not touched). The duel starts with a glimpse of where
the opponent is. After that, the compass ritual (keep still for 2 s) shows them for only 3 s. Nobody wins when time
runs out, or when a third player kills a duelist. Duelists wear a red headband. A duel is no quest: it runs in
the background (`Player.duel`, next to `Player.quest`), so you can call for one during a quest, and take quests,
join a survival or borrow a catapult during one; your weapon (or a lent sword) comes back when the catapult goes back. A kill can pay
both the stake and a quest's reward. Bots keep it simple: in a duel they take on nothing else. Who a friends-only seeker
accepts stays on the host and is not sent to guests. Bots call for duels now and then, answer open calls, and only
see their opponent within 60 m: further away they use the compass ritual like a human. The numbers live in the
"rituals and duels" block at the top of `src/sim/sim.ts`.

### Finding totems

Totems (like the game spots) have no light beams, and nothing on the screen tells you where they are: finding one is a small celebration
(a chime, sparkles and a "You found a devil totem!"). You notice a totem within 28 m plus 2 m per Sight rank, and
from then on it is on your map, where you last saw it, until you come back and find it gone.

Sixth sense is a bar, like stamina (8 plus 1 per rank, refilling 0.3 plus 0.05 per rank per second). Sensing a flower
(Q) costs 5. The totem finding spell (T) costs 5 for any quest totem or 8 for a devil or angel totem, and shows a
compass to the nearest one for 30 s plus 3 s per rank; it ends when you are within 8 m, and moves on to the next
one if someone takes yours first. A ghost senses the way to a revival totem for 4. Sensing your friends (G) costs 3
and shows a compass to each friend in the game, and a ring around them on the map, for 20 s plus 2 s per rank. The
numbers live in `src/sim/skills.ts`.

### Friends

Every browser makes a friend code (a UUID) the first time the game starts and keeps it in `localStorage`, along
with the list of friends' codes you added (under **Friends** on the start screen). Friendship is one way: adding
someone's code lets you sense them. Their code never goes over the network: a player joins with a tag, a hash of
their code, and sensing sends the tags of your friends. So seeing a player in a game is not enough to friend them;
you need the code they gave you. Clearing the site's data makes a new code. See `src/friends.ts`.

A devil or angel totem moves somewhere else when its quest is taken and returns 15 s later. Quests end when the
time runs out, or when you are killed. The numbers live at the top of `src/sim/sim.ts`.

### Revival totems and their charges

Two numbers set the revival totems, each for its own goal:

- **How many**: the map's area. A ghost should have one about 40 m away (`REVIVE_DISTANCE`), and a ghost at a
  random spot is about 0.44 · √(area / count) from the nearest, so the usual 320 × 320 m map has twelve.
- **How many charges** a totem gets when it appears: the crowd. A totem moves elsewhere when its charges run out.
  The number of ghosts (averaged over 45 s) divided by the number of revival totems is about how many ghosts walk to
  one totem during one ghost's walk, so a new totem gets ceil(K · ghosts / totems) charges, at least one. The aim
  is that a ghost walks to 1 or 2 totems before it comes back (some it heads for are used up before it gets there).
  K (`REVIVE_CHARGE_FACTOR`, now 12) is tuned with `npm run tune:revive`, which plays bot games of 10, 30 and 60 bots
  for a range of K and prints the totems walked to per revival (`TUNE_K` and `TUNE_BOTS` pick others). It takes about
  10 minutes; rerun it when ghost speed, the map or the bots' choice of totem change. A quicker check of one 40-bot
  game is part of the normal tests.

The orbs circling a revival totem show its charges.

## Weapon shacks and the shield

| Rule | Detail |
| --- | --- |
| Shacks only for the living | Three small huts with orange roofs (more with big crowds) stand on the map for good; only the living see them, on the minimap and the Tab map too (an orange house). They are solid. Walk up to one and press E to open its rack |
| One thing at a time | What you buy takes the place of what you carry, and is yours until you die: coming back to life, you have your own sword or bow again. A duel's sword or a borrowed catapult stays in hand until it goes back, then you hold what you bought |
| Dropped weapons | When someone dies, the weapon they carry has a 50% chance (`WEAPON_SURVIVAL`) to drop where they fell; otherwise it breaks. Anyone alive picks it up with E, and what they carried is left in its place. It is gone after 60 s. Something lent (a duel's sword, a catapult) never drops. Empty-handed bots pick up a usable weapon within 30 m |
| What they sell (`src/sim/weapons.ts`) | Sword 20 and bow 20 coins; spear 50 (one long, narrow thrust, 3.6 m); great axe 70 (a slow, wide sweep that hits everyone around); longbow 70 (1.5 s draw, faster arrows up to 70 m); crossbow 60 (0.35 s to shoot, a fast flat bolt up to 35 m, 3 s between shots); shield 50 |
| The shield | F raises it, holding F keeps it up. While it is up it stops blades and arrows from the front (half-angle 1.3 rad), and you move at 45% speed. Raising it into someone, or walking into them with it up (0.6 m edge to edge), knocks their weapon away: they carry nothing until they buy one or die. A shield cannot kill. Disarming a duelist ends the duel with no winner. An angel who disarms a devil is paid as for a kill (+60) |
| Bots arm too | Once per life a bot with no quest, three times the price in coins and a shack within 60 m may buy a weapon its role likes (fighters: spear, axe, longbow, crossbow; guardians: mostly the shield; builders: shield or crossbow). A disarmed bot walks to the nearest shack and buys what it can pay for. Shield bots raise it within 4 m of their target and walk into them |

## Shops and clothes

| Rule | In the prototype |
| --- | --- |
| Coins | Every Prestige point earned also pays one coin. Prestige is the score; coins are what you spend |
| Shops only for the dead | Four violet market stalls (more with big crowds) stand on the map, but only ghosts can see them, on the minimap and the Tab map too. Walk up to one and press E to open its inventory; E or Esc closes it, and so does walking away. The mouse is freed so you can click |
| Only for looks | 28 items in five slots: hats, faces (glasses, masks, a mustache), necks, backs (capes, a backpack, wings) and feet. One item per slot is worn, everyone sees it, and nothing changes how you play. Buying an item puts it on; at a shop you can swap between what you own |
| Prices grow exponentially | 25 coins for a ★ item, doubling with every ★ up to 1600 for ★★★★★★★ (`PRICE_BASE`, `PRICE_TIER_GROWTH`), and every item you own makes the next one 20% dearer (`PRICE_OWNED_GROWTH`, in `src/sim/cosmetics.ts`) |
| Songs for the radio | The shop's ♪ Music tab sells five more background songs (`src/sim/tracks.ts`): Moonlit waltz ★★, Sea shanty ★★★, Pixel march ★★★★, Lazy bossa ★★★★★ and Ghost choir ★★★★★★, priced like clothes and counting as owned items. The Meadow song is free. A song you buy starts playing, and N switches your radio between the songs you own during play. The radio is yours alone: it is not sent to other players, and the station is remembered in the browser. Each song keeps the three moods (calm, hunt, urgent) |
| Kept between games | Your coins, clothes and songs are saved in the browser (`localStorage`), and a guest brings theirs to a friend's game. There is no server, so this is trusted, not checked |
| Bots shop too | A ghost bot with coins to spare and a shop roughly on its way back (at most 30 m out of its way) buys something it does not have, preferably for a free slot, before it walks to a revival totem |

## AI players

Because there is only one human tester, the game adds AI players (`src/sim/ai.ts`) that play by the same
rules: they only know flowers and totems they have seen or sensed (they cast the totem finding spell too), they use the same speeds, stamina and abilities, and
they act only through the same input a keyboard produces.

Everyone plays for themselves, and a bot never waits around: it always heads for the closest way to earn
Prestige, which is a running flower hunt, a free hunt spot to start, a pigeon shoot to start or join, or a devil or
angel totem. Each bot has a role
that makes its favourite count as closer (`ROLE_PREFERENCE` in `src/sim/ai.ts`). A **fighter** walks a bit further
for a devil totem, a **guardian** for an angel totem, and a **builder** for flowers, but none of them walks across
the map for it when something else is much nearer. Bots in a hunt stick with it until it is nearly picked clean.

Bram (guardian) is a steady all-rounder, Ilse (fighter) is a fast runner, Joost (guardian) relies on Sixth sense
and has quick reflexes, Noor (builder) has sharp eyes and slow legs, Fenna (builder) is a careful searcher,
and Tijs (fighter) is a careless sprinter who tramples flowers. With a sword they close in and swing, with a bow
they keep their distance and lead their shots, on an angel's quest they go after devils; with nobody to fight they
gather flowers meanwhile. Without a quest they fight nobody, and may hide from a devil or an avenger out for them. As
ghosts they head for a revival totem they know, sensing the way when they know none nearby, or come back for revenge (see Revenge). A fighter casts the finding spell for a devil totem, a guardian for an angel totem once there are devils, and a builder now and then for any.

The number of AI players is chosen on the start screen, up to 100. Bigger crowds get more hunt spots and
totems, and bots prefer quiet places: every other player at or headed for a spot makes it count as further
away, so a very near hunt still wins but a deserted one beats a popular one at a similar distance.

At a pigeon shoot, a bot borrows a catapult, picks a pigeon it can see, and walks (never sprints, unless it is
careless) to a spot 8 to 13 m away with no tree trunk in the way. It leads pigeons in flight, follows the ones that
fly out of reach, and walks among the trees when it sees none. Its aim is a little off on each shot, more so at a
bird in flight.

## Code layout

- `src/sim/`: the game rules and AI, with no rendering, so they run headless in tests.
  - `sim.ts`: players, movement, picking, trampling, the hunt and shoot spots, pigeons, totems, quests and combat.
  - `ai.ts`: bot brains and the director that runs them.
  - `cosmetics.ts`: the clothes and accessories, their prices, and cleaning up a stored wardrobe.
  - `skills.ts`: skill budget and what each rank does. Tuning numbers live here and at the top of `sim.ts`.
  - `world.ts`: the generated landscape (height map, streams, bridges, props, all tiling seamlessly around the wrap-around map) and picking hunt areas.
  - `nav.ts`: A* path finding for AI players.
  - `roster.ts`: the AI players.
- `src/render/view.ts`: three.js scene. Flowers are drawn only if your character can perceive them, shops only while you are a ghost.
- `src/render/cosmetics.ts`: the 3D models of the clothes, and the item pictures in the shop.
- `src/friends.ts`: your friend code, your friends, and the tags the game knows players by.
- `src/shop.ts`, `src/wardrobe.ts`: the shop's inventory panel, and saving coins and clothes in the browser.
- `src/sim/weapons.ts`, `src/shack.ts`, `src/render/weapons.ts`: the weapons and shield, the weapon shack's rack, and the weapon models.
- `src/net.ts`: browser-hosted multiplayer over WebRTC.
- `src/audio.ts`: generated music and sound effects (Web Audio, no audio files). Each song is a style (chords, scale, instruments, drum patterns); the music speeds up and adds drums during a hunt, and gets more urgent in the last 15 seconds of your own hunt.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`, `test/pigeons.test.ts`, `test/shop.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Directional combat, wounds, the wider world, the Ranged attack and Sneaking skills, and the other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
