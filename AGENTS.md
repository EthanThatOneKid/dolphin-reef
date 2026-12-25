# Working on Iridelphin

- **Changelog:** every pull request that players can notice adds a line to [`CHANGELOG.md`](CHANGELOG.md), under
  the day it merges. Say what is different for the player, in plain words, and link the pull request. Leave out
  changes to tests, tools and documents.
- **Worlds must not change:** saves remember pearls by number, so a seed always has to grow the same world. Add new
  animals last in `src/life/all.ts`, and keep the `dolphin-reef` storage keys.
- **Creature count:** a new creature also changes the number in `README.md`, `index.html` and `scripts/cover.mjs`.
  Run `node scripts/cover.mjs` afterwards to make the pictures again.
- **Checks:** `npm run check && npm test && npm run build`. Merging to `main` puts the game live.
