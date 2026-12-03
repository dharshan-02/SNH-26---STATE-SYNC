import {
  BrowserRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  FileClock,
  FolderKanban,
  Home,
  Laptop,
  ListTodo,
  LogOut,
  Mail,
  Menu,
  Monitor,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Save,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cacheWorkspace,
  cacheWorkspaceList,
  initializeWorkspace,
  getPreferences,
  listCachedWorkspaces,
  restoreLatest,
  saveSnapshot,
  setWorkspaceBase,
} from "./services/stateService";
import { getLatest } from "./services/api";
import { useContinuity } from "./hooks/useContinuity";
import {
  createWorkspace,
  getWorkspace,
  getWorkspaces,
  getDevices,
  updateWorkspace,
  getHistory,
  registerDevice,
  getCurrentUser,
  createWorkspaceShare,
  getWorkspaceShares,
  getSharedWorkspace,
  revokeWorkspaceShare,
  updateProfile,
} from "./services/api";
import BrandMark from "./components/BrandMark";
import PreferencesPage from "./components/PreferencesPage";
import AuthScreen from "./components/AuthScreen";
import { getDeviceId, getDeviceName } from "./services/device";
import { clearSession, readSession, saveSession } from "./services/session";
import "./index.css";
import "./theme.css";
import "./profile-search.css";
import "./glass.css";
import "./appearance.css";

const nav = [
  ["Overview", "/", Home],
  ["My Workspaces", "/workspaces", FolderKanban],
  ["State History", "/history", FileClock],
  ["Recovery Center", "/recovery", RefreshCw],
  ["Devices", "/devices", Monitor],
  ["Conflict Center", "/conflicts", AlertTriangle],
  ["Settings", "/settings", Settings],
  ["Profile", "/profile", UserRound],
];
const demo = [
  {
    id: "demo-store",
    name: "E-commerce Redesign",
    description: "Storefront experience · Updated 8 min ago",
    color: "blue",
    stage: "Development",
    progress: 68,
    tasks: 12,
    done: 8,
  },
  {
    id: "demo-q3",
    name: "Q3 Marketing Campaign",
    description: "Growth team · Updated yesterday",
    color: "purple",
    stage: "Design",
    progress: 42,
    tasks: 19,
    done: 8,
  },
  {
    id: "demo-mobile",
    name: "Mobile App v2.0",
    description: "Product · Updated 2 days ago",
    color: "orange",
    stage: "Planning",
    progress: 25,
    tasks: 16,
    done: 4,
  },
];
async function loadWorkspaceList(accountId, isDemo) {
  try {
    const rows = await getWorkspaces();
    if (!isDemo) await cacheWorkspaceList(rows, accountId).catch(() => {});
    return rows.length || !isDemo ? rows : demo;
  } catch {
    const cached = await listCachedWorkspaces(accountId).catch(() => []);
    return cached.length ? cached : isDemo ? demo : [];
  }
}
const seedTasks = [
  { id: "a", title: "Finalize product listing layout", done: true },
  { id: "b", title: "Implement shopping cart flow", done: true },
  { id: "c", title: "Connect checkout validation", done: false },
  { id: "d", title: "Review mobile breakpoints", done: false },
];
const demoSnapshotDates = [
  "2026-11-28T10:42:00.000Z",
  "2026-11-28T09:42:00.000Z",
];
const todayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
}).format(new Date());
function relativeTime(value) {
  if (!value) return "time unavailable";
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 1000),
  );
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
function timeAgo(value) {
  return value ? `Synced ${relativeTime(value)}` : "No server sync yet";
}
function SyncGlyph({ state }) {
  if (state === "offline") return <CloudOff size={15} />;
  if (state === "syncing") return <RefreshCw size={15} />;
  if (state === "queued") return <Clock3 size={15} />;
  if (state === "synced") return <CheckCheck size={15} />;
  return <Cloud size={15} />;
}
function latestSyncTime(snapshots) {
  const synced = snapshots.find((snapshot) => snapshot.status === "synced");
  return synced?.syncedAt || synced?.createdAt;
}
function flattenState(value, prefix = "", result = {}) {
  if (value && typeof value === "object") {
    const entries = Array.isArray(value)
      ? value.map((item, index) => [`[${index}]`, item])
      : Object.entries(value);
    if (entries.length === 0)
      result[prefix || "(root)"] = Array.isArray(value) ? "[]" : "{}";
    for (const [key, child] of entries) {
      const path = Array.isArray(value)
        ? `${prefix}${key}`
        : prefix
          ? `${prefix}.${key}`
          : key;
      flattenState(child, path, result);
    }
  } else {
    result[prefix || "(root)"] =
      typeof value === "string" ? value : (JSON.stringify(value) ?? "—");
  }
  return result;
}
function mergeConflictStates(remote, incoming) {
  if (Array.isArray(remote) && Array.isArray(incoming)) {
    if (
      [...remote, ...incoming].every(
        (item) =>
          item && typeof item === "object" && !Array.isArray(item) && item.id,
      )
    ) {
      const merged = new Map(remote.map((item) => [item.id, item]));
      for (const item of incoming)
        merged.set(
          item.id,
          merged.has(item.id)
            ? mergeConflictStates(merged.get(item.id), item)
            : item,
        );
      return [...merged.values()];
    }
    return incoming;
  }
  if (
    remote &&
    incoming &&
    typeof remote === "object" &&
    typeof incoming === "object" &&
    !Array.isArray(remote) &&
    !Array.isArray(incoming)
  ) {
    const merged = { ...remote };
    for (const [key, value] of Object.entries(incoming))
      merged[key] =
        key in merged ? mergeConflictStates(merged[key], value) : value;
    return merged;
  }
  return incoming === undefined ? remote : incoming;
}
function displayDiffValue(value) {
  if (value === undefined || value === null || value === "") return "—";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 180 ? `${text.slice(0, 177)}…` : text;
}
function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/share/:token" element={<SharedWorkspace />} />
        <Route path="*" element={<AuthGate />} />
      </Routes>
    </BrowserRouter>
  );
}
function AuthGate() {
  const [session, setSession] = useState(readSession);
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let active = true;
    const expire = () => {
      clearSession();
      setSession(null);
    };
    window.addEventListener("continuity:auth-expired", expire);
    getCurrentUser()
      .then(({ user }) => {
        if (active) setSession(saveSession({ token, user }));
      })
      .catch((error) => {
        if (error.status === 401) expire();
        // Keep a cached session available while offline; queued changes retry later.
      });
    return () => {
      active = false;
      window.removeEventListener("continuity:auth-expired", expire);
    };
  }, [token]);
  const onAuthenticated = (result) => setSession(saveSession(result));
  const onProfileUpdated = (user) =>
    setSession((current) => saveSession({ token: current.token, user }));
  const onSignOut = () => {
    clearSession();
    setSession(null);
  };
  return session?.token ? (
    <Shell
      session={session}
      onSignOut={onSignOut}
      onProfileUpdated={onProfileUpdated}
    />
  ) : (
    <AuthScreen onAuthenticated={onAuthenticated} />
  );
}
function Shell({ session, onSignOut, onProfileUpdated }) {
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState(""),
    [helpOpen, setHelpOpen] = useState(false),
    [lastServerSync, setLastServerSync] = useState(null);
  const accountId = session.user?.id || "demo-user";
  const isDemo = accountId === "demo-user";
  const location = useLocation(),
    navigate = useNavigate(),
    sync = useContinuity(accountId);
  const displayName = session.user?.name || "ContinuityOS member";
  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const notify = useCallback((s) => {
    setToast(s);
    setTimeout(() => setToast(""), 2400);
  }, []);
  useEffect(() => {
    const synced = async (event) => {
      const prefs = await getPreferences(accountId);
      if (prefs.notice)
        notify(
          `${event.detail.count} queued change${event.detail.count === 1 ? "" : "s"} synced`,
        );
    };
    window.addEventListener("continuity:sync-complete", synced);
    return () => window.removeEventListener("continuity:sync-complete", synced);
  }, [notify, accountId]);
  useEffect(() => {
    let active = true;
    const apply = (preferences) => {
      if (!active) return;
      const root = document.documentElement;
      root.dataset.theme = preferences.theme || "light";
      root.dataset.density = preferences.density || "comfortable";
    };
    const onPreferences = (event) => apply(event.detail || {});
    getPreferences(accountId)
      .then(apply)
      .catch(() => apply({}));
    window.addEventListener("continuity:preferences-updated", onPreferences);
    return () => {
      active = false;
      window.removeEventListener(
        "continuity:preferences-updated",
        onPreferences,
      );
    };
  }, [accountId]);
  useEffect(() => {
    if (!sync.serverReady) return;
    let active = true;
    const refreshServerTime = async () => {
      try {
        const workspaces = await getWorkspaces();
        const latest = await Promise.all(
          workspaces
            .slice(0, 30)
            .map((workspace) => getLatest(workspace.id).catch(() => null)),
        );
        const timestamp = latest
          .filter((snapshot) => snapshot?.createdAt)
          .map((snapshot) => snapshot.createdAt)
          .sort((a, b) => new Date(b) - new Date(a))[0];
        if (active) setLastServerSync(timestamp || null);
      } catch {
        if (active) setLastServerSync(null);
      }
    };
    refreshServerTime();
    const timer = setInterval(refreshServerTime, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sync.serverReady, accountId]);
  const syncState = !sync.online
    ? "offline"
    : sync.syncing
      ? "syncing"
      : sync.pendingCount
        ? "queued"
        : sync.serverReady
          ? "synced"
          : "local";
  const syncLabel = {
    offline: "Offline",
    syncing: "Syncing",
    queued: "Changes queued",
    synced: "Synced",
    local: "Saved locally",
  }[syncState];
  const syncDescription = {
    offline: sync.pendingCount
      ? `${sync.pendingCount} change${sync.pendingCount === 1 ? "" : "s"} saved for later`
      : "Local recovery is ready",
    syncing: `Sending ${sync.pendingCount} queued change${sync.pendingCount === 1 ? "" : "s"}`,
    queued: `${sync.pendingCount} change${sync.pendingCount === 1 ? "" : "s"} waiting to sync`,
    synced: timeAgo(lastServerSync || latestSyncTime(sync.snapshots)),
    local: "API unavailable · changes stay on this device",
  }[syncState];
  return (
    <div className="shell">
      <aside
        className={`sidebar ${collapsed ? "collapsed" : ""} ${mobile ? "mobile-open" : ""}`}
      >
        <div className="brand">
          <span className="brand-mark">
            <BrandMark size={32} />
          </span>
          {!collapsed && (
            <>
              <b>
                continuity<span>OS</span>
              </b>
              <button className="icon" onClick={() => setCollapsed(true)}>
                <ChevronLeft size={16} />
              </button>
            </>
          )}
        </div>
        {collapsed && (
          <button className="icon expand" onClick={() => setCollapsed(false)}>
            <ChevronRight size={16} />
          </button>
        )}
        {!collapsed && (
          <div className="team">
            <span>N</span>
            <b>
              {displayName}
              <small>Personal workspace</small>
            </b>
            <ChevronDown size={15} />
          </div>
        )}
        <small className="nav-label">WORKSPACE</small>
        <nav>
          {nav.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              end={path === "/"}
              title={collapsed ? label : ""}
              className={({ isActive }) =>
                `nav-item ${isActive ? "active" : ""}`
              }
              to={path}
              onClick={() => setMobile(false)}
            >
              <Icon size={18} />
              {!collapsed && label}
              {label === "Conflict Center" &&
                sync.conflicts.length > 0 &&
                !collapsed && <i>{sync.conflicts.length}</i>}
            </NavLink>
          ))}
        </nav>
        {!collapsed && (
          <div className="side-bottom">
            <div
              className={`mini-sync sync-${syncState}`}
              role="status"
              aria-live="polite"
            >
              <span className="sync-glyph">
                <SyncGlyph state={syncState} />
              </span>
              <b>
                {syncLabel}
                <small>{syncDescription}</small>
              </b>
              <i className="sync-state-dot" />
            </div>
            <button className="help" onClick={() => setHelpOpen(true)}>
              <CircleHelp size={16} />
              Help & support
              <ArrowRight size={14} />
            </button>
            <div className="user">
              <i>{initials}</i>
              <b>
                {displayName}
                <small>{session.user?.email}</small>
              </b>
              <button
                className="icon"
                aria-label="Sign out"
                title="Sign out"
                onClick={onSignOut}
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        )}
      </aside>
      {mobile && <button className="scrim" onClick={() => setMobile(false)} />}
      <main>
        <header>
          <button
            className="icon mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <div className="crumb">
            {nav.find((x) => x[1] === location.pathname)?.[0] ||
              "Workspace editor"}
          </div>
          <div className="top-right">
            <GlobalSearch
              navigate={navigate}
              accountId={accountId}
              isDemo={isDemo}
            />
            <button
              type="button"
              className={`sync-indicator sync-${syncState}`}
              aria-label={`${syncLabel}. ${syncDescription}`}
              title={`${syncLabel} · ${syncDescription}`}
              onClick={() => {
                if (!sync.online) notify(syncDescription);
                else if (sync.pendingCount)
                  window.dispatchEvent(new Event("continuity:sync-requested"));
                else
                  notify(
                    sync.serverReady
                      ? syncDescription
                      : "Changes are saved on this device",
                  );
              }}
            >
              <span className="sync-indicator-icon">
                <SyncGlyph state={syncState} />
              </span>
              <span className="sync-indicator-copy">{syncLabel}</span>
              {sync.pendingCount > 0 && <b>{sync.pendingCount}</b>}
            </button>
            <button
              className="icon"
              aria-label="Sync status"
              onClick={() =>
                notify(
                  sync.pendingCount
                    ? `${sync.pendingCount} changes are waiting to sync`
                    : sync.serverReady
                      ? timeAgo(
                          lastServerSync || latestSyncTime(sync.snapshots),
                        )
                      : "Changes are saved on this device",
                )
              }
            >
              <Bell size={18} />
            </button>
            <button
              className="avatar"
              aria-label="Open profile"
              title="Open profile"
              onClick={() => navigate("/profile")}
            >
              {initials}
            </button>
          </div>
        </header>
        <div className="content">
          <Routes>
            <Route
              path="/"
              element={
                <Overview
                  sync={sync}
                  navigate={navigate}
                  isDemo={isDemo}
                  accountName={displayName}
                  accountId={accountId}
                />
              }
            />
            <Route
              path="/workspaces"
              element={
                <Workspaces
                  navigate={navigate}
                  notify={notify}
                  isDemo={isDemo}
                  accountId={accountId}
                />
              }
            />
            <Route
              path="/workspace/:id"
              element={
                <Editor
                  sync={sync}
                  notify={notify}
                  accountId={session.user?.id}
                  isDemo={isDemo}
                />
              }
            />
            <Route
              path="/history"
              element={
                <History
                  sync={sync}
                  notify={notify}
                  accountId={session.user?.id}
                  isDemo={isDemo}
                />
              }
            />
            <Route
              path="/recovery"
              element={
                <Recovery sync={sync} navigate={navigate} isDemo={isDemo} />
              }
            />
            <Route
              path="/devices"
              element={
                <Devices
                  sync={sync}
                  notify={notify}
                  accountId={session.user?.id}
                  isDemo={isDemo}
                />
              }
            />
            <Route
              path="/conflicts"
              element={<Conflicts sync={sync} notify={notify} />}
            />
            <Route
              path="/profile"
              element={
                <ProfilePage
                  user={session.user}
                  onProfileUpdated={onProfileUpdated}
                  notify={notify}
                />
              }
            />
            <Route
              path="/settings"
              element={
                <PreferencesPage
                  notify={notify}
                  user={session.user}
                  accountId={session.user?.id}
                  onSignOut={onSignOut}
                />
              }
            />
          </Routes>
        </div>
      </main>
      {toast && (
        <div className="toast">
          <Check size={16} />
          {toast}
        </div>
      )}
      {helpOpen && (
        <Modal title="ContinuityOS help" close={() => setHelpOpen(false)}>
          <p>
            ContinuityOS saves your workspace context as you work, keeps a local
            copy for offline access, and syncs queued changes when you
            reconnect.
          </p>
          <div className="modal-actions">
            <Btn
              secondary
              onClick={() => {
                setHelpOpen(false);
                navigate("/history");
              }}
            >
              Browse state history
            </Btn>
            <Btn
              onClick={() => {
                setHelpOpen(false);
                navigate("/recovery");
              }}
            >
              Open recovery center
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}
function GlobalSearch({ navigate, accountId, isDemo }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [workspaces, setWorkspaces] = useState([]);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const pages = [
    {
      title: "Overview",
      detail: "Dashboard and account activity",
      path: "/",
      terms: "home dashboard summary",
      Icon: Home,
    },
    {
      title: "My Workspaces",
      detail: "Find and open a workspace",
      path: "/workspaces",
      terms: "projects folders work",
      Icon: FolderKanban,
    },
    {
      title: "State History",
      detail: "Browse saved versions",
      path: "/history",
      terms: "snapshots versions timeline history",
      Icon: FileClock,
    },
    {
      title: "Recovery Center",
      detail: "Resume a saved session",
      path: "/recovery",
      terms: "restore resume recover session",
      Icon: RefreshCw,
    },
    {
      title: "Devices",
      detail: "Manage connected browsers",
      path: "/devices",
      terms: "laptop browser phone sync",
      Icon: Monitor,
    },
    {
      title: "Conflict Center",
      detail: "Review concurrent edits",
      path: "/conflicts",
      terms: "merge conflict differences resolve",
      Icon: AlertTriangle,
    },
    {
      title: "Settings",
      detail: "Capture and sync preferences",
      path: "/settings",
      terms: "preferences offline sync settings",
      Icon: Settings,
    },
    {
      title: "Profile",
      detail: "Edit your account profile",
      path: "/profile",
      terms: "account name email personal profile",
      Icon: UserRound,
    },
  ];
  const commands = [
    {
      title: "Create a workspace",
      detail: "Start capturing work in a new workspace",
      terms: "new add project create workspace",
      kind: "create",
      Icon: Plus,
    },
    {
      title: "Resume your last session",
      detail: "Restore your most recent working state",
      terms: "resume recover restore last session",
      path: "/recovery",
      kind: "command",
      Icon: RefreshCw,
    },
    {
      title: "Review open conflicts",
      detail: "Compare and resolve concurrent changes",
      terms: "resolve review merge conflicts",
      path: "/conflicts",
      kind: "command",
      Icon: AlertTriangle,
    },
    {
      title: "Change appearance",
      detail: "Choose a theme or workspace density",
      terms: "appearance theme color density compact",
      path: "/settings?section=Appearance",
      kind: "command",
      Icon: Settings,
    },
    {
      title: "Sync queued changes",
      detail: "Retry pending uploads on this device",
      terms: "sync now retry upload pending changes",
      kind: "sync",
      Icon: Cloud,
    },
  ];
  useEffect(() => {
    let activeRequest = true;
    loadWorkspaceList(accountId, isDemo)
      .then((rows) => activeRequest && setWorkspaces(rows))
      .catch(() => {});
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const shortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("keydown", shortcut);
    return () => {
      activeRequest = false;
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("keydown", shortcut);
    };
  }, [accountId, isDemo]);
  const normalized = query.trim().toLocaleLowerCase();
  const matches = [
    ...pages
      .filter((page) =>
        `${page.title} ${page.detail} ${page.terms}`
          .toLocaleLowerCase()
          .includes(normalized),
      )
      .map((page) => ({ ...page, kind: "page" })),
    ...workspaces
      .filter((workspace) =>
        workspace.name.toLocaleLowerCase().includes(normalized),
      )
      .map((workspace) => ({
        title: workspace.name,
        detail: "Workspace · Open saved working state",
        path: `/workspace/${workspace.id}`,
        Icon: FolderKanban,
        kind: "workspace",
      })),
  ];
  const options = normalized
    ? [
        ...matches.slice(0, 4),
        ...commands
          .filter((command) =>
            `${command.title} ${command.detail} ${command.terms}`
              .toLocaleLowerCase()
              .includes(normalized),
          )
          .slice(0, 3),
        {
          title: `Search workspaces for “${query.trim()}”`,
          detail: "Show matching workspace results",
          kind: "search",
          Icon: Search,
        },
      ]
    : [
        ...commands.slice(0, 3),
        commands[4],
        ...pages.slice(0, 1).map((page) => ({ ...page, kind: "page" })),
        ...workspaces.slice(0, 1).map((workspace) => ({
          title: workspace.name,
          detail: "Workspace · Recently updated",
          path: `/workspace/${workspace.id}`,
          Icon: FolderKanban,
          kind: "workspace",
        })),
      ];
  const choose = (item) => {
    if (item.kind === "search")
      navigate(`/workspaces?search=${encodeURIComponent(query.trim())}`);
    else if (item.kind === "create") navigate("/workspaces?action=create");
    else if (item.kind === "sync")
      window.dispatchEvent(new Event("continuity:sync-requested"));
    else navigate(item.path);
    setOpen(false);
    setQuery("");
  };
  const onKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };
  return (
    <div className={`search-wrap ${open ? "open" : ""}`} ref={rootRef}>
      <label className="search">
        <Search size={15} />
        <input
          ref={inputRef}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="continuity-search-options"
          aria-activedescendant={
            open && options[active] ? `search-option-${active}` : undefined
          }
          placeholder="Search or run a command..."
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd>Ctrl / ⌘ K</kbd>
      </label>
      {open && (
        <div className="search-suggestions">
          <div className="search-suggestions-label">
            {normalized
              ? "MATCHING ACTIONS & RESULTS"
              : "COMMAND PALETTE · QUICK ACTIONS"}
          </div>
          <div
            id="continuity-search-options"
            role="listbox"
            aria-label="Search suggestions"
          >
            {options.map((item, index) => {
              const Icon = item.Icon;
              return (
                <button
                  id={`search-option-${index}`}
                  className={`search-option ${active === index ? "active" : ""}`}
                  key={`${item.kind}-${item.path || item.title}`}
                  role="option"
                  aria-selected={active === index}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(item)}
                >
                  <i>
                    <Icon size={15} />
                  </i>
                  <span>
                    <b>{item.title}</b>
                    <small>{item.detail}</small>
                  </span>
                  <ArrowRight size={14} />
                </button>
              );
            })}
          </div>
          <div className="command-palette-footer">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> Navigate
            </span>
            <span>
              <kbd>↵</kbd> Open
            </span>
            <span>
              <kbd>Esc</kbd> Close
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
function ProfilePage({ user, onProfileUpdated, notify }) {
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const initials = (name || user?.email || "U")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const changed = name.trim().length > 0 && name.trim() !== user?.name;
  const save = async (event) => {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await updateProfile({ name: name.trim() });
      onProfileUpdated(result.user);
      notify("Profile updated");
    } catch (cause) {
      setError(cause.message || "Your profile could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Heading
        eyebrow="ACCOUNT"
        title="Profile"
        subtitle="Manage the identity connected to your ContinuityOS account."
      />
      <div className="profile-layout">
        <section className="card profile-main-card">
          <div className="profile-identity">
            <span className="profile-avatar">{initials}</span>
            <div>
              <h2>{user?.name || "Account holder"}</h2>
              <p>{user?.email}</p>
            </div>
            <span className="profile-active">
              <i /> Account active
            </span>
          </div>
          <form onSubmit={save} className="profile-form">
            <div className="profile-section-title">
              <h3>Personal details</h3>
              <p>
                This name appears across your devices and workspace activity.
              </p>
            </div>
            <label className="profile-field">
              Display name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                minLength={1}
                autoComplete="name"
                required
              />
            </label>
            <label className="profile-field">
              Sign-in email
              <span className="profile-readonly">
                <Mail size={15} />
                {user?.email || "No email on account"}
                <small>Account identifier</small>
              </span>
            </label>
            {error && (
              <p className="profile-error" role="alert">
                {error}
              </p>
            )}
            <div className="profile-actions">
              <small>
                Changes save to your account and appear on your other devices.
              </small>
              <Btn type="submit" disabled={!changed || saving}>
                <Save size={15} />
                {saving ? "Saving…" : "Save profile"}
              </Btn>
            </div>
          </form>
        </section>
        <aside className="card profile-account-card">
          <span className="profile-account-icon">
            <ShieldCheck size={18} />
          </span>
          <h3>Account details</h3>
          <p>
            Your workspace data, devices and saved sessions belong to this
            account.
          </p>
          <div>
            <small>Account email</small>
            <b>{user?.email || "—"}</b>
          </div>
          <div>
            <small>Member since</small>
            <b>
              {user?.createdAt
                ? new Date(user.createdAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })
                : "Account date unavailable"}
            </b>
          </div>
        </aside>
      </div>
    </>
  );
}
function Heading({ eyebrow, title, subtitle, children }) {
  return (
    <div className="heading">
      <div>
        <small>{eyebrow}</small>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
function Btn({
  children,
  secondary,
  onClick,
  disabled = false,
  type = "button",
}) {
  return (
    <button
      className={`btn ${secondary ? "secondary" : ""}`}
      onClick={onClick}
      disabled={disabled}
      type={type}
    >
      {children}
    </button>
  );
}
function CardHead({ children, action }) {
  return (
    <div className="card-head">
      <h3>{children}</h3>
      {action && (
        <button className="link" onClick={action.onClick}>
          {action.label}
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
}
function Stat({ title, value, sub, Icon, tone }) {
  return (
    <div className="stat card">
      <div>
        {title}
        <span className={`stat-icon ${tone}`}>
          <Icon size={17} />
        </span>
      </div>
      <strong>{value}</strong>
      <small>{sub}</small>
    </div>
  );
}
function Overview({ sync, navigate, isDemo, accountName, accountId }) {
  const [items, setItems] = useState(isDemo ? demo : []);
  const [devices, setDevices] = useState([]);
  useEffect(() => {
    loadWorkspaceList(accountId, isDemo)
      .then(setItems)
      .catch(() => {});
    getDevices()
      .then(setDevices)
      .catch(() => {});
  }, [isDemo, accountId]);
  const savedState =
    sync.snapshots[0]?.state || items.find((item) => item.state)?.state;
  const savedWorkspace = items.find(
    (item) => item.id === savedState?.workspaceId,
  );
  const savedTasks = savedState?.unsavedChanges?.tasks || [];
  const resumeName = savedState?.formValues?.name || savedWorkspace?.name;
  const recentSnapshots = sync.snapshots.slice(0, 3);
  return (
    <>
      <Heading
        eyebrow={todayLabel.toUpperCase()}
        title={`Good morning, ${accountName.split(" ")[0]}`}
        subtitle="Here’s what’s happening with your work today."
      >
        <Btn secondary onClick={() => navigate("/recovery")}>
          <RefreshCw size={16} /> Resume last session
        </Btn>
        <Btn onClick={() => navigate("/workspaces")}>
          <Plus size={17} /> New workspace
        </Btn>
      </Heading>
      <div className="stats">
        <Stat
          title="Active workspaces"
          value={items.length}
          sub="Across your projects"
          Icon={FolderKanban}
          tone="blue"
        />
        <Stat
          title="Connected devices"
          value={devices.length || (isDemo ? 3 : 0)}
          sub="All devices synced"
          Icon={Monitor}
          tone="purple"
        />
        <Stat
          title="Saved snapshots"
          value={sync.snapshots.length || (isDemo ? 24 : 0)}
          sub="Across all workspaces"
          Icon={FileClock}
          tone="green"
        />
        <Stat
          title="Pending changes"
          value={sync.pendingCount}
          sub={
            sync.online ? "Everything is up to date" : "Will sync when online"
          }
          Icon={Activity}
          tone="orange"
        />
      </div>
      <div className="overview-grid">
        <section className="card">
          <CardHead
            action={{
              label: "View all",
              onClick: () => navigate("/workspaces"),
            }}
          >
            Your workspaces
          </CardHead>
          {items.slice(0, 3).map((w, i) => (
            <button
              className="workspace-row"
              onClick={() => navigate(`/workspace/${w.id}`)}
              key={w.id}
            >
              <span className={`project-icon ${w.color || "blue"}`}>
                {["◉", "✳", "▣"][i % 3]}
              </span>
              <span className="project-info">
                <b>{w.name}</b>
                <small>
                  {w.description ||
                    (isDemo ? "Recently updated · Demo data" : "Workspace")}
                </small>
                <i>
                  <u style={{ width: `${w.progress ?? (isDemo ? 55 : 0)}%` }} />
                </i>
              </span>
              <span className="row-meta">
                <em>{w.stage || (isDemo ? "Development" : "Workspace")}</em>
                <small>
                  {w.tasks != null
                    ? `${w.done || 0} of ${w.tasks} tasks`
                    : isDemo
                      ? "Sample tasks"
                      : "No task data yet"}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {items.length === 0 && (
            <div className="empty">
              <h3>No workspaces yet</h3>
              <p>
                Create a workspace to start saving a resumable work session.
              </p>
            </div>
          )}
          <button className="add-row" onClick={() => navigate("/workspaces")}>
            <Plus size={16} /> Create a new workspace
          </button>
        </section>
        <section className="card resume-card">
          <div className="resume-head">
            <RefreshCw size={20} />
            <span className="ready">
              <i /> READY TO RESTORE
            </span>
          </div>
          <h3>
            {resumeName ? "Pick up where you left off" : "Ready when you are"}
          </h3>
          <p>
            {resumeName
              ? "Your latest saved workspace context is ready to continue."
              : "Create a workspace and ContinuityOS will save your working context as you go."}
          </p>
          <div className="session">
            <div className="preview">
              <div />
              <div />
              <div />
              <div />
              <div />
            </div>
            <div>
              <b>{resumeName || "No saved session yet"}</b>
              <small>
                <Clock3 size={13} />{" "}
                {sync.snapshots[0]?.createdAt
                  ? new Date(sync.snapshots[0].createdAt).toLocaleString()
                  : isDemo
                    ? "Sample session · Demo data"
                    : "Your first session starts here"}
              </small>
              <small>
                <Laptop size={13} />{" "}
                {sync.snapshots[0]?.deviceId ||
                  (isDemo ? "MacBook Pro · Chrome · Demo" : "This browser")}
              </small>
            </div>
          </div>
          <div className="session-note">
            {resumeName ? (
              <>
                <Activity size={15} /> Editing{" "}
                <b>{savedState?.selectedComponent || "your workspace"}</b> in{" "}
                {savedState?.workflowStage || "your current stage"}.{" "}
                {savedTasks.filter((task) => !task.done).length} tasks remain.
              </>
            ) : (
              <>
                <ShieldCheck size={15} /> State capture will include edits,
                workflow stage, selected component, and pending actions.
              </>
            )}
          </div>
          <Btn
            onClick={() => navigate(resumeName ? "/recovery" : "/workspaces")}
          >
            {resumeName ? "Restore session" : "Create a workspace"}{" "}
            <ArrowRight size={16} />
          </Btn>
        </section>
      </div>
      <div className="overview-grid lower">
        <section className="card">
          <CardHead
            action={{
              label: "View history",
              onClick: () => navigate("/history"),
            }}
          >
            Recent activity
          </CardHead>
          {(isDemo
            ? [
                [
                  "✓",
                  "Completed “Product listing layout”",
                  "E-commerce Redesign · 12 min ago",
                ],
                [
                  "☁",
                  "Snapshot synced successfully",
                  "Q3 Marketing Campaign · 1 hr ago",
                ],
                ["↗", "Workspace updated", "Mobile App v2.0 · Yesterday"],
              ]
            : recentSnapshots.map((snapshot) => [
                "☁",
                `${snapshot.status === "synced" ? "Snapshot synced" : "Working state saved"}`,
                `${items.find((item) => item.id === snapshot.workspaceId)?.name || "Workspace"} · ${snapshot.status === "synced" ? timeAgo(snapshot.syncedAt || snapshot.createdAt) : `Saved ${relativeTime(snapshot.createdAt)}`}`,
              ])
          ).map((a, i) => (
            <div className="activity-row" key={a[1]}>
              <i className={`act act${i}`}>{a[0]}</i>
              <span>
                <b>{a[1]}</b>
                <small>{a[2]}</small>
              </span>
            </div>
          ))}
          {!isDemo && recentSnapshots.length === 0 && (
            <p className="empty-copy">
              Your recent workspace activity will appear here.
            </p>
          )}
        </section>
        <section className="card">
          <CardHead
            action={{ label: "Manage", onClick: () => navigate("/devices") }}
          >
            Your devices
          </CardHead>
          {(isDemo && devices.length === 0
            ? [
                ["⌘", "MacBook Pro 14”", "This device · Chrome"],
                ["▣", "Studio iMac", "Last active 2 hours ago"],
                ["▯", "iPhone 15 Pro", "Last active yesterday"],
              ]
            : devices.map((device) => [
                "◉",
                device.deviceName,
                `${device.id} · Last active ${relativeTime(device.lastSeen)}`,
              ])
          ).map((d) => (
            <div className="device-row" key={d[1]}>
              <i>{d[0]}</i>
              <span>
                <b>{d[1]}</b>
                <small>{d[2]}</small>
              </span>
              <em />
            </div>
          ))}
          {!isDemo && devices.length === 0 && (
            <p className="empty-copy">No other devices have synced yet.</p>
          )}
        </section>
      </div>
      {isDemo && (
        <div className="demo-banner">
          <b>
            <FolderKanban size={15} /> DEMO DATA
          </b>
          <span>
            Workspace and activity examples are sample data. Create a workspace
            to capture your own context; registered browser devices are listed
            separately.
          </span>
          <button onClick={() => navigate("/workspaces")}>
            Explore workspaces <ArrowRight size={14} />
          </button>
        </div>
      )}
    </>
  );
}
function Workspaces({ navigate, notify, isDemo, accountId }) {
  const [params, setParams] = useSearchParams(),
    searchTerm = params.get("search") || "",
    [items, setItems] = useState(isDemo ? demo : []),
    [filter, setFilter] = useState("All workspaces"),
    [sort, setSort] = useState("recent"),
    [show, setShow] = useState(() => params.get("action") === "create"),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    loadWorkspaceList(accountId, isDemo)
      .then(setItems)
      .catch(() => {});
  }, [isDemo, accountId]);
  useEffect(() => {
    if (params.get("action") !== "create") return;
    const next = new URLSearchParams(params);
    next.delete("action");
    setParams(next, { replace: true });
  }, [params, setParams]);
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const w = await createWorkspace({ name: name.trim() });
      setItems([w, ...items]);
      void cacheWorkspace(w, accountId).catch(() => {});
      notify("Workspace created on server");
    } catch {
      setItems([
        {
          id: "local-" + crypto.randomUUID(),
          name: name.trim(),
          description: "Local demo workspace",
          stage: "Planning",
          progress: 0,
          tasks: 0,
          done: 0,
        },
        ...items,
      ]);
      notify("Created locally; server is not connected");
    } finally {
      setBusy(false);
    }
    setName("");
    setShow(false);
  };
  const shown = items
    .filter(
      (w) =>
        (filter === "All workspaces" ||
          (filter === "In progress" && w.progress > 0 && w.progress < 100) ||
          (filter === "Completed" && w.progress === 100)) &&
        (!searchTerm ||
          w.name.toLowerCase().includes(searchTerm.toLowerCase())),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "progress"
          ? (b.progress || 0) - (a.progress || 0)
          : 0,
    );
  return (
    <>
      <Heading
        eyebrow="YOUR WORK"
        title="My workspaces"
        subtitle="Everything you’re working on, all in one place."
      >
        <Btn onClick={() => setShow(true)}>
          <Plus size={17} /> New workspace
        </Btn>
      </Heading>
      <div className="toolbar">
        <div className="tabs">
          {["All workspaces", "In progress", "Completed"].map((f) => (
            <button
              className={filter === f ? "chosen" : ""}
              key={f}
              onClick={() => setFilter(f)}
            >
              {f}
              <i>
                {f === "All workspaces"
                  ? items.length
                  : f === "In progress"
                    ? items.filter((w) => w.progress > 0 && w.progress < 100)
                        .length
                    : items.filter((w) => w.progress === 100).length}
              </i>
            </button>
          ))}
        </div>
        <select
          className="filter"
          aria-label="Sort workspaces"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="recent">Recently updated</option>
          <option value="name">Name A–Z</option>
          <option value="progress">Progress</option>
        </select>
      </div>
      <div className="workspace-grid">
        {shown.map((w, i) => (
          <button
            className="workspace-tile card"
            key={w.id}
            onClick={() => navigate(`/workspace/${w.id}`)}
          >
            <div className="tile-top">
              <span className={`project-icon ${w.color || "blue"}`}>
                {["◉", "✳", "▣"][i % 3]}
              </span>
              <MoreHorizontal size={18} />
            </div>
            <h3>{w.name}</h3>
            <p>{w.description || "Workspace"}</p>
            <div className="progress-caption">
              {w.progress != null || isDemo ? (
                <>
                  Progress <b>{w.progress ?? 55}%</b>
                </>
              ) : (
                <>
                  <span>Progress</span>
                  <b>No saved tasks</b>
                </>
              )}
            </div>
            <i className="progress">
              <u style={{ width: `${w.progress ?? (isDemo ? 55 : 0)}%` }} />
            </i>
            <div className="tile-bottom">
              <em>{w.stage || (isDemo ? "Planning" : "No saved stage")}</em>
              <small>
                {w.tasks != null
                  ? `${w.done || 0}/${w.tasks} tasks`
                  : isDemo
                    ? "8/12 tasks"
                    : "No task data"}
              </small>
            </div>
          </button>
        ))}
        <button className="new-tile" onClick={() => setShow(true)}>
          <i>
            <Plus size={20} />
          </i>
          <b>Create a workspace</b>
          <small>Start fresh or restore a session</small>
        </button>
      </div>
      {!isDemo && shown.length === 0 && items.length === 0 && (
        <div className="empty">
          <h3>Your workspace list is clear</h3>
          <p>
            Create a workspace to start saving work that can resume on another
            device.
          </p>
        </div>
      )}
      {show && (
        <Modal title="Create a workspace" close={() => setShow(false)}>
          <p>Give your workspace a name. You can add tasks and context next.</p>
          <label className="field">
            Workspace name
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && create()}
              placeholder="e.g. Website redesign"
            />
          </label>
          <div className="modal-actions">
            <Btn secondary onClick={() => setShow(false)}>
              Cancel
            </Btn>
            <Btn onClick={create} disabled={busy}>
              <Plus size={15} /> Create workspace
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
function Editor({ sync, notify, accountId = "demo-user" }) {
  const { id } = useParams(),
    capture = sync.capture,
    snapshots = sync.snapshots,
    [hydrated, setHydrated] = useState(false),
    [baseVersion, setBaseVersion] = useState(null),
    [name, setName] = useState(
      demo.find((w) => w.id === id)?.name || "Untitled workspace",
    ),
    [tasks, setTasks] = useState(seedTasks),
    [stage, setStage] = useState("Development"),
    [selected, setSelected] = useState("Checkout flow"),
    [input, setInput] = useState(""),
    [tab, setTab] = useState("Tasks"),
    [notes, setNotes] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      const base = await initializeWorkspace(id, accountId);
      const saved = await restoreLatest(id, accountId);
      let resolvedName = saved?.unsavedChanges?.name || saved?.formValues?.name;
      if (!resolvedName && /^[0-9a-f-]{36}$/i.test(id)) {
        const cached = await listCachedWorkspaces(accountId).catch(() => []);
        resolvedName = cached.find((w) => w.id === id)?.name;
        if (!resolvedName) {
          const remote = await getWorkspace(id).catch(() => null);
          resolvedName = remote?.name;
        }
      }
      if (saved && live) {
        if (saved.scrollPosition)
          requestAnimationFrame(() => window.scrollTo(0, saved.scrollPosition));
        const s = saved.unsavedChanges || {};
        if (resolvedName) setName(resolvedName);
        if (Array.isArray(s.tasks)) setTasks(s.tasks);
        if (saved.workflowStage) setStage(saved.workflowStage);
        if (saved.selectedComponent) setSelected(saved.selectedComponent);
        if (["Tasks", "Notes", "Context"].includes(saved.editorTab))
          setTab(saved.editorTab);
        if (saved.formValues?.notes) setNotes(saved.formValues.notes);
      } else if (resolvedName && live) {
        setName(resolvedName);
      }
      if (live) {
        setBaseVersion(base);
        setHydrated(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [id, accountId]);
  useEffect(() => {
    if (!hydrated) return;
    capture({
      workspaceId: id,
      baseVersion,
      page: "Workspace editor",
      editorTab: tab,
      workflowStage: stage,
      selectedComponent: selected,
      scrollPosition: window.scrollY,
      formValues: { name, notes },
      unsavedChanges: { name, tasks },
      pendingActions: tasks.filter((t) => !t.done).map((t) => t.title),
    });
  }, [
    hydrated,
    id,
    capture,
    baseVersion,
    name,
    tasks,
    stage,
    selected,
    notes,
    tab,
  ]);
  useEffect(() => {
    if (!hydrated || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const timer = setTimeout(
      () => updateWorkspace(id, { name }).catch(() => {}),
      500,
    );
    return () => clearTimeout(timer);
  }, [hydrated, id, name]);
  useEffect(() => {
    if (!hydrated) return;
    const onScroll = () =>
      capture({
        workspaceId: id,
        baseVersion,
        page: "Workspace editor",
        editorTab: tab,
        workflowStage: stage,
        selectedComponent: selected,
        scrollPosition: window.scrollY,
        formValues: { name, notes },
        unsavedChanges: { name, tasks },
        pendingActions: tasks.filter((t) => !t.done).map((t) => t.title),
      });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [
    hydrated,
    id,
    capture,
    baseVersion,
    name,
    tasks,
    stage,
    selected,
    notes,
    tab,
  ]);
  useEffect(() => {
    if (!hydrated || !/^[0-9a-f-]{36}$/i.test(id)) return;
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const remote = await getLatest(id);
        if (
          !remote?.version ||
          Number(remote.version) <= Number(baseVersion || 0)
        )
          return;
        const hasLocalWork = snapshots.some(
          (x) =>
            x.workspaceId === id &&
            (x.status === "pending" || x.status === "conflict"),
        );
        if (hasLocalWork) return;
        const s = remote.state || {};
        if (s.formValues?.name) setName(s.formValues.name);
        if (Array.isArray(s.unsavedChanges?.tasks))
          setTasks(s.unsavedChanges.tasks);
        if (s.workflowStage) setStage(s.workflowStage);
        if (s.selectedComponent) setSelected(s.selectedComponent);
        if (s.formValues?.notes) setNotes(s.formValues.notes);
        if (["Tasks", "Notes", "Context"].includes(s.editorTab))
          setTab(s.editorTab);
        if (s.scrollPosition)
          requestAnimationFrame(() => window.scrollTo(0, s.scrollPosition));
        setBaseVersion(Number(remote.version));
        await setWorkspaceBase(id, remote.version, accountId);
      } catch {
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(poll, 4000);
    return () => clearInterval(timer);
  }, [hydrated, id, baseVersion, snapshots, accountId]);
  const add = () => {
    if (!input.trim()) return;
    setTasks([
      ...tasks,
      { id: crypto.randomUUID(), title: input.trim(), done: false },
    ]);
    setInput("");
  };
  return (
    <>
      <Heading
        eyebrow="WORKSPACE · EDITING"
        title={
          <input
            className="title-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        }
        subtitle="Your work context is saved automatically."
      >
        <span className="save-pill">
          <Cloud size={15} />{" "}
          {sync.pendingCount
            ? "Saving locally…"
            : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                  id,
                ) && sync.serverReady
              ? "Synced"
              : "Saved locally"}
        </span>
        <Btn secondary onClick={() => setShareOpen(true)}>
          <Share2 size={15} /> Share
        </Btn>
      </Heading>
      <div className="editor-grid">
        <section className="card editor-card">
          <div className="edit-tabs">
            {["Tasks", "Notes", "Context"].map((t) => (
              <button
                className={tab === t ? "current" : ""}
                key={t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Tasks" ? (
            <>
              <div className="editor-title">
                <span>
                  <h2>Project tasks</h2>
                  <p>Keep track of what needs to get done.</p>
                </span>
                <small>
                  {tasks.filter((t) => t.done).length} of {tasks.length}{" "}
                  complete
                </small>
              </div>
              {tasks.map((t) => (
                <div className={`task ${t.done ? "is-done" : ""}`} key={t.id}>
                  <button
                    className={`task-check ${t.done ? "checked" : ""}`}
                    onClick={() =>
                      setTasks(
                        tasks.map((x) =>
                          x.id === t.id ? { ...x, done: !x.done } : x,
                        ),
                      )
                    }
                  >
                    {t.done && <Check size={14} />}
                  </button>
                  <input
                    value={t.title}
                    onChange={(e) =>
                      setTasks(
                        tasks.map((x) =>
                          x.id === t.id ? { ...x, title: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <button
                    className="task-status"
                    onClick={() =>
                      setTasks(
                        tasks.map((x) =>
                          x.id === t.id ? { ...x, done: !x.done } : x,
                        ),
                      )
                    }
                  >
                    {t.done ? "Complete" : "In progress"}
                  </button>
                  <button
                    className="icon"
                    onClick={() => setTasks(tasks.filter((x) => x.id !== t.id))}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
              <div className="add-task">
                <Plus size={16} />
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && add()}
                  placeholder="Add a task…"
                />
                <button onClick={add}>Add task</button>
              </div>
            </>
          ) : tab === "Notes" ? (
            <textarea
              className="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Capture notes and ideas. Edits are saved locally as you type…"
            />
          ) : (
            <div className="context-details">
              <p>This workspace automatically tracks your working context.</p>
              <div>
                Current page <b>Workspace editor</b>
              </div>
              <div>
                Selected component <b>{selected}</b>
              </div>
              <div>
                Scroll position <b>{Math.round(window.scrollY)} px</b>
              </div>
            </div>
          )}
        </section>
        <aside>
          <section className="card side-card">
            <CardHead>Working context</CardHead>
            <label className="context-field">
              Workflow stage
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                {[
                  "Planning",
                  "Design",
                  "Development",
                  "Testing",
                  "Completed",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="context-field">
              Selected component
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                {[
                  "Checkout flow",
                  "Product listing",
                  "Navigation bar",
                  "Shopping cart",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <div className="capture-note">
              <ShieldCheck size={16} />{" "}
              {sync.serverReady
                ? "API is connected. Saved snapshots sync to PostgreSQL."
                : "Saved to this browser. Server sync is unavailable."}
            </div>
          </section>
          <section className="card side-card">
            <CardHead>Pending actions</CardHead>
            {tasks
              .filter((t) => !t.done)
              .map((t) => (
                <div className="pending" key={t.id}>
                  <i />
                  {t.title}
                </div>
              ))}
            {!tasks.some((t) => !t.done) && <small>Nothing pending</small>}
          </section>
        </aside>
      </div>
      {shareOpen && (
        <ShareDialog
          workspaceId={id}
          workspaceName={name}
          close={() => setShareOpen(false)}
          notify={notify}
        />
      )}
    </>
  );
}
function History({ sync, notify, accountId = "demo-user", isDemo }) {
  const [preview, setPreview] = useState(null),
    [comparePair, setComparePair] = useState(null),
    [workspaces, setWorkspaces] = useState([]),
    [workspaceId, setWorkspaceId] = useState(""),
    [remote, setRemote] = useState([]);
  useEffect(() => {
    getWorkspaces()
      .then((rows) => {
        setWorkspaces(rows);
        if (rows[0]) setWorkspaceId(rows[0].id);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!workspaceId) return;
    initializeWorkspace(workspaceId, accountId);
    getHistory(workspaceId)
      .then(setRemote)
      .catch(() => setRemote([]));
  }, [workspaceId, accountId]);
  const local = workspaceId
      ? sync.snapshots.filter((x) => x.workspaceId === workspaceId)
      : sync.snapshots,
    list = remote.length ? remote : local;
  const restore = async (row) => {
    if (!row.state) {
      notify("This sample version has no restorable snapshot data");
      return;
    }
    await saveSnapshot({ ...row.state, restoredFrom: row.version }, accountId);
    notify("Previous state restored as a new version");
  };
  return (
    <>
      <Heading
        eyebrow="YOUR WORK · VERSIONS"
        title="State history"
        subtitle="Every saved moment, ready to revisit."
      >
        <Btn secondary onClick={() => notify("History is sorted newest first")}>
          <Clock3 size={16} /> Latest version
        </Btn>
      </Heading>
      <div className="history-grid">
        <section className="card history-card">
          <CardHead>Snapshot timeline</CardHead>
          {workspaces.length > 0 && (
            <label className="history-select">
              Workspace
              <select
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {list.length ? (
            list.map((s, i) => (
              <HistoryItem
                key={s.id || i}
                s={s}
                i={i}
                canCompare={list.length > 1 && Boolean(s.state)}
                onPreview={setPreview}
                onCompare={(item) => {
                  const other =
                    list.find((candidate, idx) => idx !== i && candidate.state) ||
                    list[0];
                  setComparePair({ target: item, baseline: other });
                }}
                onRestore={restore}
              />
            ))
          ) : isDemo ? (
            <>
              <div className="empty">
                <i>
                  <FileClock size={23} />
                </i>
                <h3>No saved snapshots yet</h3>
                <p>
                  Edit a workspace to create actual history. Demo sample
                  snapshots are shown below.
                </p>
              </div>
              <HistoryItem
                s={{
                  version: 24,
                  description: "Completed product listing layout · Demo data",
                  createdAt: demoSnapshotDates[0],
                  deviceName: "MacBook Pro 14”",
                }}
                i={0}
                onPreview={setPreview}
                onRestore={restore}
              />
              <HistoryItem
                s={{
                  version: 23,
                  description: "Updated checkout form fields · Demo data",
                  createdAt: demoSnapshotDates[1],
                  deviceName: "Studio iMac",
                }}
                i={1}
                onPreview={setPreview}
                onRestore={restore}
              />
            </>
          ) : (
            <div className="empty">
              <i>
                <FileClock size={23} />
              </i>
              <h3>No saved snapshots yet</h3>
              <p>
                Once you edit a workspace, its saved versions will appear here.
              </p>
            </div>
          )}
        </section>
        <aside className="card side-card">
          <CardHead>About snapshots</CardHead>
          <p>
            Snapshots preserve your working context around tasks—not only the
            data you changed.
          </p>
          {[
            "Workspace and workflow stage",
            "Selected component and page",
            "Unsaved edits and pending actions",
            "Device and timestamp",
          ].map((x) => (
            <div className="check-line" key={x}>
              <Check size={15} />
              {x}
            </div>
          ))}
        </aside>
      </div>
      {preview && (
        <Modal
          title={"Snapshot · Version " + (preview.version || "local")}
          close={() => setPreview(null)}
        >
          <p>{preview.description || "Saved workspace state"}</p>
          <pre className="snapshot-preview">
            {JSON.stringify(
              preview.state || { demo: "Sample snapshot data" },
              null,
              2,
            )}
          </pre>
          <div className="modal-actions">
            <Btn secondary onClick={() => setPreview(null)}>
              Close
            </Btn>
            <Btn
              onClick={async () => {
                await restore(preview);
                setPreview(null);
              }}
            >
              Restore as new version
            </Btn>
          </div>
        </Modal>
      )}
      {comparePair && (
        <Modal
          title={`Compare · Version ${comparePair.target.version || "local"} vs Version ${comparePair.baseline?.version || "local"}`}
          close={() => setComparePair(null)}
        >
          {list.filter((item) => item.state).length > 1 && (
            <label className="history-select">
              Compare against
              <select
                value={comparePair.baseline?.id || ""}
                onChange={(e) => {
                  const nextBaseline = list.find(
                    (item) => String(item.id) === e.target.value,
                  );
                  if (nextBaseline)
                    setComparePair((curr) => ({ ...curr, baseline: nextBaseline }));
                }}
              >
                {list
                  .filter((item) => item.state)
                  .map((item, idx) => (
                    <option key={item.id || idx} value={item.id}>
                      Version {item.version || idx + 1} ·{" "}
                      {new Date(
                        item.createdAt || demoSnapshotDates[0],
                      ).toLocaleString()}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <ConflictDiff
            localState={comparePair.target.state || {}}
            remoteState={comparePair.baseline?.state || {}}
            localVersion={comparePair.target.version || "local"}
            remoteVersion={comparePair.baseline?.version || "local"}
          />
          <div className="modal-actions">
            <Btn secondary onClick={() => setComparePair(null)}>
              Close
            </Btn>
            <Btn
              onClick={async () => {
                await restore(comparePair.target);
                setComparePair(null);
              }}
            >
              Restore Version {comparePair.target.version || "selected"}
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
function Recovery({ sync, navigate, isDemo }) {
  const [remote, setRemote] = useState(null),
    [workspaceNames, setWorkspaceNames] = useState({});
  useEffect(() => {
    let live = true;
    getWorkspaces()
      .then(async (rows) => {
        if (!live) return;
        setWorkspaceNames(Object.fromEntries(rows.map((w) => [w.id, w.name])));
        const latest = await Promise.all(
          rows.slice(0, 12).map((w) => getLatest(w.id).catch(() => null)),
        );
        if (live)
          setRemote(
            latest
              .filter(Boolean)
              .sort(
                (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
              )[0] || null,
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const local = sync.snapshots[0],
    last =
      remote &&
      (!local || new Date(remote.createdAt) > new Date(local.createdAt))
        ? { ...remote, status: "synced" }
        : local,
    state = last?.state || {},
    tasks = state.unsavedChanges?.tasks || [],
    workspace =
      state.formValues?.name ||
      workspaceNames[state.workspaceId] ||
      demo.find((w) => w.id === state.workspaceId)?.name ||
      "E-commerce Redesign",
    stage = state.workflowStage || "Development",
    component = state.selectedComponent || "Checkout flow",
    done = tasks.filter((t) => t.done).length,
    pending = tasks.filter((t) => !t.done).length;
  if (!last && !isDemo)
    return (
      <>
        <Heading
          eyebrow="GET BACK IN FLOW"
          title="Recovery center"
          subtitle="Saved sessions from this account will be ready here."
        />
        <section className="card empty recovery-empty">
          <i>
            <RefreshCw size={24} />
          </i>
          <h2>No saved session yet</h2>
          <p>
            Open a workspace and start working. Your state will be captured
            automatically.
          </p>
          <Btn onClick={() => navigate("/workspaces")}>
            <Plus size={16} /> Open workspaces
          </Btn>
        </section>
      </>
    );
  return (
    <>
      <Heading
        eyebrow="GET BACK IN FLOW"
        title="Recovery center"
        subtitle="Your work is safe. Pick up exactly where you left off."
      />
      <div className="recovery-hero">
        <span className="ready">
          <i />{" "}
          {last
            ? last.status === "synced"
              ? "SERVER SESSION SAVED"
              : "LOCAL SESSION SAVED"
            : "DEMO SESSION"}
        </span>
        <h2>
          {last ? "Your saved work is ready." : "Welcome back to your work."}
        </h2>
        <p>
          {last
            ? "Restore the latest workspace snapshot saved on this device or server."
            : "Sample recovery details below are demo data. Edit a workspace to create a real snapshot."}
        </p>
        <Btn
          onClick={() =>
            navigate("/workspace/" + (state.workspaceId || "demo-store"))
          }
        >
          <RefreshCw size={16} /> Restore last session
        </Btn>
        <div className="hero-art">
          <div className="art-window">
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
          <span>
            <Check size={14} />{" "}
            {last?.status === "synced"
              ? "Synced to server"
              : last
                ? "Saved locally"
                : "Demo preview"}
          </span>
        </div>
      </div>
      <div className="recovery-grid">
        <section className="card side-card">
          <CardHead>Last active session</CardHead>
          <div className="recovery-project">
            <span className="project-icon blue">◉</span>
            <b>
              {workspace}
              <small>
                {last
                  ? "Saved " + new Date(last.createdAt).toLocaleString()
                  : "Sample session · Today at 10:42 AM"}
              </small>
            </b>
          </div>
          <div className="detail-grid">
            {[
              ["Workflow stage", stage],
              ["Selected component", component],
              ["Device", last?.deviceId || "MacBook Pro · Chrome"],
              [
                "Last synced",
                last?.status === "synced"
                  ? "Synced to server"
                  : "Saved in this browser",
              ],
            ].map((x) => (
              <div key={x[0]}>
                <small>{x[0]}</small>
                <b>{x[1]}</b>
              </div>
            ))}
          </div>
        </section>
        <section className="card side-card">
          <CardHead>Your recovery summary</CardHead>
          <p>
            You were editing the <b>{component}</b> in <b>{workspace}</b>.
          </p>
          {[
            String(done || 2) + " tasks completed",
            String(pending || 2) + " tasks still in progress",
            "Workflow was in " + stage,
          ].map((x, i) => (
            <div className="check-line" key={x}>
              {i === 0 ? <CheckCheck size={15} /> : <ListTodo size={15} />} {x}
            </div>
          ))}
          <small className="snapshot-source">
            <ShieldCheck size={14} />{" "}
            {last
              ? "Summary from the saved snapshot"
              : "Sample summary · demo data"}
          </small>
        </section>
      </div>
    </>
  );
}
function Devices({ sync, notify, accountId = "demo-user", isDemo }) {
  const [devices, setDevices] = useState([]);
  useEffect(() => {
    getDevices()
      .then(setDevices)
      .catch(() => {});
  }, []);
  const rows = devices.length
    ? devices
    : isDemo
      ? [
          {
            id: "local-demo",
            deviceName: "MacBook Pro 14”",
            description: "This device · Chrome · macOS",
            lastSeen: demoSnapshotDates[0],
          },
          {
            id: "demo-imac",
            deviceName: "Studio iMac",
            description: "Sample device · Last active 2 hours ago",
          },
          {
            id: "demo-phone",
            deviceName: "iPhone 15 Pro",
            description: "Sample device · Last active yesterday",
          },
        ]
      : [];
  return (
    <>
      <Heading
        eyebrow="YOUR ACCOUNT"
        title="Devices"
        subtitle="See where your work is available and when each device synced."
      >
        <Btn
          secondary
          onClick={async () => {
            try {
              await registerDevice({
                deviceId: getDeviceId(accountId),
                deviceName: getDeviceName(),
              });
              setDevices(await getDevices());
              notify("This browser device is registered");
            } catch {
              notify(
                "Device registration will retry when the API is available",
              );
            }
          }}
        >
          <Plus size={16} /> Register this device
        </Btn>
      </Heading>
      <div className="device-banner">
        <ShieldCheck size={20} />
        <span>
          <b>
            {devices.some((device) => device.id === getDeviceId(accountId))
              ? "This browser is registered"
              : "This browser will register on sync"}
          </b>
          <small>{getDeviceName()} · Private random device ID</small>
        </span>
        <em className="ready">
          <i /> THIS DEVICE
        </em>
      </div>
      <section className="card device-table">
        <div className="table-head">
          <b>DEVICE</b>
          <b>STATUS</b>
          <b>LAST SEEN</b>
          <b>PENDING</b>
          <span />
        </div>
        {rows.map((d, i) => {
          const Icon = i === 0 ? Laptop : i === 1 ? Monitor : Smartphone;
          return (
            <div className="table-row" key={d.id}>
              <span className="dev-name">
                <i>
                  <Icon size={18} />
                </i>
                <b>
                  {d.deviceName}
                  <small>{d.description || "Registered browser device"}</small>
                </b>
              </span>
              <span>
                <em className="status">
                  {d.id === getDeviceId(accountId)
                    ? "This device"
                    : "Registered"}
                </em>
              </span>
              <span>
                {d.lastSeen
                  ? new Date(d.lastSeen).toLocaleString()
                  : "Sample data"}
              </span>
              <span>
                {d.id === getDeviceId(accountId) ? sync.pendingCount : "—"}
              </span>
              <button
                className="icon"
                aria-label={"Details for " + d.deviceName}
                onClick={() =>
                  notify(
                    d.id === "local-demo" || d.id.startsWith("demo-")
                      ? "Sample device row"
                      : "Device last seen " +
                          new Date(d.lastSeen).toLocaleString(),
                  )
                }
              >
                <MoreHorizontal size={18} />
              </button>
            </div>
          );
        })}
      </section>
      {isDemo && !devices.length && (
        <small className="demo-devices-label">
          Other device rows are sample demo data until additional browsers
          register with the API.
        </small>
      )}
      <p className="privacy">
        <ShieldCheck size={16} />
        <b>Private by design.</b> Device IDs are random browser-generated
        identifiers, not fingerprints.
      </p>
    </>
  );
}
function ConflictDiff({
  localState = {},
  remoteState = {},
  localVersion,
  remoteVersion,
}) {
  const [showAll, setShowAll] = useState(false);
  const local = flattenState(localState);
  const remote = flattenState(remoteState);
  const keys = [
    ...new Set([...Object.keys(local), ...Object.keys(remote)]),
  ].sort();
  const equal = (a, b) => a === b;
  const changed = keys.filter((key) => !equal(local[key], remote[key]));
  const rows = showAll ? keys : changed;
  const summary = (state) => ({
    stage: state.workflowStage || "No stage captured",
    component: state.selectedComponent || "No component selected",
    page: state.page || "No page captured",
    tab: state.editorTab || "—",
  });
  return (
    <section
      className="card conflict-diff-card"
      aria-label="Conflict field comparison"
    >
      <div className="conflict-version-grid">
        {[
          {
            state: localState,
            label: "Incoming edit",
            version: localVersion,
            className: "incoming",
          },
          {
            state: remoteState,
            label: "Current server version",
            version: remoteVersion,
            className: "current",
          },
        ].map(({ state, label, version, className }) => {
          const info = summary(state);
          return (
            <article
              className={`conflict-version-card ${className}`}
              key={label}
            >
              <div className="conflict-version-heading">
                <span>{label}</span>
                <b>v{version ?? "—"}</b>
              </div>
              <strong>{info.component}</strong>
              <small>
                {info.page} · {info.tab}
              </small>
              <em>{info.stage}</em>
            </article>
          );
        })}
      </div>
      <div className="conflict-diff-heading">
        <span>
          <h2>Compare changes</h2>
          <p>Review the saved fields before choosing what to keep.</p>
        </span>
        <div className="diff-filter" aria-label="Comparison fields">
          <button
            className={!showAll ? "selected" : ""}
            onClick={() => setShowAll(false)}
            aria-pressed={!showAll}
          >
            Changes <b>{changed.length}</b>
          </button>
          <button
            className={showAll ? "selected" : ""}
            onClick={() => setShowAll(true)}
            aria-pressed={showAll}
          >
            All fields <b>{keys.length}</b>
          </button>
        </div>
      </div>
      <div className="conflict-table-scroll">
        <div className="field-diff-grid field-diff-head">
          <b>FIELD</b>
          <b>INCOMING EDIT</b>
          <b>CURRENT SERVER</b>
          <b>RESULT</b>
        </div>
        {rows.map((key) => {
          const same = equal(local[key], remote[key]);
          const status = same
            ? "Unchanged"
            : key in local
              ? key in remote
                ? "Changed"
                : "Incoming only"
              : "Server only";
          return (
            <div
              className={`field-diff-grid field-diff-row ${same ? "same" : "changed"}`}
              key={key}
            >
              <code>{key}</code>
              <span title={displayDiffValue(local[key])}>
                {displayDiffValue(local[key])}
              </span>
              <span title={displayDiffValue(remote[key])}>
                {displayDiffValue(remote[key])}
              </span>
              <em>{status}</em>
            </div>
          );
        })}
        {rows.length === 0 && (
          <div className="conflict-empty-diff">
            <CheckCheck size={20} />
            <b>No field differences</b>
            <span>The two saved states contain the same values.</span>
          </div>
        )}
      </div>
      <details className="raw-diff">
        <summary>View full snapshot data</summary>
        <div className="compare">
          <div className="card version">
            <b>Incoming edit · v{localVersion ?? "—"}</b>
            <pre>{JSON.stringify(localState, null, 2)}</pre>
          </div>
          <div className="card version">
            <b>Current server · v{remoteVersion ?? "—"}</b>
            <pre>{JSON.stringify(remoteState, null, 2)}</pre>
          </div>
        </div>
      </details>
    </section>
  );
}
function Conflicts({ sync, notify }) {
  const c = sync.conflicts[0],
    [resolvedId, setResolvedId] = useState(null),
    [manual, setManual] = useState(false),
    [json, setJson] = useState(null),
    [jsonConflictId, setJsonConflictId] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const mergedJson =
    jsonConflictId === c?.id && json !== null
      ? json
      : JSON.stringify(
          mergeConflictStates(c?.remoteState, c?.localState),
          null,
          2,
        );
  const resolve = async (v, state) => {
    setBusy(true);
    setError("");
    try {
      await sync.resolveConflict(c?.id, v, state);
      setResolvedId(c?.id);
      notify("Conflict resolved · " + v);
    } catch (cause) {
      setError(
        cause.message || "The conflict could not be resolved. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Heading
        eyebrow="KEEP YOUR WORK CONSISTENT"
        title="Conflict center"
        subtitle="Compare changes from different devices before saving a new version."
      />
      {c && resolvedId !== c.id ? (
        <>
          <div className="conflict-hero">
            <div className="conflict-hero-icon">
              <AlertTriangle size={19} />
            </div>
            <span>
              <b>Two versions need your review</b>
              <small>
                An edit arrived from an older version. Both saved versions are
                preserved until you choose how to continue.
              </small>
            </span>
            <em>
              <i /> NEEDS REVIEW
            </em>
          </div>
          <ConflictDiff
            localState={c.localState}
            remoteState={c.remoteState}
            localVersion={c.localVersion}
            remoteVersion={c.remoteVersion}
          />
          <section className="card resolve-panel">
            <div className="resolve-panel-heading">
              <div>
                <h2>Choose the version to save</h2>
                <p>
                  Your choice creates a new snapshot. The original versions
                  remain in history.
                </p>
              </div>
              <span>
                <ShieldCheck size={15} /> Safe to review
              </span>
            </div>
            <div className="resolve-options">
              <article className="resolve-option">
                <span className="resolve-option-icon local">
                  <Laptop size={17} />
                </span>
                <b>Keep incoming edit</b>
                <small>Use the newly submitted version as-is.</small>
                <Btn secondary disabled={busy} onClick={() => resolve("local")}>
                  Keep incoming
                </Btn>
              </article>
              <article className="resolve-option">
                <span className="resolve-option-icon remote">
                  <Cloud size={17} />
                </span>
                <b>Keep current server</b>
                <small>
                  Discard the incoming edit and keep the newer saved state.
                </small>
                <Btn
                  secondary
                  disabled={busy}
                  onClick={() => resolve("remote")}
                >
                  Keep server
                </Btn>
              </article>
              <article className="resolve-option">
                <span className="resolve-option-icon merge">
                  <CheckCheck size={17} />
                </span>
                <b>Combine both versions</b>
                <small>
                  Combines non-overlapping fields and task edits by ID. For a
                  field changed on both sides, the incoming edit wins.
                </small>
                <Btn
                  disabled={busy}
                  onClick={() =>
                    resolve(
                      "merge",
                      mergeConflictStates(c.remoteState, c.localState),
                    )
                  }
                >
                  <CheckCheck size={15} /> Combine changes
                </Btn>
              </article>
            </div>
            <button
              className="manual-toggle"
              onClick={() => setManual(!manual)}
            >
              {manual
                ? "Hide manual merge"
                : "Review or edit the combined state as JSON"}
              <ChevronDown size={15} />
            </button>
          </section>
          {manual && (
            <section className="card manual-merge">
              <div className="manual-merge-head">
                <span>
                  <b>Manual merge</b>
                  <small>
                    Make precise changes to the combined state before saving.
                  </small>
                </span>
                <code>JSON</code>
              </div>
              <textarea
                value={mergedJson}
                onChange={(e) => {
                  setJsonConflictId(c.id);
                  setJson(e.target.value);
                }}
              />
              <Btn
                disabled={busy}
                onClick={() => {
                  try {
                    resolve("merge", JSON.parse(mergedJson));
                  } catch {
                    notify("Please enter valid JSON");
                  }
                }}
              >
                {busy ? "Saving…" : "Save resolved version"}
              </Btn>
            </section>
          )}
          {error && (
            <p className="conflict-error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : (
        <div className="card no-conflict conflict-clear-state">
          <span className="conflict-clear-icon">
            <CheckCheck size={23} />
          </span>
          <span className="conflict-clear-tag">
            <i /> ALL CLEAR
          </span>
          <h2>
            {resolvedId ? "Conflict resolved" : "No conflicts need review"}
          </h2>
          <p>
            {resolvedId
              ? "Your choice has been saved as a new snapshot version."
              : "Concurrent edits from your devices will appear here with both versions preserved."}
          </p>
          <small className="conflict-clear-foot">
            Existing snapshots remain in State History.
          </small>
        </div>
      )}
    </>
  );
}
function Modal({ title, close, children }) {
  useEffect(() => {
    const f = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [close]);
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="modal">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function ShareDialog({ workspaceId, workspaceName, close, notify }) {
  const [shares, setShares] = useState([]);
  const [expiresInDays, setExpiresInDays] = useState("7");
  const [newLink, setNewLink] = useState("");
  const [newShareId, setNewShareId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const serverBacked =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      workspaceId,
    );
  const refresh = useCallback(async () => {
    try {
      setShares(await getWorkspaceShares(workspaceId));
    } catch (e) {
      setError(e.message || "Could not load share links.");
    }
  }, [workspaceId]);
  useEffect(() => {
    if (!serverBacked) return;
    let active = true;
    getWorkspaceShares(workspaceId)
      .then((items) => active && setShares(items))
      .catch(
        (e) => active && setError(e.message || "Could not load share links."),
      );
    return () => {
      active = false;
    };
  }, [workspaceId, serverBacked]);
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const share = await createWorkspaceShare(
        workspaceId,
        Number(expiresInDays),
      );
      setNewLink(`${window.location.origin}/share/${share.token}`);
      setNewShareId(share.id);
      await refresh();
      notify("Read-only link created");
    } catch (e) {
      setError(e.message || "Could not create the share link.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(newLink);
      notify("Share link copied");
    } catch {
      setError(
        "Clipboard access is unavailable. Select the link above and copy it.",
      );
    }
  };
  const revoke = async (shareId) => {
    if (!window.confirm("Revoke this link? Anyone using it will lose access."))
      return;
    try {
      await revokeWorkspaceShare(workspaceId, shareId);
      if (newShareId === shareId) {
        setNewLink("");
        setNewShareId(null);
      }
      await refresh();
      notify("Share link revoked");
    } catch (e) {
      setError(e.message || "Could not revoke the link.");
    }
  };
  return (
    <Modal title="Share workspace" close={close}>
      <p className="share-description">
        <b>{workspaceName}</b> · Anyone with the link can view the latest
        server-saved working state. Pending offline edits won’t appear until
        they sync. Recipients can’t edit it; links expire automatically and can
        be revoked here.
      </p>
      {serverBacked && (
        <>
          <div className="share-create-row">
            <label className="field share-expiry">
              Link expires
              <select
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(event.target.value)}
              >
                <option value="7">In 7 days</option>
                <option value="30">In 30 days</option>
                <option value="90">In 90 days</option>
              </select>
            </label>
            <Btn onClick={create} disabled={busy}>
              <Share2 size={15} /> {busy ? "Creating…" : "Create link"}
            </Btn>
          </div>
          {newLink && (
            <div className="share-link-box">
              <label htmlFor="new-share-link">New read-only link</label>
              <div>
                <input
                  id="new-share-link"
                  readOnly
                  value={newLink}
                  onFocus={(event) => event.target.select()}
                />
                <Btn secondary onClick={copy}>
                  <Copy size={14} /> Copy
                </Btn>
              </div>
              <small>
                The secret link is shown once. Save it somewhere safe.
              </small>
            </div>
          )}
          <section className="share-list">
            <h3>Link access</h3>
            {shares.length ? (
              shares.map((share) => {
                const expired = new Date(share.expiresAt) <= new Date();
                const status = share.revokedAt
                  ? "Revoked"
                  : expired
                    ? "Expired"
                    : "Active";
                return (
                  <div className="share-row" key={share.id}>
                    <span className={`share-status ${status.toLowerCase()}`}>
                      <i /> {status}
                    </span>
                    <span>
                      Created {new Date(share.createdAt).toLocaleDateString()}
                      <small>
                        Expires {new Date(share.expiresAt).toLocaleDateString()}
                      </small>
                    </span>
                    {status === "Active" && (
                      <button
                        className="share-revoke"
                        onClick={() => revoke(share.id)}
                      >
                        <Trash2 size={14} /> Revoke
                      </button>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="empty-copy">No share links have been created.</p>
            )}
          </section>
        </>
      )}
      {error && (
        <p className="share-error" role="status">
          {error}
        </p>
      )}
      {!serverBacked && (
        <p className="share-error" role="note">
          This sample or local-only workspace has no server share link yet.
          Create a server workspace to share it.
        </p>
      )}
      <div className="modal-actions">
        <Btn secondary onClick={close}>
          Done
        </Btn>
      </div>
    </Modal>
  );
}
function SharedWorkspace() {
  const { token } = useParams();
  const [share, setShare] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    getSharedWorkspace(token)
      .then((data) => {
        if (active) setShare(data);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token]);
  const state = share?.snapshot?.state || {};
  const tasks = Array.isArray(state.unsavedChanges?.tasks)
    ? state.unsavedChanges.tasks
    : [];
  return (
    <div className="public-share-page">
      <header className="public-share-header">
        <a href="/" className="public-share-brand">
          <span className="brand-mark">
            <BrandMark size={32} />
          </span>
          <b>
            continuity<span>OS</span>
          </b>
        </a>
        <span className="public-view-badge">
          <Eye size={15} /> Read-only view
        </span>
      </header>
      <main className="public-share-main">
        {loading ? (
          <section className="public-share-card card">
            <p>Loading shared workspace…</p>
          </section>
        ) : unavailable || !share ? (
          <section className="public-share-card card share-unavailable">
            <span>
              <ShieldCheck size={22} />
            </span>
            <h1>This share link is unavailable</h1>
            <p>
              It may have expired, been revoked, or the link may be incomplete.
            </p>
            <a href="/">Go to ContinuityOS</a>
          </section>
        ) : (
          <>
            <div className="public-share-eyebrow">
              SHARED WORKSPACE · VIEW ONLY
            </div>
            <h1>{share.workspace.name}</h1>
            <p className="public-share-intro">
              A saved working session shared from ContinuityOS.
            </p>
            <div className="public-share-meta card">
              <span>
                <b>Version</b>
                <small>{share.snapshot?.version || "No snapshot yet"}</small>
              </span>
              <span>
                <b>Saved</b>
                <small>
                  {share.snapshot?.createdAt
                    ? new Date(share.snapshot.createdAt).toLocaleString()
                    : "No state saved yet"}
                </small>
              </span>
              <span>
                <b>Link expires</b>
                <small>{new Date(share.expiresAt).toLocaleDateString()}</small>
              </span>
            </div>
            {share.snapshot ? (
              <div className="public-share-grid">
                <section className="card public-context-card">
                  <h2>Working context</h2>
                  <dl>
                    <div>
                      <dt>Page</dt>
                      <dd>{state.page || "Workspace editor"}</dd>
                    </div>
                    <div>
                      <dt>Editor section</dt>
                      <dd>{state.editorTab || "—"}</dd>
                    </div>
                    <div>
                      <dt>Workflow stage</dt>
                      <dd>{state.workflowStage || "—"}</dd>
                    </div>
                    <div>
                      <dt>Selected component</dt>
                      <dd>{state.selectedComponent || "—"}</dd>
                    </div>
                    <div>
                      <dt>Scroll position</dt>
                      <dd>
                        {Number.isFinite(state.scrollPosition)
                          ? `${Math.round(state.scrollPosition)} px`
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                  {state.pendingActions?.length > 0 && (
                    <>
                      <h3>Still to do</h3>
                      <ul>
                        {state.pendingActions.map((action, index) => (
                          <li key={`${action}-${index}`}>{action}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
                <section className="card public-context-card">
                  <h2>Saved work</h2>
                  {tasks.length > 0 ? (
                    <div className="shared-task-list">
                      {tasks.map((task, index) => (
                        <div className="shared-task" key={task.id || index}>
                          <span className={task.done ? "done" : ""}>
                            {task.done ? "✓" : ""}
                          </span>
                          <p className={task.done ? "done" : ""}>
                            {task.title}
                          </p>
                          <small>
                            {task.done ? "Complete" : "In progress"}
                          </small>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-copy">
                      No tasks were included in this saved state.
                    </p>
                  )}
                  {state.formValues?.notes && (
                    <div className="shared-notes">
                      <h3>Notes</h3>
                      <p>{state.formValues.notes}</p>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <section className="public-share-card card">
                <p>No workspace snapshot has been saved yet.</p>
              </section>
            )}
            <p className="public-share-foot">
              <ShieldCheck size={14} /> This link provides read-only access to
              the latest saved snapshot. It does not grant account access.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
function HistoryItem({ s, i, canCompare = false, onPreview, onCompare, onRestore }) {
  return (
    <div className="history-item">
      <div className="timeline">
        <i className={i === 0 ? "latest" : ""} />
      </div>
      <div className="history-detail">
        <div>
          <b>Version {s.version || i + 1}</b>
          {i === 0 && <em>LATEST</em>}
          <small>
            {new Date(s.createdAt || demoSnapshotDates[0]).toLocaleString()}
          </small>
        </div>
        <p>{s.description || "Saved working state"}</p>
        <small>
          <Monitor size={13} />
          {s.deviceName || "This device"} · {s.status || "Local snapshot"}
        </small>
        <div className="history-actions">
          <button onClick={() => onPreview(s)}>Preview</button>
          {canCompare && onCompare && (
            <button onClick={() => onCompare(s)}>Compare</button>
          )}
          <button onClick={() => onRestore(s)}>
            Restore this version <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
export default App;
