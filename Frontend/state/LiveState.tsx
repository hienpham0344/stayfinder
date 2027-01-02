import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { accessDenied, ApiAccommodation, ApiAuth, ApiBooking, ApiError, ApiUser, onUnauthorizedResponse, registerDemoManagementApi, stayApi } from '../services/api';
import { demoManagementApi } from '../services/demoManagementApi';
import { createCatalogCache } from './catalogCache';
import { createDraft } from '../utils/frontendState';
import { resumeInterruptedBooking } from '../components/auth/accountRoute';
import { createWebLocalStorageDriver, performSafeLogout, readPersistedSession, writePersistedSession, type SessionStorageDriver } from '../utils/sessionStorage';

registerDemoManagementApi(demoManagementApi);

const defaultSessionDriver: SessionStorageDriver = Platform.OS === 'web'
  ? createWebLocalStorageDriver(typeof window !== 'undefined' ? window.localStorage : null)
  : {
      getItem: (key) => SecureStore.getItemAsync(key),
      setItem: (key, value) => SecureStore.setItemAsync(key, value),
      removeItem: (key) => SecureStore.deleteItemAsync(key),
    };

export type DemoRoleChoice = 'CUSTOMER' | 'PARTNER' | 'ADMIN';
let sharedOfflineDemoRole: DemoRoleChoice = 'CUSTOMER';
const demoRoleListeners = new Set<(role: DemoRoleChoice) => void>();
function setSharedOfflineDemoRole(next: DemoRoleChoice) {
  sharedOfflineDemoRole = next;
  demoRoleListeners.forEach((listener) => listener(next));
}

type TripDraft = { stayTotal?: number; roomIds?: string[]; accommodationId: string; roomId: string; checkIn: string; checkOut: string; guests: number };
type LiveStateValue = {
  user: ApiUser | null; token: string | null; isHydrating: boolean;
  isOfflineDemo?: boolean; demoRole?: DemoRoleChoice; setDemoRole?: (role: DemoRoleChoice) => void;
  catalog: ApiAccommodation[]; catalogCache: ReturnType<typeof createCatalogCache>;
  favoriteIds: string[]; checkFavoriteStatus: (ids: string[]) => Promise<void>; bookings: ApiBooking[]; bookingsReady: boolean; privateLoading: boolean; privateError: string;
  trip: TripDraft; setTrip: React.Dispatch<React.SetStateAction<TripDraft>>;
  login: (email: string, password: string, signal?: AbortSignal) => Promise<ApiUser>;
  refreshProfile: () => Promise<void>;
  updateProfile: (profile: { fullName: string; phone: string }) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  clearClosedSession: (token: string) => void;
  resumeBooking: (user: ApiUser) => string | undefined;
  logout: () => Promise<void>; refreshBookings: () => Promise<void>;
  bookingsHasMore: boolean;
  loadMoreBookings: () => Promise<void>;
  refreshPrivate: () => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  addFavorite: (id: string) => Promise<void>;
  removeFavorite: (id: string) => Promise<void>;
  cancelBooking: (id: string) => Promise<void>;
};

const LiveStateContext = createContext<LiveStateValue | null>(null);

export function LiveStateProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => createDraft(), []);
  const [trip, setTrip] = useState<TripDraft>({ accommodationId: '', roomId: '', checkIn: initial.checkIn, checkOut: initial.checkOut, guests: 2 });
  const pathname = usePathname();
  const { bookingId } = useGlobalSearchParams<{ bookingId?: string }>();
  const interrupted = useRef<{ owner: string; path: string; trip: TripDraft; at: number } | null>(null);
  const resumeBooking = useCallback((user: ApiUser) => {
    const saved = interrupted.current;
    interrupted.current = null;
    const next = resumeInterruptedBooking(saved, user);
    if (next?.trip) setTrip(next.trip);
    return next?.path;
  }, []);
  const [auth, setAuth] = useState<ApiAuth | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const token = auth?.token;
  const activeTokenRef = useRef<string | undefined>(undefined);
  activeTokenRef.current = token;
  const [catalog, setCatalog] = useState<ApiAccommodation[]>([]);
  const [catalogCache] = useState(() => createCatalogCache(stayApi.accommodationsPage, setCatalog));
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [bookings, setBookings] = useState<ApiBooking[]>([]);
  const [bookingsReady, setBookingsReady] = useState(false);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateError, setPrivateError] = useState('');
  const session = useRef(0);
  const authAttempt = useRef(0);
  const profileGeneration = useRef(0);
  const favoriteMutations = useRef(new Map<string, Promise<void>>());
  const bookingCursor = useRef(0);
  const bookingGeneration = useRef(0);
  const bookingBusy = useRef(false);
  const latestFavoriteRead = useRef(new Map<string, symbol>());
  const [bookingsHasMore, setBookingsHasMore] = useState(false);
  const clearBookings = useCallback(() => {
    bookingCursor.current = 0;
    setBookings([]); setBookingsReady(false); setBookingsHasMore(false);
  }, []);

  const refreshBookings = useCallback(async () => {
    if (!token) return;
    const currentSession = session.current;
    const generation = ++bookingGeneration.current;
    setPrivateLoading(true); setPrivateError('');
    try {
      const currentBookings = await stayApi.bookingsPage(token);
      if (session.current === currentSession && generation === bookingGeneration.current) {
        setBookings(currentBookings.content); setBookingsReady(true); bookingCursor.current = currentBookings.number;
        setBookingsHasMore(currentBookings.number + 1 < currentBookings.totalPages);
      }
    } catch (error) {
      if (session.current === currentSession && generation === bookingGeneration.current) {
        if (accessDenied(error)) clearBookings();
        setPrivateError(error instanceof Error ? error.message : 'Không thể tải đơn đặt phòng.');
        throw error;
      }
    } finally {
      if (session.current === currentSession && generation === bookingGeneration.current) setPrivateLoading(false);
    }
  }, [token, clearBookings]);
  const refreshPrivate = useCallback(() => refreshBookings().catch(() => {}), [refreshBookings]);

  const replaceSession = useCallback((next: ApiAuth | null) => {
    session.current += 1;
    activeTokenRef.current = next?.token;
    bookingBusy.current = false;
    profileGeneration.current += 1;
    bookingGeneration.current += 1;
    latestFavoriteRead.current.clear();
    authAttempt.current += 1;
    favoriteMutations.current = new Map();
    setFavoriteIds([]); clearBookings();
    setPrivateLoading(false); setPrivateError('');
    if (!next) {
      const fresh = createDraft();
      setTrip({ accommodationId: '', roomId: '', checkIn: fresh.checkIn, checkOut: fresh.checkOut, guests: 2 });
    }
    setAuth(next);
    void writePersistedSession(defaultSessionDriver, next);
  }, [clearBookings]);

  useEffect(() => {
    let active = true;
    void readPersistedSession(defaultSessionDriver).then(async (stored) => {
      if (!active) return;
      if (!stored) {
        setIsHydrating(false);
        return;
      }
      if (!activeTokenRef.current) {
        activeTokenRef.current = stored.token;
        setAuth(stored);
      }
      setIsHydrating(false);
      try {
        const freshUser = await stayApi.me(stored.token);
        if (!active || activeTokenRef.current !== stored.token) return;
        const refreshed = { token: stored.token, user: freshUser };
        setAuth(refreshed);
        void writePersistedSession(defaultSessionDriver, refreshed);
      } catch (error) {
        if (!active || activeTokenRef.current !== stored.token) return;
        if (accessDenied(error)) replaceSession(null);
      }
    });
    return () => { active = false; };
  }, [replaceSession]);

  useEffect(() => onUnauthorizedResponse((expiredToken) => {
    if (expiredToken && activeTokenRef.current === expiredToken) {
      const inBooking = ['/booking/checkout', '/booking/confirmation', '/booking/guest-info'].includes(pathname);
      const canResume = inBooking && auth?.user.role === 'CUSTOMER';
      if (canResume) {
        const path = typeof bookingId === 'string' && /^[0-9a-f-]{36}$/i.test(bookingId)
          ? pathname + '?bookingId=' + bookingId : pathname;
        interrupted.current = { owner: auth.user.id, path, trip, at: Date.now() };
      }
      replaceSession(null);
      setTrip({ accommodationId: '', roomId: '', checkIn: initial.checkIn, checkOut: initial.checkOut, guests: 2 });
      if (canResume) router.replace('/auth/demo?mode=login&resume=1' as never);
    }
  }), [replaceSession, pathname, bookingId, auth, trip, initial]);

  const startSession = useCallback(async (request: Promise<ApiAuth>, signal?: AbortSignal) => {
    const attempt = ++authAttempt.current;
    const result = await request;
    if (signal?.aborted || attempt !== authAttempt.current) throw new Error('Yêu cầu đăng nhập đã hết hiệu lực.');
    if (interrupted.current?.owner !== result.user.id) interrupted.current = null;
    replaceSession(result);
    return result.user;
  }, [replaceSession]);
  const login = useCallback((email: string, password: string, signal?: AbortSignal) =>
    startSession(stayApi.login(email, password), signal), [startSession]);
  const clearClosedSession = useCallback((closedToken: string) => {
    if (activeTokenRef.current !== closedToken) return;
    interrupted.current = null;
    replaceSession(null);
    setTrip({ accommodationId: '', roomId: '', checkIn: initial.checkIn, checkOut: initial.checkOut, guests: 2 });
  }, [initial, replaceSession]);
  const logout = useCallback(async () => {
    interrupted.current = null;
    const activeToken = activeTokenRef.current;
    await performSafeLogout(
      activeToken,
      (tok) => stayApi.logout(tok),
      () => { if (activeToken) clearClosedSession(activeToken); },
    );
  }, [clearClosedSession]);
  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const generation = ++profileGeneration.current;
    try {
      const user = await stayApi.me(token);
      if (profileGeneration.current === generation) {
        setAuth((current) => {
          if (current?.token !== token) return current;
          const next = { ...current, user };
          void writePersistedSession(defaultSessionDriver, next);
          return next;
        });
      }
    } catch (error) {
      if (profileGeneration.current !== generation) return;
      if (error instanceof ApiError && error.status === 401) replaceSession(null);
      throw error;
    }
  }, [token, replaceSession]);
  const updateProfile = useCallback(async (profile: { fullName: string; phone: string }) => {
    if (!token) throw new Error('Đăng nhập để cập nhật tài khoản.');
    const currentSession = session.current;
    const user = await stayApi.updateProfile(token, profile);
    if (session.current === currentSession) {
      profileGeneration.current += 1;
      setAuth((current) => {
        if (current?.token !== token) return current;
        const next = { ...current, user };
        void writePersistedSession(defaultSessionDriver, next);
        return next;
      });
    }
  }, [token]);
  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    if (!token) throw new Error('Đăng nhập để đổi mật khẩu.');
    const currentSession = session.current;
    await stayApi.changePassword(token, currentPassword, newPassword);
    if (session.current === currentSession) replaceSession(null);
  }, [token, replaceSession]);
  const loadMoreBookings = useCallback(async () => {
    if (!token || bookingBusy.current || privateLoading || !bookingsHasMore) return;
    bookingBusy.current = true;
    const currentSession = session.current;
    const generation = bookingGeneration.current;
    try {
      const page = await stayApi.bookingsPage(token, bookingCursor.current + 1);
      if (session.current === currentSession && generation === bookingGeneration.current) {
        setBookings((current) => [...current, ...page.content.filter((item) => !current.some((old) => old.id === item.id))]);
        bookingCursor.current = page.number; setBookingsHasMore(page.number + 1 < page.totalPages);
      }
    } catch (failure) {
      if (session.current !== currentSession || generation !== bookingGeneration.current) return;
      if (!accessDenied(failure)) throw failure;
      clearBookings();
      setPrivateError(failure instanceof Error ? failure.message : 'Không thể tải đơn đặt phòng.');
    } finally { if (session.current === currentSession) bookingBusy.current = false; }
  }, [token, bookingsHasMore, privateLoading, clearBookings]);
  const checkFavoriteStatus = useCallback(async (ids: string[]) => {
    if (!token) return;
    const currentSession = session.current;
    const unique = [...new Set(ids)];
    const request = Symbol();
    unique.forEach((id) => latestFavoriteRead.current.set(id, request));
    for (let start = 0; start < unique.length; start += 100) {
      if (session.current !== currentSession) return;
      const chunk = unique.slice(start, start + 100);
      const favorited = await stayApi.checkFavorites(chunk, token);
      if (session.current !== currentSession) return;
      const fresh = new Set(chunk.filter((id) => latestFavoriteRead.current.get(id) === request));
      fresh.forEach((id) => latestFavoriteRead.current.delete(id));
      if (fresh.size) setFavoriteIds((current) => [...current.filter((id) => !fresh.has(id)), ...favorited.filter((id) => fresh.has(id))]);
    }
  }, [token]);
  const setFavorite = useCallback(async (id: string, saved: boolean) => {
    if (!token) throw new Error('Đăng nhập để lưu chỗ ở.');
    const currentSession = session.current;
    const queue = favoriteMutations.current;
    const operation = (queue.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      if (session.current !== currentSession) return;
      if (saved) await stayApi.addFavorite(id, token);
      else await stayApi.removeFavorite(id, token);
      if (session.current === currentSession) {
        latestFavoriteRead.current.delete(id);
        setFavoriteIds((current) => saved ? [...new Set([...current, id])] : current.filter((item) => item !== id));
      }
    });
    queue.set(id, operation);
    try { await operation; } finally { if (queue.get(id) === operation) queue.delete(id); }
  }, [token]);
  const addFavorite = useCallback((id: string) => setFavorite(id, true), [setFavorite]);
  const removeFavorite = useCallback((id: string) => setFavorite(id, false), [setFavorite]);
  const toggleFavorite = useCallback((id: string) => setFavorite(id, !favoriteIds.includes(id)), [setFavorite, favoriteIds]);
  const cancelBooking = useCallback(async (id: string) => {
    if (!token) throw new Error('Đăng nhập để quản lý đơn đặt phòng.');
    const currentSession = session.current;
    const updated = await stayApi.cancelBooking(id, token);
    if (session.current !== currentSession) return;
    bookingGeneration.current += 1;
    setPrivateLoading(false); setPrivateError('');
    setBookings((current) => current.map((booking) => booking.id === id ? updated : booking));
  }, [token]);

  const value = useMemo<LiveStateValue>(() => ({
    user: auth?.user ?? null, token: auth?.token ?? null, isHydrating, catalog, catalogCache,
    favoriteIds, bookings, bookingsReady, privateLoading, privateError, trip, setTrip, login, resumeBooking, clearClosedSession, logout, refreshBookings, refreshPrivate, checkFavoriteStatus,
    refreshProfile, updateProfile, changePassword, toggleFavorite, addFavorite, removeFavorite, cancelBooking, bookingsHasMore, loadMoreBookings,
  }), [auth, isHydrating, catalog, catalogCache, favoriteIds, bookings, bookingsReady, privateLoading, privateError, trip, login, resumeBooking, clearClosedSession,
    logout, refreshBookings, refreshPrivate, refreshProfile, updateProfile, changePassword, checkFavoriteStatus, toggleFavorite, addFavorite, removeFavorite, cancelBooking, bookingsHasMore, loadMoreBookings]);
  return <LiveStateContext.Provider value={value}>{children}</LiveStateContext.Provider>;
}

export function DemoLiveStateProvider({ role: _requestedRole, children }: { role: 'PARTNER' | 'ADMIN'; children: React.ReactNode }) {
  const initial = useMemo(() => createDraft(), []);
  const [trip, setTrip] = useState<TripDraft>({ accommodationId: '', roomId: '', checkIn: initial.checkIn, checkOut: initial.checkOut, guests: 2 });
  const [demoRole, setLocalDemoRole] = useState<DemoRoleChoice>(() => sharedOfflineDemoRole);
  useEffect(() => {
    const sync = (next: DemoRoleChoice) => setLocalDemoRole(next);
    demoRoleListeners.add(sync);
    return () => { demoRoleListeners.delete(sync); };
  }, []);
  const setDemoRole = useCallback((next: DemoRoleChoice) => setSharedOfflineDemoRole(next), []);
  const [catalogCache] = useState(() => createCatalogCache(stayApi.accommodationsPage, () => {}));
  const value = useMemo<LiveStateValue>(() => {
    const user: ApiUser = demoRole === 'ADMIN'
      ? { id: 'demo-admin-1', fullName: 'Trần Quản Trị (Demo Ngoại tuyến)', email: 'admin.demo@stayfinder.local', phone: '0909888777', role: 'ADMIN', avatarUrl: null, loyaltyPoints: 0, loyaltyTier: 1 }
      : demoRole === 'PARTNER'
        ? { id: 'demo-partner-1', fullName: 'Nguyễn Minh Anh (Demo Đối tác)', email: 'partner.demo@stayfinder.local', phone: '0901234567', role: 'PARTNER', avatarUrl: null, loyaltyPoints: 0, loyaltyTier: 1 }
        : { id: 'demo-customer-1', fullName: 'Khách hàng Demo Ngoại tuyến', email: 'customer.demo@stayfinder.local', phone: '0912345678', role: 'CUSTOMER', avatarUrl: null, loyaltyPoints: 24500, loyaltyTier: 1 };
    const noop = async () => {};
    return {
      user,
      token: `demo-${demoRole.toLowerCase()}-token`,
      isHydrating: false,
      isOfflineDemo: true,
      demoRole,
      setDemoRole,
      catalog: [],
      catalogCache,
      favoriteIds: [], checkFavoriteStatus: async () => undefined,
      bookings: [],
      bookingsReady: true,
      privateLoading: false,
      privateError: '',
      trip,
      setTrip,
      login: async () => user,
      resumeBooking: () => undefined,
      clearClosedSession: () => undefined,
      logout: async () => setSharedOfflineDemoRole('CUSTOMER'),
      refreshProfile: noop, updateProfile: noop, changePassword: noop,
      refreshBookings: noop,
      bookingsHasMore: false,
      loadMoreBookings: noop,
      refreshPrivate: noop,
      toggleFavorite: noop,
      addFavorite: noop,
      removeFavorite: noop,
      cancelBooking: noop,
    };
  }, [demoRole, setDemoRole, trip, catalogCache]);
  return <LiveStateContext.Provider value={value}>{children}</LiveStateContext.Provider>;
}

export function useLiveState() {
  const value = useContext(LiveStateContext);
  if (!value) throw new Error('LiveStateProvider is required.');
  return value;
}
