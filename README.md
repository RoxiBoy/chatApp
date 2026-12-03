# SecureChat

An encrypted chat app with admin-approved accounts, direct messages, admin-created group chats, and real-time delivery over WebSockets.

## Features

- **Signup + login** — every visit starts on the login screen. Sessions live in memory only and are never written to localStorage, so refreshing or reopening the app requires logging in again.
- **Admin approval** — new signups start as `pending` and cannot log in until an admin approves them. Admins can also reject accounts or approve rejected ones later.
- **Admin panel** — review pending accounts, see every user and their status, and create group chats from the list of approved users.
- **Encrypted messages at rest** — message text is encrypted with **AES-256-GCM** before it is written to MongoDB. Only the ciphertext, IV, and auth tag are stored. Messages are decrypted for authorized conversation members when they are read.
- **Direct + group chats** — start 1:1 conversations with approved users; group chats are created by admins and include the admin automatically.
- **WebSockets** — Socket.IO handles real-time messages, typing indicators, instant conversation updates, and connection status.
- **Correct message ordering and alignment** — messages are stored with server timestamps, sorted chronologically on both the server and the client, and rendered on the right for your messages and on the left for everyone else's. Group messages show the sender's name.

## Stack

- **Client:** React 18, TypeScript, Vite, Tailwind CSS, Socket.IO client
- **Server:** Node.js, TypeScript, Express, MongoDB Atlas + Mongoose, Socket.IO, JWT, bcrypt
- **Encryption:** AES-256-GCM via Node's built-in `crypto`

## Setup

### 1. Install dependencies

From the repository root:

```bash
npm run install:all
```

### 2. Create a MongoDB Atlas cluster

1. Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user.
3. Under **Network Access**, allow your IP address (or `0.0.0.0/0` for local development).
4. Copy the connection string, for example:

```text
mongodb+srv://USERNAME:PASSWORD@cluster0.xxxxx.mongodb.net/secure-chat?retryWrites=true&w=majority
```

5. Put it in `server/.env`:

```env
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@cluster0.xxxxx.mongodb.net/secure-chat?retryWrites=true&w=majority
```

`server/.env` already exists; open it and paste your URL. If your password contains special characters, URL-encode them.

### 3. Configure the admin account (optional)

The first admin account is created automatically on startup using the values in `server/.env`:

```env
ADMIN_USERNAME=admin
ADMIN_PASSWORD=Admin@12345
ADMIN_DISPLAY_NAME=Administrator
```

The credentials are printed to the server console the first time the admin is created. Change them before deploying. Changing `ADMIN_PASSWORD` after the admin account already exists does not reset its password.

You can also set `JWT_SECRET` and `MESSAGE_ENCRYPTION_KEY`. If you leave them empty, secure random secrets are generated once and saved in `server/data/`. **Back up `server/data/encryption.key`** — without it, previously stored messages cannot be decrypted.

### 4. Run the app

```bash
npm run dev
```

- Client: http://localhost:6001
- API: http://localhost:6000

Or run the two apps separately:

```bash
npm run dev:server
npm run dev:client
```

## How to use it

1. Log in as the admin (`admin` / `Admin@12345` by default).
2. Open **Admin** in the header.
3. Have people sign up from the login screen — they will see a message that approval is required.
4. In **Admin → Approvals**, approve their accounts.
5. Users can then log in and start direct chats with other approved users.
6. In **Admin → Groups**, enter a group name and select approved users to create a group chat.
7. Group members will see the group appear in their conversation list instantly.

## Production build

```bash
npm run build
npm start
```

The server serves the built client from `client/dist` when it exists, so the whole app runs on `http://localhost:6000`. Set `CLIENT_ORIGIN` to your public origin if it differs from `http://localhost:6001`, and use HTTPS/WSS in front of the server in production.

## Deployment

For a complete AWS EC2 walkthrough (security groups, Node/Nginx setup, systemd, HTTPS, Atlas network access, and updates), see [`DEPLOYMENT.md`](./DEPLOYMENT.md). Ready-to-copy service and Nginx configs are in [`deploy/`](./deploy).

## Smoke test

An end-to-end test is included. It starts a temporary in-memory MongoDB, boots the real server, and verifies signup, approval gating, login, WebSocket delivery and ordering, encrypted storage, group creation, rejection, and authorization:

```bash
npm --prefix server run test:smoke
```

## Project structure

```text
client/
  src/
    components/       Auth, chat UI, admin panel, modals
    lib/              API client, Socket.IO client, formatting helpers
    App.tsx           In-memory session handling
server/
  src/
    routes/           auth, admin, chat REST endpoints
    services/         encrypted message creation + broadcast
    auth.ts           JWT and admin middleware
    crypto.ts         AES-256-GCM encrypt/decrypt
    models.ts         Mongoose models
    socket.ts         Socket.IO authentication and events
    index.ts          Express + HTTP + Socket.IO entry point
  data/               Auto-generated secrets (gitignored)
  .env                Local configuration (gitignored)
```

## Security notes

- Passwords are hashed with bcrypt; plaintext passwords are never stored.
- Message ciphertext is the only message content stored in MongoDB. Reading the `messages` collection directly shows unreadable base64 fields, not chat text.
- JWT tokens expire after 12 hours and are kept only in memory on the client.
- For production, terminate TLS at your proxy so REST and WebSocket traffic are encrypted in transit as well.
- The admin account can only be created through the server environment, not through signup.
