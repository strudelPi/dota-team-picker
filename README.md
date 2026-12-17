# Dota Team Picker

Draft helper for a fixed Dota 2 team. Every player has a position and a personal pool of up to
10 heroes. During a draft the app ranks each pool by counters to the enemy picks, synergy with
your own picks and the player's own record on the hero, and shows the best full line-ups still
reachable.

It is a local web app: no accounts, no server. The team and the current draft are stored in the
browser (`localStorage`); the team can be exported to and imported from a JSON file.

## Setup

```sh
npm install
cp .env.example .env      # then paste your Stratz token into .env
npm run sync-data         # downloads heroes and matchup data into public/data
npm run dev               # open the printed http://localhost:5173 address
```

### Stratz token

Hero-vs-hero and hero-with-hero win rates and per-position player stats come from
[Stratz](https://stratz.com/api). Sign in
there with Steam, create a free API token and put it in `.env`:

```
STRATZ_TOKEN=your-token
```

Without a token `npm run sync-data` falls back to OpenDota. That data covers counters only, from
a small sample of pro matches, and the app shows a warning while it is in use.

The token never reaches the browser: the local server (`npm run dev` or `npm run preview`)
forwards `/api/stratz` requests and adds it. Restart the server after changing `.env`.

Run `npm run sync-data` again after a balance patch. If Stratz changes its API and the script
reports a query error, `npm run sync-data -- --introspect` prints the current field names; adjust
`PAIR_FIELDS` and the query in `scripts/sync-data.ts`.

## Using it

**Team tab**

- Give each player a name, a position and a Steam account ID. A Dotabuff or OpenDota profile
  link works too.
- *Suggest pool* loads the heroes the player has played **in their position** from Stratz (most
  played in the last 90 days and best win rate) and fills the pool with the top 10. The player
  needs "Expose Public Match Data" enabled in Dota 2.
- After changing a player's position, press *Refresh stats* and then *Replace pool with top 10*.
- Without a Stratz token the stats come from OpenDota and cover all positions.
- Add or remove heroes by hand at any time.

**Draft tab**

- Choose what a click on the hero grid means (enemy pick or a pick for one of your players),
  then click heroes. Click a hero on the board to remove it.
- Players are listed supports first (position 5 down to 1), the usual pick order.
- *Your team* shows each player's pool, best pick first, with one score per hero. Hover a hero
  to see what the score is made of. Click a hero to pick it.
- *Best line-ups from here* shows the three best complete teams from the remaining pools.
- *Use bans* turns ban tracking on (off by default); *Ignore bans* hides and clears them again.
- *Adjust weights* changes how much counters, synergy and player comfort count.

## How the score works

All values are win-rate differences in percentage points.

- **Counter**: sum of the hero's advantage against every enemy pick.
- **Synergy**: sum of the hero's pair value with every allied pick.
- **Comfort** (counted at half weight by default): the player's own win rate on the hero, pulled toward 50% when they have few
  games, plus up to 2 points for recent games.

The line-up search tries every combination of the open players' pools and adds up all three
parts for the whole team.

## Development

```sh
npm test         # unit tests for pool suggestion, scoring and line-up search
npm run lint
npm run build
```

Code layout: `src/domain` holds the logic (no UI), `src/data` the OpenDota client and data
loading, `src/store` the persisted state, `src/ui` the screens, `scripts/sync-data.ts` the data
download.
