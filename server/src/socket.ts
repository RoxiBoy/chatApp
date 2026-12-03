import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { config } from "./config";
import { Conversation, User, UserDoc } from "./models";
import { sendMessage } from "./services/messages";

interface ClientToServerEvents {
  "conversation:join": (
    conversationId: string,
    ack?: (result: { ok: boolean; error?: string }) => void,
  ) => void;
  "message:send": (
    payload: { conversationId?: string; content?: string },
    ack?: (result: {
      ok: boolean;
      message?: unknown;
      error?: string;
    }) => void,
  ) => void;
  typing: (payload: {
    conversationId?: string;
    isTyping?: boolean;
  }) => void;
}

interface ServerToClientEvents {
  "message:new": (message: unknown) => void;
  "conversation:new": (conversation: { id: string; name?: string | null }) => void;
  typing: (payload: {
    conversationId: string;
    userId: string;
    displayName: string;
    isTyping: boolean;
  }) => void;
}

interface InterServerEvents {}

interface SocketData {
  user: UserDoc;
}

export type ChatServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export function attachSocketServer(io: ChatServer): void {
  io.use(async (socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? "");
      if (!token) {
        next(new Error("Authentication required."));
        return;
      }

      const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
      const user = await User.findById(payload.sub);
      if (!user || user.status !== "approved") {
        next(new Error("Account is not approved."));
        return;
      }

      socket.data.user = user;
      next();
    } catch {
      next(new Error("Authentication failed."));
    }
  });

  io.on("connection", async (socket) => {
    const user = socket.data.user;
    const userId = String(user._id);

    socket.join(`user:${userId}`);

    const conversations = await Conversation.find({
      members: user._id,
    }).select("_id");
    for (const conversation of conversations) {
      socket.join(`conv:${String(conversation._id)}`);
    }

    socket.on("conversation:join", async (conversationId, ack) => {
      try {
        if (typeof conversationId !== "string") {
          throw new Error("Invalid conversation.");
        }
        const conversation = await Conversation.findOne({
          _id: conversationId,
          members: user._id,
        });
        if (!conversation) {
          ack?.({ ok: false, error: "Conversation not found." });
          return;
        }
        socket.join(`conv:${conversationId}`);
        ack?.({ ok: true });
      } catch (error) {
        ack?.({
          ok: false,
          error: error instanceof Error ? error.message : "Could not join.",
        });
      }
    });

    socket.on("message:send", async (payload, ack) => {
      try {
        const conversationId = String(payload?.conversationId ?? "");
        const content = String(payload?.content ?? "");
        const message = await sendMessage(io, conversationId, userId, content);
        ack?.({ ok: true, message });
      } catch (error) {
        ack?.({
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Message could not be sent.",
        });
      }
    });

    socket.on("typing", ({ conversationId, isTyping } = {}) => {
      if (typeof conversationId !== "string") {
        return;
      }
      const room = `conv:${conversationId}`;
      if (!socket.rooms.has(room)) {
        return;
      }
      socket.to(room).emit("typing", {
        conversationId,
        userId,
        displayName: user.displayName,
        isTyping: Boolean(isTyping),
      });
    });
  });
}
