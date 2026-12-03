import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { GroupSummary, User } from "../types";
import Avatar from "./Avatar";
import {
  AdminIcon,
  CheckIcon,
  CloseIcon,
  PlusIcon,
  UsersIcon,
} from "./Icons";

interface AdminPanelProps {
  currentUser: User;
  onClose: () => void;
  onChanged: () => void;
  onConversationsChanged: () => void;
}

type Tab = "approvals" | "users" | "groups";

function statusBadge(status: User["status"]) {
  const styles: Record<User["status"], string> = {
    pending: "border-amber-400/30 bg-amber-500/10 text-amber-200",
    approved: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
    rejected: "border-rose-400/30 bg-rose-500/10 text-rose-200",
  };
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export default function AdminPanel({
  currentUser,
  onClose,
  onChanged,
  onConversationsChanged,
}: AdminPanelProps) {
  const [tab, setTab] = useState<Tab>("approvals");
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [groupName, setGroupName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [userResult, groupResult] = await Promise.all([
        api.admin.users(),
        api.admin.groups(),
      ]);
      setUsers(userResult.users);
      setGroups(groupResult.groups);
    } catch (loadError) {
      setError(
        loadError instanceof ApiError
          ? loadError.message
          : "Could not load admin data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingUsers = users.filter((user) => user.status === "pending");
  const rejectedUsers = users.filter((user) => user.status === "rejected");
  const approvedUsers = useMemo(
    () => users.filter((user) => user.status === "approved"),
    [users],
  );
  const selectableUsers = useMemo(
    () => approvedUsers.filter((user) => user.id !== currentUser.id),
    [approvedUsers, currentUser.id],
  );

  async function moderate(user: User, action: "approve" | "reject") {
    setBusyId(user.id);
    setError(null);
    setNotice(null);
    try {
      const result =
        action === "approve"
          ? await api.admin.approve(user.id)
          : await api.admin.reject(user.id);
      setUsers((previous) =>
        previous.map((item) => (item.id === user.id ? result.user : item)),
      );
      setNotice(
        action === "approve"
          ? `${user.displayName} can now log in.`
          : `${user.displayName} was rejected.`,
      );
      onChanged();
    } catch (moderationError) {
      setError(
        moderationError instanceof ApiError
          ? moderationError.message
          : "Could not update the account.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function toggleMember(userId: string) {
    setSelectedMembers((previous) =>
      previous.includes(userId)
        ? previous.filter((id) => id !== userId)
        : [...previous, userId],
    );
  }

  async function handleCreateGroup() {
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.admin.createGroup(
        groupName.trim(),
        selectedMembers,
      );
      setNotice(`Group "${result.conversation.name}" created.`);
      setGroupName("");
      setSelectedMembers([]);
      const groupResult = await api.admin.groups();
      setGroups(groupResult.groups);
      onConversationsChanged();
      onChanged();
    } catch (createError) {
      setError(
        createError instanceof ApiError
          ? createError.message
          : "Could not create the group.",
      );
    } finally {
      setCreating(false);
    }
  }

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: "approvals", label: "Approvals", count: pendingUsers.length },
    { id: "users", label: "All users", count: users.length },
    { id: "groups", label: "Groups", count: groups.length },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:p-4">
      <div className="flex h-full w-full max-w-4xl flex-col overflow-hidden border border-white/10 bg-slate-900 shadow-2xl sm:h-[90vh] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
              <AdminIcon />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                Admin panel
              </h2>
              <p className="text-xs text-slate-400">
                Approve accounts and manage group chats.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white"
            aria-label="Close admin panel"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-white/10 px-4 py-2">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                tab === item.id
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {item.label}
              {typeof item.count === "number" && (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {(error || notice) && (
          <div className="px-5 pt-4">
            {error && (
              <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200">
                {notice}
              </p>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-48 items-center justify-center text-sm text-slate-400">
              Loading admin data…
            </div>
          ) : (
            <>
              {tab === "approvals" && (
                <div className="space-y-6">
                  <section>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        Pending approvals
                      </h3>
                      <span className="text-xs text-slate-500">
                        {pendingUsers.length} waiting
                      </span>
                    </div>

                    {pendingUsers.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-5 py-10 text-center">
                        <p className="text-sm text-slate-400">
                          No pending account requests.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {pendingUsers.map((user) => (
                          <div
                            key={user.id}
                            className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={user.displayName}
                                seed={user.username}
                              />
                              <div>
                                <p className="text-sm font-medium text-white">
                                  {user.displayName}
                                </p>
                                <p className="text-xs text-slate-500">
                                  @{user.username} · requested{" "}
                                  {new Date(user.createdAt).toLocaleDateString()}
                                </p>
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void moderate(user, "approve")}
                                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                              >
                                <CheckIcon className="h-4 w-4" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void moderate(user, "reject")}
                                className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white disabled:opacity-60"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {rejectedUsers.length > 0 && (
                    <section>
                      <h3 className="mb-3 text-sm font-semibold text-white">
                        Rejected accounts
                      </h3>
                      <div className="space-y-2">
                        {rejectedUsers.map((user) => (
                          <div
                            key={user.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/40 px-4 py-3"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={user.displayName}
                                seed={user.username}
                                size="sm"
                              />
                              <div>
                                <p className="text-sm text-slate-200">
                                  {user.displayName}
                                </p>
                                <p className="text-xs text-slate-500">
                                  @{user.username}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => void moderate(user, "approve")}
                              className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-60"
                            >
                              Approve instead
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {tab === "users" && (
                <div className="overflow-hidden rounded-2xl border border-white/10">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-950/60 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">User</th>
                        <th className="px-4 py-3 font-medium">Role</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {users.map((user) => (
                        <tr key={user.id} className="bg-slate-900/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={user.displayName}
                                seed={user.username}
                                size="sm"
                              />
                              <div>
                                <p className="font-medium text-white">
                                  {user.displayName}
                                </p>
                                <p className="text-xs text-slate-500">
                                  @{user.username}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 capitalize text-slate-300">
                            {user.role}
                          </td>
                          <td className="px-4 py-3">
                            {statusBadge(user.status)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-400">
                            {new Date(user.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {users.length === 0 && (
                    <p className="px-4 py-10 text-center text-sm text-slate-500">
                      No users yet.
                    </p>
                  )}
                </div>
              )}

              {tab === "groups" && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="rounded-2xl border border-white/10 bg-slate-950/50 p-5">
                    <div className="mb-4 flex items-center gap-2">
                      <PlusIcon className="h-4 w-4 text-emerald-300" />
                      <h3 className="text-sm font-semibold text-white">
                        Create a group chat
                      </h3>
                    </div>

                    <label className="mb-4 block">
                      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                        Group name
                      </span>
                      <input
                        value={groupName}
                        onChange={(event) => setGroupName(event.target.value)}
                        maxLength={64}
                        placeholder="e.g. Project Phoenix"
                        className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/20"
                      />
                    </label>

                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                        Members
                      </span>
                      <span className="text-xs text-slate-500">
                        You are added automatically
                      </span>
                    </div>

                    <div className="mb-4 max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-slate-900/60 p-2">
                      {selectableUsers.length === 0 ? (
                        <p className="px-3 py-6 text-center text-xs text-slate-500">
                          No other approved users yet.
                        </p>
                      ) : (
                        selectableUsers.map((user) => {
                          const checked = selectedMembers.includes(user.id);
                          return (
                            <label
                              key={user.id}
                              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition ${
                                checked ? "bg-emerald-500/10" : "hover:bg-white/5"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMember(user.id)}
                                className="h-4 w-4 rounded border-white/20 bg-slate-900 accent-emerald-500"
                              />
                              <Avatar
                                name={user.displayName}
                                seed={user.username}
                                size="sm"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm text-white">
                                  {user.displayName}
                                </span>
                                <span className="block truncate text-xs text-slate-500">
                                  @{user.username}
                                </span>
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={
                        creating ||
                        groupName.trim().length < 2 ||
                        selectedMembers.length === 0
                      }
                      onClick={() => void handleCreateGroup()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UsersIcon className="h-4 w-4" />
                      {creating
                        ? "Creating…"
                        : `Create group${
                            selectedMembers.length
                              ? ` (${selectedMembers.length + 1})`
                              : ""
                          }`}
                    </button>
                  </section>

                  <section>
                    <h3 className="mb-3 text-sm font-semibold text-white">
                      Existing groups
                    </h3>
                    {groups.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-slate-950/50 px-5 py-10 text-center text-sm text-slate-400">
                        No group chats have been created yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {groups.map((group) => (
                          <div
                            key={group.id}
                            className="rounded-xl border border-white/10 bg-slate-950/40 p-4"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-medium text-white">
                                {group.name}
                              </p>
                              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">
                                {group.members.length} members
                              </span>
                            </div>
                            <p className="mt-1 truncate text-xs text-slate-500">
                              {group.members
                                .map((member) => member.displayName)
                                .join(", ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
