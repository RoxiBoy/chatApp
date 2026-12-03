import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { config } from "./config";
import { User } from "./models";

export async function connectDB(): Promise<void> {
  if (!config.mongodbUri) {
    throw new Error(
      "MONGODB_URI is not set. Add your MongoDB Atlas connection string to server/.env and restart the server.",
    );
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(config.mongodbUri, {
    serverSelectionTimeoutMS: 15000,
  });
  console.log("Connected to MongoDB Atlas.");
}

export async function seedAdmin(): Promise<void> {
  const existing = await User.findOne({ username: config.admin.username });

  if (existing) {
    if (existing.role !== "admin") {
      console.warn(
        `A non-admin user named "${config.admin.username}" exists, so the default admin account was not created.`,
      );
    }
    return;
  }

  const passwordHash = await bcrypt.hash(config.admin.password, 10);
  await User.create({
    username: config.admin.username,
    displayName: config.admin.displayName,
    passwordHash,
    role: "admin",
    status: "approved",
  });

  console.log("Created the admin account:");
  console.log(`  username: ${config.admin.username}`);
  console.log(`  password: ${config.admin.password}`);
  console.log("Change these via ADMIN_USERNAME / ADMIN_PASSWORD in server/.env.");
}
