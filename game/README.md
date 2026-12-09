# Flower hunt prototype

A playable 3D prototype of the first sport game in the [design doc](../docs/game-design.md#sport-games):
**Flower hunt**. Flowers are hidden around an orchard; claim the orchard and pick as many as you can before
the timer runs out, while other players walk in and interfere.

Built with [three.js](https://threejs.org/), TypeScript and Vite. It runs in the browser; there is no server.

## Play

```sh
cd game
npm install
npm run dev      # open the printed URL
```

`npm run build` writes a static site to `game/dist/` that can be hosted anywhere (for example GitHub Pages).

### Controls

| Key | Action |
| --- | --- |
| WASD | Move (arrow keys also turn the camera) |
| Mouse | Look around: click to lock the mouse, or drag. Wheel zooms |
| Shift | Sprint (Running skill), costs stamina |
| E (hold) | Claim the orchard at the marker stone; pick a flower |
| Q | Sixth sense: a light beam marks the nearest flower |
| F or click | Shove the player in front of you |
| M | Music on or off |
| H / P | Help / pause |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| One game per arena | The orchard runs one hunt at a time. The marker stone's flag shows who holds it |
| Claiming an arena | Press E at the marker. It is free for all: there are no teams |
| Claimed until it ends or times out | A hunt lasts 90 s, ends early when no flowers are left, and times out (no reward) if its owner stays out of the orchard for 15 s |
| Arenas stay open | Anyone can walk in during a hunt and steal flowers, trample them (sprint over them) or shove the pickers |
| Rewards | The player who claimed the orchard earns 10 Prestige per flower they pick. A stolen flower pays the thief 5 |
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
Competitive AI players claim the orchard when it is free (after giving you a head start), and some raid other
players' hunts, yours included, for a while before giving up.

The number of AI players is chosen on the start screen.

## Code layout

- `src/sim/`: the game rules and AI, with no rendering, so they run headless in tests.
  - `sim.ts`: players, movement, picking, shoving, trampling, and the arena game.
  - `ai.ts`: bot brains and the director that runs them.
  - `skills.ts`: skill budget and what each rank does. Tuning numbers live here and at the top of `sim.ts`.
  - `world.ts`: the orchard layout.
  - `roster.ts`: the AI players.
- `src/render/view.ts`: three.js scene. Flowers are drawn only if your character can perceive them.
- `src/audio.ts`: generated music and sound effects (Web Audio, no audio files). The music speeds up and adds drums during a hunt, and gets more urgent in the last 15 seconds of your own hunt.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Multiplayer networking, combat, wounds, the wider world and other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
