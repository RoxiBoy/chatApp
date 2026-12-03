import { HydratedDocument, Schema, Types, model } from "mongoose";

export type Role = "admin" | "user";
export type UserStatus = "pending" | "approved" | "rejected";
export type ConversationType = "direct" | "group";

export interface IUser {
  username: string;
  displayName: string;
  passwordHash: string;
  role: Role;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDoc = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 48,
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["admin", "user"], default: "user" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
  },
  { timestamps: true },
);

export const User = model<IUser>("User", userSchema);

export interface IConversation {
  type: ConversationType;
  name: string | null;
  members: Types.ObjectId[];
  createdBy: Types.ObjectId;
  directKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    type: { type: String, enum: ["direct", "group"], required: true },
    name: { type: String, default: null, trim: true, maxlength: 64 },
    members: [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    directKey: { type: String, default: null, unique: true, sparse: true },
  },
  { timestamps: true },
);

conversationSchema.index({ members: 1, updatedAt: -1 });

export const Conversation = model<IConversation>(
  "Conversation",
  conversationSchema,
);

export interface IMessage {
  conversation: Types.ObjectId;
  sender: Types.ObjectId;
  ciphertext: string;
  iv: string;
  authTag: string;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    conversation: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ciphertext: { type: String, required: true },
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
  },
  { timestamps: true },
);

messageSchema.index({ conversation: 1, createdAt: 1, _id: 1 });

export const Message = model<IMessage>("Message", messageSchema);
