import type {
  AdminCounts,
  Conversation,
  GroupSummary,
  Message,
  User,
} from "../types";

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers });
  } catch {
    throw new ApiError(
      0,
      "Could not reach the server. Is it running on port 6000?",
    );
  }

  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof data.error === "string" ? data.error : "Request failed.",
      typeof data.code === "string" ? data.code : undefined,
    );
  }

  return data as T;
}

export const api = {
  signup: (username: string, displayName: string, password: string) =>
    request<{ message: string; user: User }>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, displayName, password }),
    }),

  login: (username: string, password: string) =>
    request<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  me: () => request<{ user: User }>("/auth/me"),

  users: () => request<{ users: User[] }>("/chat/users"),

  conversations: () =>
    request<{ conversations: Conversation[] }>("/chat/conversations"),

  messages: (conversationId: string, before?: string) => {
    const params = new URLSearchParams({ limit: "100" });
    if (before) {
      params.set("before", before);
    }
    return request<{ messages: Message[]; hasMore: boolean }>(
      `/chat/conversations/${conversationId}/messages?${params.toString()}`,
    );
  },

  startDirect: (userId: string) =>
    request<{ conversation: Conversation }>("/chat/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ userId }),
    }),

  admin: {
    users: () =>
      request<{ users: User[]; counts: AdminCounts }>("/admin/users"),

    approve: (userId: string) =>
      request<{ user: User }>(`/admin/users/${userId}/approve`, {
        method: "POST",
      }),

    reject: (userId: string) =>
      request<{ user: User }>(`/admin/users/${userId}/reject`, {
        method: "POST",
      }),

    groups: () => request<{ groups: GroupSummary[] }>("/admin/groups"),

    createGroup: (name: string, memberIds: string[]) =>
      request<{ conversation: Conversation }>("/admin/groups", {
        method: "POST",
        body: JSON.stringify({ name, memberIds }),
      }),
  },
};
