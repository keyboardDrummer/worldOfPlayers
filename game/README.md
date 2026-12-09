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
| H / P | Help / pause |

## How the design doc rules map to the game

| Rule | In the prototype |
| --- | --- |
| One game per arena | The orchard runs one hunt at a time. The marker stone's flag shows who holds it |
| Claiming an arena | Press E at the marker. Teammates within 14 m join the hunt as a group |
| Claimed until it ends or times out | A hunt lasts 90 s, ends early when no flowers are left, and times out (no reward) if the whole team stays out of the orchard for 15 s |
| Arenas stay open | Anyone can walk in during a hunt and steal flowers, trample them (sprint over them) or shove the pickers |
| Rewards | The claiming team earns 10 Prestige per flower, split among its players. A stolen flower pays the thief 5 |
| No killing in sports | Shoves only knock back and interrupt picking. Nobody can be hurt |
| Main skills: Sight, Sixth sense: quests, Running | 12 skill points to spend before playing. Sight sets how far you see flowers (and bush-hidden ones), Sixth sense the range and recharge of the flower sense, Running sprint speed and stamina |
| Prestige visible on every player | Shown on name tags and the leaderboard |

## AI players

Because there is only one human tester, the game adds AI players (`src/sim/ai.ts`) that play by the same
rules: they only know flowers they have seen or sensed, they use the same speeds, stamina and abilities, and
they act only through the same input a keyboard produces.

- **Teammates** (Fenna, Tijs) follow you, join your hunts when you claim the orchard, split the search area
  between them and do not chase the same flower. If you walk into someone else's hunt, they back you up.
- **Rivals** each have their own build and personality:
  Bram plays fair, Ilse is a spoiler who steals, tramples and shoves, Joost relies on Sixth sense and sometimes
  steals, Noor has sharp eyes and slow legs. Competitive rivals claim the orchard when it is free (after
  giving you a head start), and rivals may raid each other's hunts or yours for a while before giving up.

The number of teammates and rivals is chosen on the start screen.

## Code layout

- `src/sim/`: the game rules and AI, with no rendering, so they run headless in tests.
  - `sim.ts`: players, movement, picking, shoving, trampling, and the arena game.
  - `ai.ts`: bot brains and the director that coordinates teammates.
  - `skills.ts`: skill budget and what each rank does. Tuning numbers live here and at the top of `sim.ts`.
  - `world.ts`: the orchard layout.
  - `roster.ts`: the AI teammates and rivals.
- `src/render/view.ts`: three.js scene. Flowers are drawn only if your character can perceive them.
- `src/hud.ts`, `src/input.ts`, `src/main.ts`: overlay, controls and the game loop.
- `test/sim.test.ts`: rule tests and headless AI games (`npm test`).

## Not in this prototype

Multiplayer networking, combat, wounds, the wider world and other sport games. The open design questions in
the Sport games section (whether interferers should gain, queues for the arena, how much Prestige sports pay)
are answered here with simple placeholder choices that are easy to change.
