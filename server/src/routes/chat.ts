import { Router } from "express";
import { HydratedDocument, Types } from "mongoose";
import { Server } from "socket.io";
import { AuthRequest, requireAuth } from "../auth";
import { asyncHandler, HttpError } from "../errors";
import {
  Conversation,
  IConversation,
  IMessage,
  IUser,
  Message,
  User,
} from "../models";
import {
  PublicConversation,
  PublicMessage,
  conversationDisplayName,
  directKeyFor,
  populatedMembers,
  publicMember,
  publicMessage,
  publicUser,
} from "../serializers";

async function lastMessageFor(
  conversationId: Types.ObjectId,
): Promise<PublicMessage | null> {
  const message = await Message.findOne({ conversation: conversationId })
    .sort({ createdAt: -1, _id: -1 })
    .populate("sender");

  if (!message) {
    return null;
  }

  const sender = message.sender as unknown as IUser & { _id: unknown };
  if (!sender) {
    return null;
  }

  return publicMessage(
    message as IMessage & { _id: unknown },
    sender,
  );
}

async function serializeConversation(
  conversation: HydratedDocument<IConversation>,
  viewerId: string,
): Promise<PublicConversation> {
  const members = populatedMembers(conversation).map((member) =>
    publicMember(member),
  );

  return {
    id: String(conversation._id),
    type: conversation.type,
    name: conversation.name,
    displayName: conversationDisplayName(conversation, members, viewerId),
    members,
    lastMessage: await lastMessageFor(conversation._id),
    updatedAt: new Date(conversation.updatedAt).toISOString(),
  };
}

export function createChatRouter(io: Server): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    "/users",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = req.user!;
      const users = await User.find({
        status: "approved",
        _id: { $ne: user._id },
      }).sort({ displayName: 1 });

      res.json({ users: users.map((item) => publicUser(item)) });
    }),
  );

  router.get(
    "/conversations",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = req.user!;
      const conversations = await Conversation.find({
        members: user._id,
      })
        .populate("members")
        .sort({ updatedAt: -1 });

      const serialized = await Promise.all(
        conversations.map((conversation) =>
          serializeConversation(conversation, String(user._id)),
        ),
      );

      res.json({ conversations: serialized });
    }),
  );

  router.post(
    "/conversations/direct",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = req.user!;
      const targetId = String(req.body?.userId ?? "");

      if (!Types.ObjectId.isValid(targetId)) {
        throw new HttpError(400, "Invalid user.");
      }
      if (targetId === String(user._id)) {
        throw new HttpError(400, "You cannot start a chat with yourself.");
      }

      const target = await User.findById(targetId);
      if (!target || target.status !== "approved") {
        throw new HttpError(404, "User not found or not approved.");
      }

      const directKey = directKeyFor(String(user._id), targetId);
      let conversation = await Conversation.findOne({ directKey });

      if (!conversation) {
        try {
          conversation = await Conversation.create({
            type: "direct",
            name: null,
            members: [user._id, target._id],
            createdBy: user._id,
            directKey,
          });
        } catch {
          // Unique index collision: another request created it first.
          conversation = await Conversation.findOne({ directKey });
        }
      }

      if (!conversation) {
        throw new HttpError(500, "Could not create the conversation.");
      }

      const convRoom = `conv:${String(conversation._id)}`;
      for (const memberId of [String(user._id), String(target._id)]) {
        const userRoom = `user:${memberId}`;
        io.in(userRoom).socketsJoin(convRoom);
        io.in(userRoom).emit("conversation:new", {
          id: String(conversation._id),
        });
      }

      await conversation.populate("members");
      const serialized = await serializeConversation(
        conversation,
        String(user._id),
      );
      res.status(201).json({ conversation: serialized });
    }),
  );

  router.get(
    "/conversations/:id/messages",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = req.user!;
      const conversationId = req.params.id;

      if (!Types.ObjectId.isValid(conversationId)) {
        throw new HttpError(400, "Invalid conversation.");
      }

      const conversation = await Conversation.findOne({
        _id: conversationId,
        members: user._id,
      });
      if (!conversation) {
        throw new HttpError(404, "Conversation not found.");
      }

      const limit = Math.min(
        Math.max(Number(req.query.limit) || 100, 1),
        200,
      );
      const before = req.query.before ? new Date(String(req.query.before)) : null;
      const filter: Record<string, unknown> = {
        conversation: conversation._id,
      };
      if (before && !Number.isNaN(before.getTime())) {
        filter.createdAt = { $lt: before };
      }

      const messages = await Message.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .populate("sender");

      const serialized = messages
        .filter((message) => Boolean(message.sender))
        .map((message) =>
          publicMessage(
            message as IMessage & { _id: unknown },
            message.sender as unknown as IUser & { _id: unknown },
          ),
        )
        .reverse();

      res.json({
        messages: serialized,
        hasMore: messages.length === limit,
      });
    }),
  );

  return router;
}
