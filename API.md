# API reference

The app uses same-origin JSON endpoints under `/api`. Authenticated requests use the `roadgpt` session cookie. Errors use `{"error":"message"}`.

| Method and route | Purpose |
| --- | --- |
| `GET /health` | Check service availability and configured routing/assistant mode |
| `POST /auth/signup` | Register with `name`, `email`, and `password`. Returns a profile and recovery code |
| `POST /auth/login` | Sign in with `email` and `password` |
| `POST /auth/reset` | Reset with `email`, `password`, and `recoveryCode` |
| `GET /auth/me` | Get account profile |
| `PATCH /auth/me` | Change `name` |
| `DELETE /auth/me` | Delete account using its current `password` |
| `POST /auth/logout` | Revoke the current session |
| `GET /records` | Fetch the account’s personal records and tombstones |
| `POST /records` | Sync one versioned record mutation |
| `POST /route` | Request road routes for 2–20 ordered `points` containing `lat` and `lng` |
| `GET /advisories` | Fetch dated and sourced operator-provided advisories |
| `POST /assistant` | Ask the configured local model a `question` |
| `GET /groups` · `POST /groups` | List groups or create one with `name` on the simulated Pro plan |
| `POST /groups/join` | Join using a valid `token` |
| `GET /groups/:id` · `PATCH /groups/:id` | Get a group or update its `itinerary` or `checklist` |
| `POST /groups/:id/invite` | Owner issues a 24-hour invite |
| `POST /groups/:id/messages` | Send a message using `body` |
| `POST /groups/:id/expenses` | Add a shared expense with `label` and `amount` |
| `PUT /groups/:id/location` | Share `lat` and `lng` for 15 minutes with `consent: true` |
| `DELETE /groups/:id/location` | Revoke shared location |
| `GET /admin` | Aggregate counts for the configured administrator |

A record write takes `collection`, `id`, `baseVersion`, `operationId`, `body`, and `deleted`. Use version 0 for creation and the latest server version for changes. Retry a network failure with the same operation ID. A version conflict returns 409 with the current record so the client can reconcile it before sending a new operation.

A road route includes `kind`, `label`, distance in km, duration in minutes, geometry in latitude/longitude order, and available maneuvers. An unconfigured router returns an empty routes list. The client computes the labelled fallback locally.

Authenticated Socket.IO clients receive `group:changed` with a group ID when group state changes. Fetch updated state through the API.
