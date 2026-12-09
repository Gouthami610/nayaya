import axios from 'axios';
import { auth } from './firebase';
import { getPlatformToken } from './authSession';

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 60000,
});

apiClient.interceptors.request.use(async (config) => {
  const explicitAuth = config.headers?.Authorization;
  if (explicitAuth) {
    return config;
  }

  const platformToken = getPlatformToken();
  if (platformToken) {
    config.headers.Authorization = `Bearer ${platformToken}`;
    return config;
  }

  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Proceed without token if unavailable
    }
  }
  return config;
});

export function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = (err.response?.data as { error?: unknown } | undefined)?.error;
    if (typeof serverMsg === 'string' && serverMsg.trim()) {
      return serverMsg.trim();
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
