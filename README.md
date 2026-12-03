# ContinuityOS

**Your work. Your context. Any device.**

**Hackathon project ID:** `snh-wd-01` · **Track:** Web Development  
**Problem statement:** SNH-WD-01 — StateSync Web: Websites That Resume Themselves

ContinuityOS is an offline-first workspace app. It saves the context around unfinished work, syncs workspace snapshots across signed-in devices, and helps users recover after a refresh, interruption, or network loss.

> **Scope:** ContinuityOS reconstructs work inside its own workspace editor. It does not inspect or restore arbitrary websites, other browser tabs, cookies, passwords, or operating-system state.

## Why ContinuityOS

When a browser closes or a connection drops, users can lose more than document contents. They can lose their place in a workflow, unsaved edits, selected items, and the next action they planned. ContinuityOS captures this operational context as a versioned workspace snapshot.

The browser saves each snapshot to IndexedDB first. When online, it uploads the queued operation to the API. The server checks its base version before saving. If another session has already saved a newer version, ContinuityOS preserves both versions and opens a conflict for review instead of silently replacing work.

## What it does

- **Captures working context:** editor tab, workflow stage, selected component, scroll position, notes, task edits, and pending actions.
- **Saves locally first:** debounced snapshots persist in IndexedDB through Dexie and survive a browser refresh.
- **Syncs across devices:** authenticated browsers upload snapshots to an Express API backed by PostgreSQL.
- **Works offline:** edits remain local and queue for retry when the connection returns. The PWA caches the application shell after it has been loaded online.
- **Prevents silent overwrites:** server version checks detect stale edits and preserve both sides as a conflict.
- **Supports recovery:** browse snapshot history, preview and restore earlier states, or resolve a conflict by keeping local, keeping remote, or saving a manual merge.
- **Includes account and workspace tools:** registration and sign-in, device list, read-only share links, profile, search, command palette, appearance themes, and responsive layouts.

## How it works

```mermaid
flowchart LR
  UI[React workspace editor] --> Capture[Debounced state capture]
  Capture --> Local[Dexie and IndexedDB]
  Local --> Queue[Pending sync queue]
  Queue -->|Online| API[Express REST API]
  API --> Check[Validate ownership and base version]
  Check --> DB[(PostgreSQL snapshots)]
  Check -->|Stale version| Conflict[Conflict Center]
  DB --> Other[Other signed-in device]
  Local --> Recovery[History and recovery]
```

The application service worker caches the frontend shell. IndexedDB stores browser-local snapshots and queued operations. PostgreSQL is the source for account workspaces and snapshots that have synced successfully.

## Technology

| Area | Technologies |
| --- | --- |
| Frontend | React 19, JavaScript, Vite, React Router |
| UI | Tailwind CSS v4, Lucide React, responsive project styles |
| Browser storage | Dexie, IndexedDB |
| Offline app shell | PWA manifest, `vite-plugin-pwa`, service worker |
| Backend | Node.js, Express, Zod |
| Database | PostgreSQL, `pg`, ordered SQL migrations |
| Authentication and security | bcryptjs, signed JWT bearer tokens, Helmet, rate limits, per-account ownership checks |
| Tests | Vitest, jsdom, fake-indexeddb, Node test runner, integration smoke test |

## Run locally

### Requirements

- Node.js 20.19+ or 22.12+ (Node 24 is also supported)
- npm 10+
- Docker Desktop with Docker Compose, or a PostgreSQL 16+ database

### Start the app

From the repository root in PowerShell:

```powershell
npm install
Copy-Item server/.env.example server/.env
docker compose up -d --wait db
npm run db:migrate
npm run db:seed
npm run dev
```

Open <http://localhost:5173>. The API runs on <http://localhost:4000>, and Vite proxies `/api` requests to it.

Register an account to create private workspaces and sync them across browser sessions. The local development app also includes a clearly labeled demo sign-in and sample workspace content. Do not treat demo content as account-backed user data.

Without Docker, create a PostgreSQL database and set `DATABASE_URL` in `server/.env` before running migrations.

### Environment variables

| Variable | Local default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Express API port |
| `DATABASE_URL` | `postgres://continuity:continuity@localhost:5432/continuityos` | PostgreSQL connection string |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin |
| `DEMO_USER_ID` | `demo-user` | Owner ID for the demo account |
| `JWT_SECRET` | Generated for local development when blank | Token signing secret. Set a private random value of at least 32 characters for production. |
| `ENABLE_DEMO_AUTH` | `false` | Explicitly enables demo sign-in in production when set to `true` |

Keep `server/.env` private. It is excluded by `.gitignore`. For a deployed API, use HTTPS, set a private `JWT_SECRET` and a specific `CLIENT_ORIGIN`, and leave demo authentication disabled.

The frontend uses `/api` by default. If the API runs on a different origin, set `VITE_API_URL` in the Vite environment before building the client.

## Try the main demo flow

The production service worker runs in the built preview, not in Vite development mode. Start the API in one terminal and use these commands for the frontend preview:

```powershell
npm run build
npm --workspace client run preview -- --host 127.0.0.1
```

Then:

1. Sign in and create a workspace. Edit tasks and notes, change the workflow stage and selected component, and move the editor scroll position.
2. Refresh the workspace. Show that the browser restores the saved local state.
3. Open the same account and workspace in a second browser profile. Show server sync and registered devices.
4. In one browser, use DevTools Network to go offline. Edit the workspace and refresh. Show the offline status and queued operation count.
5. Reconnect and show the queue clear and the new server version arrive in the second browser.
6. To show conflict handling, make competing edits from the same base version. Open Conflict Center, compare versions, resolve the conflict, then preview or restore a version in State History.

For a share-link walkthrough, create a read-only link, open it while signed out, then revoke it. Shared views show the latest server-saved state; pending offline edits are not included until they sync.

### Share link architecture, rules, and constraints

- **Cryptographic token & hashing (`POST /api/workspaces/:id/shares` → `201`):** Generates a 256-bit `base64url` bearer token (`randomBytes(32)`), returns the raw token once, and stores only its SHA-256 hex digest (`workspace_shares.token_hash`) with a configurable TTL (`1–90` days; UI presets: `7`, `30`, `90`).
- **Unauthenticated read-only resolution (`GET /share/:token` & `GET /api/shared/:token` → `200`):** Rate-limited (`120` req / 15 min) with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`; resolves the latest committed `state_snapshots` version (`ORDER BY version DESC LIMIT 1`) where `revoked_at IS NULL AND expires_at > now()`.
- **Immediate revocation (`DELETE /api/workspaces/:id/shares/:shareId` → `204`):** Marks `revoked_at = now()` for owner-verified shares; subsequent lookups return `404`.
- **Persistence & ID constraints:** Pending local IndexedDB edits are excluded until synced to PostgreSQL. Share links require a PostgreSQL-backed `UUID` workspace; `demo-*` sample fixtures and offline-only `local-*` workspaces have no server record and cannot be shared.

## Commands and checks

```powershell
npm run dev                       # Run frontend and API together
npm run dev:client                # Run Vite only
npm run dev:server                # Run Express only
npm run build                     # Build frontend and PWA service worker
npm test                          # Backend and frontend unit tests
npm run test:integration          # API/PostgreSQL integration smoke test
npm run db:migrate                # Apply database migrations
npm run db:seed                   # Ensure the demo user exists
```

`npm run test:integration` needs the API and PostgreSQL running. Unit tests cover local persistence, offline queueing and retry, account isolation, state sanitation, and version/conflict rules. Integration checks cover authentication/profile persistence, multi-session sync and conflicts, account isolation, and share creation/revocation.

Automated checks do not replace a manual browser acceptance test. In particular, the physical browser offline-edit, refresh, reconnect sequence and concurrent authenticated browser-session flow still need to be demonstrated in the target browser setup.

## API

The API lives under `/api`. Private routes require an `Authorization: Bearer <token>` header; the frontend supplies it after sign-in. Main route groups:

- `/auth` for registration, login, demo sign-in, and profile
- `/workspaces` for workspace CRUD, latest snapshot, history, and shares
- `/snapshots`, `/sync`, and `/devices` for state upload and device registration
- `/conflicts` for conflict listing and resolution
- `/shared/:token` for read-only share access
- `/health` for API and database health

See [Project Documentation](docs/PROJECT_DOCUMENTATION.md#9-api-reference) for endpoint details, request behavior, schema, setup, and security notes.

## Repository layout

```text
client/                   React application and browser-side state services
  src/App.jsx             Shell, routes, page views, command palette, shared UI
  src/hooks/              State capture and connectivity hooks
  src/services/           API client, Dexie persistence, sync and sanitation
  public/                 PWA icons and favicon
server/                   Express API and PostgreSQL integration
  src/app.js              API routes, validation and ownership checks
  src/db/migrations/      Ordered PostgreSQL migrations
  src/services/           Snapshot version and conflict rules
docs/                     Full project documentation
docker-compose.yml        Local PostgreSQL service
```

## Known limits

- The app captures supported ContinuityOS workspace state only. It cannot restore arbitrary third-party websites or browser tabs.
- Cross-device updates require a working API connection and a server-created workspace. Offline edits sync after reconnection and successful retry.
- The service worker caches the frontend shell. Background sync after the browser closes is not guaranteed.
- Conflict Center supports keep-local, keep-remote, or a JSON state merge. It does not provide a per-field visual merge editor.
- Snapshot sanitation filters sensitive-looking key names. It does not inspect free-text content, so do not put passwords or secrets in workspace notes.
- A read-only share link grants access to the latest saved snapshot to anyone who has the link until it expires or the owner revokes it.
- Production hosting is not included. The repository provides local Docker/PostgreSQL setup and deployment guidance.

## Full documentation

See [docs/PROJECT_DOCUMENTATION.md](docs/PROJECT_DOCUMENTATION.md) for the data model, complete setup, API reference, security details, offline behavior, testing notes, and hackathon acceptance checklist.
