import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "./db/pool.js";

const base = process.env.TEST_API_URL || "http://localhost:4000/api";
const suffix = randomUUID();
const email = `continuity-smoke-${suffix}@example.test`;
const password = `C0ntinuity-${suffix.slice(0, 12)}!`;
const headers = (token) => ({ authorization: `Bearer ${token}` });
async function request(
  path,
  { method = "GET", token, body, extraHeaders = {} } = {},
) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? headers(token) : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  return { status: response.status, data };
}

let userId;
try {
  const health = await request("/health");
  assert.equal(health.status, 200, "API/database must be available");

  const registered = await request("/auth/register", {
    method: "POST",
    body: { name: "Sync smoke test", email, password },
  });
  assert.equal(registered.status, 201, "registration succeeds");
  userId = registered.data.user.id;

  const firstSession = await request("/auth/login", {
    method: "POST",
    body: { email: email.toUpperCase(), password },
  });
  const secondSession = await request("/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(firstSession.status, 200, "login is case-insensitive for email");
  assert.equal(
    secondSession.status,
    200,
    "a second browser session can sign in",
  );

  const unauthenticated = await request("/workspaces", {
    extraHeaders: { "x-demo-user": "demo-user" },
  });
  assert.equal(
    unauthenticated.status,
    401,
    "legacy identity header is rejected",
  );

  const a = firstSession.data.token;
  const b = secondSession.data.token;
  const updatedProfile = await request("/auth/me", {
    method: "PATCH",
    token: a,
    body: { name: "Updated smoke profile" },
  });
  assert.equal(
    updatedProfile.status,
    200,
    "profile can be updated by its owner",
  );
  assert.equal(updatedProfile.data.user.name, "Updated smoke profile");
  assert.ok(
    updatedProfile.data.user.createdAt,
    "profile includes account creation date",
  );
  const secondProfile = await request("/auth/me", { token: b });
  assert.equal(
    secondProfile.data.user.name,
    "Updated smoke profile",
    "profile changes appear across authenticated sessions",
  );
  const deviceA = `smoke-device-a-${suffix}`;
  const deviceB = `smoke-device-b-${suffix}`;
  for (const [token, deviceId, deviceName] of [
    [a, deviceA, "Smoke browser A"],
    [b, deviceB, "Smoke browser B"],
  ]) {
    const device = await request("/devices", {
      method: "POST",
      token,
      body: { deviceId, deviceName },
    });
    assert.equal(
      device.status,
      201,
      "account can register separate browser devices",
    );
  }

  const workspace = await request("/workspaces", {
    method: "POST",
    token: a,
    body: { name: "Two-session sync smoke" },
  });
  assert.equal(workspace.status, 201);
  const workspaceId = workspace.data.id;
  const remoteState = {
    workspaceId,
    selectedComponent: "Remote panel",
    remoteValue: "kept",
  };
  const firstSnapshot = await request("/snapshots", {
    method: "POST",
    token: a,
    body: {
      workspaceId,
      deviceId: deviceA,
      state: remoteState,
      baseVersion: null,
      operationId: `smoke-op-a-${suffix}`,
    },
  });
  assert.equal(firstSnapshot.status, 201);

  const createdShare = await request(`/workspaces/${workspaceId}/shares`, {
    method: "POST",
    token: a,
    body: { expiresInDays: 7 },
  });
  assert.equal(
    createdShare.status,
    201,
    "workspace owner can create a share link",
  );
  assert.equal(createdShare.data.permission, "view");
  const publicView = await request(`/shared/${createdShare.data.token}`);
  assert.equal(
    publicView.status,
    200,
    "a recipient can open the share without sign-in",
  );
  assert.equal(publicView.data.workspace.id, workspaceId);
  assert.equal(
    publicView.data.snapshot.state.selectedComponent,
    "Remote panel",
  );
  const listedShares = await request(`/workspaces/${workspaceId}/shares`, {
    token: a,
  });
  assert.equal(listedShares.status, 200);
  assert.equal(listedShares.data.length, 1);
  assert.equal(
    listedShares.data[0].token,
    undefined,
    "server never returns saved raw share token",
  );

  const localState = {
    workspaceId,
    selectedComponent: "Local panel",
    localValue: "kept",
  };
  const staleSnapshot = await request("/snapshots", {
    method: "POST",
    token: b,
    body: {
      workspaceId,
      deviceId: deviceB,
      state: localState,
      baseVersion: null,
      operationId: `smoke-op-b-${suffix}`,
    },
  });
  assert.equal(
    staleSnapshot.status,
    409,
    "stale concurrent edit becomes a conflict",
  );
  const conflicts = await request("/conflicts", { token: b });
  const conflict = conflicts.data.find(
    (item) => item.id === staleSnapshot.data.conflict.id,
  );
  assert.ok(conflict, "conflict is visible to the owning account");

  const resolved = await request(`/conflicts/${conflict.id}/resolve`, {
    method: "POST",
    token: b,
    body: { choice: "merge", state: { ...remoteState, ...localState } },
  });
  assert.equal(resolved.status, 200);
  const latest = await request(`/workspaces/${workspaceId}/latest`, {
    token: a,
  });
  assert.equal(latest.data.state.remoteValue, "kept");
  assert.equal(latest.data.state.localValue, "kept");
  const refreshedPublicView = await request(
    `/shared/${createdShare.data.token}`,
  );
  assert.equal(refreshedPublicView.status, 200);
  assert.equal(
    refreshedPublicView.data.snapshot.state.localValue,
    "kept",
    "share link always shows the latest saved version",
  );

  const demo = await request("/auth/demo", { method: "POST", body: {} });
  assert.equal(demo.status, 200);
  assert.equal(
    (await request(`/workspaces/${workspaceId}`, { token: demo.data.token }))
      .status,
    404,
    "a different account cannot read this workspace",
  );
  assert.equal(
    (
      await request(`/workspaces/${workspaceId}/shares`, {
        token: demo.data.token,
      })
    ).status,
    404,
    "another account cannot manage workspace share links",
  );
  assert.equal(
    (
      await request(
        `/workspaces/${workspaceId}/shares/${createdShare.data.id}`,
        {
          method: "DELETE",
          token: a,
        },
      )
    ).status,
    204,
    "owner can revoke a share link",
  );
  assert.equal(
    (await request(`/shared/${createdShare.data.token}`)).status,
    404,
    "revoked share links stop working immediately",
  );

  console.log(
    "PASS auth/profile persistence · two-session sync/conflict · account isolation · public share and revocation",
  );
} finally {
  if (userId) await pool.query("DELETE FROM users WHERE id=$1", [userId]);
  await pool.end();
}
