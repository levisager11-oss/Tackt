# Tackt

A railway game for the browser, made to be played on [Toki](https://playtoki.app).

Stations open across twelve real countries. You draw lines between them, put trains on the lines and
carry travellers to the kind of place they want, before they lose patience. Track is single at first,
lines share track, tracks cross, mountains need tunnels or a railcar, water needs bridges: the network
has to be planned around its bottlenecks.

- **Campaign**: carry travellers for up to three stars per country; stars open the next countries.
- **Endless**: one network, as far as it goes. The score is travellers carried times the share on time.
- **Daily challenge**: one country and one extra rule, the same for everyone that day.
- **Free build**: no money, no losing.

## Develop

```bash
npm install
npm run dev        # play at http://localhost:5173
npm test           # the rules, played by a computer player
npm run typecheck
npm run build      # the game, ready to upload, in dist/
```

## How it is put together

- `src/sim/` is the game itself, without any drawing: `game.ts` (time, trains, travellers, everything
  the player can do), `geom.ts` (how track runs and where it crosses), `rules.ts` (every number, and the
  twelve countries). `bot.ts` is a computer player that only the tests use.
- `src/render/renderer.ts` draws a round on a canvas.
- `src/ui/` holds the screens: `board.ts` (the departure board), `play.ts` (a round), `tutorial.ts`.
- `src/audio/sound.ts` makes the music from the trains' departures and arrivals.
- `src/store.ts` keeps progress in `localStorage`; `src/toki.ts` sends scores and achievements to Toki.

### Maps

`npm run maps` builds `src/data/maps/*.json` from `scripts/countries.mjs` (the places and ranges of each
country) and public map data: Natural Earth (public domain) for outlines, lakes and ranges, and GeoNames
(CC BY 4.0) for city positions. The result is committed, so building the game downloads nothing.

### Balance

`npx vitest run --config vitest.balance.ts` lets the computer player play every country and prints how
it did. Change numbers in `src/sim/rules.ts`, then look at that table again.

## On Toki

`toki.json` describes the game for Toki: its texts, its high-score lists and its achievements (a test
keeps the achievements in step with `src/achievements.ts`). On Toki, choose **From GitHub** in the game's
settings and pick this repository: Toki then builds and publishes it on every push to the main branch.

Scores: the main list is the sum of a player's best endless score in every country; there is one list
per part of the world and one for the daily challenge. Easy rounds are not sent. The daily list has
`"day_list": true`, so Toki also shows "Today" on it: each player's best of the current UTC day, the
same day the challenge itself follows.
