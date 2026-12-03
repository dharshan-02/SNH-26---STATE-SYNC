# ContinuityOS

**Your work. Your context. Any device.** ContinuityOS is an offline-first workspace continuity app for the StateSync Web hackathon problem SNH-WD-01. It captures the workspace context around work: current page, workflow stage, selected component, unsaved task edits, scroll position, notes and pending actions.

See [the full project documentation](docs/PROJECT_DOCUMENTATION.md) for architecture, data model, APIs, setup, offline behavior, security, testing, limitations, and the hackathon acceptance checklist.

## Current implementation

- Responsive React application with Overview, My Workspaces, Workspace editor, State History, Recovery Center, Devices, Conflict Center, Settings and a persistent account Profile page.
- The Ctrl/Command+K command palette opens pages and workspaces, creates workspaces, resumes sessions, reviews conflicts, and retries queued sync operations.
- The live sync indicator distinguishes queued, syncing, synced, offline and local-only states. Appearance settings include Light, Ocean and Midnight themes plus Comfortable and Compact density, saved per account in browser IndexedDB.
- Local auto-capture with a debounce and IndexedDB persistence through Dexie. Workspace snapshots survive refresh and can be restored from the editor/recovery screen.
- Offline workspace editing and a persistent operation queue. Queue operations use stable IDs and retry on reconnect or when the app reopens.
- Express REST API and PostgreSQL schema for users, devices, workspaces, snapshots, sync operations and conflicts.
- Email/password registration and sign-in. Passwords are bcrypt-hashed, APIs require short-lived signed bearer tokens, and workspace/snapshot ownership is enforced per account. A demo sign-in is available in development and disabled in production unless explicitly enabled.
- Server version checks preserve stale local snapshots and create a conflict record. Resolution choices create a new version; manual merged JSON can also be submitted.
- PWA manifest, app shell caching and installable service worker. Foreground retry is used because browser background sync is not guaranteed.
- Demo workspace cards are sample data. They are labeled as demo. Workspaces created while the API is unavailable are saved locally in the browser, and the UI says so.

## Architecture

```text
React + Vite + Tailwind + React Router
        │
        ├── Dexie / IndexedDB: snapshots, preferences, queued operations
        ├── Service worker: app shell caching
        └── REST API (signed bearer token; demo identity is optional)
                  │
             Express + Zod
                  │
              PostgreSQL
```

`client/src/services/stateService.js` saves snapshots locally before it attempts network sync. The queue assigns an operation ID once, then reuses it on retries. The server checks the submitted base version against the newest workspace snapshot. On a stale base, it stores both sides and opens a conflict instead of overwriting the newer state.

## Requirements

- Node.js 20.19+ or 22.12+ (Node 24 is also supported)
- npm 10+
- PostgreSQL 16+, or Docker Desktop to start the included PostgreSQL container

## Setup

From the repository root:

```powershell
npm install
Copy-Item server/.env.example server/.env
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run dev
```

Open <http://localhost:5173>. The API listens on <http://localhost:4000>. The Vite dev server proxies `/api` requests to the API.

Without Docker, create a PostgreSQL database and set `DATABASE_URL` in `server/.env` before running migrations.

### Environment variables

| Variable           | Default                                                        | Purpose                                                                           |
| ------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `PORT`             | `4000`                                                         | Express API port                                                                  |
| `DATABASE_URL`     | `postgres://continuity:continuity@localhost:5432/continuityos` | PostgreSQL connection string                                                      |
| `CLIENT_ORIGIN`    | `http://localhost:5173`                                        | Allowed browser origin                                                            |
| `DEMO_USER_ID`     | `demo-user`                                                    | Owner ID for the hackathon demo identity                                          |
| `JWT_SECRET`       | generated for local development                                | Token signing secret; set a random value of at least 32 characters for production |
| `ENABLE_DEMO_AUTH` | `false`                                                        | Must be `true` to enable demo sign-in in production                               |
| `VITE_API_URL`     | `/api`                                                         | API base URL for the client                                                       |

Sign in or create an account from the frontend. Local development also offers a demo workspace sign-in. Registration and login are rate-limited, and the API rejects requests without a valid bearer token. For production, provide a private random `JWT_SECRET`, use HTTPS, set a specific `CLIENT_ORIGIN`, and leave `ENABLE_DEMO_AUTH=false`. Tokens are stored in browser local storage and expire after 12 hours; refresh or account/device revocation is not implemented in this hackathon build.

## Commands

```powershell
npm run dev          # frontend and API
npm run dev:client   # Vite only
npm run dev:server   # Express only
npm run build        # production frontend bundle + service worker
npm test             # backend and frontend unit tests
npm run test:integration # authenticated multi-session sync smoke test (API and PostgreSQL must be running)
npm run start        # start API
npm run db:migrate   # apply schema
npm run db:seed      # ensure demo user exists
```

For a frontend preview after building, use `npm --workspace client run preview`. Production hosting should serve the `client/dist` output as a static site and deploy the API separately with the same origin or a configured `VITE_API_URL`.

## API

All routes are under `/api`. Sign in with an `Authorization: Bearer <token>` header for private routes. The client adds this header automatically. Health and sign-in endpoints are public.

| Method   | Endpoint                          | Description                                                                             |
| -------- | --------------------------------- | --------------------------------------------------------------------------------------- |
| `GET`    | `/health`                         | API and database health                                                                 |
| `POST`   | `/auth/register`                  | Create an account; returns a 12-hour bearer token                                       |
| `POST`   | `/auth/login`                     | Sign in with email and password                                                         |
| `POST`   | `/auth/demo`                      | Sign in to the sample account (development only by default)                             |
| `GET`    | `/auth/me`                        | Return the authenticated account                                                        |
| `PATCH`  | `/auth/me`                        | Update the authenticated account's display name (`{ "name": "..." }`)                   |
| `GET`    | `/workspaces`                     | List workspaces owned by the authenticated account                                      |
| `POST`   | `/workspaces`                     | Create a workspace (`{ "name": "..." }`)                                                |
| `GET`    | `/workspaces/:id`                 | Retrieve an owned workspace                                                             |
| `PUT`    | `/workspaces/:id`                 | Rename an owned workspace                                                               |
| `GET`    | `/workspaces/:id/latest`          | Retrieve latest snapshot and version                                                    |
| `GET`    | `/workspaces/:id/snapshots`       | Retrieve snapshot history                                                               |
| `GET`    | `/workspaces/:id/shares`          | List the workspace owner's share links and their status (never returns link secrets)    |
| `POST`   | `/workspaces/:id/shares`          | Create a read-only share link (`{ "expiresInDays": 7 }`, maximum 90 days)               |
| `DELETE` | `/workspaces/:id/shares/:shareId` | Revoke a workspace share link                                                           |
| `GET`    | `/shared/:token`                  | Publicly read the latest saved state for a valid, unexpired share link                  |
| `POST`   | `/devices`                        | Register/update a stable browser-generated device ID                                    |
| `GET`    | `/devices`                        | List current user's devices                                                             |
| `POST`   | `/snapshots`                      | Upload a snapshot with `workspaceId`, `deviceId`, `state`, `baseVersion`, `operationId` |
| `POST`   | `/sync`                           | Submit a batch of snapshot operations                                                   |
| `GET`    | `/conflicts`                      | List open conflicts and both saved versions                                             |
| `POST`   | `/conflicts/:id/resolve`          | Resolve with `choice: local`, `remote` or `merge`; merge may include a `state` object   |

Invalid bodies return `400`, missing/expired tokens return `401`, ownership failures return `404`, unregistered devices return `403`, and stale uploads return `409` with the created conflict. Operation IDs make accepted retries idempotent. Share URLs are bearer links: anyone holding one can read the latest saved snapshot until it expires or the owner revokes it. The database stores only a SHA-256 hash of each secret token; the raw token is returned once when created. Shared views are read-only and never grant account or edit access.

## Offline use and recovery

Workspace changes are saved in IndexedDB after a short debounce. Offline edits remain usable and queue for upload. The last successfully fetched account workspace list, each workspace's latest fetched state, and server version are cached too, so work remains discoverable and can reopen after refresh; queued edits retain their version base. The app retries on the browser's `online` event, periodically while open, and when reopened. Snapshot restoration reads local state and prefers a newer server snapshot when online. Credentials-like keys are removed recursively before data is stored. The PWA caches the application shell; it does not promise background sync while the browser is closed.

## Hackathon demo walkthrough

1. Start PostgreSQL, migrate and seed. For the offline-refresh demo, run the built PWA preview and API in separate terminals:
   ```powershell
   npm run build
   npm --workspace client run preview -- --host 0.0.0.0
   ```
   In another terminal run `npm run dev:server`. The preview server proxies `/api` to the API and serves the generated service worker. For a second physical device, replace `localhost` with the host computer's LAN IP and set `CLIENT_ORIGIN` to `http://<host-ip>:4173` before starting the API. The normal `npm run dev` workflow remains available at port 5173, but Vite development mode does not exercise the service-worker app-shell cache.
2. Create a workspace, open it, edit task titles/status, change stage and selected component, and add notes.
3. Refresh the editor route and confirm the local snapshot restores the edits.
4. Open a second browser profile (or a second browser) and sign in to the same account. The workspace list and registered device list are account-scoped. Open the same server-created workspace on both devices; wait for the initial snapshot to sync.
5. In one session, switch the editor between Tasks, Notes and Context, change the workflow stage and selected component, edit task fields, and scroll. Confirm the header/sidebar reports the last server sync time. Refresh that editor and verify the selected tab and other captured fields return.
   Use **Share** to create a seven-day read-only link, open it in a private browser window, confirm it shows the workspace's latest server-saved state without signing in, then return to Share and revoke the link. The page should become unavailable after revocation. Pending offline edits are not included until they sync.
6. In the second session, open the same workspace and wait for its latest snapshot. For offline editing, open browser DevTools → Network and select **Offline** in one session. Make edits and refresh the editor route; the cached PWA shell should reopen and local IndexedDB should restore the work with a pending count. Set Network back to **Online** and wait for the pending count to clear and the other session to receive the new server version.
7. To demonstrate a conflict, load the same base version in both sessions, temporarily disconnect one, edit different fields in each, then reconnect and allow both clients to submit. Review changed fields side by side in Conflict Center. Keep local, keep remote, use the merge option, or edit the JSON merge; resolution is stored as a new version.
8. Open State History and Recovery Center to preview and restore saved state. The dashboard's snapshots, activity and devices for a real account come from actual account data; the demo sign-in is explicitly labeled and its sample workspace/device rows are marked as demo content.

## Folder structure

```text
client/                 React app, UI, hooks and browser services
  src/App.jsx             shell, reusable UI and routed page views
  src/hooks/              state capture and connectivity hook
  src/services/           API, Dexie, device and snapshot services
  public/                PWA icons
server/src/              Express API
  db/migrations/         PostgreSQL schema
  services/              version/conflict rules
docker-compose.yml       Local PostgreSQL service
docs/                    Full project and hackathon documentation
```

## Limitations

- The demo identity is a convenience, not a private account. Production deployments should keep demo sign-in disabled.
- PostgreSQL 16 was started locally; migrations, seeding, health checks, auth registration/login, password verification, account isolation, API persistence, idempotent retries, stale-version conflicts and conflict resolution were exercised against the database. A two-device server workflow was verified with distinct device identities through the API. Automated IndexedDB tests cover refresh persistence, offline queueing, reconnect retries and stale conflict handling. Two concurrent authenticated browser tabs and a physical browser network disconnect/reconnect were not manually exercised.
- Demo sign-in intentionally includes illustrative workspace, activity and device rows. Registered accounts see account data and empty states instead of those sample rows.
- Workspace links are explicit, expiring, revocable read-only shares. The recipient view contains the latest saved working context and does not require an account. Share only state you intend recipients to see.
- The interface uses standard product copy and navigation icons; it does not generate content with AI.
- Conflict Center now displays a side-by-side field comparison and an expandable raw snapshot view. Manual merge accepts a JSON state object; it does not provide per-field editing controls.
- The app captures supported workspace state only; it cannot snapshot arbitrary websites, browser tabs, passwords, or third-party application internals.
- `npm audit --omit=dev` is clean. The full development dependency audit currently reports three moderate advisories in the PWA build chain (`workbox-build`/`glob`/`minimatch`); the production dependency set has no reported advisories.
