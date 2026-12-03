import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;

export function connectSocket(token: string): Socket {
  if (socket) {
    socket.disconnect();
  }

  socket = io({
    auth: { token },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
  });

  return socket;
}

export function getSocket(): Socket {
  if (!socket) {
    throw new Error("Socket is not connected.");
  }
  return socket;
}

export function socketIsReady(): boolean {
  return Boolean(socket?.connected);
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
