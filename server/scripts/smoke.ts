import { spawn, ChildProcess } from "node:child_process";
import path from "node:path";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { io, Socket } from "socket.io-client";

const PORT = 4310;
const BASE = `http://localhost:${PORT}`;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function waitFor<T>(
  check: () => Promise<T | false> | T | false,
  timeoutMs = 30000,
  label = "condition",
): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const result = await check();
    if (result) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

interface ApiResult<T = any> {
  status: number;
  data: T;
}

async function api<T = any>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${BASE}${route}`, {
    method: options.method || "GET",
    headers,
    body:
      options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("Socket connection timed out"));
    }, 10000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function joinConversation(
  socket: Socket,
  conversationId: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.emit(
      "conversation:join",
      conversationId,
      (result: { ok: boolean; error?: string }) => {
        if (result?.ok) {
          resolve();
        } else {
          reject(new Error(result?.error || "join failed"));
        }
      },
    );
  });
}

function sendMessage(
  socket: Socket,
  conversationId: string,
  content: string,
): Promise<any> {
  return new Promise((resolve, reject) => {
    socket.timeout(10000).emit(
      "message:send",
      { conversationId, content },
      (error: Error | null, result: { ok: boolean; message?: any; error?: string }) => {
        if (error) {
          reject(error);
        } else if (!result?.ok) {
          reject(new Error(result?.error || "send failed"));
        } else {
          resolve(result.message);
        }
      },
    );
  });
}

async function main() {
  console.log("Starting in-memory MongoDB…");
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri("secure-chat-smoke");
  console.log(`MongoDB ready at ${uri}`);

  let server: ChildProcess | null = null;
  const sockets: Socket[] = [];
  let serverLogs = "";

  try {
    const serverCwd = path.resolve(__dirname, "..");
    server = spawn(
      path.join(serverCwd, "node_modules", ".bin", "tsx"),
      ["src/index.ts"],
      {
        cwd: serverCwd,
        env: {
          ...process.env,
          MONGODB_URI: uri,
          PORT: String(PORT),
          CLIENT_ORIGIN: "http://localhost:5173",
          ADMIN_USERNAME: "admin",
          ADMIN_PASSWORD: "Admin@12345",
          ADMIN_DISPLAY_NAME: "Administrator",
          JWT_SECRET: "smoke-test-jwt-secret",
          MESSAGE_ENCRYPTION_KEY: "smoke-test-encryption-key",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    server.stdout?.on("data", (chunk) => {
      serverLogs += String(chunk);
    });
    server.stderr?.on("data", (chunk) => {
      serverLogs += String(chunk);
    });

    await waitFor(
      async () => {
        try {
          const response = await fetch(`${BASE}/api/health`);
          return response.ok;
        } catch {
          return false;
        }
      },
      60000,
      "server health",
    );
    console.log("✓ Server started");

    // --- Admin login ---
    const adminLogin = await api("/api/auth/login", {
      method: "POST",
      body: { username: "admin", password: "Admin@12345" },
    });
    assert(adminLogin.status === 200, "admin should log in");
    const adminToken: string = adminLogin.data.token;
    console.log("✓ Admin login works");

    // --- Signup + pending approval gate ---
    for (const [username, displayName] of [
      ["alice", "Alice Anderson"],
      ["bob", "Bob Brown"],
    ] as const) {
      const signup = await api("/api/auth/signup", {
        method: "POST",
        body: { username, displayName, password: "Password@123" },
      });
      assert(signup.status === 201, `${username} signup should succeed`);
    }
    console.log("✓ Signup works");

    const pendingLogin = await api("/api/auth/login", {
      method: "POST",
      body: { username: "alice", password: "Password@123" },
    });
    assert(pendingLogin.status === 403, "pending user must be blocked");
    assert(
      pendingLogin.data.code === "PENDING_APPROVAL",
      "pending login should return PENDING_APPROVAL",
    );
    console.log("✓ Pending accounts cannot log in");

    const adminUsers = await api("/api/admin/users", { token: adminToken });
    assert(adminUsers.status === 200, "admin users list should work");
    const alice = adminUsers.data.users.find(
      (user: any) => user.username === "alice",
    );
    const bob = adminUsers.data.users.find(
      (user: any) => user.username === "bob",
    );
    assert(alice && bob, "alice and bob should be listed");

    for (const user of [alice, bob]) {
      const approval = await api(`/api/admin/users/${user.id}/approve`, {
        method: "POST",
        token: adminToken,
      });
      assert(approval.status === 200, `approval for ${user.username} failed`);
      assert(approval.data.user.status === "approved", "status should update");
    }
    console.log("✓ Admin approval works");

    // --- Login approved users ---
    const aliceLogin = await api("/api/auth/login", {
      method: "POST",
      body: { username: "alice", password: "Password@123" },
    });
    const bobLogin = await api("/api/auth/login", {
      method: "POST",
      body: { username: "bob", password: "Password@123" },
    });
    assert(aliceLogin.status === 200, "alice should log in after approval");
    assert(bobLogin.status === 200, "bob should log in after approval");
    const aliceToken: string = aliceLogin.data.token;
    const bobToken: string = bobLogin.data.token;
    console.log("✓ Approved users can log in");

    // --- Direct conversation ---
    const direct = await api("/api/chat/conversations/direct", {
      method: "POST",
      token: aliceToken,
      body: { userId: bob.id },
    });
    assert(direct.status === 201, "direct conversation should be created");
    const directId: string = direct.data.conversation.id;

    // --- WebSocket message delivery + ordering ---
    const aliceSocket = await connectSocket(aliceToken);
    const bobSocket = await connectSocket(bobToken);
    sockets.push(aliceSocket, bobSocket);
    await joinConversation(aliceSocket, directId);
    await joinConversation(bobSocket, directId);
    console.log("✓ Socket authentication and room join work");

    const bobReceived: any[] = [];
    const aliceReceived: any[] = [];
    bobSocket.on("message:new", (message) => bobReceived.push(message));
    aliceSocket.on("message:new", (message) => aliceReceived.push(message));

    const contents = ["first secret message", "second message", "third 🎉"];
    for (const content of contents) {
      const sent = await sendMessage(aliceSocket, directId, content);
      assert(sent.content === content, "ack should return decrypted content");
    }

    await waitFor(
      () => bobReceived.length >= contents.length,
      10000,
      "bob to receive messages",
    );
    assert(
      aliceReceived.length >= contents.length,
      "sender should also receive broadcasts",
    );
    assert(
      bobReceived
        .slice(0, contents.length)
        .map((message) => message.content)
        .join("|") === contents.join("|"),
      "messages must arrive in order",
    );
    for (let index = 1; index < bobReceived.length; index += 1) {
      assert(
        new Date(bobReceived[index].createdAt).getTime() >=
          new Date(bobReceived[index - 1].createdAt).getTime(),
        "message timestamps must increase",
      );
    }
    assert(
      bobReceived[0].sender.id === alice.id,
      "sender identity should be correct",
    );
    console.log("✓ Real-time delivery, ordering, and sender alignment data work");

    // --- History + raw DB encryption ---
    const history = await api(`/api/chat/conversations/${directId}/messages`, {
      token: bobToken,
    });
    assert(history.status === 200, "history fetch should work");
    assert(
      history.data.messages.map((message: any) => message.content).join("|") ===
        contents.join("|"),
      "history should be decrypted and ordered",
    );

    await mongoose.connect(uri);
    const rawMessages = await mongoose.connection
      .collection("messages")
      .find({})
      .toArray();
    assert(rawMessages.length >= contents.length, "messages should be stored");
    for (const raw of rawMessages) {
      assert(!("content" in raw), "raw DB must not contain plaintext content");
      assert(typeof raw.ciphertext === "string", "ciphertext should exist");
      assert(
        !raw.ciphertext.includes("secret"),
        "ciphertext must not contain plaintext",
      );
    }
    await mongoose.disconnect();
    console.log("✓ Messages are AES-256-GCM encrypted at rest and decrypt on read");

    // --- Group chat creation by admin ---
    const group = await api("/api/admin/groups", {
      method: "POST",
      token: adminToken,
      body: { name: "Project Phoenix", memberIds: [alice.id, bob.id] },
    });
    assert(group.status === 201, "admin should create a group");
    const groupId: string = group.data.conversation.id;
    assert(
      group.data.conversation.members.length === 3,
      "group should include admin + 2 users",
    );

    const aliceConversations = await api("/api/chat/conversations", {
      token: aliceToken,
    });
    assert(
      aliceConversations.data.conversations.some(
        (conversation: any) => conversation.id === groupId,
      ),
      "group should appear for members",
    );

    const groupMessage = await sendMessage(
      aliceSocket,
      groupId,
      "hello group",
    );
    assert(groupMessage.conversationId === groupId, "group message id mismatch");
    await waitFor(
      () =>
        bobReceived.some(
          (message) =>
            message.conversationId === groupId &&
            message.content === "hello group",
        ),
      10000,
      "bob to receive group message",
    );
    console.log("✓ Admin-created group chats and group messaging work");

    // --- Rejection flow ---
    const charlieSignup = await api("/api/auth/signup", {
      method: "POST",
      body: {
        username: "charlie",
        displayName: "Charlie Clark",
        password: "Password@123",
      },
    });
    const charlieId = charlieSignup.data.user.id;
    const reject = await api(`/api/admin/users/${charlieId}/reject`, {
      method: "POST",
      token: adminToken,
    });
    assert(reject.status === 200, "reject should work");
    const rejectedLogin = await api("/api/auth/login", {
      method: "POST",
      body: { username: "charlie", password: "Password@123" },
    });
    assert(rejectedLogin.status === 403, "rejected user must be blocked");
    assert(
      rejectedLogin.data.code === "REJECTED",
      "rejected login should return REJECTED",
    );
    console.log("✓ Rejection flow works");

    // --- Authorization checks ---
    const anonymousHistory = await api(
      `/api/chat/conversations/${directId}/messages`,
    );
    assert(
      anonymousHistory.status === 401,
      "anonymous history access must be blocked",
    );

    const nonAdmin = await api("/api/admin/users", { token: aliceToken });
    assert(nonAdmin.status === 403, "non-admin must not access admin API");
    console.log("✓ Authorization checks work");

    console.log("\nAll smoke tests passed.");
  } catch (error) {
    console.error("\nSmoke test failed:");
    console.error(error);
    if (serverLogs) {
      console.error("\n--- server logs ---\n" + serverLogs);
    }
    process.exitCode = 1;
  } finally {
    for (const socket of sockets) {
      socket.close();
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => undefined);
    }
    if (server) {
      server.kill("SIGTERM");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    await mongo.stop();
  }
}

void main();
