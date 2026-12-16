# RoadGPT

**[Open RoadGPT on Android or laptop](https://induchetkuri25.github.io/RoadGPT/app/)** · [Travel assistant](https://induchetkuri25.github.io/RoadGPT/app/#assistant) · [Download for laptop](https://induchetkuri25.github.io/RoadGPT/downloads/RoadGPT-Laptop.zip)

RoadGPT is an installable, local-first road travel workspace for Android and laptops. It includes multi-stop trip planning, a map and navigation workspace, vehicle and maintenance records, a fuel and EV calculator, expense splits, checklists, and road assistance guidance.

Developed by **Chetkuri Indu**.

The GitHub Pages version saves trips in your browser. You can use it without installing anything. For accounts, synced records and group trips, run the server using the steps below. The laptop ZIP includes the app and server and requires Node.js 24 or newer.

## Run locally

Use Node.js 24 LTS and npm. No maps or AI API credentials are needed.

```sh
npm ci
npm run build
npm start
```

Open `http://localhost:3000` on the same computer. For frontend development, leave the API running and use `npm run dev` to start Vite on port 5173. Use the production build to exercise offline behavior.

## Install and use offline

Open the HTTPS deployment once while connected. On Android, use the browser’s **Install app** or **Add to home screen** option. On laptops, use the browser’s install control. The **Offline maps** page reports when the offline cache is ready. Localhost also supports the offline cache for development.

- The built-in world outline and Western India map pack, Mumbai–Pune demo track, saved route geometry, guidance, checklist items, and expenses are available after the initial cache finishes.
- Guest data stays in the current browser profile. Account data is stored locally on that device and syncs after reconnecting. Guest and account workspaces are separate.
- Group chat, changes to shared group data, and synced accounts need a RoadGPT server. Online address lookup, public road routing, and historical searches need internet access.

## Routing and safety

Online mode uses a configured OSRM or Valhalla service when available, or the public FOSSGIS/OSRM service with OpenStreetMap data. Address searches use Nominatim on submission. If road routing is unavailable, the app labels the bundled Mumbai–Pune demo or a straight-line estimate. Road travel times are estimates and do not include verified live traffic. The offline map includes regional context and illustrative detail. The optional online layer uses OpenStreetMap tiles and the app never downloads them in bulk.

RoadGPT labels sample advisories, local reports, notices from a configured server, and traffic provider reports separately. It cannot independently verify accidents or dispatch emergency services. Follow posted signs and official guidance.

## Live route alerts

Calculate a road route or import a GPX track, then open **Live alerts**. To inspect a section without an API key, choose a route location and **Show Waze Live Map**. Opening the map shares the selected point with Waze and displays its community map where available.

For automatic in-app warnings, connect a browser API key that can use the TomTom Traffic Incident Details service. Restrict the key to the intended site where the provider supports domain restrictions. RoadGPT sends the key and search areas to TomTom and keeps the key in memory until the tab is refreshed or the key is disconnected. It checks when the route changes. Optional polling repeats every three minutes while the tab is visible. Reports older than five minutes since the last check are hidden. Traffic availability depends on the provider's coverage and quota. Long routes can have partial checks, and reports within 800 m of the route can be on parallel roads.

The assistant presents relevant Indian Roads Congress references for road signs and work zones, and links India’s 112 emergency service when the description suggests an urgent incident. These are practical summaries. Official restrictions, on-site traffic controls, and local emergency instructions take precedence.

## Travel assistant

Describe road conditions for rule-based precautions, or enter an area to look for documented past road accidents on Wikipedia. The source search is incomplete and does not establish current safety. Where a matching article has a freely licensed image, the app shows its source and license link. Dictation and read-aloud depend on browser speech support. Compatible browsers can enable on-device AI for text and photo chat. Uploaded chat photos stay on the device. A separately configured Ollama server can answer text questions in the self-hosted edition.

## Verify

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run build:pages
npm run test:pages
```

Use `ROADGPT_CHROMIUM=/path/to/chromium` to test with a compatible locally installed Chromium.

See [deployment](DEPLOYMENT.md), [architecture](ARCHITECTURE.md), [security](SECURITY.md), and [API reference](API.md).
