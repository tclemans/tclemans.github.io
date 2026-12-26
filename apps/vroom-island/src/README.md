# Vroom Island source

`../index.html` is the whole game in one file: these sources are bundled (with three.js r186 inside, so the game needs no internet) and inlined into the page.

To rebuild after editing:

```
npm i three@0.186.1 esbuild@0.25.0
npx esbuild main.js --bundle --minify --format=esm --target=es2020 --outfile=game.js
node pack.js site ../index.html
```

`pack.js` reads `index.template.html` and `game.js` (edit the paths at its top if you build somewhere else) and fills the markers: the site's shared fonts, offline and play-time scripts for `site`, or an inlined font and icon for a fully standalone `artifact` file.

- `main.js`: game loop, driving physics, lighting and day/night, car jobs, race, power-ups, menus, touch and game-controller input; the play-time limit and countdown come from the site's shared `assets/playtime.js`
- `world.js`: the island layout, ramps, buildings, school, bus stops, track and collectible spots
- `cars.js`: the cars and animal drivers, built from shapes in code
- `loft.js`: smooth curved car bodies made from cross-sections
- `audio.js`: sound effects, engine, music and the talking voice
- `toys.js`: farm animals, train, bowling, soccer, cones and snowmen
- `assist.js`: the easy-mode helper that keeps to the road, steers around things and backs out when stuck
- `stickers.js`: the sticker book's list and artwork

Cars with `need` in `cars.js` are earned with that many stars.
