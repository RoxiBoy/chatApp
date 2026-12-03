import crypto from "crypto";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

export const dataDir = path.resolve(__dirname, "../data");
fs.mkdirSync(dataDir, { recursive: true });

/**
 * Returns a persistent secret. If an env var is provided it is used,
 * otherwise a random value is generated once and stored on disk.
 * This keeps JWTs valid across restarts and, more importantly, keeps
 * the message encryption key stable so old messages stay decryptable.
 */
function persistentSecret(fileName: string, envValue: string | undefined): string {
  if (envValue && envValue.trim().length > 0) {
    return envValue.trim();
  }

  const file = path.join(dataDir, fileName);
  if (fs.existsSync(file)) {
    return fs.readFileSync(file, "utf8").trim();
  }

  const secret = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const rawEncryptionKey = persistentSecret(
  "encryption.key",
  process.env.MESSAGE_ENCRYPTION_KEY,
);

export const config = {
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  mongodbUri: (process.env.MONGODB_URI || "").trim(),
  jwtSecret: persistentSecret("jwt.secret", process.env.JWT_SECRET),
  // Always derive a 32-byte key so any passphrase can be supplied via env.
  encryptionKey: crypto.createHash("sha256").update(rawEncryptionKey).digest(),
  admin: {
    username: (process.env.ADMIN_USERNAME || "admin").toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "Admin@12345",
    displayName: process.env.ADMIN_DISPLAY_NAME || "Administrator",
  },
  tokenTtl: "12h" as const,
};
