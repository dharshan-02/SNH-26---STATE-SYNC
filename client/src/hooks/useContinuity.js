import { useCallback, useEffect, useRef, useState } from "react";
import {
  flushQueue,
  getPreferences,
  listSnapshots,
  pendingCount,
  saveSnapshot,
} from "../services/stateService";
import {
  getConflicts,
  getHealth,
  resolveConflict as apiResolve,
  registerDevice,
} from "../services/api";
import { getDeviceId, getDeviceName } from "../services/device";
export function useContinuity(accountId = "demo-user") {
  const [online, setOnline] = useState(navigator.onLine),
    [serverReady, setServerReady] = useState(false),
    [syncing, setSyncing] = useState(false),
    [pending, setPending] = useState(0),
    [snapshots, setSnapshots] = useState([]),
    [conflicts, setConflicts] = useState([]);
  const captureTimer = useRef(null);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const [p, s] = await Promise.all([
        pendingCount(accountId),
        listSnapshots(accountId),
      ]);
      if (active) {
        setPending(p);
        setSnapshots(s);
      }
    };
    const checkAPI = async () => {
      const ok = await getHealth();
      if (active) setServerReady(ok);
    };
    const ensureDevice = () =>
      registerDevice({
        deviceId: getDeviceId(accountId),
        deviceName: getDeviceName(),
      }).catch(() => null);
    let queueRunning = false;
    const syncQueued = async () => {
      if (queueRunning || !navigator.onLine) return;
      queueRunning = true;
      try {
        await ensureDevice();
        const before = await pendingCount(accountId);
        if (before) setSyncing(true);
        if (before) await flushQueue(accountId);
        const after = await pendingCount(accountId);
        if (before > after)
          window.dispatchEvent(
            new CustomEvent("continuity:sync-complete", {
              detail: { count: before - after },
            }),
          );
        await refresh();
      } finally {
        setSyncing(false);
        queueRunning = false;
      }
    };
    const onlineEvent = async () => {
      setOnline(true);
      checkAPI();
      await syncQueued();
    };
    const offlineEvent = () => {
      setOnline(false);
      setServerReady(false);
    };
    const requestedSync = () => void syncQueued();
    refresh();
    checkAPI();
    window.addEventListener("online", onlineEvent);
    window.addEventListener("offline", offlineEvent);
    window.addEventListener("continuity:sync-requested", requestedSync);
    ensureDevice();
    getConflicts()
      .then(setConflicts)
      .catch(() => {});
    const timer = setInterval(() => {
      if (navigator.onLine) syncQueued();
      checkAPI();
      getConflicts()
        .then(setConflicts)
        .catch(() => {});
    }, 15000);
    return () => {
      active = false;
      window.removeEventListener("online", onlineEvent);
      window.removeEventListener("offline", offlineEvent);
      window.removeEventListener("continuity:sync-requested", requestedSync);
      clearInterval(timer);
    };
  }, [accountId]);
  const capture = useCallback(
    (state) => {
      clearTimeout(captureTimer.current);
      captureTimer.current = setTimeout(async () => {
        const prefs = await getPreferences(accountId);
        if (!prefs.auto || (!navigator.onLine && !prefs.offline)) return;
        await saveSnapshot(
          {
            ...state,
            deviceId: getDeviceId(accountId),
            capturedAt: new Date().toISOString(),
          },
          accountId,
        );
        const queued = await pendingCount(accountId);
        setPending(queued);
        if (navigator.onLine && queued) {
          setSyncing(true);
          try {
            await flushQueue(accountId);
          } catch {
            // Pending operations remain in IndexedDB and retry on the next sync pass.
          } finally {
            setSyncing(false);
          }
        }
        setPending(await pendingCount(accountId));
        setSnapshots(await listSnapshots(accountId));
        getConflicts()
          .then(setConflicts)
          .catch(() => {});
      }, 700);
    },
    [accountId],
  );
  const resolveConflict = useCallback(async (id, choice, state) => {
    if (id) await apiResolve(id, { choice, ...(state ? { state } : {}) });
    setConflicts(await getConflicts().catch(() => []));
  }, []);
  return {
    online,
    serverReady,
    syncing,
    pendingCount: pending,
    snapshots,
    conflicts,
    capture,
    resolveConflict,
  };
}
