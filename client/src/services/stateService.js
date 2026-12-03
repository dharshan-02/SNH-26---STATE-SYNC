import { db } from "./db";
import { getDeviceId } from "./device";
import { getLatest, uploadSnapshot } from "./api";
import { sanitizeState } from "./sanitizeState";

const baseKey = (accountId, workspaceId) => `base:${accountId}:${workspaceId}`;
const settingsKey = (accountId) => `settings:${accountId}`;
const serverWorkspaceId = (value) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export async function saveSnapshot(state, accountId = "demo-user") {
  const clean = sanitizeState(structuredClone(state));
  const workspaceId = clean.workspaceId || "unassigned";
  const base = await db.preferences.get(baseKey(accountId, workspaceId));
  if (clean.baseVersion === undefined && base?.value != null)
    clean.baseVersion = Number(base.value);
  const row = {
    accountId,
    workspaceId,
    state: clean,
    version: Date.now(),
    createdAt: new Date().toISOString(),
    deviceId: getDeviceId(accountId),
    status: serverWorkspaceId(workspaceId) ? "pending" : "local",
  };
  const id = await db.snapshots.add(row);
  if (serverWorkspaceId(workspaceId)) {
    await db.operations.add({
      accountId,
      operationId: crypto.randomUUID(),
      workspaceId,
      snapshotId: id,
      status: "pending",
      createdAt: row.createdAt,
    });
    void flushQueue(accountId);
  }
  return row;
}

async function syncOne(row, id, operationId) {
  if (!navigator.onLine) return false;
  const base = await db.preferences.get(
    baseKey(row.accountId, row.workspaceId),
  );
  const rawBase = base?.value ?? row.state.baseVersion ?? null;
  const remote = await uploadSnapshot({
    workspaceId: row.workspaceId,
    deviceId: row.deviceId,
    state: row.state,
    baseVersion: rawBase !== null ? Number(rawBase) : null,
    operationId,
  });
  if (remote.conflict) {
    await db.snapshots.update(id, { status: "conflict" });
    const ops = await db.operations.where("snapshotId").equals(id).toArray();
    await Promise.all(
      ops.map((op) => db.operations.update(op.id, { status: "conflict" })),
    );
    return true;
  }
  const syncedVersion = Number(remote.version);
  await db.snapshots.update(id, {
    status: "synced",
    version: syncedVersion,
    syncedAt: remote.createdAt || new Date().toISOString(),
  });
  await db.preferences.put({
    key: baseKey(row.accountId, row.workspaceId),
    value: syncedVersion,
  });
  const ops = await db.operations.where("snapshotId").equals(id).toArray();
  await Promise.all(
    ops.map((op) => db.operations.update(op.id, { status: "synced" })),
  );
  return false;
}

const flushing = new Map();
export async function flushQueue(accountId = "demo-user") {
  if (!navigator.onLine) return;
  if (flushing.has(accountId)) return flushing.get(accountId);
  const job = (async () => {
    const ops = await db.operations
      .where("[accountId+status]")
      .equals([accountId, "pending"])
      .toArray();
    for (const op of ops) {
      const row = await db.snapshots.get(op.snapshotId);
      if (row)
        try {
          const conflict = await syncOne(row, op.snapshotId, op.operationId);
          if (conflict) break;
        } catch {
          break;
        }
    }
  })();
  flushing.set(accountId, job);
  try {
    await job;
  } finally {
    flushing.delete(accountId);
  }
}

export async function restoreLatest(workspaceId, accountId = "demo-user") {
  const local = (
    await db.snapshots
      .where("[accountId+workspaceId]")
      .equals([accountId, workspaceId])
      .toArray()
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  try {
    const remote = await getLatest(workspaceId);
    if (remote?.version) {
      await db.preferences.put({
        key: baseKey(accountId, workspaceId),
        value: Number(remote.version),
      });
      if (
        remote.state &&
        (!local[0] || new Date(remote.createdAt) > new Date(local[0].createdAt))
      )
        return remote.state;
    }
  } catch {}
  const cachedWorkspace = await db.workspaces
    .get([accountId, workspaceId])
    .catch(() => null);
  return local[0]?.state || cachedWorkspace?.state || null;
}

export async function initializeWorkspace(
  workspaceId,
  accountId = "demo-user",
) {
  try {
    const remote = await getLatest(workspaceId);
    if (remote?.version) {
      await db.preferences.put({
        key: baseKey(accountId, workspaceId),
        value: Number(remote.version),
      });
      return Number(remote.version);
    }
  } catch {}
  return (
    (await db.preferences.get(baseKey(accountId, workspaceId)))?.value ?? null
  );
}

export const setWorkspaceBase = (
  workspaceId,
  version,
  accountId = "demo-user",
) =>
  db.preferences.put({
    key: baseKey(accountId, workspaceId),
    value: Number(version),
  });

export async function listSnapshots(accountId = "demo-user") {
  return (
    await db.snapshots.where("accountId").equals(accountId).sortBy("createdAt")
  ).reverse();
}

export async function cacheWorkspaceList(workspaces, accountId = "demo-user") {
  const cachedAt = new Date().toISOString();
  await db.transaction("rw", db.workspaces, db.preferences, async () => {
    await db.workspaces.where("accountId").equals(accountId).delete();
    if (workspaces.length) {
      await db.workspaces.bulkPut(
        workspaces.map((workspace) => ({
          ...workspace,
          accountId,
          cachedAt,
        })),
      );
      const baseEntries = workspaces
        .filter(
          (workspace) =>
            workspace.version != null &&
            Number.isFinite(Number(workspace.version)),
        )
        .map((workspace) => ({
          key: baseKey(accountId, workspace.id),
          value: Number(workspace.version),
        }));
      if (baseEntries.length) await db.preferences.bulkPut(baseEntries);
    }
  });
}

export async function cacheWorkspace(workspace, accountId = "demo-user") {
  await db.transaction("rw", db.workspaces, db.preferences, async () => {
    await db.workspaces.put({
      ...workspace,
      accountId,
      cachedAt: new Date().toISOString(),
    });
    if (workspace.version != null && Number.isFinite(Number(workspace.version)))
      await db.preferences.put({
        key: baseKey(accountId, workspace.id),
        value: Number(workspace.version),
      });
  });
}

export async function listCachedWorkspaces(accountId = "demo-user") {
  const rows = await db.workspaces
    .where("accountId")
    .equals(accountId)
    .toArray();
  return rows.sort((a, b) =>
    (b.updatedAt || b.createdAt || b.cachedAt || "").localeCompare(
      a.updatedAt || a.createdAt || a.cachedAt || "",
    ),
  );
}

export async function pendingCount(accountId = "demo-user") {
  return db.operations
    .where("[accountId+status]")
    .equals([accountId, "pending"])
    .count();
}

const defaultPreferences = {
  auto: true,
  offline: true,
  notice: true,
  theme: "light",
  density: "comfortable",
};
export async function getPreferences(accountId = "demo-user") {
  const stored = await db.preferences.get(settingsKey(accountId));
  return { ...defaultPreferences, ...stored?.value };
}
export async function savePreferences(value, accountId = "demo-user") {
  await db.preferences.put({
    key: settingsKey(accountId),
    value: { ...defaultPreferences, ...value },
  });
  return getPreferences(accountId);
}
