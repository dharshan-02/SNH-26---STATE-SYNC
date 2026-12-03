import { useState } from "react";
import {
  ArrowRight,
  Activity,
  FolderKanban,
  LoaderCircle,
  LockKeyhole,
  Mail,
  UserRound,
} from "lucide-react";
import BrandMark from "./BrandMark";
import { signIn, signInDemo, signUp } from "../services/api";

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("live-qa-1764750550@example.test");
  const [password, setPassword] = useState("TestPassword123!");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const session =
        mode === "register"
          ? await signUp({ name, email, password })
          : await signIn({ email, password });
      onAuthenticated(session);
    } catch (cause) {
      setError(cause.message || "We couldn’t sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const demo = async () => {
    setError("");
    setBusy(true);
    try {
      onAuthenticated(await signInDemo());
    } catch (cause) {
      setError(cause.message || "The demo account is not available right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <div className="auth-brand">
        <BrandMark size={40} />
        <span>
          continuity<b>OS</b>
        </span>
      </div>
      <section className="auth-card">
        <div className="auth-icon">
          <Activity size={18} />
        </div>
        <p className="auth-eyebrow">YOUR WORK, IN CONTEXT</p>
        <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
        <p className="auth-intro">
          {mode === "register"
            ? "Keep your work and working context together on every device."
            : "Sign in to pick up right where you left off."}
        </p>
        <form onSubmit={submit}>
          {mode === "register" && (
            <label className="auth-field">
              <span>Your name</span>
              <i>
                <UserRound size={16} />
                <input
                  autoComplete="name"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Davis"
                />
              </i>
            </label>
          )}
          <label className="auth-field">
            <span>Email address</span>
            <i>
              <Mail size={16} />
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </i>
          </label>
          <label className="auth-field">
            <span>Password</span>
            <i>
              <LockKeyhole size={16} />
              <input
                type="password"
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </i>
          </label>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <>
                {mode === "register" ? "Create account" : "Sign in"}
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
        <div className="auth-switch">
          {mode === "register"
            ? "Already have an account?"
            : "New to ContinuityOS?"}
          <button
            type="button"
            onClick={() => {
              const nextMode = mode === "register" ? "login" : "register";
              setMode(nextMode);
              setEmail(
                nextMode === "login" ? "live-qa-1764750550@example.test" : "",
              );
              setPassword(nextMode === "login" ? "TestPassword123!" : "");
              setError("");
            }}
          >
            {mode === "register" ? "Sign in" : "Create an account"}
          </button>
        </div>
        <div className="auth-divider">
          <span>OR</span>
        </div>
        <button
          type="button"
          className="demo-submit"
          onClick={demo}
          disabled={busy}
        >
          <FolderKanban size={16} /> Continue with demo workspace
        </button>
        <p className="auth-privacy">
          Workspace snapshots are scoped to your account. A local copy stays in
          this browser for offline recovery.
        </p>
      </section>
      <div className="auth-foot">
        <span>ContinuityOS</span>
        <span>Work that remembers.</span>
      </div>
    </main>
  );
}
