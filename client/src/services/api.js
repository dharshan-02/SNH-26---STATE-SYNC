import { accessToken } from "./session";

const base = import.meta.env.VITE_API_URL || "/api";

async function parseResponse(response) {
  let body = {};
  try {
    body = await response.json();
  } catch {}
  if (!response.ok) {
    const error = new Error(body.error || `API error ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

async function request(path, options = {}) {
  const token = accessToken();
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (response.status === 401 && !path.startsWith("/auth/"))
    window.dispatchEvent(new Event("continuity:auth-expired"));
  return parseResponse(response);
}

const post = (path, data) =>
  request(path, { method: "POST", body: JSON.stringify(data) });

export async function getHealth() {
  try {
    const response = await fetch(`${base}/health`);
    if (!response.ok) return false;
    const body = await response.json();
    return body.status === "ok";
  } catch {
    return false;
  }
}
export const signIn = (data) => post("/auth/login", data);
export const signUp = (data) => post("/auth/register", data);
export const signInDemo = () => post("/auth/demo", {});
export const getCurrentUser = () => request("/auth/me");
export const updateProfile = (data) =>
  request("/auth/me", { method: "PATCH", body: JSON.stringify(data) });
export const getWorkspaces = () => request("/workspaces");
export const getWorkspace = (id) => request(`/workspaces/${id}`);
export const createWorkspace = (data) => post("/workspaces", data);
export const updateWorkspace = (id, data) =>
  request(`/workspaces/${id}`, { method: "PUT", body: JSON.stringify(data) });
export const getLatest = (id) => request(`/workspaces/${id}/latest`);
export const getHistory = (id) => request(`/workspaces/${id}/snapshots`);
export const getWorkspaceShares = (id) => request(`/workspaces/${id}/shares`);
export const createWorkspaceShare = (id, expiresInDays = 7) =>
  post(`/workspaces/${id}/shares`, { expiresInDays });
export const revokeWorkspaceShare = (workspaceId, shareId) =>
  request(`/workspaces/${workspaceId}/shares/${shareId}`, { method: "DELETE" });
export const getSharedWorkspace = (token) =>
  fetch(`${base}/shared/${encodeURIComponent(token)}`, {
    headers: { "Content-Type": "application/json" },
  }).then(parseResponse);
export const registerDevice = (data) => post("/devices", data);
export const getDevices = () => request("/devices");
export const getConflicts = () => request("/conflicts");
export async function uploadSnapshot(data) {
  const response = await fetch(`${base}/snapshots`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken() || ""}`,
    },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  if (response.status === 409) return { conflict: body.conflict };
  if (!response.ok) {
    const error = new Error(body.error || `API error ${response.status}`);
    error.status = response.status;
    if (response.status === 401)
      window.dispatchEvent(new Event("continuity:auth-expired"));
    throw error;
  }
  return body;
}
export const resolveConflict = (id, data) =>
  post(
    `/conflicts/${id}/resolve`,
    typeof data === "string" ? { choice: data } : data,
  );
