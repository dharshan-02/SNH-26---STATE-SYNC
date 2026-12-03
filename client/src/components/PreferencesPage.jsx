import { useEffect, useState } from "react";
import {
  Bell,
  Check,
  Columns3,
  Moon,
  Palette,
  Settings,
  ShieldCheck,
  Sun,
  Waves,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { getPreferences, savePreferences } from "../services/stateService";

const groups = {
  General: ["auto", "offline"],
  "Capture & privacy": ["auto", "offline"],
  Notifications: ["notice"],
  Appearance: [],
  Account: [],
};
const labels = {
  auto: ["Automatic state capture", "Save your workspace context as you work."],
  offline: [
    "Offline editing",
    "Keep working and queue changes when your connection drops.",
  ],
  notice: [
    "Sync notifications",
    "Show a confirmation when queued changes sync.",
  ],
};

export default function PreferencesPage({
  notify,
  user,
  onSignOut,
  accountId = "demo-user",
}) {
  const [params, setParams] = useSearchParams();
  const [section, setSection] = useState(() =>
    Object.hasOwn(groups, params.get("section"))
      ? params.get("section")
      : "General",
  );
  const [values, setValues] = useState({
    auto: true,
    offline: true,
    notice: true,
    theme: "light",
    density: "comfortable",
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!params.has("section")) return;
    const next = new URLSearchParams(params);
    next.delete("section");
    setParams(next, { replace: true });
  }, [params, setParams]);
  useEffect(() => {
    getPreferences(accountId).then((prefs) => {
      setValues(prefs);
      setReady(true);
    });
  }, [accountId]);
  const toggle = async (key) => {
    const next = { ...values, [key]: !values[key] };
    setValues(await savePreferences(next, accountId));
    notify("Preference saved");
  };
  const updateAppearance = async (key, value) => {
    const next = await savePreferences({ ...values, [key]: value }, accountId);
    setValues(next);
    window.dispatchEvent(
      new CustomEvent("continuity:preferences-updated", { detail: next }),
    );
    notify(`${key === "theme" ? "Theme" : "Workspace density"} updated`);
  };
  const selected = groups[section];

  return (
    <>
      <div className="heading">
        <div>
          <small>PREFERENCES</small>
          <h1>Settings</h1>
          <p>Make ContinuityOS work the way you do.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="card settings-nav" aria-label="Settings sections">
          {Object.keys(groups).map((name, i) => (
            <button
              type="button"
              onClick={() => setSection(name)}
              className={section === name ? "active" : ""}
              key={name}
            >
              {i === 0 ? (
                <Settings size={16} />
              ) : name === "Appearance" ? (
                <Palette size={16} />
              ) : i === 1 || i === 4 ? (
                <ShieldCheck size={16} />
              ) : (
                <Bell size={16} />
              )}{" "}
              {name}
            </button>
          ))}
        </nav>
        <section className="card settings-card">
          <h2>{section} preferences</h2>
          <p>
            {ready
              ? "Changes are saved on this device."
              : "Loading saved preferences…"}
          </p>
          {section === "Account" ? (
            <>
              <div className="setting-row">
                <span>
                  <b>{user?.name || "Signed-in account"}</b>
                  <small>{user?.email}</small>
                </span>
                <span className="ready">
                  <i /> ACTIVE
                </span>
              </div>
              <div className="settings-footer">
                <small>
                  Signed in on this browser. Local snapshots remain on this
                  device after sign-out.
                </small>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={onSignOut}
                >
                  Sign out
                </button>
              </div>
              <div className="privacy-box">
                <ShieldCheck size={18} />
                <span>
                  <b>Account-owned workspaces</b>
                  <small>
                    Server workspaces and snapshots are scoped to your signed-in
                    account.
                  </small>
                </span>
              </div>
            </>
          ) : section === "Appearance" ? (
            <div className="appearance-settings">
              <div className="appearance-control">
                <div className="appearance-control-heading">
                  <span className="appearance-icon">
                    <Palette size={15} />
                  </span>
                  <span>
                    <b>Workspace theme</b>
                    <small>
                      Choose the color palette used across your workspace.
                    </small>
                  </span>
                </div>
                <div
                  className="theme-options"
                  role="group"
                  aria-label="Workspace theme"
                >
                  {[
                    { id: "light", title: "Light", Icon: Sun },
                    { id: "ocean", title: "Ocean", Icon: Waves },
                    { id: "midnight", title: "Midnight", Icon: Moon },
                  ].map(({ id, title, Icon }) => (
                    <button
                      type="button"
                      className={`theme-choice theme-choice-${id} ${values.theme === id ? "selected" : ""}`}
                      key={id}
                      aria-pressed={values.theme === id}
                      disabled={!ready}
                      onClick={() => updateAppearance("theme", id)}
                    >
                      <span className="theme-preview" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="theme-choice-label">
                        <Icon size={13} />
                        {title}
                      </span>
                      {values.theme === id && (
                        <Check size={14} className="theme-choice-check" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div className="appearance-control density-control">
                <div className="appearance-control-heading">
                  <span className="appearance-icon">
                    <Columns3 size={15} />
                  </span>
                  <span>
                    <b>Workspace density</b>
                    <small>
                      Adjust spacing for comfort or more visible content.
                    </small>
                  </span>
                </div>
                <div
                  className="density-options"
                  role="group"
                  aria-label="Workspace density"
                >
                  {[
                    ["comfortable", "Comfortable", "More room between items"],
                    ["compact", "Compact", "Fit more on screen"],
                  ].map(([id, title, description]) => (
                    <button
                      type="button"
                      className={`density-choice ${values.density === id ? "selected" : ""}`}
                      key={id}
                      aria-pressed={values.density === id}
                      disabled={!ready}
                      onClick={() => updateAppearance("density", id)}
                    >
                      <span className="density-preview" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>
                        <b>{title}</b>
                        <small>{description}</small>
                      </span>
                      {values.density === id && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            selected.map((key) => (
              <div className="setting-row" key={key}>
                <span>
                  <b>{labels[key][0]}</b>
                  <small>{labels[key][1]}</small>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-label={labels[key][0]}
                  aria-checked={values[key]}
                  disabled={!ready}
                  className={`toggle ${values[key] ? "on" : ""}`}
                  onClick={() => toggle(key)}
                >
                  <i />
                </button>
              </div>
            ))
          )}
          {section !== "Account" && (
            <div className="privacy-box">
              <ShieldCheck size={18} />
              <span>
                <b>Your context belongs to you</b>
                <small>
                  Credentials, passwords, cookies and tokens are excluded from
                  snapshots.
                </small>
              </span>
            </div>
          )}
          <div className="settings-footer">
            <small>Preferences persist in this browser with IndexedDB.</small>
            <span className="ready">
              <Check size={13} /> AUTO-SAVED
            </span>
          </div>
        </section>
      </div>
    </>
  );
}
