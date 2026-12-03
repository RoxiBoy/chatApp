import {
  FormEvent,
  Fragment,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, ApiError } from "../lib/api";
import { getSocket } from "../lib/socket";
import type { Conversation, Message, User } from "../types";
import {
  dayKey,
  formatDayLabel,
  formatListTime,
  formatTime,
  sortMessages,
} from "../lib/format";
import Avatar from "./Avatar";
import AdminPanel from "./AdminPanel";
import NewChatModal from "./NewChatModal";
import {
  AdminIcon,
  ArrowLeftIcon,
  ChatIcon,
  CloseIcon,
  LockIcon,
  LogOutIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  ShieldIcon,
} from "./Icons";

interface ChatAppProps {
  currentUser: User;
  onLogout: () => void;
}

interface TypingPayload {
  conversationId: string;
  displayName: string;
  isTyping: boolean;
}

function conversationPreview(
  conversation: Conversation,
  currentUserId: string,
): string {
  if (!conversation.lastMessage) {
    return conversation.type === "group"
      ? "Group created — say hello"
      : "Start the conversation";
  }

  const { sender, content } = conversation.lastMessage;
  if (sender.id === currentUserId) {
    return `You: ${content}`;
  }
  if (conversation.type === "group") {
    const firstName = sender.displayName.split(/\s+/)[0];
    return `${firstName}: ${content}`;
  }
  return content;
}

export default function ChatApp({ currentUser, onLogout }: ChatAppProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [typingName, setTypingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [query, setQuery] = useState("");
  const [mobileList, setMobileList] = useState(true);

  const activeIdRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef(0);
  const typingStopRef = useRef<number | undefined>(undefined);
  const typingClearRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const reportError = useCallback(
    (caught: unknown, fallback: string) => {
      if (caught instanceof ApiError && caught.status === 401) {
        onLogout();
        return;
      }
      setError(caught instanceof ApiError ? caught.message : fallback);
    },
    [onLogout],
  );

  const loadConversations = useCallback(async () => {
    try {
      const result = await api.conversations();
      setConversations(result.conversations);
    } catch (caught) {
      reportError(caught, "Could not refresh conversations.");
    }
  }, [reportError]);

  const refreshPending = useCallback(async () => {
    if (currentUser.role !== "admin") {
      return;
    }
    try {
      const result = await api.admin.users();
      setPendingCount(result.counts.pending);
    } catch {
      // Non-critical badge refresh.
    }
  }, [currentUser.role]);

  const refreshUsers = useCallback(async () => {
    try {
      const result = await api.users();
      setUsers(result.users);
    } catch {
      // Non-critical list refresh.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [conversationResult, userResult] = await Promise.all([
          api.conversations(),
          api.users(),
        ]);
        if (cancelled) {
          return;
        }
        setConversations(conversationResult.conversations);
        setUsers(userResult.users);
      } catch (caught) {
        if (!cancelled) {
          reportError(caught, "Could not load your conversations.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [reportError]);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    if (!error) {
      return;
    }
    const timer = window.setTimeout(() => setError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    return () => {
      window.clearTimeout(typingStopRef.current);
      window.clearTimeout(typingClearRef.current);
    };
  }, []);

  useEffect(() => {
    let socket: ReturnType<typeof getSocket>;
    try {
      socket = getSocket();
    } catch {
      return;
    }

    setConnected(socket.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onConnectError = (caught: Error) => {
      setConnected(false);
      if (/auth|approved|log in/i.test(caught.message)) {
        setError("Your session has ended. Please log in again.");
        onLogout();
      }
    };

    const onMessage = (message: Message) => {
      const active = activeIdRef.current;
      const known = conversationsRef.current.some(
        (conversation) => conversation.id === message.conversationId,
      );
      if (!known) {
        void loadConversations();
      }

      setConversations((previous) => {
        const next = previous.map((conversation) =>
          conversation.id === message.conversationId
            ? {
                ...conversation,
                lastMessage: message,
                updatedAt: message.createdAt,
              }
            : conversation,
        );
        return next.sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      });

      if (active === message.conversationId) {
        setMessages((previous) =>
          previous.some((item) => item.id === message.id)
            ? previous
            : sortMessages([...previous, message]),
        );
      } else {
        setUnread((previous) => ({
          ...previous,
          [message.conversationId]:
            (previous[message.conversationId] ?? 0) + 1,
        }));
      }
    };

    const onConversationNew = () => {
      void loadConversations();
    };

    const onTyping = (payload: TypingPayload) => {
      if (payload.conversationId !== activeIdRef.current) {
        return;
      }
      if (payload.isTyping) {
        setTypingName(payload.displayName);
        window.clearTimeout(typingClearRef.current);
        typingClearRef.current = window.setTimeout(
          () => setTypingName(null),
          3500,
        );
      } else {
        setTypingName(null);
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("message:new", onMessage);
    socket.on("conversation:new", onConversationNew);
    socket.on("typing", onTyping);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("message:new", onMessage);
      socket.off("conversation:new", onConversationNew);
      socket.off("typing", onTyping);
      window.clearTimeout(typingClearRef.current);
    };
  }, [loadConversations, onLogout]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [activeId, messagesLoading]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const openConversation = useCallback(
    async (conversation: Conversation) => {
      setActiveId(conversation.id);
      setMobileList(false);
      setUnread((previous) => ({ ...previous, [conversation.id]: 0 }));
      setTypingName(null);
      setMessages([]);
      setMessagesLoading(true);

      try {
        getSocket().emit("conversation:join", conversation.id);
      } catch {
        // The REST history still works if the socket is reconnecting.
      }

      const requestId = requestRef.current + 1;
      requestRef.current = requestId;

      try {
        const result = await api.messages(conversation.id);
        if (requestRef.current === requestId) {
          setMessages(sortMessages(result.messages));
        }
      } catch (caught) {
        if (requestRef.current === requestId) {
          reportError(caught, "Could not load this conversation.");
        }
      } finally {
        if (requestRef.current === requestId) {
          setMessagesLoading(false);
        }
      }
    },
    [reportError],
  );

  const startDirect = useCallback(
    async (user: User) => {
      try {
        const result = await api.startDirect(user.id);
        setConversations((previous) =>
          previous.some(
            (conversation) => conversation.id === result.conversation.id,
          )
            ? previous
            : [result.conversation, ...previous],
        );
        setDirectoryOpen(false);
        void openConversation(result.conversation);
        void refreshUsers();
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) {
          onLogout();
        }
        throw caught;
      }
    },
    [onLogout, openConversation, refreshUsers],
  );

  function handleDraftChange(value: string) {
    setDraft(value);
    if (!activeId) {
      return;
    }
    try {
      const socket = getSocket();
      socket.emit("typing", {
        conversationId: activeId,
        isTyping: value.trim().length > 0,
      });
      window.clearTimeout(typingStopRef.current);
      typingStopRef.current = window.setTimeout(() => {
        try {
          socket.emit("typing", {
            conversationId: activeId,
            isTyping: false,
          });
        } catch {
          // Socket closed while typing.
        }
      }, 1500);
    } catch {
      // Socket not available yet.
    }
  }

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !activeId || sending) {
      return;
    }

    setSending(true);
    setDraft("");

    try {
      const socket = getSocket();
      socket.emit("typing", { conversationId: activeId, isTyping: false });
      socket.timeout(10000).emit(
        "message:send",
        { conversationId: activeId, content },
        (
          timeoutError: Error | null,
          response?: { ok: boolean; error?: string },
        ) => {
          setSending(false);
          if (timeoutError || !response?.ok) {
            setDraft(content);
            setError(
              timeoutError
                ? "Message timed out. Please check your connection."
                : response?.error || "Message could not be sent.",
            );
          }
        },
      );
    } catch {
      setSending(false);
      setDraft(content);
      setError("You are not connected. Please wait and try again.");
    }
  }

  function handleComposerKeyDown(
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  function handleBack() {
    setActiveId(null);
    setMobileList(true);
    setMessages([]);
    setTypingName(null);
  }

  const handleAdminChanged = useCallback(() => {
    void refreshPending();
    void refreshUsers();
  }, [refreshPending, refreshUsers]);

  const openDirectory = useCallback(() => {
    setDirectoryOpen(true);
    void refreshUsers();
  }, [refreshUsers]);

  const activeConversation = useMemo(
    () =>
      conversations.find((conversation) => conversation.id === activeId) ??
      null,
    [activeId, conversations],
  );

  const filteredConversations = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return conversations;
    }
    return conversations.filter(
      (conversation) =>
        conversation.displayName.toLowerCase().includes(needle) ||
        conversation.members.some(
          (member) =>
            member.displayName.toLowerCase().includes(needle) ||
            member.username.toLowerCase().includes(needle),
        ) ||
        conversation.lastMessage?.content.toLowerCase().includes(needle),
    );
  }, [conversations, query]);

  const directPartner = useMemo(() => {
    if (!activeConversation || activeConversation.type !== "direct") {
      return null;
    }
    return (
      activeConversation.members.find(
        (member) => member.id !== currentUser.id,
      ) ?? null
    );
  }, [activeConversation, currentUser.id]);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-100">
      <aside
        className={`${
          activeId && !mobileList ? "hidden" : "flex"
        } w-full flex-col border-r border-white/10 bg-slate-900/70 md:flex md:w-80 lg:w-96`}
      >
        <div className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
            <ShieldIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight">SecureChat</p>
            <p className="text-[11px] text-slate-500">Encrypted messaging</p>
          </div>
        </div>

        <div className="mx-4 mb-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-3">
          <Avatar
            name={currentUser.displayName}
            seed={currentUser.username}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">
              {currentUser.displayName}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              @{currentUser.username}
            </p>
          </div>
          {currentUser.role === "admin" && (
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
              Admin
            </span>
          )}
        </div>

        <div className="px-4">
          <button
            type="button"
            onClick={openDirectory}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <PlusIcon className="h-4 w-4" />
            New chat
          </button>
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3">
            <SearchIcon className="text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search conversations…"
              className="w-full bg-transparent py-2 text-xs text-white outline-none placeholder:text-slate-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4">
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-emerald-400" />
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="mx-2 mt-2 rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center">
              <ChatIcon className="mx-auto h-6 w-6 text-slate-600" />
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {conversations.length === 0
                  ? "No conversations yet. Start one with New chat."
                  : "No conversations match your search."}
              </p>
            </div>
          ) : (
            filteredConversations.map((conversation) => {
              const isActive = conversation.id === activeId;
              const badge = unread[conversation.id] ?? 0;
              const partner = conversation.members.find(
                (member) => member.id !== currentUser.id,
              );
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => void openConversation(conversation)}
                  className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    isActive
                      ? "bg-emerald-500/10 ring-1 ring-emerald-400/20"
                      : "hover:bg-white/5"
                  }`}
                >
                  <Avatar
                    name={conversation.displayName}
                    seed={
                      conversation.type === "group"
                        ? conversation.id
                        : partner?.id ?? conversation.id
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span
                        className={`truncate text-sm ${
                          isActive
                            ? "font-semibold text-white"
                            : "font-medium text-slate-200"
                        }`}
                      >
                        {conversation.type === "group" && (
                          <span className="mr-1 text-[11px] font-normal text-slate-500">
                            #
                          </span>
                        )}
                        {conversation.displayName}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-500">
                        {formatListTime(
                          conversation.lastMessage?.createdAt ??
                            conversation.updatedAt,
                        )}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-slate-500">
                        {conversationPreview(conversation, currentUser.id)}
                      </span>
                      {badge > 0 && !isActive && (
                        <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-semibold text-slate-950">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3 text-[11px] text-slate-500">
          <LockIcon className="h-3.5 w-3.5" />
          Messages are encrypted with AES-256-GCM
        </div>
      </aside>

      <main
        className={`${
          !activeId || mobileList ? "hidden" : "flex"
        } min-w-0 flex-1 flex-col md:flex`}
      >
        <header className="flex items-center gap-3 border-b border-white/10 bg-slate-900/60 px-4 py-3 backdrop-blur">
          {activeConversation && (
            <button
              type="button"
              onClick={handleBack}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white md:hidden"
              aria-label="Back to conversations"
            >
              <ArrowLeftIcon />
            </button>
          )}

          {activeConversation && (
            <Avatar
              name={activeConversation.displayName}
              seed={
                activeConversation.type === "group"
                  ? activeConversation.id
                  : directPartner?.id ?? activeConversation.id
              }
            />
          )}

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {activeConversation
                ? activeConversation.displayName
                : "Your chats"}
            </p>
            <p className="truncate text-xs text-slate-500">
              {activeConversation ? (
                typingName ? (
                  <span className="text-emerald-300">
                    {typingName} is typing…
                  </span>
                ) : activeConversation.type === "group" ? (
                  `${activeConversation.members.length} members`
                ) : (
                  `@${directPartner?.username ?? "user"}`
                )
              ) : (
                "Select a conversation to start"
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`hidden h-2 w-2 rounded-full sm:block ${
                connected ? "bg-emerald-400" : "animate-pulse bg-amber-400"
              }`}
              title={connected ? "Connected" : "Reconnecting…"}
            />
            {currentUser.role === "admin" && (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="relative flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                <AdminIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Admin</span>
                {pendingCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
                    {pendingCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white"
              title="Log out"
              aria-label="Log out"
            >
              <LogOutIcon />
            </button>
          </div>
        </header>

        {!connected && (
          <div className="bg-amber-500/10 px-4 py-1.5 text-center text-[11px] text-amber-200">
            Reconnecting to the chat server…
          </div>
        )}

        {activeConversation ? (
          <>
            <div className="flex-1 overflow-y-auto bg-slate-950 px-4 py-5 sm:px-6">
              {messagesLoading ? (
                <div className="flex h-full items-center justify-center">
                  <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/10 border-t-emerald-400" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-slate-500 ring-1 ring-white/10">
                    <ChatIcon className="h-6 w-6" />
                  </div>
                  <p className="mt-4 text-sm font-medium text-slate-300">
                    {activeConversation.type === "group"
                      ? `Welcome to ${activeConversation.displayName}`
                      : `Say hello to ${activeConversation.displayName}`}
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                    Messages are encrypted before they are saved. Only members
                    of this conversation can read them.
                  </p>
                </div>
              ) : (
                <>
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showDay =
                      !previous ||
                      dayKey(previous.createdAt) !== dayKey(message.createdAt);
                    const sameSender =
                      previous !== undefined &&
                      !showDay &&
                      previous.sender.id === message.sender.id;
                    const isMine = message.sender.id === currentUser.id;
                    const isGroup = activeConversation.type === "group";

                    return (
                      <Fragment key={message.id}>
                        {showDay && (
                          <div className="my-4 flex items-center gap-3">
                            <div className="h-px flex-1 bg-white/5" />
                            <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                              {formatDayLabel(message.createdAt)}
                            </span>
                            <div className="h-px flex-1 bg-white/5" />
                          </div>
                        )}
                        <div
                          className={`flex items-end gap-2 ${
                            isMine ? "justify-end" : "justify-start"
                          } ${sameSender ? "mt-1" : "mt-3"}`}
                        >
                          {!isMine && isGroup && (
                            <div className="w-8 shrink-0">
                              {!sameSender && (
                                <Avatar
                                  name={message.sender.displayName}
                                  seed={message.sender.username}
                                  size="sm"
                                  className="mb-5"
                                />
                              )}
                            </div>
                          )}
                          <div
                            className={`flex max-w-[78%] flex-col sm:max-w-[65%] ${
                              isMine ? "items-end" : "items-start"
                            }`}
                          >
                            {!isMine && isGroup && !sameSender && (
                              <span className="mb-1 ml-1 text-[11px] font-medium text-slate-400">
                                {message.sender.displayName}
                              </span>
                            )}
                            <div
                              className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm ${
                                isMine
                                  ? "rounded-br-md bg-emerald-500 text-slate-950"
                                  : "rounded-bl-md bg-slate-800 text-slate-100"
                              }`}
                            >
                              <p className="whitespace-pre-wrap break-words">
                                {message.content}
                              </p>
                              <p
                                className={`mt-1 text-right text-[10px] ${
                                  isMine
                                    ? "text-emerald-900/70"
                                    : "text-slate-400"
                                }`}
                              >
                                {formatTime(message.createdAt)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </Fragment>
                    );
                  })}
                  {typingName && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                      <span className="flex gap-1 rounded-2xl bg-slate-800 px-3 py-2">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.2s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.1s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                      </span>
                      {typingName} is typing…
                    </div>
                  )}
                </>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="border-t border-white/10 bg-slate-900/70 p-3 sm:p-4"
            >
              <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-slate-950/70 p-2 transition focus-within:border-emerald-400/40">
                <textarea
                  value={draft}
                  onChange={(event) => handleDraftChange(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  rows={1}
                  maxLength={4000}
                  placeholder={`Message ${activeConversation.displayName}…`}
                  className="max-h-32 min-h-[2.25rem] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-white outline-none placeholder:text-slate-600"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Send message"
                >
                  <SendIcon className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 flex items-center gap-1.5 pl-1 text-[10px] text-slate-600">
                <LockIcon className="h-3 w-3" />
                AES-256-GCM encrypted before storage · Enter to send, Shift+Enter
                for a new line
              </p>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center bg-slate-950 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-900 text-emerald-300 ring-1 ring-white/10">
              <ShieldIcon className="h-8 w-8" />
            </div>
            <h2 className="mt-5 text-lg font-semibold text-white">
              Your secure workspace
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
              Pick a conversation on the left, or start a new direct chat with an
              approved user. Group chats are created by an administrator.
            </p>
            <button
              type="button"
              onClick={openDirectory}
              className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <PlusIcon className="h-4 w-4" />
              Start a new chat
            </button>
          </div>
        )}
      </main>

      {directoryOpen && (
        <NewChatModal
          users={users}
          onClose={() => setDirectoryOpen(false)}
          onSelect={startDirect}
        />
      )}

      {adminOpen && currentUser.role === "admin" && (
        <AdminPanel
          currentUser={currentUser}
          onClose={() => {
            setAdminOpen(false);
            void refreshPending();
          }}
          onChanged={handleAdminChanged}
          onConversationsChanged={() => void loadConversations()}
        />
      )}

      {error && (
        <div className="fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-rose-400/30 bg-slate-900 px-4 py-3 text-sm text-rose-200 shadow-2xl">
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="mt-0.5 text-rose-300/70 transition hover:text-rose-100"
            aria-label="Dismiss error"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
