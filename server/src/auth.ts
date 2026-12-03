import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config";
import { User, UserDoc } from "./models";

export interface AuthRequest extends Request {
  user?: UserDoc;
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, {
    expiresIn: config.tokenTtl,
  });
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) {
      res.status(401).json({ error: "Please log in to continue." });
      return;
    }

    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    const user = await User.findById(payload.sub);
    if (!user) {
      res.status(401).json({ error: "Your account no longer exists." });
      return;
    }
    if (user.status !== "approved") {
      res.status(403).json({
        error: "Your account is not approved yet.",
        code: "NOT_APPROVED",
      });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({
      error: "Your session has expired. Please log in again.",
      code: "UNAUTHORIZED",
    });
  }
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user || req.user.role !== "admin") {
    res.status(403).json({ error: "Admin access is required." });
    return;
  }
  next();
}
