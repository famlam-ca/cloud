# HHN Cloud

A PVE Cloud Compute Platform | Create and manage virtual compute on demand

Learn more: [Wiki](https://wiki.famlam.ca/en/hhn-cloud)

## Stack

Next.js (App Router), tRPC, Drizzle with Postgres, BullMQ with Redis, Better Auth with Authentik login. Compute runs on Proxmox and networking is managed through OPNsense.

## Local development

Requirements:

- [Bun](https://bun.sh) and Docker (for Postgres and Redis).
- [Proxmox](https://www.proxmox.com/en/products/proxmox-virtual-environment/overview) with appropriate permissions.
- [OPNsense](https://opnsense.org) with Kea DHCP.

```bash
cp .env.example .env        # fill in values, see below
docker compose up -d        # Postgres on :5432, Redis on :6379
bun install
bun db:push
bun db:seed
bun dev                     # http://localhost:3000
```

## Scripts

| Command                         | What it does                                              |
| ------------------------------- | --------------------------------------------------------- |
| `bun dev`                       | Start the dev server                                      |
| `bun build`                     | Production build                                          |
| `bun start`                     | Run migrations and seed, then start the production server |
| `bun db:push`                   | Pushes the current schema to the database                 |
| `bun db:generate`               | Generate a migration from schema changes                  |
| `bun db:migrate`                | Apply migrations                                          |
| `bun db:studio`                 | Open Drizzle Studio                                       |
| `bun db:reset` / `bun db:clean` | Reset the database (`db:clean` also re-seeds)             |

## Tests

```bash
bunx vp test run
```

Integration tests run against a real Postgres and need `TEST_DATABASE_URL`. Without it they are skipped.

```bash
SKIP_ENV_VALIDATION=1 TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/hhn_test bunx vp test run
```

## Deployment

`bun start` applies pending migrations and runs the seed before starting the server, so a deploy only needs that one command plus the production environment variables.
