# Vroom Island source

`../game.js` is built from these files (three.js r186 is bundled in, so the game needs no internet).

To rebuild after editing:

```
npm i three@0.186.1 esbuild@0.25.0
npx esbuild main.js --bundle --minify --format=esm --target=es2020 --outfile=../game.js
```

`index.template.html` is the page with markers for the fonts and offline script; `../index.html` is the same page with those filled in for this site.

- `main.js`: game loop, driving physics, race, power-ups, play-time limit, menus
- `world.js`: the island layout, ramps, buildings, track and collectible spots
- `cars.js`: the nine cars and five animal drivers, built from shapes in code
- `audio.js`: sound effects, engine, music and the talking voice
