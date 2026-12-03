import { FormEvent, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { User } from "../types";
import { LockIcon, ShieldIcon, UsersIcon, ChatIcon } from "./Icons";

interface AuthScreenProps {
  onLoggedIn: (user: User, token: string) => void;
}

type Mode = "login" | "signup";

export default function AuthScreen({ onLoggedIn }: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "signup") {
      if (password.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const result = await api.login(username.trim(), password);
        onLoggedIn(result.user, result.token);
      } else {
        const result = await api.signup(
          username.trim(),
          displayName.trim(),
          password,
        );
        setNotice(result.message);
        setPassword("");
        setConfirmPassword("");
        setMode("login");
      }
    } catch (submissionError) {
      setError(
        submissionError instanceof ApiError
          ? submissionError.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-sky-500/10 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(148,163,184,0.12)_1px,transparent_0)] [background-size:28px_28px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl items-center justify-center px-4 py-10">
        <div className="grid w-full items-center gap-12 md:grid-cols-2">
          <section className="hidden md:block">
            <div className="mb-8 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
                <ShieldIcon className="h-6 w-6" />
              </div>
              <div>
                <p className="text-2xl font-semibold tracking-tight">
                  SecureChat
                </p>
                <p className="text-sm text-slate-400">
                  Private conversations, approved access
                </p>
              </div>
            </div>

            <h1 className="max-w-md text-4xl font-semibold leading-tight tracking-tight text-white">
              Messages that stay{" "}
              <span className="text-emerald-400">locked down</span>.
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-slate-400">
              Every message is encrypted with AES-256-GCM before it touches the
              database. New accounts are reviewed by an administrator, and group
              chats are created centrally.
            </p>

            <ul className="mt-8 space-y-4 text-sm text-slate-300">
              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-300 ring-1 ring-white/10">
                  <LockIcon className="h-4 w-4" />
                </span>
                AES-256-GCM encryption at rest
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-300 ring-1 ring-white/10">
                  <UsersIcon className="h-4 w-4" />
                </span>
                Admin-approved accounts
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-300 ring-1 ring-white/10">
                  <ChatIcon className="h-4 w-4" />
                </span>
                Real-time direct and group chats
              </li>
            </ul>
          </section>

          <section className="mx-auto w-full max-w-md">
            <div className="mb-6 flex items-center justify-center gap-3 md:hidden">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
                <ShieldIcon className="h-5 w-5" />
              </div>
              <p className="text-2xl font-semibold tracking-tight">SecureChat</p>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-2xl shadow-black/40 backdrop-blur sm:p-8">
              <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-950/70 p-1 ring-1 ring-white/5">
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                    mode === "login"
                      ? "bg-slate-800 text-white shadow"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                    mode === "signup"
                      ? "bg-slate-800 text-white shadow"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Sign up
                </button>
              </div>

              <h2 className="text-xl font-semibold text-white">
                {mode === "login" ? "Welcome back" : "Request an account"}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {mode === "login"
                  ? "Log in to access your conversations."
                  : "An administrator must approve your account before you can log in."}
              </p>

              {notice && (
                <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  {notice}
                </div>
              )}
              {error && (
                <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === "signup" && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                      Display name
                    </span>
                    <input
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      required
                      maxLength={48}
                      placeholder="Jane Doe"
                      autoComplete="name"
                      className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/20"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                    Username
                  </span>
                  <input
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    required
                    minLength={3}
                    maxLength={24}
                    placeholder="jane.doe"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/20"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                    Password
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={8}
                    placeholder="At least 8 characters"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/20"
                  />
                </label>

                {mode === "signup" && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                      Confirm password
                    </span>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                      required
                      minLength={8}
                      placeholder="Repeat your password"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/20"
                    />
                  </label>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading
                    ? mode === "login"
                      ? "Logging in…"
                      : "Creating account…"
                    : mode === "login"
                      ? "Log in"
                      : "Create account"}
                </button>
              </form>

              <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
                <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                You must log in every time you open the app. Sessions are kept in
                memory only and are never stored in your browser.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
