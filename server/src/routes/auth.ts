import bcrypt from "bcryptjs";
import { Router } from "express";
import { AuthRequest, requireAuth, signToken } from "../auth";
import { asyncHandler } from "../errors";
import { User } from "../models";
import { publicUser } from "../serializers";

export const authRouter = Router();

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,24}$/;

authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const username = String(req.body?.username ?? "")
      .trim()
      .toLowerCase();
    const displayName = String(req.body?.displayName ?? "").trim();
    const password = String(req.body?.password ?? "");

    if (!USERNAME_PATTERN.test(username)) {
      res.status(400).json({
        error:
          "Username must be 3-24 characters and can only contain letters, numbers, dots, dashes or underscores.",
      });
      return;
    }
    if (displayName.length < 1 || displayName.length > 48) {
      res.status(400).json({
        error: "Display name must be between 1 and 48 characters.",
      });
      return;
    }
    if (password.length < 8) {
      res
        .status(400)
        .json({ error: "Password must be at least 8 characters long." });
      return;
    }

    const existing = await User.findOne({ username });
    if (existing) {
      res.status(409).json({ error: "That username is already taken." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let user;
    try {
      user = await User.create({
        username,
        displayName,
        passwordHash,
        role: "user",
        status: "pending",
      });
    } catch (createError) {
      if (
        typeof createError === "object" &&
        createError !== null &&
        "code" in createError &&
        createError.code === 11000
      ) {
        res.status(409).json({ error: "That username is already taken." });
        return;
      }
      throw createError;
    }

    res.status(201).json({
      message:
        "Account created. An administrator must approve it before you can log in.",
      user: publicUser(user),
    });
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const username = String(req.body?.username ?? "")
      .trim()
      .toLowerCase();
    const password = String(req.body?.password ?? "");

    const user = await User.findOne({ username });
    if (!user) {
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    const passwordOk = await bcrypt.compare(password, user.passwordHash);
    if (!passwordOk) {
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    if (user.status === "pending") {
      res.status(403).json({
        error:
          "Your account is waiting for admin approval. Please try again once an administrator approves it.",
        code: "PENDING_APPROVAL",
      });
      return;
    }
    if (user.status === "rejected") {
      res.status(403).json({
        error: "Your account request was rejected by an administrator.",
        code: "REJECTED",
      });
      return;
    }

    const token = signToken(String(user._id));
    res.json({ token, user: publicUser(user) });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler<AuthRequest>(async (req, res) => {
    if (!req.user) {
      res.status(401).json({ error: "Please log in to continue." });
      return;
    }
    res.json({ user: publicUser(req.user) });
  }),
);
