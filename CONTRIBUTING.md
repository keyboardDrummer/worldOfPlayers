# Contributing

Changes go into `main` through pull requests.

## Show visual changes

If a pull request changes what the game looks like (models, colours, effects,
the HUD, menus, the map), put screenshots in its description, so reviewers can
see the change without running it:

- Show the new look, and the old one next to it if that helps to compare.
- Take them in the running game (`cd game && npm run dev`), from where a player
  would normally see the change; add one from further away if it should be
  recognisable at a distance.
- For something that moves (an animation, a particle effect), add a short
  screen recording or GIF.
- To add an image, drag it into the description on GitHub. Images can also be
  pushed to a separate branch (not the pull request's branch) and linked as
  `https://raw.githubusercontent.com/keyboardDrummer/worldOfPlayers/<branch>/<file>.png`,
  so they stay out of the code.

## Try a pull request

Each open pull request from a branch in this repository gets a playable preview
at `https://keyboarddrummer.github.io/worldOfPlayers/pr/<number>/`. A comment
with the link is added to the pull request when the first preview is published.
The preview is rebuilt a few minutes after each push, once the tests pass, and
removed when the pull request is closed. Pull requests from forks get no
preview.

## Before opening a pull request

In `game/`:

```
npm test       # unit tests
npm run build  # type check and production build
```

The same checks run on every pull request.
