import type { ApiAuth, ApiUser } from '../services/api';

export const AUTH_SESSION_STORAGE_KEY = 'stayfinder.auth.session.v1';

export type SessionStorageDriver = {
  getItem: (key: string) => Promise<string | null> | string | null;
  setItem: (key: string, value: string) => Promise<void> | void;
  removeItem: (key: string) => Promise<void> | void;
};

function isValidUser(value: unknown): value is ApiUser {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === 'string' && user.id.trim().length > 0
    && typeof user.email === 'string' && user.email.trim().length > 0
    && typeof user.fullName === 'string'
    && typeof user.role === 'string' && user.role.trim().length > 0;
}

export function parseStoredSession(raw: string | null | undefined): ApiAuth | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (typeof parsed.token !== 'string' || !parsed.token.trim() || !isValidUser(parsed.user)) return null;
    return { token: parsed.token.trim(), user: parsed.user };
  } catch {
    return null;
  }
}

export function createWebLocalStorageDriver(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): SessionStorageDriver {
  return {
    getItem(key) {
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    },
    setItem(key, value) {
      try { storage?.setItem(key, value); } catch { /* Ignore quota/private mode failures */ }
    },
    removeItem(key) {
      try { storage?.removeItem(key); } catch { /* Ignore storage clear failures */ }
    },
  };
}

export async function readPersistedSession(driver: SessionStorageDriver): Promise<ApiAuth | null> {
  try {
    const raw = await driver.getItem(AUTH_SESSION_STORAGE_KEY);
    const session = parseStoredSession(raw);
    if (!session && raw) {
      await driver.removeItem(AUTH_SESSION_STORAGE_KEY);
    }
    return session;
  } catch {
    return null;
  }
}

export async function writePersistedSession(driver: SessionStorageDriver, session: ApiAuth | null): Promise<void> {
  try {
    if (!session) {
      await driver.removeItem(AUTH_SESSION_STORAGE_KEY);
      return;
    }
    await driver.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify({ token: session.token, user: session.user }));
  } catch {
    // Non-fatal: in-memory session continues even if OS keychain or private storage rejects writes.
  }
}

export async function performSafeLogout(
  token: string | null | undefined,
  remoteLogout: (activeToken: string) => Promise<unknown>,
  clearLocalSession: () => Promise<void> | void,
): Promise<void> {
  try {
    if (token) await remoteLogout(token);
  } catch {
    // Offline, timeout, or unreachable backend must never trap the user in an authenticated local session.
  } finally {
    await clearLocalSession();
  }
}
