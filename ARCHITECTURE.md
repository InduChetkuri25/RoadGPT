# Architecture

## Application

React and Vite package the UI, Leaflet map, and cached assets. Tailwind provides the baseline reset and utilities, and local styles govern the workspace design. Recharts renders spending reports. Express serves the built client from the same origin as the API. Socket.IO notifies authorized members of group changes. The client then fetches state through the membership-checked REST API.

The bundled basemap uses Natural Earth public-domain land outlines, with finer land and road data clipped to Western India. Its illustrative contours and the sample track support product exploration. OpenStreetMap’s online tile layer uses OpenStreetMap attribution. Full road routing comes from a configured OSRM or Valhalla engine. Turf computes geographic distances for estimates, imported GPX tracks, and route progress.

## Storage and sync

SQLite is the local server default. PostgreSQL with PostGIS is also supported. Accounts, sessions, group memberships, messages, invites, group expenses, location-sharing sessions, and audit events use relational tables. Personal trips, stops, routes, itineraries, expenses, checklist items, vehicle service logs, contacts, subscriptions, and simulated invoices use versioned documents in the `records` table. These are queried by user, collection, and record ID. The build uses document storage for atomic offline updates and does not implement a separate normalized table for each personal entity.

IndexedDB keeps each browser workspace and its pending operations. Saves update the local view immediately. Account sync uses operation IDs for retries, per-record versions for compare-and-swap writes, and tombstones for deletion. A conflict lets the user keep the local copy or select the server’s copy. The service worker caches the app and bundled data. It leaves API calls and external tiles out of the cache.

## Feature boundaries

Navigation uses browser permission and the selected route track to estimate remaining distance and deviation. Engine-provided maneuvers can be voiced. Coverage, traffic, elevation, alongside-road accuracy, and safety data depend on the source and configured services. Group edits require connectivity. Subscriptions and invoices are simulated and create no payment transactions.
