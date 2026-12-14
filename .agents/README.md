# Local development setup

`.agents/setup` prepares a complete local environment for the web app and API
from a clean checkout:

- checks Bun and Docker,
- creates `apps/web/.env` and `packages/db/.env` when they are missing,
- installs the workspace dependencies,
- starts an isolated Postgres container on port `25434`,
- applies the committed migrations,
- seeds reference data, a year of generated incident history, and a few open
  incidents.

It is safe to re-run. Existing env files are kept unless `--force-env` is
passed, and re-seeding replaces only the generated incidents.

The setup does **not** start `sync-v2` and does **not** call SIGAE.

## Quick start

```bash
.agents/setup
bun run dev:seeded
```

Open `http://localhost:3000`.

`bun run dev` uses `apps/web/.env`. `bun run dev:seeded` forces the dev
database, which is useful when that env file already points at a real one.
`dev:local` runs the seeded web app and the fake generator together.

To see incidents change while the app is open, use two terminals:

```bash
bun run dev:seeded
bun run dev:fake
```

Or run both with:

```bash
bun run dev:local
```

## What is seeded

The seed commits public reference data and generates synthetic incidents from
it. It never copies real incident rows or addresses.

| Data                            |        Count |
| ------------------------------- | -----------: |
| Provinces / cantons / districts | 7 / 84 / 500 |
| Stations / vehicles             |    155 / 427 |
| Incident types                  |          605 |
| Incidents (default 365 days)    | about 55,000 |
| Open incidents                  |            8 |

The generated incidents use realistic hourly, monthly, type, station, response
and on-scene distributions based on the real local database. The fake rows use
reserved id ranges starting at `2_000_000_000` (incidents), `1_500_000_000`
(dispatched vehicles) and `1_300_000_000` (dispatched stations), so they cannot
collide with real data.

## Fake SIGAE generator

`bun run dev:fake` starts the live generator. It:

- creates new fake incidents at an accelerated rate,
- advances dispatched units through arrival, departure and return,
- closes incidents and marks their sync state as done,
- keeps at most `--max-open` incidents open.

The default speed is `60x`, so an incident's lifecycle completes in seconds.
`dev:seeded`, `dev:local`, and the `apps/web/.env` created by `.agents/setup` set
`VITE_FAKE_LIVE=1`, which makes the web app refetch queries every 15 seconds while the
generator runs. An existing `apps/web/.env` keeps its own setting unless you add
`VITE_FAKE_LIVE=1` or run `dev:seeded` / `dev:local`.

Use `--speed 1` for realistic timing:

```bash
bun run --cwd packages/db seed:live -- --speed 1 --interval 10
```

Options:

| Option       | Default | Meaning                                           |
| ------------ | ------: | ------------------------------------------------- |
| `--speed`    |    `60` | Multiplier for incident rate and lifecycle delays |
| `--interval` |     `5` | Seconds between generator ticks                   |
| `--max-open` |    `25` | Maximum open fake incidents                       |
| `--seed`     |    `42` | Deterministic generator seed                      |
| `--url`      |     env | Override the database connection string           |

The generator and the seed share a Postgres advisory lock, so only one of them
can write at a time.

## Seed commands

```bash
bun run seed:dev                         # reference + 365 days + open incidents
bun run seed:dev -- --days 90            # smaller history
bun run seed:dev -- --open 12            # more open incidents
bun run seed:dev -- --skip-reference     # keep the reference tables as they are
bun run seed:dev -- --skip-history       # reference + open incidents only
bun run seed:reset                       # remove generated incidents only
```

The seed refuses to run against a database that is not on loopback and does not
have `dev`, `seed` or `test` in its name. Pass `--allow-non-dev` only when you
are sure.

The dev scripts prefer `DEV_DATABASE_URL` from `packages/db/.env`, so
`seed:dev`, `seed:reset` and `dev:fake` keep using the dev database even when
`DRIZZLE_POSTGRES_URL` still points at a real one.

## Local services

| Service   | URL                                                                      | Notes                             |
| --------- | ------------------------------------------------------------------------ | --------------------------------- |
| Web + API | `http://localhost:3000`                                                  | `bun run dev`                     |
| Postgres  | `postgresql://bomberos:bomberos-local@127.0.0.1:25434/emergenciascr_dev` | Compose volume (project-prefixed) |

The dev database is deliberately separate from any real database in your local
environment or `.env` files.

## External assets

The bootstrap uses dummy values for S3, imgproxy and Mapbox:

- incident type icons and incident map images are generated on demand as
  simple placeholders in development (`FAKE_MEDIA=1`; set `FAKE_MEDIA=0` to
  use the real media services),
- station photos fall back to DiceBear avatars,
- the map needs a real `VITE_MAPBOX_TOKEN` in `apps/web/.env` to render tiles.

Everything else (incidents, stations, stats, sitemap and API) works without
those services.

## Useful commands

```bash
.agents/setup                       # re-run the bootstrap
bun run seed:reset                  # delete generated incidents
docker compose -f compose.dev.yaml down       # stop Postgres
docker compose -f compose.dev.yaml down -v    # stop and delete its volume
```

Do not run `bun run dev:all` while using the fake generator: `dev:all` starts
`sync-v2`, which expects a real SIGAE connection.
