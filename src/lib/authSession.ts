import { useEffect, useState } from 'react';

export type PlatformRole = 'citizen' | 'provider' | 'admin';

export interface PlatformUserSession {
  userId: string;
  email: string;
  name: string;
  role: PlatformRole;
  preferredLanguage: string;
  district?: string;
  state?: string;
  isDemo: boolean;
  providerId?: string;
  authSource: 'platform' | 'firebase';
}

// Strictly in-memory session storage (never persisted in localStorage/sessionStorage)
let currentToken: string | null = null;
let currentUser: PlatformUserSession | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) {
    fn();
  }
}

export function setPlatformSession(token: string | null, user: PlatformUserSession | null): void {
  currentToken = token;
  currentUser = user;
  notifyListeners();
}

export function clearPlatformSession(): void {
  currentToken = null;
  currentUser = null;
  notifyListeners();
}

export function getPlatformToken(): string | null {
  return currentToken;
}

export function getPlatformUser(): PlatformUserSession | null {
  return currentUser;
}

export function usePlatformSession() {
  const [state, setState] = useState<{ token: string | null; user: PlatformUserSession | null }>({
    token: currentToken,
    user: currentUser,
  });

  useEffect(() => {
    const update = () => {
      setState({ token: currentToken, user: currentUser });
    };
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  return state;
}
