# Working on Iridelphin

- **Changelog:** every pull request that players can notice adds a line to [`CHANGELOG.md`](CHANGELOG.md), under
  the day it merges. Say what is different for the player, in plain words, and link the pull request. Leave out
  changes to tests, tools and documents.
- **Worlds must not change:** saves remember pearls by number, so a seed always has to grow the same world. Add new
  animals last in `src/life/all.ts`, and keep the `dolphin-reef` storage keys.
- **Creature count:** say "more than 50" or "50+" outside the album, so a new creature does not make it wrong.
  `node scripts/cover.mjs` makes the cover and the link preview again if their words change.
- **Checks:** `npm run check && npm test && npm run build`. Merging to `main` puts the game live.
