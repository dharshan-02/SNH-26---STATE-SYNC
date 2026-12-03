import express from "express";
import cors from "cors";
import helmet from "helmet";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import rateLimit from "express-rate-limit";
import { pool } from "./db/pool.js";
import { detectStaleVersion, nextVersion } from "./services/versioning.js";
export const app = express();
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || [
      "http://localhost:5173",
      "http://localhost:4173",
    ],
  }),
);
app.use(express.json({ limit: "1mb" }));
const jwtSecret = process.env.JWT_SECRET || randomBytes(32).toString("hex");
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again in 15 minutes." },
});
const publicShareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const userId = (req) => req.auth.userId;
const workspaceSchema = z.object({ name: z.string().trim().min(1).max(120) });
const snapSchema = z.object({
  workspaceId: z.string().uuid(),
  deviceId: z.string().min(8).max(120),
  state: z.record(z.string(), z.unknown()),
  baseVersion: z.preprocess(
    (v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v),
    z.number().int().nonnegative().nullable().optional(),
  ),
  operationId: z.string().min(8).max(120),
});
async function ownsWorkspace(id, uid) {
  return (
    (
      await pool.query("SELECT id FROM workspaces WHERE id=$1 AND user_id=$2", [
        id,
        uid,
      ])
    ).rowCount > 0
  );
}
app.get(
  "/api/health",
  wrap(async (_req, res) => {
    let db = "ok";
    try {
      await pool.query("SELECT 1");
    } catch {
      db = "unavailable";
    }
    res.status(db === "ok" ? 200 : 503).json({
      status: db === "ok" ? "ok" : "degraded",
      database: db,
      time: new Date().toISOString(),
    });
  }),
);
const identity = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  createdAt: row.createdAt ?? row.created_at,
});
const issueToken = (user) =>
  jwt.sign({ name: user.name, email: user.email }, jwtSecret, {
    subject: user.id,
    expiresIn: "12h",
    issuer: "continuityos-api",
    audience: "continuityos-client",
  });
const credentials = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((value) => Buffer.byteLength(value) <= 72),
});
app.post(
  "/api/auth/register",
  authLimiter,
  wrap(async (req, res) => {
    const fields = z
      .object({
        name: z.string().trim().min(1).max(100),
        email: credentials.shape.email,
        password: credentials.shape.password,
      })
      .parse(req.body);
    const passwordHash = await bcrypt.hash(fields.password, 12);
    const user = await pool.query(
      'INSERT INTO users(id,name,email,password_hash) VALUES($1,$2,$3,$4) RETURNING id,name,email,created_at AS "createdAt"',
      [randomUUID(), fields.name, fields.email, passwordHash],
    );
    const account = identity(user.rows[0]);
    res.status(201).json({ user: account, token: issueToken(account) });
  }),
);
app.post(
  "/api/auth/login",
  authLimiter,
  wrap(async (req, res) => {
    const fields = credentials.parse(req.body);
    const found = await pool.query(
      'SELECT id,name,email,created_at AS "createdAt",password_hash FROM users WHERE email=$1',
      [fields.email],
    );
    if (
      !found.rowCount ||
      !found.rows[0].password_hash ||
      !(await bcrypt.compare(fields.password, found.rows[0].password_hash))
    )
      return res.status(401).json({ error: "Email or password is incorrect." });
    const account = identity(found.rows[0]);
    res.json({ user: account, token: issueToken(account) });
  }),
);
app.post(
  "/api/auth/demo",
  wrap(async (_req, res) => {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ENABLE_DEMO_AUTH !== "true"
    )
      return res.status(404).json({ error: "Demo access is disabled." });
    const found = await pool.query(
      'SELECT id,name,email,created_at AS "createdAt" FROM users WHERE id=$1',
      [process.env.DEMO_USER_ID || "demo-user"],
    );
    if (!found.rowCount)
      return res.status(503).json({ error: "Demo account is not seeded." });
    const account = identity(found.rows[0]);
    res.json({ user: account, token: issueToken(account) });
  }),
);
function requireAuth(req, res, next) {
  const token = req.header("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Sign in to continue." });
  try {
    const claims = jwt.verify(token, jwtSecret, {
      issuer: "continuityos-api",
      audience: "continuityos-client",
    });
    req.auth = { userId: claims.sub, name: claims.name, email: claims.email };
    next();
  } catch {
    res.status(401).json({ error: "Your session expired. Sign in again." });
  }
}
app.use("/api", (req, res, next) =>
  req.path === "/health" ||
  req.path.startsWith("/auth/") ||
  req.path.startsWith("/shared/")
    ? next()
    : requireAuth(req, res, next),
);
const shareHash = (token) => createHash("sha256").update(token).digest("hex");
app.get(
  "/api/shared/:token",
  publicShareLimiter,
  wrap(async (req, res) => {
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(req.params.token))
      return res.status(404).json({ error: "This share link is unavailable." });
    const { rows } = await pool.query(
      `SELECT w.id AS "workspaceId",w.workspace_name AS "workspaceName",s.state_json AS state,s.version,s.created_at AS "createdAt",sh.expires_at AS "expiresAt" FROM workspace_shares sh JOIN workspaces w ON w.id=sh.workspace_id LEFT JOIN LATERAL (SELECT state_json,version,created_at FROM state_snapshots WHERE workspace_id=w.id ORDER BY version DESC LIMIT 1) s ON true WHERE sh.token_hash=$1 AND sh.revoked_at IS NULL AND sh.expires_at>now()`,
      [shareHash(req.params.token)],
    );
    if (!rows.length)
      return res.status(404).json({ error: "This share link is unavailable." });
    const row = rows[0];
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    res.json({
      workspace: { id: row.workspaceId, name: row.workspaceName },
      snapshot: row.state
        ? {
            state: row.state,
            version: Number(row.version),
            createdAt: row.createdAt,
          }
        : null,
      expiresAt: row.expiresAt,
      permission: "view",
    });
  }),
);
app.get(
  "/api/auth/me",
  requireAuth,
  wrap(async (req, res) => {
    const found = await pool.query(
      'SELECT id,name,email,created_at AS "createdAt" FROM users WHERE id=$1',
      [userId(req)],
    );
    if (!found.rowCount)
      return res.status(401).json({ error: "Account no longer exists." });
    res.json({ user: identity(found.rows[0]) });
  }),
);
app.patch(
  "/api/auth/me",
  requireAuth,
  wrap(async (req, res) => {
    const { name } = z
      .object({ name: z.string().trim().min(1).max(100) })
      .strict()
      .parse(req.body);
    const { rows } = await pool.query(
      'UPDATE users SET name=$1 WHERE id=$2 RETURNING id,name,email,created_at AS "createdAt"',
      [name, userId(req)],
    );
    if (!rows.length)
      return res.status(404).json({ error: "Account no longer exists." });
    res.json({ user: identity(rows[0]) });
  }),
);
app.get(
  "/api/workspaces",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT w.id,w.workspace_name AS name,w.created_at AS "createdAt",w.updated_at AS "updatedAt",s.state_json AS state,s.version FROM workspaces w LEFT JOIN LATERAL (SELECT state_json,version FROM state_snapshots WHERE workspace_id=w.id ORDER BY version DESC LIMIT 1) s ON true WHERE w.user_id=$1 ORDER BY w.updated_at DESC`,
      [userId(req)],
    );
    res.json(rows);
  }),
);
app.post(
  "/api/workspaces",
  wrap(async (req, res) => {
    const body = workspaceSchema.parse(req.body);
    const { rows } = await pool.query(
      'INSERT INTO workspaces(user_id,workspace_name) VALUES($1,$2) RETURNING id,workspace_name AS name,created_at AS "createdAt"',
      [userId(req), body.name],
    );
    res.status(201).json(rows[0]);
  }),
);
app.get(
  "/api/workspaces/:id",
  wrap(async (req, res) => {
    if (!(await ownsWorkspace(req.params.id, userId(req))))
      return res.status(404).json({ error: "Workspace not found" });
    const { rows } = await pool.query(
      'SELECT id,workspace_name AS name,created_at AS "createdAt",updated_at AS "updatedAt" FROM workspaces WHERE id=$1',
      [req.params.id],
    );
    res.json(rows[0]);
  }),
);
app.put(
  "/api/workspaces/:id",
  wrap(async (req, res) => {
    const body = workspaceSchema.parse(req.body);
    const { rows } = await pool.query(
      'UPDATE workspaces SET workspace_name=$1,updated_at=now() WHERE id=$2 AND user_id=$3 RETURNING id,workspace_name AS name,updated_at AS "updatedAt"',
      [body.name, req.params.id, userId(req)],
    );
    if (!rows.length)
      return res.status(404).json({ error: "Workspace not found" });
    res.json(rows[0]);
  }),
);
app.get(
  "/api/workspaces/:id/shares",
  wrap(async (req, res) => {
    if (!(await ownsWorkspace(req.params.id, userId(req))))
      return res.status(404).json({ error: "Workspace not found" });
    const { rows } = await pool.query(
      `SELECT id,created_at AS "createdAt",expires_at AS "expiresAt",revoked_at AS "revokedAt" FROM workspace_shares WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 30`,
      [req.params.id],
    );
    res.json(rows);
  }),
);
app.post(
  "/api/workspaces/:id/shares",
  wrap(async (req, res) => {
    const body = z
      .object({ expiresInDays: z.number().int().min(1).max(90).default(7) })
      .parse(req.body ?? {});
    if (!(await ownsWorkspace(req.params.id, userId(req))))
      return res.status(404).json({ error: "Workspace not found" });
    const token = randomBytes(32).toString("base64url");
    const { rows } = await pool.query(
      `INSERT INTO workspace_shares(workspace_id,created_by,token_hash,expires_at) VALUES($1,$2,$3,now()+($4::int * interval '1 day')) RETURNING id,created_at AS "createdAt",expires_at AS "expiresAt"`,
      [req.params.id, userId(req), shareHash(token), body.expiresInDays],
    );
    res.status(201).json({ ...rows[0], token, permission: "view" });
  }),
);
app.delete(
  "/api/workspaces/:id/shares/:shareId",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `UPDATE workspace_shares sh SET revoked_at=now() FROM workspaces w WHERE sh.id=$1 AND sh.workspace_id=$2 AND w.id=sh.workspace_id AND w.user_id=$3 AND sh.revoked_at IS NULL RETURNING sh.id`,
      [req.params.shareId, req.params.id, userId(req)],
    );
    if (!rows.length)
      return res.status(404).json({ error: "Active share link not found" });
    res.status(204).end();
  }),
);
app.get(
  "/api/workspaces/:id/latest",
  wrap(async (req, res) => {
    if (!(await ownsWorkspace(req.params.id, userId(req))))
      return res.status(404).json({ error: "Workspace not found" });
    const { rows } = await pool.query(
      'SELECT id,state_json AS state,version,base_version AS "baseVersion",created_at AS "createdAt",device_id AS "deviceId" FROM state_snapshots WHERE workspace_id=$1 ORDER BY version DESC LIMIT 1',
      [req.params.id],
    );
    res.json(rows[0] || null);
  }),
);
app.get(
  "/api/workspaces/:id/snapshots",
  wrap(async (req, res) => {
    if (!(await ownsWorkspace(req.params.id, userId(req))))
      return res.status(404).json({ error: "Workspace not found" });
    const { rows } = await pool.query(
      'SELECT s.id,s.state_json AS state,s.version,s.created_at AS "createdAt",d.device_name AS "deviceName" FROM state_snapshots s JOIN devices d ON d.id=s.device_id WHERE s.workspace_id=$1 ORDER BY s.version DESC LIMIT 200',
      [req.params.id],
    );
    res.json(rows);
  }),
);
app.post(
  "/api/devices",
  wrap(async (req, res) => {
    const schema = z.object({
      deviceId: z.string().min(8).max(120),
      deviceName: z.string().trim().min(1).max(100),
    });
    const b = schema.parse(req.body),
      uid = userId(req);
    const { rows } = await pool.query(
      `INSERT INTO devices(id,user_id,device_name,last_seen) VALUES($1,$2,$3,now()) ON CONFLICT(id) DO UPDATE SET device_name=EXCLUDED.device_name,last_seen=now() WHERE devices.user_id=EXCLUDED.user_id RETURNING id,user_id AS "userId",device_name AS "deviceName",last_seen AS "lastSeen"`,
      [b.deviceId, uid, b.deviceName],
    );
    if (!rows.length)
      return res
        .status(409)
        .json({ error: "Device ID belongs to another account" });
    res.status(201).json(rows[0]);
  }),
);
app.get(
  "/api/devices",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT id,device_name AS "deviceName",last_seen AS "lastSeen" FROM devices WHERE user_id=$1 ORDER BY last_seen DESC',
      [userId(req)],
    );
    res.json(rows);
  }),
);
app.post(
  "/api/snapshots",
  wrap(async (req, res) => {
    const b = snapSchema.parse(req.body),
      uid = userId(req);
    if (!(await ownsWorkspace(b.workspaceId, uid)))
      return res.status(404).json({ error: "Workspace not found" });
    const dev = await pool.query(
      "SELECT id FROM devices WHERE id=$1 AND user_id=$2",
      [b.deviceId, uid],
    );
    if (!dev.rowCount)
      return res
        .status(403)
        .json({ error: "Register this device before syncing" });
    const prior = await pool.query(
      "SELECT s.id,s.version,c.id AS conflict_id,c.local_version,c.remote_version,c.created_at FROM state_snapshots s LEFT JOIN conflicts c ON c.local_snapshot_id=s.id AND c.status='open' WHERE s.operation_id=$1",
      [b.operationId],
    );
    if (prior.rowCount) {
      const p = prior.rows[0];
      if (p.conflict_id)
        return res.status(409).json({
          error: "Concurrent update detected",
          conflict: {
            id: p.conflict_id,
            localVersion: Number(p.local_version),
            remoteVersion: Number(p.remote_version),
            createdAt: p.created_at,
          },
        });
      return res.json({
        id: p.id,
        version: Number(p.version),
        idempotent: true,
      });
    }
    const latest = (
      await pool.query(
        "SELECT id,version FROM state_snapshots WHERE workspace_id=$1 ORDER BY version DESC LIMIT 1",
        [b.workspaceId],
      )
    ).rows[0];
    if (latest && detectStaleVersion(b.baseVersion, latest.version)) {
      const version = nextVersion(latest.version),
        client = await pool.connect();
      try {
        await client.query("BEGIN");
        const local = await client.query(
          "INSERT INTO state_snapshots(workspace_id,device_id,state_json,version,base_version,operation_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
          [
            b.workspaceId,
            b.deviceId,
            b.state,
            version,
            b.baseVersion ?? null,
            b.operationId,
          ],
        );
        await client.query(
          "INSERT INTO sync_operations(snapshot_id,operation_id,operation_type,sync_status) VALUES($1,$2,'snapshot','conflict') ON CONFLICT(operation_id) DO NOTHING",
          [local.rows[0].id, b.operationId],
        );
        const conflict = await client.query(
          'INSERT INTO conflicts(workspace_id,local_snapshot_id,remote_snapshot_id,local_version,remote_version) VALUES($1,$2,$3,$4,$5) RETURNING id,local_version AS "localVersion",remote_version AS "remoteVersion",created_at AS "createdAt"',
          [b.workspaceId, local.rows[0].id, latest.id, version, latest.version],
        );
        await client.query("COMMIT");
        return res.status(409).json({
          error: "Concurrent update detected",
          conflict: conflict.rows[0],
        });
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
    const version = nextVersion(latest?.version),
      client = await pool.connect();
    try {
      await client.query("BEGIN");
      const saved = await client.query(
        'INSERT INTO state_snapshots(workspace_id,device_id,state_json,version,base_version,operation_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,version,created_at AS "createdAt"',
        [
          b.workspaceId,
          b.deviceId,
          b.state,
          version,
          b.baseVersion ?? null,
          b.operationId,
        ],
      );
      await client.query(
        "INSERT INTO sync_operations(snapshot_id,operation_id,operation_type,sync_status) VALUES($1,$2,'snapshot','synced') ON CONFLICT(operation_id) DO NOTHING",
        [saved.rows[0].id, b.operationId],
      );
      await client.query("UPDATE workspaces SET updated_at=now() WHERE id=$1", [
        b.workspaceId,
      ]);
      await client.query("UPDATE devices SET last_seen=now() WHERE id=$1", [
        b.deviceId,
      ]);
      await client.query("COMMIT");
      res
        .status(201)
        .json({ ...saved.rows[0], version: Number(saved.rows[0].version) });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }),
);
app.post(
  "/api/sync",
  wrap(async (req, res) => {
    const ops = z
      .array(
        z.object({
          workspaceId: z.string().uuid(),
          deviceId: z.string(),
          state: z.record(z.string(), z.unknown()),
          baseVersion: z.number().int().nullable(),
          operationId: z.string(),
        }),
      )
      .max(100)
      .parse(req.body.operations);
    const results = [];
    for (const op of ops) {
      const r = await fetch(
        `http://localhost:${process.env.PORT || 4000}/api/snapshots`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: req.header("authorization"),
          },
          body: JSON.stringify(op),
        },
      );
      results.push({
        operationId: op.operationId,
        status: r.status,
        body: await r.json(),
      });
    }
    res.json({ results });
  }),
);
app.get(
  "/api/conflicts",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT c.id,c.workspace_id AS "workspaceId",c.local_version AS "localVersion",c.remote_version AS "remoteVersion",c.status,c.created_at AS "createdAt",l.state_json AS "localState",r.state_json AS "remoteState" FROM conflicts c JOIN workspaces w ON w.id=c.workspace_id JOIN state_snapshots l ON l.id=c.local_snapshot_id JOIN state_snapshots r ON r.id=c.remote_snapshot_id WHERE w.user_id=$1 AND c.status='open' ORDER BY c.created_at DESC`,
      [userId(req)],
    );
    res.json(rows);
  }),
);
app.post(
  "/api/conflicts/:id/resolve",
  wrap(async (req, res) => {
    const schema = z.object({
      choice: z.enum(["local", "remote", "merge"]),
      state: z.record(z.string(), z.unknown()).optional(),
    });
    const b = schema.parse(req.body),
      uid = userId(req),
      client = await pool.connect();
    try {
      await client.query("BEGIN");
      const got = await client.query(
        `SELECT c.*,w.user_id,l.state_json AS local_state,r.state_json AS remote_state,r.device_id FROM conflicts c JOIN workspaces w ON w.id=c.workspace_id JOIN state_snapshots l ON l.id=c.local_snapshot_id JOIN state_snapshots r ON r.id=c.remote_snapshot_id WHERE c.id=$1 AND w.user_id=$2 AND c.status='open' FOR UPDATE`,
        [req.params.id, uid],
      );
      if (!got.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Open conflict not found" });
      }
      const c = got.rows[0],
        state =
          b.choice === "local"
            ? c.local_state
            : b.choice === "remote"
              ? c.remote_state
              : b.state || { ...c.remote_state, ...c.local_state },
        latest = Number(
          (
            await client.query(
              "SELECT max(version) v FROM state_snapshots WHERE workspace_id=$1",
              [c.workspace_id],
            )
          ).rows[0].v,
        ),
        version = latest + 1,
        operationId = `resolve-${c.id}-${version}`;
      const saved = await client.query(
        'INSERT INTO state_snapshots(workspace_id,device_id,state_json,version,base_version,operation_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,version,created_at AS "createdAt"',
        [c.workspace_id, c.device_id, state, version, latest, operationId],
      );
      await client.query(
        "INSERT INTO sync_operations(snapshot_id,operation_id,operation_type,sync_status) VALUES($1,$2,'conflict_resolution','synced')",
        [saved.rows[0].id, operationId],
      );
      await client.query(
        "UPDATE conflicts SET status='resolved',resolved_at=now() WHERE id=$1",
        [c.id],
      );
      await client.query("COMMIT");
      res.json({ ...saved.rows[0], state });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }),
);
app.use((err, _req, res, _next) => {
  if (err instanceof z.ZodError)
    return res.status(400).json({
      error: "Invalid request",
      details: err.issues.map((x) => ({ path: x.path, message: x.message })),
    });
  if (err.code === "23505")
    return res
      .status(409)
      .json({ error: "An account with this email already exists." });
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
