// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { getDeviceId } from "./device";
import {
  cacheWorkspaceList,
  flushQueue,
  getPreferences,
  initializeWorkspace,
  listCachedWorkspaces,
  listSnapshots,
  pendingCount,
  restoreLatest,
  savePreferences,
  saveSnapshot,
} from "./stateService";

const originalOnline = navigator.onLine;
const originalFetch = globalThis.fetch;

beforeEach(async () => {
  await db.delete();
  await db.open();
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: false,
  });
});

describe("offline state persistence", () => {
  it("restores captured workspace state after closing and reopening IndexedDB", async () => {
    const state = {
      workspaceId: "demo-store",
      page: "Workspace editor",
      editorTab: "Notes",
      workflowStage: "Testing",
      selectedComponent: "Checkout flow",
      scrollPosition: 285,
      formValues: { notes: "Verify the return flow" },
      unsavedChanges: {
        tasks: [{ id: "task-1", title: "Test checkout", done: false }],
      },
      pendingActions: ["Test checkout"],
    };

    await saveSnapshot(state);
    await db.close();
    await db.open();

    await expect(restoreLatest("demo-store")).resolves.toMatchObject(state);
    expect(await pendingCount()).toBe(0);
  });

  it("queues real workspace edits for upload while offline", async () => {
    const workspaceId = "7ca1480e-2bdf-4d1b-a042-f36bf7d559c8";
    await saveSnapshot({
      workspaceId,
      unsavedChanges: { title: "Edited offline" },
    });
    expect(await pendingCount()).toBe(1);
    await expect(restoreLatest(workspaceId)).resolves.toMatchObject({
      workspaceId,
      unsavedChanges: { title: "Edited offline" },
    });
  });

  it("retries the queued operation after reconnecting and preserves its idempotency key", async () => {
    const workspaceId = "7ca1480e-2bdf-4d1b-a042-f36bf7d559c8";
    const fetchMock = vi.fn(async (_url, options) => ({
      ok: true,
      status: 201,
      json: async () => ({ id: "server-snapshot", version: 1 }),
      options,
    }));
    globalThis.fetch = fetchMock;
    await saveSnapshot({
      workspaceId,
      unsavedChanges: { title: "Queued edit" },
    });
    expect(await pendingCount()).toBe(1);

    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    await flushQueue();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.operationId).toBeTruthy();
    expect(sent.state.unsavedChanges.title).toBe("Queued edit");
    expect(await pendingCount()).toBe(0);
  });

  it("persists capture preferences in IndexedDB", async () => {
    await savePreferences({ auto: false, offline: false });
    await db.close();
    await db.open();
    await expect(getPreferences()).resolves.toMatchObject({
      auto: false,
      offline: false,
    });
  });

  it("keeps a fresh account-scoped workspace index for offline browsing", async () => {
    const first = { id: "workspace-a", name: "Design review" };
    const second = { id: "workspace-b", name: "Roadmap" };
    await cacheWorkspaceList([first, second], "account-a");

    expect(await listCachedWorkspaces("account-a")).toHaveLength(2);
    expect(await listCachedWorkspaces("account-b")).toEqual([]);

    await cacheWorkspaceList([second], "account-a");
    await expect(listCachedWorkspaces("account-a")).resolves.toMatchObject([
      { id: "workspace-b", name: "Roadmap" },
    ]);
  });

  it("restores the cached server state and version when reopening offline", async () => {
    const workspaceId = "7ca1480e-2bdf-4d1b-a042-f36bf7d559c8";
    const state = {
      workspaceId,
      page: "Workspace editor",
      workflowStage: "Review",
      unsavedChanges: { notes: "Cached server snapshot" },
    };
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline"));
    await cacheWorkspaceList(
      [{ id: workspaceId, name: "Review board", state, version: 7 }],
      "account-a",
    );

    await expect(restoreLatest(workspaceId, "account-a")).resolves.toEqual(
      state,
    );
    await expect(initializeWorkspace(workspaceId, "account-a")).resolves.toBe(
      7,
    );
    await expect(initializeWorkspace(workspaceId, "account-b")).resolves.toBe(
      null,
    );
  });

  it("keeps snapshots, pending work and device identities isolated per account", async () => {
    const workspaceId = "7ca1480e-2bdf-4d1b-a042-f36bf7d559c8";
    await saveSnapshot(
      { workspaceId, unsavedChanges: { title: "Account A" } },
      "account-a",
    );
    await saveSnapshot(
      { workspaceId, unsavedChanges: { title: "Account B" } },
      "account-b",
    );
    expect(await pendingCount("account-a")).toBe(1);
    expect(await pendingCount("account-b")).toBe(1);
    expect(
      (await listSnapshots("account-a")).map(
        (row) => row.state.unsavedChanges.title,
      ),
    ).toEqual(["Account A"]);
    expect(getDeviceId("account-a")).not.toBe(getDeviceId("account-b"));
  });

  it("marks a rejected stale edit as a conflict instead of retrying forever", async () => {
    const workspaceId = "7ca1480e-2bdf-4d1b-a042-f36bf7d559c8";
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({ conflict: { id: "conflict-1" } }),
    }));
    await saveSnapshot({
      workspaceId,
      unsavedChanges: { title: "Stale edit" },
    });
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    await flushQueue();
    expect(await pendingCount()).toBe(0);
    const row = await db.snapshots
      .where("workspaceId")
      .equals(workspaceId)
      .first();
    expect(row.status).toBe("conflict");
  });
});

afterEach(() => {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: originalOnline,
  });
  globalThis.fetch = originalFetch;
});
