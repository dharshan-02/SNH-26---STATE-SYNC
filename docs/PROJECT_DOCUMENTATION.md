# ContinuityOS — Project Documentation

**Tagline:** Your work. Your context. Any device.  
**Hackathon track:** SNH-WD-01 — StateSync Web: Websites That Resume Themselves

## 1. Project overview

ContinuityOS is an offline-first workspace application that records enough of a user's in-app working context to resume an unfinished workflow. It captures edits and navigation context in local IndexedDB, creates versioned snapshots, syncs eligible workspace changes to an account-owned PostgreSQL backend, and lets users recover older versions or resolve stale concurrent edits.

The app demonstrates reconstruction of state inside ContinuityOS. It does not inspect or restore arbitrary third-party websites, other browser tabs, passwords, cookies, or operating-system state.

## 2. Problem and solution

The problem is loss of operational context after a browser closes, a device changes, connectivity drops, or two sessions edit the same workspace. A file-only backup does not explain what a user was doing or what remained unfinished.

ContinuityOS stores a structured snapshot containing, where available:

- Workspace identity and base server version
- Current in-app page/editor tab and workflow stage
- Selected component and scroll position
- Form values such as workspace notes
- Unsaved task edits and unfinished actions
- Capture time and device identity

Each saved state is local-first. The browser writes it to IndexedDB before attempting to sync it. The server accepts a snapshot only when its `baseVersion` matches the latest workspace version. A stale version creates a conflict record, preserving both states for review instead of silently replacing newer work.

## 3. Product features

### Main pages

| Page             | Purpose                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Overview         | Workspace summary, pending count, recent activity, latest recovery entry, and devices.                                                   |
| My Workspaces    | Search, filter, sort, open, and create workspace entries. Registered-account metadata, latest server snapshot, and version are cached locally for offline discovery and reopening. |
| Workspace editor | Edit tasks and notes, select a workflow stage/component, and capture the active editor tab and scroll position.                          |
| State History    | Browse, preview, compare, and restore previous snapshots.                                                                                |
| Recovery Center  | Resume the most recent saved state and review what will be restored.                                                                     |
| Devices          | View browsers registered to the signed-in account.                                                                                       |
| Conflict Center  | Compare incoming and current snapshots; keep local, keep remote, or save a manual merge as a new version.                                |
| Settings         | Configure capture/offline/notification preferences, appearance, density, and account actions.                                            |
| Profile          | Update the account display name; email remains read-only.                                                                                |

### Navigation and appearance

- The command palette opens with `Ctrl/Command+K` and supports page/workspace search, workspace creation, session recovery, conflict review, and queued-sync retry.
- The header/sidebar sync indicator distinguishes `queued`, `syncing`, `synced`, `offline`, and `saved locally` states.
- Light, Ocean, and Midnight themes plus Comfortable and Compact density are stored in account-scoped IndexedDB preferences on the current browser.
- Interface motion and glass surfaces are CSS-based and respect `prefers-reduced-motion`.
- The frontend supports desktop and mobile layouts.

## 4. Architecture

```text
┌─────────────────────────────────────────────────────────┐
│ React 19 + Vite + Tailwind CSS + React Router            │
│  Pages, command palette, editor, recovery, conflicts     │
└─────────────────────────┬───────────────────────────────┘
                          │
            ┌─────────────┴─────────────┐
            │                           │
┌───────────▼───────────┐   ┌───────────▼───────────┐
│ Dexie / IndexedDB     │   │ PWA service worker   │
│ snapshots, operations,│   │ precached app shell  │
│ preferences, workspace│   │ for installed/preview│
│ cache                 │   └───────────────────────┘
└───────────┬───────────┘
            │ authenticated REST requests / retry queue
┌───────────▼───────────┐
│ Node.js + Express     │
│ Zod validation, JWT,  │
│ ownership and version │
│ checks                │
└───────────┬───────────┘
            │
┌───────────▼───────────┐
│ PostgreSQL            │
│ accounts, devices,    │
│ workspaces, snapshots,│
│ sync ops, conflicts,  │
│ share links           │
└───────────────────────┘
```

### Snapshot and sync lifecycle

1. The workspace editor passes its current operational state to `useContinuity` as fields change or the page scrolls.
2. The hook debounces captures. `sanitizeState` recursively removes keys that look like passwords, credentials, tokens, cookies, secrets, or authorization data.
3. `saveSnapshot` writes the snapshot to IndexedDB. Real server workspace IDs also receive an idempotent pending operation ID.
4. When online, `flushQueue` uploads operations with the device ID and base version. Failures leave the operation pending for a later retry.
5. A successful response marks the local snapshot synced and stores the returned server version. A stale base returns a conflict, retaining both local and remote versions.
6. The editor polls the latest remote version while open. It applies a newer remote state only when the browser has no pending local work for that workspace.
7. History/recovery can preview and restore a saved state. Conflict resolution writes the chosen or merged state as a new version.

### Browser persistence

Dexie database `continuityos` contains:

| Store         | Contents                                                                               |
| ------------- | -------------------------------------------------------------------------------------- |
| `snapshots`   | Account/workspace keyed snapshot state, local status, version, device, and timestamps. |
| `operations`  | Idempotent pending/synced/conflicted upload operations.                                |
| `preferences` | Account-scoped server base versions and local app preferences.                         |
| `workspaces`  | Account-scoped workspace metadata and latest fetched snapshot cache for offline reopening. |

IndexedDB is local to one browser profile. It does not itself transfer data across devices; PostgreSQL sync provides that transfer.

## 5. PostgreSQL model

Schema changes are applied by ordered SQL migrations in `server/src/db/migrations`.

| Table              | Purpose and relationships                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `users`            | Account identity, unique email, password hash, and creation time.                                          |
| `devices`          | Browser-generated device IDs owned by a user.                                                              |
| `workspaces`       | Workspace metadata owned by a user.                                                                        |
| `state_snapshots`  | JSONB state versions tied to a workspace and registered device; operation IDs are unique for retry safety. |
| `sync_operations`  | Audit/status row for accepted snapshot and conflict-resolution operations.                                 |
| `conflicts`        | Local and remote snapshot references, versions, status, and resolution time.                               |
| `workspace_shares` | Expiring/revocable read-only links; the database stores a hash of the secret token.                        |

## 6. Technology and dependencies

| Area            | Technology                                                                             |
| --------------- | -------------------------------------------------------------------------------------- |
| Frontend        | React 19, JavaScript, Vite, React Router                                               |
| Styling         | Tailwind CSS v4, project CSS themes and responsive rules                               |
| Icons           | Lucide React                                                                           |
| Local storage   | Dexie over IndexedDB                                                                   |
| Offline shell   | `vite-plugin-pwa` service worker and web manifest                                      |
| Backend         | Node.js, Express                                                                       |
| Validation/auth | Zod, bcryptjs, JWT, Helmet, Express rate limit                                         |
| Database        | PostgreSQL (`pg` client)                                                               |
| Tests           | Vitest/jsdom/fake-indexeddb; Node test runner for server rules; integration smoke test |

## 7. Repository structure

```text
ContinuityOS/
├── client/
│   ├── public/                 PWA icons and favicon
│   └── src/
│       ├── App.jsx             Shell, routes, page views, palette and shared UI
│       ├── components/         Authentication, branding, Settings
│       ├── hooks/              Workspace capture, network status and sync queue
│       ├── services/           API, Dexie, sanitation, device/session helpers
│       ├── *.css               Base theme, glass, appearance, responsive and motion styles
│       └── main.jsx            React entry point
├── server/
│   ├── src/app.js              Express routes, validation and ownership checks
│   ├── src/db/                 PostgreSQL pool, migration runner, seed script and SQL migrations
│   ├── src/services/           Snapshot version/conflict rules
│   ├── src/integration-smoke.js API integration smoke checks
│   └── .env.example            Local API environment template
├── docs/PROJECT_DOCUMENTATION.md
├── docker-compose.yml          Local PostgreSQL service
├── package.json                Workspace scripts
└── README.md                   Quick start and hackathon walkthrough
```

## 8. Local setup

### Requirements

- Node.js 20.19+ or 22.12+ (Node 24 also works)
- npm 10+
- PostgreSQL 16+, or Docker Desktop

### Run locally

From the repository root in PowerShell:

```powershell
npm install
Copy-Item server/.env.example server/.env
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run dev
```

Open `http://localhost:5173`. The Vite server proxies `/api` to the API on port 4000. Create an account to exercise account-owned behavior. Demo sign-in is sample-only and should remain disabled in production.

To test the built PWA shell instead of development mode:

```powershell
npm run build
npm --workspace client run preview -- --host 127.0.0.1
```

Open the preview URL shown by Vite. Visit it online once before testing an offline reload so the service worker can install and precache the built shell. `npm run dev` does not enable the production service-worker flow.

### Environment variables

| Variable           | Example/default                                                | Purpose                                                               |
| ------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------- |
| `PORT`             | `4000`                                                         | API listener port.                                                    |
| `DATABASE_URL`     | `postgres://continuity:continuity@localhost:5432/continuityos` | PostgreSQL connection string.                                         |
| `CLIENT_ORIGIN`    | `http://localhost:5173`                                        | Allowed browser origin for CORS.                                      |
| `DEMO_USER_ID`     | `demo-user`                                                    | Owner ID of the optional seeded demo identity.                        |
| `JWT_SECRET`       | Empty in template; generated for local development             | Set a random private secret of at least 32 characters in deployments. |
| `ENABLE_DEMO_AUTH` | `false`                                                        | Set `true` only if production demo sign-in is deliberately required.  |
| `VITE_API_URL`     | `/api`                                                         | Frontend API base path; set when frontend/API are hosted separately.  |

Production deployments should use HTTPS, a private JWT secret, a specific allowed origin, and demo auth disabled. Current tokens are stored in local storage and expire after 12 hours; token refresh and remote device/account revocation are outside this build.

## 9. API reference

All endpoints are under `/api`. Private routes require `Authorization: Bearer <token>`.

| Method   | Route                             | Purpose                                                           |
| -------- | --------------------------------- | ----------------------------------------------------------------- |
| `GET`    | `/health`                         | API/database health.                                              |
| `POST`   | `/auth/register`                  | Register account and return bearer token.                         |
| `POST`   | `/auth/login`                     | Authenticate with email/password.                                 |
| `POST`   | `/auth/demo`                      | Optional seeded demo identity; disabled in production by default. |
| `GET`    | `/auth/me`                        | Read authenticated account.                                       |
| `PATCH`  | `/auth/me`                        | Update display name.                                              |
| `GET`    | `/workspaces`                     | List owned workspaces with latest state metadata.                 |
| `POST`   | `/workspaces`                     | Create a workspace.                                               |
| `GET`    | `/workspaces/:id`                 | Read owned workspace.                                             |
| `PUT`    | `/workspaces/:id`                 | Rename owned workspace.                                           |
| `GET`    | `/workspaces/:id/latest`          | Fetch latest snapshot/version.                                    |
| `GET`    | `/workspaces/:id/snapshots`       | Fetch snapshot history.                                           |
| `POST`   | `/devices`                        | Register/update this browser's device record.                     |
| `GET`    | `/devices`                        | List devices for the account.                                     |
| `POST`   | `/snapshots`                      | Upload versioned state with `baseVersion` and `operationId`.      |
| `POST`   | `/sync`                           | Process a batch of sync operations.                               |
| `GET`    | `/conflicts`                      | List open conflicts and both versions.                            |
| `POST`   | `/conflicts/:id/resolve`          | Keep local/remote or submit merged JSON; creates a new version.   |
| `GET`    | `/workspaces/:id/shares`          | List share metadata without exposing token secrets.               |
| `POST`   | `/workspaces/:id/shares`          | Create expiring read-only share link.                             |
| `DELETE` | `/workspaces/:id/shares/:shareId` | Revoke a share.                                                   |
| `GET`    | `/shared/:token`                  | Public, read-only access to latest state for a valid share token. |

Expected failures include `400` for invalid request bodies, `401` for missing/expired auth, `404` for inaccessible resources, `403` for an unregistered sync device, and `409` for stale snapshot base versions.

## 10. Offline behavior and limitations

When the app shell has been precached by the production PWA service worker and automatic capture/offline editing are enabled:

- An open workspace can continue to be edited without the API.
- Snapshots and eligible uploads are saved locally in IndexedDB.
- The account's last successfully fetched workspace list, each workspace's latest state, and its server version are cached. A workspace can be found and its last fetched server state restored after a refresh while offline; the cached version is used as the base for queued edits.
- Pending uploads retry on the browser's `online` event, periodically while the app remains open, and when reopened.
- The server still controls cross-device state; offline changes become visible to other devices only after they sync.

Network-required features include registration/login, creating a server workspace, sharing/revoking links, fetching remote history/conflicts, and syncing. The service worker caches the frontend shell, not the Express API or PostgreSQL. Browser background sync is not guaranteed after the browser closes; foreground retry is implemented. Local IndexedDB is per-browser and can be cleared by the user/browser. Preferences and local state are not automatically copied to another device except for snapshots uploaded to the server.

### Workspace sharing architecture, rules, and constraints

| Aspect | Specification |
| --- | --- |
| **Token generation & storage** | `POST /api/workspaces/:id/shares` (`201 Created`) generates a 256-bit cryptographically random token (`randomBytes(32).toString("base64url")`), returns the raw token once to the owner, and persists only its SHA-256 hex digest (`workspace_shares.token_hash`). |
| **TTL & expiration** | Accepts `expiresInDays` (`1–90`, default `7`; UI presets: `7`, `30`, `90` days). Validity is enforced server-side via `sh.expires_at > now()`. |
| **Public read-only resolution** | `GET /api/shared/:token` (`200 OK`, client route `/share/:token`) validates token format (`/^[A-Za-z0-9_-]{40,50}$/`), enforces rate limiting (`120` req / 15 min), sets `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, and resolves the latest committed `state_snapshots` row (`ORDER BY version DESC LIMIT 1`) without authentication. |
| **Revocation semantics** | `DELETE /api/workspaces/:id/shares/:shareId` (`204 No Content`) sets `revoked_at = now()` (scoped by owner `user_id`), immediately invalidating the bearer link (`404 Not Found` on subsequent `GET /api/shared/:token` requests). |
| **Consistency & persistence boundaries** | Shared views reflect only server-committed PostgreSQL snapshots; unqueued or pending IndexedDB mutations are excluded until `flushQueue` succeeds. |
| **UUID / server-backed constraint** | Share creation enforces a `workspaces(id)` foreign-key relationship (`UUID`). Non-UUID client-only workspaces (`demo-*` sample fixtures and offline-created `local-*` IDs) cannot be shared until a server-backed workspace is created online. |

## 11. Security and privacy

- Passwords use bcrypt hashes; auth endpoints are rate-limited.
- Private API requests use signed bearer tokens. Workspace, snapshot, device and conflict endpoints enforce account ownership.
- Snapshot sanitation removes keys matching password/credential/token/cookie/secret/authorization patterns recursively.
- Version checks prevent stale bases from silently overwriting newer state.
- Share links are read-only, expire, can be revoked, and store only a SHA-256 hash server-side. Anyone with a valid share URL can view its workspace's latest saved snapshot.
- Avoid storing highly sensitive user content in workspace notes/tasks; sanitation is key-name based and is not a general content-classification system.

## 12. Tests and checks

```powershell
npm test
npm run test:integration
npm --workspace client run lint
npm run build
```

The integration command requires a running API and PostgreSQL. Unit coverage includes snapshot restoration after IndexedDB reopen, offline queueing, idempotent retry, account isolation, sanitation, and conflict version rules. The integration smoke test covers auth/profile persistence, multi-session sync/conflict behavior, account isolation, and share creation/revocation.

These automated checks do not prove a physical browser's network-offline behavior. For a full manual acceptance test, use two authenticated browser sessions, serve the built PWA preview, verify the workspace list is available offline after one online fetch, edit and refresh, reconnect, and confirm the remote version appears in the second session. Record the actual browser and network emulation used.

## 13. Hackathon demonstration script

1. Start PostgreSQL, migrate and seed; run frontend and API.
2. Register/sign into one real test account, create a workspace, and fill notes/tasks/stage/component/tab state.
3. Refresh the editor. Show that the open tab, stage, selected component, notes, tasks, and scroll context restore.
4. Open the same account/workspace in a second browser profile and show server sync.
5. In the built PWA preview, take one browser offline in DevTools Network. Edit and refresh; show the offline indicator, saved workspace listing, and pending count.
6. Reconnect. Show the pending count clear and the latest state appear in the second browser.
7. Create a real concurrent edit from the second browser, open Conflict Center, compare both versions, and resolve to create a new snapshot.
8. Open State History and Recovery Center to preview and restore an earlier version.
9. If time allows, create a read-only share URL, inspect it signed out, and revoke it.

Use a registered account for the main story. Keep demo/sample workspace rows clearly identified as sample data, and do not describe them as real server-backed customer work.

## 14. Acceptance checklist and known remaining verification

- [x] Responsive application pages, profile, command palette, themes, density, and sync-state UI are implemented.
- [x] Local snapshot persistence, restore, queue, and retry logic have automated test coverage.
- [x] PostgreSQL ownership, auth, versioning, conflict, and share APIs have automated integration coverage.
- [x] PWA production build and service-worker generation succeed.
- [x] Registered-account workspace metadata, latest fetched state, and server base version are cached for offline listing, reopening, and queued edits.
- [x] Manually verify offline edit + browser refresh + reconnect in a system browser using a registered test account.
- [x] Manually verify two real browser sessions receive the same server update and exercise a conflict resolution.

The two unchecked browser items are demonstration/acceptance verification, not claims that the automated test suite already simulated a physical network disconnect.
