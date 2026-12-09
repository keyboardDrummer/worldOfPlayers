# Flower hunt prototype

A playable 3D prototype of the first sport game in the [design doc](../docs/game-design.md#sport-games):
**Flower hunt**. Flowers are hidden in a hunt area; claim it and pick as many as you can before the timer
runs out, while other players walk in and interfere. After every hunt the next hunt area appears somewhere else
in a generated landscape of hills, streams, bridges, boulders and woods.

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
| E (hold) | Start a hunt at the marker stone; pick a flower |
| Q | Sixth sense: a light beam marks the nearest flower |
| F or click | Shove the player in front of you |
| M | Music on or off |
| H / P | Help / pause (pause only works when playing alone) |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| One game per arena | One hunt runs at a time. The marker stone's flag, a ring on the ground and a light beam show where it is and who holds it |
| Arenas in the world | Hunt areas are picked from the landscape: dry, not too steep, with bushes. There is no fence, and the marker stone is in the middle. The next one appears 55 to 120 m away |
| Claiming an arena | Press E at the marker. It is free for all: there are no teams |
| Claimed until it ends or times out | A hunt lasts 90 s, ends early when no flowers are left, and times out (no reward) if its owner stays out of the hunt area for 15 s |
| Arenas stay open | Anyone can walk in during a hunt and steal flowers, trample them (sprint over them) or shove the pickers |
| Rewards | The player who started the hunt earns 10 Prestige per flower they pick. A stolen flower pays the thief 5 |
| No killing in sports | Shoves only knock back and interrupt picking. Nobody can be hurt |
| Main skills: Sight, Sixth sense: quests, Running | 12 skill points to spend before playing. Sight sets how far you see flowers (and bush-hidden ones), Sixth sense the range and recharge of the flower sense, Running sprint speed and stamina |
| Prestige visible on every player | Shown on name tags and the leaderboard |

## AI players

Because there is only one human tester, the game adds AI players (`src/sim/ai.ts`) that play by the same
rules: they only know flowers they have seen or sensed, they use the same speeds, stamina and abilities, and
they act only through the same input a keyboard produces.

Everyone plays for themselves. Each AI player has its own build and personality: Bram plays fair, Ilse is a
spoiler who steals, tramples and shoves, Joost relies on Sixth sense and sometimes steals, Noor has sharp eyes
and slow legs, Fenna is a careful searcher, and Tijs is a fast raider who never starts hunts himself.
Competitive AI players walk to the hunt area (finding their way over bridges) and start a hunt when it is free (after giving you a head start), and some raid other
players' hunts, yours included, for a while before giving up.

The number of AI players is chosen on the start screen.

## Code layout

- `src/sim/`: the game rules and AI, with no rendering, so they run headless in tests.
  - `sim.ts`: players, movement, picking, shoving, trampling, and the arena game.
  - `ai.ts`: bot brains and the director that runs them.
  - `skills.ts`: skill budget and what each rank does. Tuning numbers live here and at the top of `sim.ts`.
  - `world.ts`: the generated landscape (height map, streams, bridges, props) and picking hunt areas.
  - `nav.ts`: A* path finding for AI players.
  - `roster.ts`: the AI players.
- `src/render/view.ts`: three.js scene. Flowers are drawn only if your character can perceive them.
- `src/net.ts`: browser-hosted multiplayer over WebRTC.
- `src/audio.ts`: generated music and sound effects (Web Audio, no audio files). The music speeds up and adds drums during a hunt, and gets more urgent in the last 15 seconds of your own hunt.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Multiplayer networking, combat, wounds, the wider world and other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
