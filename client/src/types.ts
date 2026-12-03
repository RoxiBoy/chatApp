export type Role = "admin" | "user";
export type UserStatus = "pending" | "approved" | "rejected";

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  sender: User;
  content: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  type: "direct" | "group";
  name: string | null;
  displayName: string;
  members: User[];
  lastMessage: Message | null;
  updatedAt: string;
}

export interface AdminCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

export interface GroupSummary {
  id: string;
  name: string;
  members: User[];
  createdAt: string;
}
