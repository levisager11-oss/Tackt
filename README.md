# Tackt

A railway game for the browser, made to be played on [Toki](https://playtoki.app).

Stations open across fifteen real countries. You draw lines between them, put trains on the lines and
carry travellers to the kind of place they want, before they lose patience. Track is single at first,
lines share track, tracks cross, mountains need tunnels or a railcar, water needs bridges: the network
has to be planned around its bottlenecks.

- **Your first line**: a guided start in Luxembourg (one tap from the board for new players). It walks
  through drawing a line, adding a train and carrying travellers, with nothing to lose and a goal of 30.
  Then it hands over to Switzerland, whose tutorial skips what the guide already taught.
- **Campaign**: carry travellers for up to three stars per country; stars open the next countries.
  New in 2.0: **Norway** (fjords are crossed by slow, cheap ferries that a bridge can replace later;
  cheaper tunnels; snow slows trains in winter), **Java** (volcanoes can't be tunnelled; crowded cities)
  and **Argentina** (the autumn harvest doubles freight; many travellers head for Buenos Aires).
- **Endless**: one network, as far as it goes. The score is travellers carried times the share on time.
- **Daily challenge**: one country and one extra rule, the same for everyone that day.
- **Free build**: no money, no losing.
- **Networks on Toki**: publish a network (from free build or the end of a round) as a Toki creation,
  browse New / Friends / Mine from the board, open one as your own free-build copy, report others' and
  take your own down.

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
  the player can do), `geom.ts` (how track runs and where it crosses; ground 3 is a volcano), `rules.ts`
  (every number, the fifteen countries and `GUIDE`, the guided first line), `network.ts` (a network as
  plain data for sharing, and building it again as a free-build round). `bot.ts` is a computer player
  that only the tests use.
- `src/render/renderer.ts` draws a round on a canvas.
- `src/ui/` holds the screens: `board.ts` (the departure board, the guide's start, the networks browser),
  `play.ts` (a round, publishing), `tutorial.ts` (the guided first line, the Swiss tutorial and one-off tips).
- `src/audio/sound.ts` makes the music from the trains' departures and arrivals.
- `src/store.ts` keeps progress in `localStorage`; `src/toki.ts` is every call into Toki (scores,
  achievements, stats moments, creations).

Saves: the profile is `tackt.profile` (stars per country, `seen.guide` once the guided first line is done),
the round in progress `tackt.run` (`SAVE_VERSION` 4; 2.0 only added optional fields, and `Game.load` fills
in what an older round lacks). The guided first line is never saved, so starting it keeps any other round.

### Maps

`npm run maps` builds `src/data/maps/*.json` from `scripts/countries.mjs` (the places and ranges of each
country) and public map data: Natural Earth (public domain) for outlines, lakes and ranges, and GeoNames
(CC BY 4.0) for city positions. The result is committed, so building the game downloads nothing.
`npm run maps -- no jv` builds only those. Options per country: `clip` keeps only the part inside the box
(southern Norway), `fjords` widens fjords along hand-drawn lines so tracks must cross them, `volcanoes`
places volcanoes (ground 3, drawn with their cones), and `lu` is the guided first line's map.

### Balance

`npx vitest run --config vitest.balance.ts` lets the computer player play every country and prints how
it did. Change numbers in `src/sim/rules.ts`, then look at that table again.

## On Toki

`toki.json` describes the game for Toki: its texts, its high-score lists and its achievements (a test
keeps the achievements in step with `src/achievements.ts`). On Toki, choose **From GitHub** in the game's
settings and pick this repository: Toki then builds and publishes it on every push to the main branch.

Scores: the main list is the sum of a player's best endless score in every country; there is one list
per part of the world, one for the daily challenge and one for campaign stars (`stars`, sent when a star
is earned and when the game opens). Easy rounds are not sent. The daily list has
`"day_list": true`, so Toki also shows "Today" on it: each player's best of the current UTC day, the
same day the challenge itself follows.

Achievements: "World tour" and "Gold standard" count the twelve countries the game opened with
(`FIRST_TWELVE`), so they mean what they did; "Far and wide" is for the three new ones.

Creations: `"creations": true` in `toki.json`. A network is published as JSON (`networkOf`, station names
rather than numbers) with a 480x360 JPEG (`makeThumb`); opening one builds it with `buildNetwork`, which
leaves out anything that does not fit the map. Publish only shows when `toki.shareState` is `ready`; the
Networks button only when it is not `off`. Names from players are always escaped.

### Stats moments (`toki.event`)

| Name | When |
| --- | --- |
| `guide-start` | The guided first line begins. |
| `guide-line` | Guide: the first line is drawn. |
| `guide-train` | Guide: the first train is on it. |
| `guide-delivered` | Guide: the first travellers have arrived. |
| `guide-done` | Guide: 30 travellers carried, the guide is finished. |
| `round-start` | Any other round begins (campaign, endless, daily, free build, an opened network). |
| `star-<country>` | A campaign star is earned in that country (`ch`, `nl`, `it`, `gb`, `fr`, `de`, `jp`, `za`, `no`, `au`, `in`, `jv`, `br`, `us`, `ar`). |
| `daily-played` | A daily challenge round ends. |
