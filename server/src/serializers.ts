import { IConversation, IMessage, IUser, UserDoc } from "./models";
import { decryptMessage } from "./crypto";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "user";
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export function publicUser(
  user: UserDoc | (IUser & { _id: unknown }),
): PublicUser {
  return {
    id: String(user._id),
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    createdAt: new Date(user.createdAt).toISOString(),
  };
}

export function publicMember(user: IUser & { _id: unknown }): PublicUser {
  return {
    id: String(user._id),
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    createdAt: new Date(user.createdAt).toISOString(),
  };
}

export interface PublicMessage {
  id: string;
  conversationId: string;
  sender: PublicUser;
  content: string;
  createdAt: string;
}

export function publicMessage(
  message: IMessage & { _id: unknown },
  sender: IUser & { _id: unknown },
): PublicMessage {
  return {
    id: String(message._id),
    conversationId: String(message.conversation),
    sender: publicMember(sender),
    content: decryptMessage({
      ciphertext: message.ciphertext,
      iv: message.iv,
      authTag: message.authTag,
    }),
    createdAt: new Date(message.createdAt).toISOString(),
  };
}

export interface PublicConversation {
  id: string;
  type: "direct" | "group";
  name: string | null;
  displayName: string;
  members: PublicUser[];
  lastMessage: PublicMessage | null;
  updatedAt: string;
}

export function directKeyFor(a: string, b: string): string {
  return [a, b].sort().join(":");
}

/** Members after `.populate("members")`. */
export function populatedMembers(
  conversation: IConversation,
): Array<IUser & { _id: unknown }> {
  return conversation.members as unknown as Array<IUser & { _id: unknown }>;
}

export function conversationDisplayName(
  conversation: IConversation,
  members: PublicUser[],
  viewerId: string,
): string {
  if (conversation.type === "group") {
    return conversation.name || "Group chat";
  }
  const other = members.find((member) => member.id !== viewerId);
  return other?.displayName || "Direct chat";
}
