import Dexie from "dexie";
export const db = new Dexie("continuityos");
db.version(1).stores({
  snapshots: "++id,workspaceId,version,createdAt",
  operations: "++id,&operationId,workspaceId,status,createdAt",
  preferences: "key",
});
db.version(2).stores({
  snapshots: "++id,workspaceId,version,createdAt",
  operations: "++id,&operationId,workspaceId,status,createdAt,snapshotId",
  preferences: "key",
});
db.version(3)
  .stores({
    snapshots:
      "++id,accountId,workspaceId,[accountId+workspaceId],version,createdAt",
    operations:
      "++id,&operationId,accountId,workspaceId,[accountId+status],status,createdAt,snapshotId",
    preferences: "key",
  })
  .upgrade(async (tx) => {
    await tx.snapshots.toCollection().modify((row) => {
      if (!row.accountId) row.accountId = "demo-user";
    });
    await tx.operations.toCollection().modify((row) => {
      if (!row.accountId) row.accountId = "demo-user";
    });
    const preferences = await tx.preferences.toCollection().toArray();
    for (const preference of preferences) {
      if (preference.key.startsWith("base:")) {
        await tx.preferences.put({
          ...preference,
          key: `base:demo-user:${preference.key.slice("base:".length)}`,
        });
        await tx.preferences.delete(preference.key);
      } else if (preference.key === "settings") {
        await tx.preferences.put({ ...preference, key: "settings:demo-user" });
        await tx.preferences.delete(preference.key);
      }
    }
  });
db.version(4).stores({
  snapshots:
    "++id,accountId,workspaceId,[accountId+workspaceId],version,createdAt",
  operations:
    "++id,&operationId,accountId,workspaceId,[accountId+status],status,createdAt,snapshotId",
  preferences: "key",
  workspaces: "[accountId+id],accountId,updatedAt",
});
