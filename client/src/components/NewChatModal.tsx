import { useMemo, useState } from "react";
import { ApiError } from "../lib/api";
import type { User } from "../types";
import Avatar from "./Avatar";
import { CloseIcon, SearchIcon } from "./Icons";

interface NewChatModalProps {
  users: User[];
  onClose: () => void;
  onSelect: (user: User) => Promise<void>;
}

export default function NewChatModal({
  users,
  onClose,
  onSelect,
}: NewChatModalProps) {
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return users;
    }
    return users.filter(
      (user) =>
        user.displayName.toLowerCase().includes(needle) ||
        user.username.toLowerCase().includes(needle),
    );
  }, [query, users]);

  async function handleSelect(user: User) {
    setBusyId(user.id);
    setError(null);
    try {
      await onSelect(user);
    } catch (selectionError) {
      setError(
        selectionError instanceof ApiError
          ? selectionError.message
          : "Could not start the conversation.",
      );
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">New chat</h2>
            <p className="text-xs text-slate-400">
              Start a private conversation with an approved user.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="border-b border-white/10 p-4">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3">
            <SearchIcon className="text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search people…"
              autoFocus
              className="w-full bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-slate-600"
            />
          </div>
          {error && (
            <p className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              {users.length === 0
                ? "No other approved users yet. Ask an admin to approve more accounts."
                : "No users match your search."}
            </p>
          ) : (
            filtered.map((user) => (
              <button
                key={user.id}
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleSelect(user)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/5 disabled:opacity-60"
              >
                <Avatar name={user.displayName} seed={user.username} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">
                    {user.displayName}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    @{user.username}
                  </span>
                </span>
                {busyId === user.id && (
                  <span className="text-xs text-emerald-300">Opening…</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
