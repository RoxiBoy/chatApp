import { useState } from "react";
import AuthScreen from "./components/AuthScreen";
import ChatApp from "./components/ChatApp";
import { setAuthToken } from "./lib/api";
import { connectSocket, disconnectSocket } from "./lib/socket";
import type { User } from "./types";

interface Session {
  user: User;
  token: string;
}

export default function App() {
  // Session is intentionally memory-only: reopening or refreshing the app
  // always requires the user to log in again.
  const [session, setSession] = useState<Session | null>(null);

  function handleLoggedIn(user: User, token: string) {
    setAuthToken(token);
    connectSocket(token);
    setSession({ user, token });
  }

  function handleLogout() {
    disconnectSocket();
    setAuthToken(null);
    setSession(null);
  }

  if (!session) {
    return <AuthScreen onLoggedIn={handleLoggedIn} />;
  }

  return (
    <ChatApp
      key={session.user.id}
      currentUser={session.user}
      onLogout={handleLogout}
    />
  );
}
