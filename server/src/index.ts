import cors from "cors";
import express from "express";
import fs from "fs";
import http from "http";
import mongoose from "mongoose";
import path from "path";
import { Server } from "socket.io";
import { config } from "./config";
import { connectDB, seedAdmin } from "./db";
import { errorHandler } from "./errors";
import { authRouter } from "./routes/auth";
import { createAdminRouter } from "./routes/admin";
import { createChatRouter } from "./routes/chat";
import { attachSocketServer, ChatServer } from "./socket";

async function main(): Promise<void> {
  await connectDB();
  await seedAdmin();

  const allowedOrigins = [
    config.clientOrigin,
    `http://localhost:${config.port}`,
    `http://127.0.0.1:${config.port}`,
  ];
  const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
      // Requests without an Origin header (curl, mobile apps, same-origin
      // websocket upgrades) are allowed.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} is not allowed by CORS.`));
    },
    credentials: true,
  };

  const app = express();
  app.set("trust proxy", 1);
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "secure-chat" });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: corsOptions,
  }) as ChatServer;

  app.use("/api/auth", authRouter);
  app.use("/api/admin", createAdminRouter(io));
  app.use("/api/chat", createChatRouter(io));

  // Serve the built client when it exists (production mode).
  const clientDist = path.resolve(__dirname, "../../client/dist");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  } else {
    console.warn(
      "Client build not found. Run `npm run build` from the repository root to serve the web app from this server.",
    );
  }

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });
  app.use(errorHandler);

  attachSocketServer(io);

  server.listen(config.port, () => {
    console.log(`SecureChat API listening on http://localhost:${config.port}`);
    console.log(`Allowed client origin: ${config.clientOrigin}`);
  });

  function shutdown(signal: string): void {
    console.log(`${signal} received. Shutting down…`);
    io.close();
    server.close(() => {
      void mongoose.disconnect().finally(() => process.exit(0));
    });
    // Do not hang forever if a connection refuses to close.
    setTimeout(() => process.exit(1), 10000).unref();
  }

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error: unknown) => {
  console.error("Server failed to start:");
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
