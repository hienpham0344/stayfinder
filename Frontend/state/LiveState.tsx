import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccommodationQuery, ApiAccommodation, ApiAuth, ApiBooking, ApiError, ApiUser, registerDemoManagementApi, stayApi } from '../services/api';
import { demoManagementApi } from '../services/demoManagementApi';
import { createDraft } from '../utils/frontendState';

registerDemoManagementApi(demoManagementApi);

type TripDraft = { accommodationId: string; roomId: string; checkIn: string; checkOut: string; guests: number };
type LiveStateValue = {
  user: ApiUser | null; token: string | null;
  catalog: ApiAccommodation[]; catalogLoading: boolean; catalogError: string;
  favoriteIds: string[]; checkFavoriteStatus: (ids: string[]) => Promise<void>; bookings: ApiBooking[]; privateLoading: boolean; privateError: string;
  trip: TripDraft; setTrip: React.Dispatch<React.SetStateAction<TripDraft>>;
  login: (email: string, password: string, signal?: AbortSignal) => Promise<ApiUser>;
  register: (name: string, email: string, password: string, signal?: AbortSignal) => Promise<ApiUser>;
  refreshProfile: () => Promise<void>;
  updateProfile: (profile: { fullName: string; phone: string }) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>; refreshCatalog: (filters?: AccommodationQuery) => Promise<void>; refreshBookings: () => Promise<void>;
  catalogHasMore: boolean; bookingsHasMore: boolean;
  loadMoreCatalog: () => Promise<void>; loadMoreBookings: () => Promise<void>;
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
  const [auth, setAuth] = useState<ApiAuth | null>(null);
  const token = auth?.token;
  const [catalog, setCatalog] = useState<ApiAccommodation[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [bookings, setBookings] = useState<ApiBooking[]>([]);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateError, setPrivateError] = useState('');
  const session = useRef(0);
  const authAttempt = useRef(0);
  const profileGeneration = useRef(0);
  const favoriteMutations = useRef(new Map<string, Promise<void>>());
  const catalogGeneration = useRef(0);
  const catalogCursor = useRef(0);
  const catalogFilters = useRef<AccommodationQuery>({});
  const catalogBusy = useRef(false);
  const bookingCursor = useRef(0);
  const bookingGeneration = useRef(0);
  const bookingBusy = useRef(false);
  const latestFavoriteRead = useRef(new Map<string, symbol>());
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const [bookingsHasMore, setBookingsHasMore] = useState(false);

  const refreshCatalog = useCallback(async (filters: AccommodationQuery = catalogFilters.current) => {
    const generation = ++catalogGeneration.current;
    catalogFilters.current = filters;
    setCatalogLoading(true); setCatalogError('');
    try {
      const page = await stayApi.accommodationsPage(0, filters);
      if (generation !== catalogGeneration.current) return;
      setCatalog(page.content); catalogCursor.current = page.number;
      setCatalogHasMore(page.number + 1 < page.totalPages);
    } catch (error) {
      if (generation === catalogGeneration.current) setCatalogError(error instanceof Error ? error.message : 'Could not load stays.');
    } finally { if (generation === catalogGeneration.current) setCatalogLoading(false); }
  }, []);
  const loadMoreCatalog = useCallback(async () => {
    if (catalogBusy.current || catalogLoading || !catalogHasMore) return;
    catalogBusy.current = true;
    const generation = catalogGeneration.current;
    try {
      const page = await stayApi.accommodationsPage(catalogCursor.current + 1, catalogFilters.current);
      if (generation !== catalogGeneration.current) return;
      setCatalog((current) => [...current, ...page.content.filter((item) => !current.some((old) => old.id === item.id))]);
      catalogCursor.current = page.number; setCatalogHasMore(page.number + 1 < page.totalPages);
    } catch (error) {
      if (generation === catalogGeneration.current) setCatalogError(error instanceof Error ? error.message : 'Cannot load more stays.');
    } finally { catalogBusy.current = false; }
  }, [catalogHasMore, catalogLoading]);

  const refreshBookings = useCallback(async () => {
    if (!token) return;
    const currentSession = session.current;
    const generation = ++bookingGeneration.current;
    setPrivateLoading(true); setPrivateError('');
    try {
      const currentBookings = await stayApi.bookingsPage(token);
      if (session.current === currentSession && generation === bookingGeneration.current) {
        setBookings(currentBookings.content); bookingCursor.current = currentBookings.number;
        setBookingsHasMore(currentBookings.number + 1 < currentBookings.totalPages);
      }
    } catch (error) {
      if (session.current === currentSession && generation === bookingGeneration.current) {
        setPrivateError(error instanceof Error ? error.message : 'Could not load bookings.');
        throw error;
      }
    } finally {
      if (session.current === currentSession && generation === bookingGeneration.current) setPrivateLoading(false);
    }
  }, [token]);
  const refreshPrivate = useCallback(() => refreshBookings().catch(() => {}), [refreshBookings]);
  useEffect(() => { void refreshPrivate(); }, [refreshPrivate]);

  const replaceSession = useCallback((next: ApiAuth | null) => {
    session.current += 1;
    profileGeneration.current += 1;
    bookingGeneration.current += 1;
    bookingCursor.current = 0;
    latestFavoriteRead.current.clear();
    authAttempt.current += 1;
    favoriteMutations.current = new Map();
    setFavoriteIds([]); setBookings([]); setBookingsHasMore(false);
    setPrivateLoading(false); setPrivateError('');
    setAuth(next);
  }, []);

  const startSession = useCallback(async (request: Promise<ApiAuth>, signal?: AbortSignal) => {
    const attempt = ++authAttempt.current;
    const result = await request;
    if (signal?.aborted || attempt !== authAttempt.current) throw new Error('Yêu cầu đăng nhập đã hết hiệu lực.');
    replaceSession(result);
    return result.user;
  }, [replaceSession]);
  const login = useCallback((email: string, password: string, signal?: AbortSignal) =>
    startSession(stayApi.login(email, password), signal), [startSession]);
  const register = useCallback((name: string, email: string, password: string, signal?: AbortSignal) =>
    startSession(stayApi.register(name, email, password), signal), [startSession]);
  const logout = useCallback(async () => {
    const currentSession = session.current;
    if (token) {
      try { await stayApi.logout(token); }
      catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
    }
    if (session.current === currentSession) replaceSession(null);
  }, [token, replaceSession]);
  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const generation = ++profileGeneration.current;
    try {
      const user = await stayApi.me(token);
      if (profileGeneration.current === generation) setAuth((current) => current?.token === token ? { ...current, user } : current);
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
      setAuth((current) => current?.token === token ? { ...current, user } : current);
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
    } finally { bookingBusy.current = false; }
  }, [token, bookingsHasMore, privateLoading]);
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
    user: auth?.user ?? null, token: auth?.token ?? null, catalog, catalogLoading, catalogError,
    favoriteIds, bookings, privateLoading, privateError, trip, setTrip, login, register, logout, refreshCatalog, refreshBookings, refreshPrivate, checkFavoriteStatus,
    refreshProfile, updateProfile, changePassword, toggleFavorite, addFavorite, removeFavorite, cancelBooking, catalogHasMore, bookingsHasMore, loadMoreCatalog, loadMoreBookings,
  }), [auth, catalog, catalogLoading, catalogError, favoriteIds, bookings, privateLoading, privateError, trip, login, register,
    logout, refreshCatalog, refreshBookings, refreshPrivate, refreshProfile, updateProfile, changePassword, checkFavoriteStatus, toggleFavorite, addFavorite, removeFavorite, cancelBooking, catalogHasMore, bookingsHasMore, loadMoreCatalog, loadMoreBookings]);
  return <LiveStateContext.Provider value={value}>{children}</LiveStateContext.Provider>;
}

export function DemoLiveStateProvider({ role, children }: { role: 'PARTNER' | 'ADMIN'; children: React.ReactNode }) {
  const initial = useMemo(() => createDraft(), []);
  const [trip, setTrip] = useState<TripDraft>({ accommodationId: '', roomId: '', checkIn: initial.checkIn, checkOut: initial.checkOut, guests: 2 });
  const value = useMemo<LiveStateValue>(() => {
    const user: ApiUser = role === 'ADMIN'
      ? { id: 'demo-admin-1', fullName: 'Trần Quản Trị (Demo Admin)', email: 'admin@stayfinder.vn', phone: '0909888777', role: 'ADMIN', avatarUrl: null, loyaltyPoints: 0, loyaltyTier: 1 }
      : { id: 'demo-partner-1', fullName: 'Nguyễn Minh Anh (Demo Đối tác)', email: 'partner@stayfinder.vn', phone: '0901234567', role: 'PARTNER', avatarUrl: null, loyaltyPoints: 0, loyaltyTier: 1 };
    const noop = async () => {};
    return {
      user,
      token: role === 'ADMIN' ? 'demo-admin-token' : 'demo-partner-token',
      catalog: [],
      catalogLoading: false,
      catalogError: '',
      favoriteIds: [], checkFavoriteStatus: async () => undefined,
      bookings: [],
      privateLoading: false,
      privateError: '',
      trip,
      setTrip,
      login: async () => user,
      register: async () => user,
      logout: noop,
      refreshProfile: noop, updateProfile: noop, changePassword: noop,
      refreshCatalog: noop,
      refreshBookings: noop,
      catalogHasMore: false,
      bookingsHasMore: false,
      loadMoreCatalog: noop,
      loadMoreBookings: noop,
      refreshPrivate: noop,
      toggleFavorite: noop,
      addFavorite: noop,
      removeFavorite: noop,
      cancelBooking: noop,
    };
  }, [role, trip]);
  return <LiveStateContext.Provider value={value}>{children}</LiveStateContext.Provider>;
}

export function useLiveState() {
  const value = useContext(LiveStateContext);
  if (!value) throw new Error('LiveStateProvider is required.');
  return value;
}
