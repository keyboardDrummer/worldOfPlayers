# Flower hunt and Pigeon shoot prototype

A playable 3D prototype of the first two sport games in the [design doc](../docs/game-design.md#sport-games):

- **Flower hunt**. Flowers grow in blooms that travel over the map. Nothing marks a bloom but its flowers:
  find one, for instance by watching where others pick, and stay with it.
- **Pigeon shoot**. A flock of pigeons sits in the trees of a large wooded area; a hit or a near miss scatters it, so hunt together and let go at the same moment
  before the timer runs out, without scaring them all off. With a melee weapon (a blade or the shield) you cannot play.

After every flock its area appears somewhere else in a generated landscape of hills, streams, bridges, boulders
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

Both are played in a **zone** (see [Zones](#zones)): start (shown to players as **Meadows**), average (**Midland**) or warzone (**Frozen Hell**). Each zone is a separate world with
its own public games.

**Public game** (the default). Everyone who picks the same zone plays together in its public game 1, which always has 40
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
While the host's tab is in the background the game stands still, and the guests see that it is paused.

### Who hosts a public game

A public game is a well-known PeerJS id per build, zone and game number; whoever holds the id hosts the game. The
first player to find it free takes it. Every guest reports its frame rate, whether its tab is visible, its
cores, device and connection type, and the host measures its round trip; from that the host ranks who would
host best next, and every guest knows that order. Then:

- The host hands over to the best guest when that guest has been clearly better (1.5 times the score) for
  about 15 seconds, at most once every 90 seconds; when the host's tab goes into the background (a hidden tab
  stops running the game, which would freeze it for everyone); and when the host closes the page.
- If the host disappears without handing over, the guest first in line takes over from its copy of the game,
  which holds everything needed to carry on (ids, AI personalities, who is who); the next in line waits a few
  seconds longer, in case the first is gone too. The others reconnect to the same id and keep their players,
  coins included.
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

### Zones

The three zones of the [designer guide](../designerGuide.md#zones) are separate games for now, not parts of one map.
`src/sim/zones.ts` holds everything that differs in the rules, `src/render/zoneLooks.ts` what it looks like:

| | Start | Average | Warzone |
| --- | --- | --- | --- |
| Look | A bright spring day: blossom, petals, clouds | A desert cut by deep canyons, with green oases of acacias and palms, cacti and pillars of red rock | A frozen forest: fog, snow, ice crystals and rivers of lava |
| Flower blooms / pigeon shoots / keep-up fields / hidden crowns | 3 / 3 / 3 / 2 | 1 / 1 / 3 / 4 | 1 / 1 / 1 / 4 |
| Devil / angel / survival totems | none | 1 / 1 / 1 | 5 (for packs) / 0 / 1 |
| Solo safe games pay (flower hunt, pigeon shoot) | ×1 | ×1.5 | ×3 |
| Herds of deer | 2 | 2 | 1 |
| Cooperative and competitive safe games pay (keep-up, herding, hidden crown, mushrooms) | ×1 | ×1.5 (the hidden crown is risky there: ×1) | ×2.5 (the hidden crown: ×2) |
| A pickpocket takes | ×1 | ×1 | ×2 |
| Whoever takes a crown from someone also takes what it paid them (`riskyCrowns`) | no | yes | yes |
| Bots pick pockets (`thieves`) | a little (0.35) | sometimes (0.5) | often (1) |
| Dangerous games pay | ×1 | ×1 | ×2 |
| Bots call for duels | no, but they answer a human | now and then | often |
| Nearest revival totem (on average) | 28 m | 40 m | 58 m |
| Land | Gentle hills, few trees | As usual | Steeper, dense woods, few bridges |

The zone is part of the world (`World.zone`), and the host tells its guests which one it is, so everyone generates the same
landscape. Attacks, stealing and duels work the same in every zone. A neutral shack stands somewhere
of each kind that no player or bot has built; it goes once one is built, and comes back when the last of those is brought down.
The start zone is a smaller map, 260 × 260 m instead of 320 × 320 m, with three blooms, three pigeon shoots, three keep-up fields and two hidden crowns.

### Controls

| Key | Action |
| --- | --- |
| WASD | Move (arrow keys also turn the camera) |
| Mouse | Look around: click to lock the mouse, or drag. Wheel zooms |
| Shift | Sprint (Running skill), costs stamina |
| Space | Jump, about a meter high; costs no stamina. On a keep-up field, the only way to touch a ball |
| E (hold) | Start a shoot at its totem; get a ball at a keep-up post; take a totem's quest; revive as a ghost (or take revenge at a judge totem); pick a flower; while sneaking right behind someone, pick their pocket; open or close a shack, or a shop as a ghost |
| X | Get on the bike next to you (or on its back, if someone drives it), or up the ladder of a zeppelin; or off it |
| F or click | Attack with what you carry, raise the shield (hold to keep it up), or sling a stone (the slingshot), toward where the camera looks |
| Right mouse button (hold) | Hold up the shield: the only way with a sword and shield |
| Mouse up, or R / V | Look up (and down). Past level the camera stops sinking and tilts up, so you can aim up into the trees |
| Q | Sixth sense: a light beam marks the nearest flower. On a revenge: a compass to your killer. As a ghost: sense the way to a revival totem |
| T | Totem finding spell: pick any totem (cheaper) or a devil, angel or survival totem (1/2/3/5; 4 is friends), and a compass leads you to the nearest one for a while. As a ghost who can take revenge: the way to a judge totem |
| G | Sense your friends: whether they are in this game, and a compass to each of them (also T, then 4) |
| B | Rituals (keep still): call for a duel with anyone or friends only (1/2), or during a duel sense your opponent; find the nearest devil, or the nearest bloom |
| Y | Close to a storm: your kite up or down. One pulls a light storm along, a big storm takes four on one side |
| J | Contracts: take one that hangs here, or make one to protect or kill |
| Z | Build (1 to 9: shacks, a waypoint, a teleporter, a monument, a town square): then F or click places it, the wheel or Z turns it, X cancels |
| M | Music on or off |
| N | Radio: the next song you own (Shift+N: the one before) |
| K | Debug mode on or off (only in your own private game or a playtest): shows the middle and the edge of each flower bloom (and on the map also where it is headed), every deer with a beam above it, red when it is cornered, every mushroom with a purple beam above it, every hidden crown with a gold beam (pink while someone wears it), and every pigeon, Sight or not, with a marker over it that shows through the leaves (yellow sitting, orange landing, blue up in the sky), also on the map |
| H / P | Manual (abilities, keys, the games and scoring; also on the start screen) / pause (pause only works when playing alone) |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| Blooms | Flower hunt has no arena, totem or timer. Flowers grow in blooms (six on the usual map): circles of 20 m radius that travel at 1.5 m/s from one dry place with bushes to the next, 60 to 140 m away. They repel each other: one that comes within 45 m of another (between their middles) turns away, so they never overlap. They are not on the map and have no ring: only their flowers show where they are |
| Flowers | Flowers only grow on the ground the front edge of a bloom has just reached: one every 0.9 s, in a bush whenever the edge reaches one (about a third of them), however many players are in it. Picked and trampled flowers do not grow back, and flowers the bloom leaves behind wither. A bloom nobody picks in has about 23 flowers |
| Watching others pays | Whoever is picking shows where a bloom is. Following them earns you flowers, and costs them little while there are at most four or five of you |
| Crowded blooms | A bloom grows enough for four to five players. More of them share the same flowers: with bots, each earns about 220 coins a minute with 5 players, 140 with 8 and 110 with 10 (×1) |
| No edge of the world | The map wraps around: walk off the east edge and you come back in from the west, and the same for north and south. Hills, streams and groves continue seamlessly across, and distances, fights, arrows, bot paths and both maps all take the short way around |
| Bloom finding ritual | B, then the last number: keep still for 3 s (6 Sixth sense), and a compass points to the middle of the nearest bloom for 10 s, following it as it moves. Anyone can do it, any time. Bots do not use it |
| Flower finding ritual | B, then the number after Find a bloom: keep still for 3 s (5 Sixth sense); for 15 s a compass and a beam lead to the nearest flower, however far, and on to the next when it is gone. Bots do not use it |
| Open to all | Anyone can pick, with nothing to start. Sprinting over a flower in the open tramples it |
| Rewards | 20 coins per flower you pick, which takes 2 s |
| No killing in sports | Picking flowers has no contact between players. Fighting happens through the quest totems instead |
| Main skills: Sight, Sixth sense: quests, Running | 12 skill points to spend before playing. Sight sets how far you see flowers (and bush-hidden ones) and notice totems, Sixth sense the size and refill speed of the Sixth sense bar and the reach of its spells, Running sprint speed and stamina |
| Coins visible on every player | Shown on name tags and the leaderboard |
| Death and the ghost walk | Anyone hit by a sword or an arrow becomes a ghost where they fell. Ghosts drift through the living, cannot pick or fight, and find their way (Sixth sense helps) to one of the revival totems (twelve on the usual map, so the nearest is about 40 m away); each has a few charges, and moves elsewhere when they run out. A revived player cannot be hit for 3 s |

## Hidden crown

| Topic | What it does |
| --- | --- |
| Idea | One player hides with a crown, the others look for them, anywhere on the map. The rules and numbers are in `src/sim/crown.ts` |
| Taking it | E at the crown, on the ground or on the head of someone you see. For 8 s nobody can see you: a head start |
| Pay | 20 coins every 2 s while someone else is within 45 m of the wearer, double with one of them within 6 m. Nothing during the head start |
| Glint and dash | After 8 s, and then sooner each time (down to every 4 s), everyone sees the wearer for 1.5 s, and the map and compass keep showing where that was. Then nobody sees them for 1.5 s: time to dash somewhere else |
| Moving | There is no area to stay in: the wearer can go anywhere. They sneak at 90% of walking speed (others: 80%) and otherwise go at 85% of the usual speeds. More than 8 s within 5 m of one place pays nothing until they move on |
| Finding | The usual sneaking rules, but quicker: keep looking right at where they are for 1.5 s |
| Losing it | Getting on a bike or dying drops it. From when it is first taken it lasts 5 minutes, however often it is stolen. Then it disappears, and 8 s later a new one comes up elsewhere, at least 50 m from every living player if there is room |
| Bots | Know only what they see. Seekers fan out and circle bush after bush, always moving, and run to a glint. With the crown they dash far away while unseen, run from whoever sees them, and keep slipping from bush to bush |
| Playtest | `Hidden crown` in the Playtests menu starts you about 30 m from a crown, with seven bots further off on all sides |

## Pigeon shoot

| Rule | In the prototype |
| --- | --- |
| Flocks | Three flocks of pigeons at a time on the usual map (zones set their own number), each in a large wooded area: a radius of 34 to 42 m, against 20 for a bloom, because you shoot from a distance. No totem and no start: a flock lands by itself, and the area shows as a faint orange ring and on the map only while a flock is there |
| Coming and going | A flock stays about 3 minutes (`FLOCK_STAY`, give or take a quarter), then flies off. Once it is gone, or wiped out, the next one lands 20 s later (`FLOCK_GAP`) in trees at least 120 m away (`FLOCK_MOVE_MIN`), keeping clear of blooms |
| Pigeons | 48 pigeons (`PIGEONS_PER_SHOOT`) sit on top of the tree crowns, spread over the trees within 16 m (`FLOCK_SPREAD`) of a middle one, at most two per tree (`PIGEONS_PER_TREE`; three where a spot has too few trees). Next to the 6 m spook range that leaves room for at least three spooks that don't overlap: while the pigeons around one shot are up, players shoot at others. Three good shooters who shoot together need about a minute to clear a flock |
| Scatter | A stone or arrow that hits a pigeon, or passes within 1.8 m of one (`NEAR_MISS`), scatters the pigeons within 6 m of it (`SPOOK_RADIUS`; not the whole flock) into the sky for 4 s (`SKY_SECONDS`), where nothing can hit them; one that goes wider leaves them be. Then each lands in a tree with room within 10 m of where it sat (`LAND_NEAR`), so the flock stays spread out. Sprinting within 10 m or walking within 3.5 m of a pigeon scatters it and those within 6 m of it too |
| Volley | Shots let go within 0.25 s (`VOLLEY_WINDOW`) of the scattering shot (that one too) still hit the pigeons that shot sent up, as they take off (they rise slowly at first; a volley stone counts within 1.8 times the usual hit radius). Alone you get at most one pigeon per scatter; a group shooting together gets one each |
| Slingshot | Everyone holds one when they carry nothing else. Quick to draw (0.45 s, a shot a second). The stone flies in an arc and is at the height you aim for when it gets there. Stones kill nobody, but stun a player they hit for 0.7 s (`STUN_SECONDS`): no moving, attacking or picking, and whatever they were doing breaks off. Then 2 s (`STUN_IMMUNE`) before the next stun works. A raised shield stops stones. A bow can shoot pigeons too (bots hunt only with the slingshot). With a melee weapon (a blade or the shield, which take the slingshot's place) you cannot hunt |
| Aiming | The heading is yours; look up to tilt the shot (a crosshair shows where it goes). When a pigeon is close to your line of aim, the shot goes to its height (where a flying one will be by then) |
| Rewards | 10 coins for a pigeon in a tree (or taking off in a volley), 20 for one landing, to whoever hits it |
| Main skills: Ranged attack, Sneaking, Sight | **Sight** sets how far away you can make out a pigeon among the leaves (28 m plus 6 m per rank; one in flight is always easy to see). There are no Ranged attack or Sneaking skills yet: aiming is up to you, and sneaking means walking slowly instead of sprinting |
| Interference | Shoot first and the flock is up before the others let go; sprint through the trees to scatter it |

## Herding

Herds of five deer hop and graze on the land. There is no totem: whoever finds a herd can play. The rules live in `src/sim/herding.ts`.

| | |
| --- | --- |
| Noticing | Within 10 m a deer hears anyone who does not sneak. Within 15 m it sees anyone move, sneaking or not, except in the 60° right behind it; it runs once it saw 0.6 s of movement since it last had nobody in view, so there is time to freeze when it turns. It does not see who keeps still while sneaking. At 4 m it notices anyone: too far for a sword (3.3 m with its lunge) or an axe (3.5 m), but not for a spear (4.8 m). It warns the herd within 12 m. A herd faces about the same way and turns every 8-16 s. Surrounded, deer stay until someone is within 10 m. While you sneak within 15 m, a deer that looks your way has its head up, the others have theirs down. Alone, a careful simulated player who moves only behind their backs gets a deer about 80% of the time within a minute with a bow, 25% with a spear and never with a sword; from anywhere else, or walking, never |
| Running | A deer runs from any player it notices, 35 m far at 14 m/s: faster than a sprint or a bike. It takes the middle of the widest gap between the players within 22 m |
| Cornered | When no gap is wider than 150° it darts about, up to 2.5 m at a time at 5 m/s, to where it has the most room. It breaks out once a gap reaches 178°. Two players always leave 180°, so this takes three |
| Killing | Any blade or bow, but no shield. A slingshot's stone makes the herd run away from the slinger; deer do not dodge stones. A shot is lobbed to come down at the deer (or player) closest to the line of aim. An arrow from within 5 m (10 m at a deer that did not notice anyone yet) flies right at it (when aimed within 1 m of its middle) and it cannot dodge it. Players with bows who just walk in from all sides never get it with one or two, 56% of the time with three, 84% with four, 92% with five. Missed arrows kill whoever is behind the deer |
| From afar | It hops 1.6 m aside for the arrow that would hit it first, then cannot dodge for 0.3 s. A lone archer practically never hits; three shooting together from different sides hit about 70% of the time |
| Pay | 60 coins (×1) to every player within 22 m of the killed deer, and to archers whose arrows it dodged in the last 2 s |
| Bots | Socialites form teams of three to five (`HerdTeam` in `src/sim/ai.ts`), with at least one who has a bow or a blade. With fewer than two such socialites a herd, one with the coins buys a bow (`armHunter`). They invite humans, whose bow or blade counts too (see Emojis) |
| Playtest | `Herding deer` in the Playtests menu |
| Measuring | `TUNE=1 TUNE_ZONE=start npx vitest run test/herding.test.ts -t measure` prints what 40 bots kill and earn |

## Keep-up

Another sport game. Six keep-up fields stand on open grass (as many as shoot spots), each marked by a post
with a beach ball on top: violet when free, magenta while balls are in the air.

| Rule | In the prototype |
| --- | --- |
| Get a ball | Press E at the post. It tosses a ball up, to come down just in front of you; jump into it to serve it. The first touch pays nothing yet |
| Jump to touch | You only touch a ball by jumping into it (Space, about a meter high). Standing, it falls past you. One ball per jump |
| Touch | A ball you touch flies off toward where you face. On a keep-up field your character faces where the camera looks, so the mouse aims |
| Too far to catch yourself | Every touch sends the ball about 12 m in an arc of under 2 s. Whoever touched it last cannot touch it again, so you always need someone else |
| Bounces scatter | A bounce veers up to about 23° off where you face and flies 8 to 16 m, so the catcher has to read it and run |
| Catch | Pays the passer and the catcher the same: 10 coins each, ×2 for the second catch in a row, then ×3 at most. Each ball keeps its own streak |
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
them in. The numbers live at the top of `src/sim/rules/keepUp.ts`.

## Totems and fights

Everyone carries a weapon, a sword or a bow (every other player gets each), from the start and again after every
revival. Anyone can kill anyone, but a kill only pays during a quest that rewards it. What it pays comes out of the victim's pocket, never more than they have (`Sim.takeCoins`): killing makes no new coins, so friends gain nothing by killing each other. The sword combo is a slash from the right (raised for 0.4 s: the telegraph), a quicker backhand from the left, then an overhead finisher with more reach; each strike lunges forward. The bow takes 1 s to draw, and its arrow flies in an arc under gravity, lobbed to come down at the distance of whoever is closest to your aim. Arrows can sail over heads and stop at trees, boulders and the ground. Carrying nothing else, you hold the slingshot: it stuns, but cannot kill. Weapon shacks sell others and the shield (see below).

| Totem | What it does |
| --- | --- |
| Devil (red) | Press E for a 60 s quest in which every kill steals 20% of the victim's coins, at most 100 (and a shack brought down pays 200). The totem gives no weapon. Devils wear little red horns. Everyone who stands at it goes along (see Packs of devils) |
| Angel (gold) | Press E for a 10 minute quest in which every devil you kill or disarm loses up to 60 coins to you. The totem gives no weapon or shield. Angels wear a halo |
| Survival (orange) | Press E to call for a survival: 15 s later, everyone within 6 m without a quest must stay alive for 5 minutes (see Survival) |
| Revival (cyan) | Only ghosts see it. A ghost presses E to come back. It has a few charges (the orbs circling it) and moves elsewhere when they run out |
| Judge (black robe, white wig, scales) | Only ghosts see it. A ghost who can take revenge comes back to life here (see Revenge). Two on the map, half the devil totems; no charges: it never runs out or moves |
| Law (blue, a constable's helmet) | Stands for 3 minutes where someone came back who could have taken revenge. The first other player to press E gets that revenge quest (see Revenge) |

### Revenge

Revenge is only reachable from the ghost world, and there is none on a devil: hunting players is what their quest is about. Whoever else kills you, a ghost can go to a judge totem instead of a
revival totem (T senses the way, for 8) and press E there: it comes back to life with a 5 minute revenge quest on
its killer, with a first 8 s glimpse of where they are. After that, Q (Sixth sense, 4) shows a compass to the
killer for 8 s. Killing the killer takes up to 150 coins from them; nobody else counts. The killer gets no revenge for that
kill (a later kill is a fresh one). The chance is gone when the ghost comes back at a revival totem, or when the
killer leaves; losing a duel gives none, since both agreed to it. Avengers wear the red headband, like duelists.
Bots take revenge too: a ghost bot rolls once per death whether it wants it (the aggressive most), then heads for a judge
totem it knows or senses the way to one, and on the revenge only goes after its killer, sensing them when the trail
goes cold. The numbers live at the top of `src/sim/rules/revenge.ts`.

**The law.** Whoever could take revenge but comes back at a revival totem leaves it to someone else: a law totem appears there for
3 minutes, for all the living to see. The first to take it, but not the victim or the killer, gets the same quest on the killer
as a revenge: 5 minutes, up to 150 coins from them, the compass, and a weapon if they have none. The killer is warned who comes, and why.

### Packs of devils

A devil totem takes a group. The moment someone presses E, everyone within 4 m without a quest is a devil, in one pack. There is no
countdown: anyone can press at any time, so a group only sets out together if all of them want to and wait for each other. A totem where
people wait is seen from three times as far. A pack member gets no coins for killing another, nor for a building of one of them. What another
building pays (200) is divided over the members alive.

Nothing else starts raids: packs go where the people and the buildings are, and in Frozen Hell that is villages. The quest lasts
2 minutes there instead of 1, for the walk, and there are five devil totems, each back 60 s after its pack set out. See
`src/sim/rules/packs.ts`, and `src/sim/raids.ts` for where bots go.

### Survival

A survival is a quest for a group. Someone presses E at a survival totem, which starts a 15 s gathering: a ring
shows around the totem, it is seen from three times as far as a totem, and bots within 70 m hear the call. When
the countdown runs out, everyone alive and without a quest within 6 m of the totem is in the group (nobody: it
fizzles), and the totem moves elsewhere for 120 s. For 5 minutes every member alive earns 10 coins every 10 s
(300 for lasting it out); dying puts you out, the others carry on. Anyone outside the group who kills a member
takes what the survival paid them so far, up to 120 coins, with or without a quest (a devil gets its kill on top); killing a groupmate pays nothing.
Survivors carry a little orange flame, and at the start and every 45 s they light up for 6 s: a beam of light
over them and a compass and map ring for everyone else, so they can be hunted. A survival totem is a quest totem
for the finding spell (T, then 5).

Bots join a gathering they notice (team players most), and on a survival they stick together: a human member leads
if there is one, otherwise one bot; the others follow and fight off anyone within 12 m, holding back attacks
when a groupmate is in the line of fire and getting out of their groupmates' way. A cautious leader moves 45 m
away after every light-up and lies low in a bush; a bold one gathers flowers. Bots outside the group put
survivors first, and form **gangs** (`AIDirector.gangs`): bots within 100 m of where the survivors were last
seen roll once to join (pack hunters most) until the gang outnumbers the group by one. What one member sees, the
gang knows. The gang waits at a rally point 28 m from the survivors and attacks when it outnumbers them there
(or after 90 s, if it at least matches them), and regroups when it is outnumbered. The numbers live at the
top of `src/sim/rules/survival.ts` and at the top of `src/sim/ai.ts`.

### Duels

A duel starts with a ritual instead of a totem: press **B** and keep still for 3 s (moving, attacking or being hit
breaks it off). Rituals cost Sixth sense, paid when you start one: 3 for the duel ritual, 4 for the compass ritual. You then look for a duel. When someone else does too, wherever they are, both of you get a sword and a
duel of 10 minutes. **Friends only** limits the match to your friends who also look for a duel. Whoever kills the other
takes 150 coins from them (or all they have), so a duel is zero sum. The duel starts with a glimpse of where
the opponent is. After that, the compass ritual (keep still for 2 s) shows them for only 3 s. Nobody wins when time
runs out, or when a third player kills a duelist. Duelists wear a red headband. A duel is no quest: it runs in
the background (`Player.duel`, next to `Player.quest`), so you can call for one during a quest, and take quests,
join a survival or hunt pigeons during one (a lent sword turns back into the slingshot where a flock is, and back again outside). A kill can pay
both the stake and a quest's reward. Bots keep it simple: in a duel they take on nothing else. Who a friends-only seeker
accepts stays on the host and is not sent to guests. Bots call for duels now and then, answer open calls, and only
see their opponent within 60 m: further away they use the compass ritual like a human. The numbers live at the
top of `src/sim/rules/duels.ts`.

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
time runs out, or when you are killed; a devil's also when they are disarmed. The numbers live at the top of `src/sim/rules/totems.ts`.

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

## Contracts players make for each other

`src/sim/contracts.ts` (numbers), `src/sim/rules/contracts.ts` (rules), `src/contractMenu.ts` (the J menu). They run in the background, next to a totem's quest.

| Rule | Detail |
| --- | --- |
| Protect | Hangs on a building or a player within 6 m of the creator (their own building: from anywhere; or themselves). Whoever takes it is paid by the minute while it stands or lives. If it is destroyed or killed (lightning too), each of them pays the creator the stake, unless the creator did it |
| Kill | The creator carries it. The target is anyone they see within 60 m, or whoever killed them last. The first of those who took it to kill the target gets the reward. Q shows them the target (4 Sixth sense). The target is warned once it is taken |
| The creator sets | The reward or the pay a minute, the stake (up to 1000 coins each), the duration (1 to 10 minutes, from when it is made), and how many players can take it: 1 to 10, or any number for a kill. Every protector is paid in full, so the creator sets aside enough for all of them. A place comes free only when a taker leaves the game. At most 5 contracts each |
| Coins | Set aside at once: the creator's when making it, the stake when taking it. The rest comes back at the end, also when someone leaves |
| Bots | Where there are 3 or more devil totems, a bot pays for the protection of its shops (`BOT_PROTECT`). A bot that comes back without revenge sometimes puts a reward on its killer (`BOT_BOUNTY`). Armed bots take a contract they see within 50 m if its price is worth it; a protector stays within 16 m and fights devils and whoever hits it |

## Shacks, weapons and the shield

| Rule | Detail |
| --- | --- |
| Players build the shacks (`src/buildings`, `src/sim/shacks.ts`) | None stand on the map at the start. Z opens the building menu; a see-through shack then shows where it will stand (2.8 m in front of you), the wheel or Z turns it, F or a click builds it. It costs 400 coins, and needs fairly level, clear, dry ground, 8 m from other shacks and 4 m from totems and posts |
| Four buildings | Smithy (orange gable roof, chimney): sword, spear, great axe, shield, sword and shield. Bowyer (open stand, pointed green roof): bow, longbow, crossbow. Cobbler (round hut, teal roof): boots. Vehicle shop (hangar, round blue roof): bikes and zeppelins. (The market is under *Shops and clothes*) |
| The builder's share | 17% (`SHACK_SHARE`) of what others spend there, at a smithy or bowyer 75% (`WEAPON_SHARE`), in coins; it adds up over sales and is paid in whole coins. Nothing for what you buy at your own |
| Shop upkeep | The owner pays 8 coins a minute (`SHOP_UPKEEP`) for each shop, straight from their pocket, wherever they are, also as a ghost. When they cannot, they are warned, and it falls apart 60 s later (`SHOP_GRACE`) unless they have the coins by then; so does the shop of someone who left. Neutral shops have none. The rules are in `src/sim/rules/shops.ts` |
| Lightning | Burns down shops only. Waypoints, teleporters, town squares and monuments it does no harm |
| Three hits | Any blade or arrow from anyone but the builder takes one of its 3 hits; it looks worse after each (`src/buildings/models.ts`) and does not mend. A devil who brings one down gets +200: less than it costs, so building one for a friend to wreck never pays |
| Only for the living | Ghosts do not see shacks and float through them. They are on the minimap and the Tab map as little houses (a white rim: yours) |
| One thing at a time | What you buy takes the place of what you carry, and is yours until it wears out or you die: coming back to life, you have only the slingshot. A duel's lent sword stays in hand until the duel ends, then you hold what you bought |
| Dropped weapons | When someone dies, the weapon they carry has a 50% chance (`WEAPON_SURVIVAL`) to drop where they fell; otherwise it breaks. Anyone alive picks it up with E, and what they carried is left in its place. It is gone after 60 s. Something lent (a duel's sword) and the slingshot never drop. Bots with only the slingshot pick up a usable weapon within 30 m, unless they are off to a pigeon shoot |
| Prices (`src/sim/weapons.ts`) | Sword 10, bow 20, spear 50, great axe 70, longbow 45, crossbow 60, shield 50, sword and shield 60 coins |
| Weapons wear out | 5 minutes after you buy one (`WEAPON_LIFE`) it breaks and you are back to the slingshot; not during a swing or a duel, and one bought in a duel fought with a lent sword stays new until the duel is over. The status line shows the time left. Buying the same one again gives a fresh one. A dropped weapon stays as worn as it was |
| The shield | F raises it, holding F keeps it up. While it is up it stops blades and arrows from the front (half-angle 1.3 rad), and you move at 45% speed. Raising it into someone, or walking into them with it up (0.6 m edge to edge), knocks their weapon away: they have only the slingshot until they buy one, pick one up or die. A shield cannot take a slingshot. A shield cannot kill. Disarming a duelist ends the duel with no winner. An angel who disarms a devil is paid as for a kill (+60). A disarmed devil stops being a devil: their quest ends at once (other quests go on) |
| Sword and shield | One item, bought at a smithy. Left click or F swings the sword (the same combo), holding the right mouse button raises the shield (`block` in the input). It blocks and slows like the shield, but knocks no weapons away, and no shield can knock it away. After lowering it, 0.3 s (`SWORD_SHIELD_LOWER`) before the next strike |
| Bots arm too | Once per life a bot with no quest, three times the price in coins and a shack that sells it within 60 m may buy a weapon its personality likes (lone wolves: spear, axe, crossbow; the others: longbow or shield; all aggressive ones: sword and shield). A bot that was disarmed, or whose weapon wore out, walks to the nearest shack and buys what it can pay for. Shield bots raise it within 4 m of their target and walk into them |
| Bots think in a fight | With a blade and no shield, a bot sneaks up on someone with a bow or crossbow from 32 m (`STALK_FROM`), around their line of sight and toward their back, and rushes the last 4.5 m. Once they have looked at it for 1.5 s or draw at it, it zigzags toward them instead, and it runs straight while they reload. A gang attacking a survival group does not sneak. With a shield (alone or with a sword), a bot does not sneak but raises it against a drawn bow, an arrow about to land or a swing, 0.2 s after it starts, if it is quick enough: one roll of its reflex (0.7 on average) per attack |
| Bots build | Until there are enough for the crowd (`playersPer` in `src/buildings`: a market per 40 players, a smithy and a bowyer per 20, a cobbler per 13), and not within 60 m of one of that kind. They leave the place of a lost one open for 3 minutes (`REBUILD_WAIT`), so humans slowly take over by filling the gap first. Shacks of humans count too. In the start zone they build them together, in villages (`keepers.ts`) |
| Bots shop | A living bot between two games, or looking for flowers without a clue, visits a market within 80 m at most every 2 minutes, and buys clothes or a song for at most a third of its coins. Ghost bots shop on the way to a revival totem |
| Bots wreck | A devil bot goes for a shack or teleporter within 60 m unless a victim is within 10 m; it leaves waypoints alone |

### Roads and teleporters

Players build roads (`src/sim/roads.ts`) out of waypoints, which are buildings like the shacks:

| Rule | How it works |
| --- | --- |
| A road is faster | 25% (`ROAD_SPEED`) for all the living, on foot and by bike, not while sneaking |
| Price | A waypoint 30 coins, plus 1 coin per meter of road to each waypoint it is connected to (at most 60 m away, anyone's). While placing, digits turn the road to each waypoint in reach on and off |
| Curves | A road leaves a waypoint along the closest of its four ways, so turning the waypoint shapes the curve, and bends around trees and boulders. Dense woods stop it |
| Rivers and canyons | A road cannot cross one, unless a bridge is close to its way: then it goes over that |
| Coming down | 3 hits on the signpost, or no upkeep left; its roads go with it. Storms do a waypoint no harm. A devil gets +15 |
| Upkeep | A waypoint uses 1 coin every 20 s (`UPKEEP_EVERY`), after the first 5 minutes (`UPKEEP_FREE`), which are in its price. Without coins it falls apart; its owner and whoever paid are warned a minute before. The rules are in `src/sim/rules/waypoints.ts` |
| Paying ahead | E on a waypoint: anyone alive, for anyone's, as much as they like. Each tick uses a coin of a random player who still has some in it |
| Unused upkeep | Goes back to those who paid when the waypoint comes down, and to a player who leaves the game (the waypoint loses it). Teleporters have no upkeep |
| In the game state | Only the waypoints and which ones they are connected to: every browser works out the same course from those and the land |
| Teleporters | 1500 coins each. A waypoint that is also linked to one other teleporter, at any distance: hold E on it for 1.5 s. If one falls, the other can be linked to a new one. A devil gets +200 for one |
| Bots | They lay roads from the middle of their villages to games close by, and walk along a road when that is quicker (seldom: see *Prices and villages* in `balanceGuide.md`). They put 30 coins at a time in their waypoints when less than 3 minutes are left. They do not use teleporters |

### Towns

| Rule | Detail |
| --- | --- |
| Town square | 200 coins (`src/buildings/townSquare.ts`, `src/sim/rules/towns.ts`). Whoever builds it names the town: at most 24 characters, and no two towns have the same name. That is the only way a village gets a name |
| Profit | Every shop within 20 m earns its owner 5% more on each sale, whoever built the square. Customers pay the same |
| Distance | Town squares keep 50 m apart |
| Roads | It is a waypoint too: roads run to it |
| Coming down | 3 hits; lightning does it no harm. It has no upkeep. A devil gets 100. The name goes with it |
| Bots | Whoever has a shop in a village of two or more, and 600 coins, builds one in the middle, with a name from a list |

### Monuments

| Rule | Detail |
| --- | --- |
| A statue of yourself (`src/sim/monuments.ts`) | Z, then 9: choose a size (3 to 12 m), one of 13 poses (from Rodin's Thinker to a head spin), stone, bronze, silver or gold (looks only) and a text of up to 80 characters, then place it like a shack. It shows your name, and wears what you wore |
| Hella expensive | 500 · size² coins: 4500 for 3 m, 72000 for 12 m |
| Hits | 10 per meter, from anyone but the builder. Lightning does it no harm. A devil gets the +200 of a shack; bots leave monuments alone |
| Donation box | E next to it reads it and gives coins to its builder at once, while they are in the game |

### Boots

Cobblers sell boots, worn next to a weapon and lost on death (`src/sim/boots.ts`):

| Boots | Price | How they run |
| --- | --- | --- |
| Runner boots | free, the default | Sprint as usual, but stamina comes back only while standing still (1 s of sprint per second) |
| Sprint boots | 30 | Stamina comes back while moving too, but after a sprint you go at 60% of walking speed until the bar is full. The refill rate follows from the sprint speed, so that a sprint plus its recovery covers exactly the ground walking would |
| Skates | 40 | No sprinting: going straight builds speed from 75% of walking speed to twice walking speed in 4 s, and turning loses it (a right angle loses all of it). Fast skaters trample flowers and scare pigeons like sprinters |
| Quiet boots | 40 | Sneaking goes at full walking speed, for 0.5 s of stamina per second. Stamina comes back at 0.3 s per second, moving or not, but never while sneaking |

Everyone can see what you wear (`src/render/boots.ts`): brown lace-ups, orange boots with little wings, roller skates, ridden with
long gliding strokes, or dark boots on a lavender fleece sole. Shoes bought at a shop go over the boots, but the wings, wheels and fleece still show. Sprint boots also show how tired
you are: the emptier the bar, the redder the cheeks and the more sweat, and you bend over panting until it is full.

Bots play in runner boots.

### Pickpocketing

Sneak up behind someone (within 1.9 m, in their 140° blind spot) who does not see you, and hold E for 2 s: you take 10% of their coins,
at least 10 and at most 50. You may walk along with them, for which you need quiet boots: a walker is
faster than a sneaker. It breaks off when they turn around, spot you or get away, or when you let go. Only the victim has to be unaware;
others may look on. Two seconds later the victim is told they were stolen from, but not by whom; until then their own coins
still show the old numbers on their screen. The same player cannot be stolen from again for 60 s. Bots steal in every zone, least in the start zone and most in Frozen Hell (`Zone.thieves`, and `STEAL_WISH` in `src/sim/ai.ts`),
by the same rules. The numbers are the `STEAL_` constants in `src/sim/rules/pickpocketing.ts`, and the start menu's Playtest list has a *Pickpocketing* situation to try it in.

### The bike

Vehicle shops sell a bike for 60 coins (`src/sim/bike.ts`, `src/render/bike.ts`). It is a thing in the world, not something you carry:

| Rule | Detail |
| --- | --- |
| On and off | X, next to a bike that (nearly) stands still. Getting on takes 1 s, getting off 0.8 s |
| Driving | Up to 10 m/s, no stamina; it turns in a curve, and S brakes. The driver cannot attack or raise a shield, nor can anyone getting on or off. Driving fast tramples flowers and scares pigeons |
| The passenger | One, on the back, who can attack in any direction. The two on a bike cannot hit each other |
| Stealing | A bike stays where you get off (or die), and anyone can take it |
| How long it lasts | 10 minutes from when it was bought, ridden or parked; then it falls apart and whoever is on it stands on the ground |

Riders must get off to use totems, shacks and posts or to pick flowers. Bots do not use bikes. The *Bike* playtest on the start
menu has a bike ready, and an archer who hops on the back.

### The zeppelin

Vehicle shops also sell a zeppelin, for 5000 coins (`src/sim/zeppelin.ts`, `src/render/zeppelin.ts`): meant to show off with, not to earn back.
The hull is in the buyer's colour, with their name on it, and everyone sees it on the map.

| Rule | Detail |
| --- | --- |
| On and off | A rope ladder hangs to the ground. X within 3 m of it climbs up while the zeppelin (nearly) hangs still, X again climbs down, unless there is water below. Both take 2 s. Nobody on a survival can board: hardly anyone could reach them, and they are paid to stay alive |
| Flying | The deck stays about 11 m above the ground, over trees, hills and water. Up to 6 m/s; slow to speed up, stop and turn |
| Who steers | The first of the four aboard. When the pilot leaves or dies, whoever has been aboard longest. Anyone can board, whoever bought it |
| Shooting | Everyone but the pilot, with a bow or the slingshot. Blades and shields do nothing from up there, and nothing to those up there |
| Bringing it down | 20 arrows from anyone not aboard; lightning counts for 5, stones for nothing. It shows tears, and smokes when nearly down. It is gone 30 minutes after it was bought in any case. Those aboard drop to the ground unharmed |
| Hitting who is aboard | The gondola's walls stop arrows; over the rail (0.9 m) they hit whoever stands there |

Bots neither buy nor board one. Bots with a bow or slingshot who are after someone aboard shoot up at them; others look for someone else. The *Zeppelin*
playtest has one overhead, friends who come aboard to shoot, and archers who shoot back.

## Shops and clothes

| Rule | In the prototype |
| --- | --- |
| Coins | One resource: coins are the score (name tags, leaderboard) and what you spend, so buying anything lowers your score. There is no separate Prestige |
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
coins, which is flowers it saw or saw someone pick, a flock of pigeons to hunt, or a devil or
angel totem. Each bot has a personality on
two axes from 0 to 1, `aggression` and `teamwork`, that makes its favourites count as closer (`PREFERENCE` in
`src/sim/ai.ts`) and sets how keen it is on everything else (the `Lean` tables there: values at the ends of an axis,
blended for bots in between). Bots sit near the four corners: a **lone wolf** (aggressive soloist) walks a bit further
for a devil totem, a **pack hunter** (aggressive team player) for an angel totem, a **hermit** (peaceful soloist) for
flowers, and a **socialite** (peaceful team player) for keep-up (and it teams up to herd deer), but none of them walks across
the map for it when something else is much nearer. A bot among flowers stays there for a minute or two, until it has had its fill. One without a clue may go and look for them.

Bram (pack hunter) is a steady all-rounder, Ilse (lone wolf) is a fast runner, Joost (socialite) relies on Sixth sense
and has quick reflexes, Noor (hermit) has sharp eyes and slow legs, Fenna (socialite) is a careful searcher,
and Tijs (lone wolf) is a careless sprinter who tramples flowers. With a sword they close in and swing, with a bow
they keep their distance and lead their shots, on an angel's quest they go after devils; with nobody to fight they
gather flowers meanwhile. Without a quest they fight nobody (except a lone wolf someone who crowds it, see Emojis), and may hide from a devil or an avenger out for them. As
ghosts they head for a revival totem they know, sensing the way when they know none nearby, or come back for revenge (see Revenge). A lone wolf casts the finding spell for a devil totem, a pack hunter for an angel totem once there are devils, and the peaceful types now and then for any.

**Emojis.** Bots show human players what they want with an emoji over their head (`src/sim/emotes.ts`), for 3 s, turned to whom they
mean, and only when that player can see it (within 30 m, in view). Bots do not address each other this way.

- 👋🦌 A socialite in a herding team invites a human within 20 m who has their hands free, at most once a minute per human.
  Whoever then walks up to them within 20 s gets a 👍 and counts as part of the team until they are 35 m away. Two socialites
  who are one short of a team ask a human to be the third, and give up after 20 s. Someone in the team needs a bow or a blade; if none of the bots has one, they
  only ask a human who does.
- 👋🏐 A socialite alone at a keep-up post, with nobody to play with, invites a human within 30 m and waits 20 s for them (and says 👍
  when they walk onto the field). With a human near an empty field to ask, it finds that field worth going to. A human gets one
  invitation a minute at most, whichever game it is for.
- 😠 Pack hunters are angry at a human who walks into a place that is full already (`src/sim/manners.ts`): five others in a bloom or
  at a pigeon shoot, six at keep-up, eight at a hidden crown. They start after 2 s and repeat it every 8 s. The emoji says
  "Too crowded here!", and a red line on the human's screen tells which full place it is about (`Player.unwelcome`), also when they look the other way.
- Lone wolves give the same warning first. If the human is still there 3 s after it, they shoot a stone, together one every 6 s at most; one that carries a blade or a
  bow shows 😠 and goes to kill them, though the kill pays nothing: for up to 20 s, as long as it sees them within 35 m, and
  holding back while anyone else is in the way. With a shield it only looks angry, and so does an armed one in the start zone, where bots attack nobody (`Zone.botsFight`). It stops when the human leaves or the place is no longer full, except for one that is out to kill already. Whoever it kills reads as a ghost what for. Someone who was there before the crowd is left in peace.

The *Crowded bloom* and *Herding deer* playtests show both.

The number of AI players is chosen on the start screen, up to 100. Bots prefer quiet
places: every other player at or headed for a pigeon shoot makes it count as further away (for a team player, company there makes it count as closer, up to three others). A bloom does so for every player over
four in it (themselves included), and in one that crowded they look every 10 s for something better to do.

At a pigeon shoot, a bot with only its slingshot (never one with a weapon) picks a pigeon it can see that no other bot aims at, and walks (never sprints, unless it is
careless) to a spot 8 to 13 m away with no tree trunk in the way. It waits for the pigeons to sit in a tree (only once in ten landings does it try one in flight, with a wild aim), lowers its slingshot if the flock goes up mid-draw, goes to the flock it hears (within 45 m) and waits while it circles in the sky, and holds its shot while someone stands in the line of fire. Team players (teamwork 0.5 or more: pack hunters and socialites) shoot in volleys: the first one ready calls one a second ahead, and all of them let go together. Its aim is a little off on each shot, more so at a
bird in flight, and it takes up to 0.8 s extra to line up the next one, so humans have a fair chance.

## Code layout

- `src/sim/`: the game rules and AI, with no rendering, so they run headless in tests.
  - `sim.ts`: the game itself: its players, its clock, and the order in which everything happens.
  - `rules/`: what can happen, one file per feature (flowers, pigeons, combat, storms, shacks and so on), with its numbers and its state. `rules/index.ts` lists them and explains how to add one.
  - `ai.ts`: bot brains and the director that runs them.
  - `emotes.ts`, `manners.ts`: the emojis bots show, and how they treat a human who joins a crowd.
  - `cosmetics.ts`: the clothes and accessories, their prices, and cleaning up a stored wardrobe.
  - `skills.ts`: skill budget and what each rank does. Tuning numbers live here and at the top of the files in `rules/`.
  - `world.ts`: the generated landscape (height map, streams, bridges, props, all tiling seamlessly around the wrap-around map) and picking places for the games and blooms.
  - `nav.ts`: A* path finding for AI players.
  - `roster.ts`: the AI players.
- `src/render/view.ts`: three.js scene. Flowers are drawn only if your character can perceive them, shops only while you are a ghost.
- `src/render/zoneLooks.ts`: what each zone looks like; `src/render/lava.ts`: the rivers of Frozen Hell; `src/render/canyon.ts`, `src/render/desert.ts`: the canyons and plants of Midland. Only looks: streams, trees and bushes are the same to the rules in every zone.
- `src/render/cosmetics.ts`: the 3D models of the clothes, and the item pictures in the shop.
- `src/friends.ts`: your friend code, your friends, and the tags the game knows players by.
- `src/shop.ts`, `src/wardrobe.ts`: the shop's inventory panel, and saving coins and clothes in the browser.
- `src/sim/boots.ts`: the boots, and how stamina and speed work in each.
- `src/sim/bike.ts`, `src/render/bike.ts`: the bike's numbers and its model (the riding itself is in `src/sim/rules/bikes.ts`); `src/sim/zeppelin.ts`, `src/render/zeppelin.ts`: the same for the zeppelin.
- `src/sim/weapons.ts`, `src/shack.ts`, `src/render/weapons.ts`: the weapons and shield, what a shack sells, and the weapon models; `src/sim/shacks.ts`: what holds for every shack.
- `src/sim/monuments.ts`, `src/monument.ts`, `src/render/monuments.ts`: monuments' numbers, their window and their model.
- `src/sim/rules/waypoints.ts`, `src/waypoint.ts`: the upkeep of waypoints, and its window.
- `src/buildings/`: every kind of building in a file of its own: its price and rules, what bots do with it, its place in the menus, on the map and in the manual, and what it sells; next to it (`.model.ts`) how it looks. To add a building, write those two files and add a line to `index.ts` and to `models.ts`.
- `src/net.ts`: browser-hosted multiplayer over WebRTC.
- `src/audio.ts`: generated music and sound effects (Web Audio, no audio files). Each song is a style (chords, scale, instruments, drum patterns); the music speeds up and adds drums during a hunt, and gets more urgent in the last 15 seconds of your own hunt.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`, `test/pigeons.test.ts`, `test/shop.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Directional combat, wounds, the wider world, the Ranged attack and Sneaking skills, and the other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
