import { Types } from "mongoose";
import { Server } from "socket.io";
import { encryptMessage } from "../crypto";
import { HttpError } from "../errors";
import { Conversation, IMessage, IUser, Message, User } from "../models";
import { PublicMessage, publicMessage } from "../serializers";

const MAX_MESSAGE_LENGTH = 4000;

export async function sendMessage(
  io: Server,
  conversationId: string,
  senderId: string,
  rawContent: string,
): Promise<PublicMessage> {
  const content = String(rawContent ?? "").trim();
  if (!content) {
    throw new HttpError(400, "Message cannot be empty.");
  }
  if (content.length > MAX_MESSAGE_LENGTH) {
    throw new HttpError(400, "Message is too long.");
  }
  if (!Types.ObjectId.isValid(conversationId)) {
    throw new HttpError(400, "Invalid conversation.");
  }

  const conversation = await Conversation.findById(conversationId);
  if (!conversation) {
    throw new HttpError(404, "Conversation not found.");
  }

  const isMember = conversation.members.some(
    (memberId) => String(memberId) === String(senderId),
  );
  if (!isMember) {
    throw new HttpError(403, "You are not a member of this conversation.");
  }

  const sender = await User.findById(senderId);
  if (!sender) {
    throw new HttpError(404, "Sender not found.");
  }
  if (sender.status !== "approved") {
    throw new HttpError(403, "Your account is not approved.");
  }

  const payload = encryptMessage(content);
  const message = await Message.create({
    conversation: conversation._id,
    sender: senderId,
    ciphertext: payload.ciphertext,
    iv: payload.iv,
    authTag: payload.authTag,
  });

  conversation.updatedAt = new Date();
  await conversation.save();

  const serialized = publicMessage(
    message as IMessage & { _id: unknown },
    sender as IUser & { _id: unknown },
  );

  const convRoom = `conv:${conversationId}`;
  // Make sure every online member is in the conversation room before
  // broadcasting, so newly created conversations deliver instantly.
  for (const memberId of conversation.members) {
    io.in(`user:${String(memberId)}`).socketsJoin(convRoom);
  }
  io.to(convRoom).emit("message:new", serialized);

  return serialized;
}
