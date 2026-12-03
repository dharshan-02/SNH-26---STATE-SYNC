const tokenKey = "continuityos.accessToken";
const userKey = "continuityos.account";

export function readSession() {
  const token = localStorage.getItem(tokenKey);
  if (!token) return null;
  try {
    return { token, user: JSON.parse(localStorage.getItem(userKey) || "null") };
  } catch {
    return { token, user: null };
  }
}

export function saveSession(session) {
  localStorage.setItem(tokenKey, session.token);
  localStorage.setItem(userKey, JSON.stringify(session.user));
  return session;
}

export function clearSession() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(userKey);
}

export function accessToken() {
  return localStorage.getItem(tokenKey);
}
