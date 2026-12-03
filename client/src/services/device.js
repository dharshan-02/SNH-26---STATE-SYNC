export function getDeviceId(accountId = "demo-user") {
  const key = `continuityos.deviceId:${accountId}`;
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}
export function getDeviceName() {
  return `${navigator.userAgent.includes("Mac") ? "Mac" : "Browser"} · ${navigator.userAgent.includes("Chrome") ? "Chrome" : navigator.userAgent.includes("Firefox") ? "Firefox" : "Web"}`;
}
