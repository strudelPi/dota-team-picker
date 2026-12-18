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

## Hosting with Docker

The image holds the built site and an nginx server that also takes over the `/api/stratz`
forwarding from the Vite server. The data in `public/data` is copied in as it is, so run
`npm run sync-data` before building if it is out of date.

```sh
docker build -t dota-team-picker .
docker run -d --name dota-team-picker -p 8080:8080 --env-file .env dota-team-picker
```

Then open http://localhost:8080. The token is read when the container starts and is not stored
in the image; without it player stats come from OpenDota, as described above.

Anyone who can reach the server can send Stratz queries through it on your token. nginx limits
each address to 2 requests per second, but if you put the app on the public internet, add a
login in front of it (for example basic auth in your reverse proxy). Teams and drafts stay in
each visitor's own browser; the server stores nothing.

## Using it

**Team tab**

- Give each player a position and a Steam account ID. A Dotabuff or OpenDota profile link
  works too.
- Names are optional. Loading a player's stats fills in their Steam name unless you typed one
  yourself; a player without a name is shown by position (Carry, Mid, Offlane, ...).
- *Suggest pool* loads the heroes the player has played **in their position** from Stratz (most
  played in the last 90 days and best win rate) and fills the pool with the top 10. The player
  needs "Expose Public Match Data" enabled in Dota 2.
- After changing a player's position, press *Refresh stats* and then *Replace pool with top 10*.
- Without a Stratz token the stats come from OpenDota and cover all positions.
- Add or remove heroes by hand at any time.
- *Reset* empties a spot (name, account, pool and stats; the position stays), for example
  when a player leaves. It asks once before clearing.
- **Open slots:** a spot with no heroes in its pool counts as open. The Draft and Team comps
  tabs then fill it from every hero commonly played in that position, rated by the hero's
  public win rate there instead of a personal record. The Draft tab shows the ten best
  suggestions for an open slot. This needs Stratz data.

**Draft tab**

- Choose what a click on the hero grid means (enemy pick or a pick for one of your players),
  then click heroes. Click a hero on the board to remove it.
- Players are listed supports first (position 5 down to 1), the usual pick order.
- *Your team* shows each player's pool, best pick first, with one score per hero. Hover a hero
  to see what the score is made of. Click a hero to pick it.
- *Best line-ups from here* shows the three best complete teams from the remaining pools.
- *Use bans* turns ban tracking on (off by default); *Ignore bans* hides and clears them again.
- *Adjust weights* changes how much counters, synergy and player comfort count.

**Team comps tab**

Line-ups for the whole team with no enemy in mind, in two lists:

- *What you play*: built from each player's most played heroes in their position, plus their
  pool.
- *Worth learning*: built from heroes a player has fewer than 10 games on but which win more
  than half of their public games in that position.

You can steer both lists:

- **Lock** a hero for a player by clicking it in a line-up or under *Heroes considered*, or by
  typing its name in the player's box at the top (any hero, also outside the lists). Every
  line-up then contains it and the rest is built around it. Click it again to unlock.
- **Avoid** a hero for a player by hovering it and pressing the red ⊘. It is left out for that
  player only and the next best hero takes its place. Click it in the top bar to allow it again.

These choices are saved in the browser; *Clear all* removes them.

Hover a hero in a line-up to see why it is there: the player's record on it (or its public win
rate), its synergy with each of the other four, and what it adds to the team's balance. The
line-ups on the Draft tab have the same kind of hover card, with counters to the enemy picks.

Each line-up shows a balance percentage and seven checks; hover a check for the numbers
behind it. The five line-ups in a list differ from each other in at least two heroes. This tab
needs Stratz data (`npm run sync-data` with a token).

**Need more of something?**

Both the Draft tab and the Team comps tab have a row of *Need more* switches: Stuns,
Initiation, Frontline, Push, Late game, Magic damage, Physical damage. Switch one on (for
example after a game where you lacked lockdown) and heroes that bring more of it than the
usual hero in their position move up, in the pool rankings and in the line-ups. The hover
cards show how many points each hero got for it. The switches are shared by both tabs and
stay on until you switch them off.

## How the score works

All values are win-rate differences in percentage points.

- **Counter**: sum of the hero's advantage against every enemy pick.
- **Synergy**: sum of the hero's pair value with every allied pick.
- **Comfort** (counted at half weight by default): the player's own win rate on the hero, pulled toward 50% when they have few
  games, plus up to 2 points for recent games.

The line-up search tries every combination of the open players' pools and adds up all three
parts for the whole team.

### Team balance

Balance is the average of seven checks, each between 0 and 100%. The damage, control and push
checks use Stratz per-match averages for the hero in the player's position; the others use the
hero's role levels (0-3).

| Check | Full marks when |
| --- | --- |
| Damage mix | neither physical nor magical damage is below 35% of the team's damage |
| Control | stun and disable time reaches that of an average team |
| Push | tower damage reaches that of an average team |
| Frontline | Durable role levels add up to 4 |
| Initiation | Initiator role levels add up to 4 |
| Late game | Carry role levels add up to 5 |
| Melee / ranged | at least 2 ranged heroes and 1 melee hero (otherwise 50%) |

A need is scored per hero as 15 × (the hero's value − the average hero of that position) ÷
an average team's total; a negative result counts against the hero.

A line-up's score is balance × 60 + pair synergies + need points + the individual part (player comfort in
*What you play*, the hero's public win rate above 50% in *Worth learning*). The thresholds and
the factor 60 are judgement calls; they live in `src/domain/balance.ts` and
`src/domain/teamComps.ts`.

## Development

```sh
npm test         # unit tests for pool suggestion, scoring and line-up search
npm run lint
npm run build
```

Code layout: `src/domain` holds the logic (no UI; `balance.ts` and `teamComps.ts` are the Team comps tab), `src/data` the OpenDota client and data
loading, `src/store` the persisted state, `src/ui` the screens, `scripts/sync-data.ts` the data
download.
