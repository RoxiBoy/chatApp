import { Router } from "express";
import { Types } from "mongoose";
import { Server } from "socket.io";
import { AuthRequest, requireAdmin, requireAuth } from "../auth";
import { asyncHandler } from "../errors";
import { Conversation, User } from "../models";
import {
  populatedMembers,
  publicMember,
  publicUser,
} from "../serializers";

export function createAdminRouter(io: Server): Router {
  const router = Router();

  router.use(requireAuth, requireAdmin);

  router.get(
    "/users",
    asyncHandler<AuthRequest>(async (_req, res) => {
      const users = await User.find().sort({ createdAt: -1 });
      const serialized = users.map((user) => publicUser(user));

      res.json({
        users: serialized,
        counts: {
          total: serialized.length,
          pending: serialized.filter((user) => user.status === "pending").length,
          approved: serialized.filter((user) => user.status === "approved")
            .length,
          rejected: serialized.filter((user) => user.status === "rejected")
            .length,
        },
      });
    }),
  );

  router.post(
    "/users/:id/approve",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      if (user.role === "admin") {
        res.status(400).json({ error: "Admin accounts are always approved." });
        return;
      }

      user.status = "approved";
      await user.save();
      res.json({ user: publicUser(user) });
    }),
  );

  router.post(
    "/users/:id/reject",
    asyncHandler<AuthRequest>(async (req, res) => {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      if (user.role === "admin") {
        res.status(400).json({ error: "Admin accounts cannot be rejected." });
        return;
      }

      user.status = "rejected";
      await user.save();
      res.json({ user: publicUser(user) });
    }),
  );

  router.get(
    "/groups",
    asyncHandler<AuthRequest>(async (_req, res) => {
      const groups = await Conversation.find({ type: "group" })
        .populate("members")
        .sort({ createdAt: -1 });

      res.json({
        groups: groups.map((group) => ({
          id: String(group._id),
          name: group.name || "Group chat",
          members: populatedMembers(group).map((member) => publicMember(member)),
          createdAt: new Date(group.createdAt).toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/groups",
    asyncHandler<AuthRequest>(async (req, res) => {
      if (!req.user) {
        res.status(401).json({ error: "Please log in to continue." });
        return;
      }

      const name = String(req.body?.name ?? "").trim();
      const rawMemberIds: unknown = req.body?.memberIds;
      const memberIds = Array.isArray(rawMemberIds)
        ? rawMemberIds
            .map((id) => String(id))
            .filter((id) => Types.ObjectId.isValid(id))
        : [];

      if (name.length < 2 || name.length > 64) {
        res
          .status(400)
          .json({ error: "Group name must be between 2 and 64 characters." });
        return;
      }
      if (memberIds.length === 0) {
        res
          .status(400)
          .json({ error: "Select at least one member for the group." });
        return;
      }

      const uniqueIds = [...new Set(memberIds)].filter(
        (id) => id !== String(req.user!._id),
      );
      const members = await User.find({
        _id: { $in: uniqueIds },
        status: "approved",
      });

      if (members.length !== uniqueIds.length) {
        res.status(400).json({
          error: "One or more selected users are invalid or not approved.",
        });
        return;
      }

      const group = await Conversation.create({
        type: "group",
        name,
        members: [req.user._id, ...members.map((member) => member._id)],
        createdBy: req.user._id,
        directKey: null,
      });

      const convRoom = `conv:${String(group._id)}`;
      const payload = {
        id: String(group._id),
        name: group.name,
        memberCount: group.members.length,
      };
      for (const memberId of group.members) {
        const userRoom = `user:${String(memberId)}`;
        io.in(userRoom).socketsJoin(convRoom);
        io.in(userRoom).emit("conversation:new", payload);
      }

      res.status(201).json({
        conversation: {
          id: String(group._id),
          type: "group",
          name: group.name,
          members: [req.user, ...members].map((member) => publicUser(member)),
        },
      });
    }),
  );

  return router;
}
