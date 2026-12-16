# Deployment

## GitHub Pages

The [public app](https://induchetkuri25.github.io/RoadGPT/app/) runs from the `app/` directory on the `gh-pages` branch. The source lives on `main`. Publishing source changes to `main` leaves the running version unchanged.

Run `npm ci`, `npm run build:pages` and `npm run test:pages` with Chromium installed. To update the site, copy the contents of `dist-pages/` into `app/` in a separate checkout of `gh-pages`. Keep the root redirect, `.nojekyll` and `downloads/` directory in place. Commit the updated files and push that branch. Check the deployment in GitHub Pages.

The static build uses browser storage. Keep private data, credentials and server configuration out of the published files.

## SQLite and Docker

Run `docker compose up --build` to start the app on local port 3000, backed by the `roadgpt_data` volume. Stop it with `docker compose down` to retain the database volume. Set `ROADGPT_PORT` to change the host port.

For access on Android, serve the app from an HTTPS origin. Configure the reverse proxy to forward HTTP and WebSocket traffic. Set `PUBLIC_ORIGIN` to the browser-visible origin and set `COOKIE_SECURE=true`. Serve the application at the root path of that origin. Keep the reverse proxy as the only public entry point and apply rate limits there when requests arrive through a shared proxy.

Back up SQLite with the SQLite backup API or stop the service before copying its database and associated WAL files. Verify restore in a separate installation.

## PostgreSQL and PostGIS

Use a PostGIS-enabled PostgreSQL instance and set `DATABASE_URL`. For local Compose development you can set `ROADGPT_DB_PASSWORD`, point `DATABASE_URL` to the `postgis` service on its internal port 5432, and run these in order.

```sh
docker compose --profile postgres up -d --wait postgis
docker compose --profile postgres up -d --build roadgpt
```

In a managed database, have the database administrator provision the PostGIS extension first. The application initializes its tables with `CREATE TABLE IF NOT EXISTS`. Use PostgreSQL tooling for backups. Move existing accounts between database engines through a separately verified migration. Starting with a different database URL points the application at a different data store.

## Routing and advisories

Point `OSRM_URL` or `VALHALLA_URL` at a prepared service containing the intended OpenStreetMap region. Make the router reachable from the app server. The container’s loopback address reaches only the app container. Verify the intended route and stops before sending users to the deployment.

Set `ROAD_ADVISORIES_FILE` to a local GeoJSON FeatureCollection of Point features with coordinates `[longitude, latitude]`. Include these properties for each advisory.

| Property | Value |
| --- | --- |
| `name`, `type`, `description` | Human-readable notice and location |
| `severity` | `Caution` or `Red alert` |
| `source` | Name of the issuing organization |
| `sourceUrl` | HTTPS link to the issuing source |
| `updatedAt`, `expiresAt` | ISO 8601 timestamps |

The server checks format and dates. The operator is responsible for checking the source, coordinates, and permissions before publishing an advisory file. If using Docker, mount it read-only or place it in the data volume. Expired advisories are omitted from fresh server responses. Offline copies identify their source and publication date.

Ollama is optional. Set `OLLAMA_URL` plus `OLLAMA_MODEL` after making the chosen model available on the server. The app labels generated guidance and keeps local search available independently.

## Cloud development

The production start command listens on port 3000. Configure a personal Cloud preview or forward this port when using the Cloud app. For shared access, deploy an HTTPS instance. GitHub Actions verifies the build, tests, and container definition. The full account and group workflow requires a running server.
