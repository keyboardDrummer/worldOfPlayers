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

Multiplayer is hosted in a browser, so there is no game server to run.

1. Start a game and click **Invite friends** (bottom right). Copy the link.
2. Friends open the link, pick a name and skills, and click **Join game**.

The host's browser runs the game, including the AI players. Guests connect to the host peer to peer over
WebRTC ([PeerJS](https://peerjs.com/)), send their input 30 times a second, and receive the game state 20 times a
second. The landscape is not sent: every browser generates it from the same seed. If the host closes the tab,
the game ends for everyone. Up to 12 players fit in one game.

A signaling server introduces the browsers to each other; after that, traffic goes directly between them. By
default the free public PeerJS server is used. To use your own, run
[peerjs-server](https://github.com/peers/peerjs-server) (`npx peerjs --port 9000`) and either build with
`VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE` and `VITE_PEER_KEY`, or add
`?peerHost=…&peerPort=…&peerPath=…&peerSecure=…` to the page URL. Invite links keep these settings.

Players on very strict networks may need a TURN server, which this prototype does not configure.

### Controls

| Key | Action |
| --- | --- |
| WASD | Move (arrow keys also turn the camera) |
| Mouse | Look around: click to lock the mouse, or drag. Wheel zooms |
| Shift | Sprint (Running skill), costs stamina |
| Space | Jump, about a meter high; costs a little stamina. On a keep-up field, the only way to touch a ball |
| E (hold) | Start a hunt or shoot at its totem, or borrow a catapult there; get a ball at a keep-up post; take a totem's quest; revive as a ghost; pick a flower; open or close a shop as a ghost |
| F or click | Attack (sword or bow), sling a stone (catapult) or raise the shield, toward where the camera looks; hold to keep the shield up |
| Mouse up, or R / V | Look up (and down). Past level the camera stops sinking and tilts up, so you can aim up into the trees |
| Q | Sixth sense: a light beam marks the nearest flower |
| M | Music on or off |
| H / P | Help / pause (pause only works when playing alone) |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| One game per arena | There are six hunt spots on the map, each with its own game. A flower totem (a stone pedestal with a basket of flowers on top), a ring on the ground and a light beam show where they are. The beam, the ring and a band around the pedestal are green when free, pink while a hunt runs |
| Arenas in the world | Hunt areas are picked from the landscape: dry, not too steep, with bushes. There is no fence, and the flower totem is in the middle. After its hunt a spot moves 55 to 120 m away, keeping its distance from the other spots |
| No edge of the world | The map wraps around: walk off the east edge and you come back in from the west, and the same for north and south. Hills, streams and groves continue seamlessly across, and distances, fights, arrows, bot paths and both maps all take the short way around |
| Claiming an arena | Press E at the flower totem. It is free for all: there are no teams |
| Claimed until it ends or times out | A hunt lasts 90 s, ends early when no flowers are left, and stops when nobody has been in the hunt area for 15 s. The player who started it has no special role after that |
| Arenas stay open | Anyone can walk in during a hunt and pick flowers. Sprinting over a flower in the open tramples it |
| Rewards | Everyone earns 10 Prestige per flower they pick, whoever started the hunt |
| No killing in sports | Flower hunts have no contact between players. Fighting happens through the quest totems instead |
| Main skills: Sight, Sixth sense: quests, Running | 12 skill points to spend before playing. Sight sets how far you see flowers (and bush-hidden ones), Sixth sense the range and recharge of the flower sense, Running sprint speed and stamina |
| Prestige visible on every player | Shown on name tags and the leaderboard |
| Death and the ghost walk | Anyone hit by a sword or an arrow becomes a ghost where they fell. Ghosts drift through the living, cannot pick or fight, and walk to one of the revival totems (five, more with big crowds); each one moves elsewhere after use. A revived player cannot be hit for 3 s |

## Pigeon shoot

| Rule | In the prototype |
| --- | --- |
| Arenas | There are six shoot spots on the map, each with a pigeon totem in the middle (a big pigeon on a perch, with a catapult leaning against it) and a blue light beam, orange while a shoot runs. They are much larger than flower hunt areas (34 to 42 m across the middle, against 20 to 26), because you shoot from a distance, and are picked where there are enough trees. After its shoot a spot moves to another patch of trees. Shoot areas may overlap the edge of a flower hunt area, but their markers stay apart |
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

| Totem | What it does |
| --- | --- |
| Devil (red) | Press E for a sword or a bow (at random) and a 60 s quest to kill players: 40 Prestige per kill. The sword combo is a slash from the right (raised for 0.4 s: the telegraph), a quicker backhand from the left, then an overhead finisher with more reach; each strike lunges forward. The bow takes 1 s to draw, and its arrow flies in an arc under gravity, lobbed to come down at the distance of whoever is closest to your aim. Arrows can sail over heads and stop at trees, boulders and the ground |
| Angel (gold) | Press E for a shield, 30% more speed and a 60 s quest to disarm the armed: 60 Prestige each, with a celebration. Tapping raises the shield over your front for 0.3 s (then 0.9 s before you can raise it again); holding keeps it up, but you walk at normal speed behind it. A sword that lands on it disarms its owner, and raising it right into someone armed disarms them too. A shield raised too early is down again when the blade lands |
| Revival (cyan) | A ghost presses E to come back |

A devil or angel totem moves somewhere else when its quest is taken and returns 30 s later. Quests end when the
time runs out, or when you are disarmed or killed. The numbers live at the top of `src/sim/sim.ts`.

## Shops and clothes

| Rule | In the prototype |
| --- | --- |
| Coins | Every Prestige point earned also pays one coin. Prestige is the score; coins are what you spend |
| Shops only for the dead | Four violet market stalls (more with big crowds) stand on the map, but only ghosts can see them, on the minimap and the Tab map too. Walk up to one and press E to open its inventory; E or Esc closes it, and so does walking away. The mouse is freed so you can click |
| Only for looks | 28 items in five slots: hats, faces (glasses, masks, a mustache), necks, backs (capes, a backpack, wings) and feet. One item per slot is worn, everyone sees it, and nothing changes how you play. Buying an item puts it on; at a shop you can swap between what you own |
| Prices grow exponentially | 25 coins for a ★ item, doubling with every ★ up to 1600 for ★★★★★★★ (`PRICE_BASE`, `PRICE_TIER_GROWTH`), and every item you own makes the next one 20% dearer (`PRICE_OWNED_GROWTH`, in `src/sim/cosmetics.ts`) |
| Kept between games | Your coins and clothes are saved in the browser (`localStorage`), and a guest brings theirs to a friend's game. There is no server, so this is trusted, not checked |
| Bots shop too | A ghost bot with coins to spare and a shop roughly on its way back (at most 30 m out of its way) buys something it does not have, preferably for a free slot, before it walks to a revival totem |

## AI players

Because there is only one human tester, the game adds AI players (`src/sim/ai.ts`) that play by the same
rules: they only know flowers they have seen or sensed, they use the same speeds, stamina and abilities, and
they act only through the same input a keyboard produces.

Everyone plays for themselves, and a bot never waits around: it always heads for the closest way to earn
Prestige, which is a running flower hunt, a free hunt spot to start, a pigeon shoot to start or join, or a devil or
angel totem. Each bot has a role
that makes its favourite count as closer (`ROLE_PREFERENCE` in `src/sim/ai.ts`). A **fighter** walks a bit further
for a devil totem, a **guardian** for an angel totem, and a **builder** for flowers, but none of them walks across
the map for it when something else is much nearer. Bots in a hunt stick with it until it is nearly picked clean.

Bram (guardian) is a steady all-rounder, Ilse (fighter) is a fast runner, Joost (guardian) relies on Sixth sense
and has quick shield reflexes, Noor (builder) has sharp eyes and slow legs, Fenna (builder) is a careful searcher,
and Tijs (fighter) is a careless sprinter who tramples flowers. With a sword they close in and swing, with a bow
they keep their distance and lead their shots, with a shield they go after armed players, closing the last few meters behind a raised shield; with nobody to fight they
gather flowers meanwhile. Their blocks are not perfect: each attack gets one roll against their reflexes. As
ghosts they walk to the nearest revival totem.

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
- `src/shop.ts`, `src/wardrobe.ts`: the shop's inventory panel, and saving coins and clothes in the browser.
- `src/net.ts`: browser-hosted multiplayer over WebRTC.
- `src/audio.ts`: generated music and sound effects (Web Audio, no audio files). The music speeds up and adds drums during a hunt, and gets more urgent in the last 15 seconds of your own hunt.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`, `test/pigeons.test.ts`, `test/shop.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Directional combat, wounds, the wider world, the Ranged attack and Sneaking skills, and the other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
