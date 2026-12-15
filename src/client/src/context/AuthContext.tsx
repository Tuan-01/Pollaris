'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { getMe, login as apiLogin, register as apiRegister } from '@/lib/api/auth';
import { extractApiError } from '@/lib/api/client';
import type { AuthUser, RegisterPayload } from '@/types/auth';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
}

interface AuthContextValue extends AuthState {
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  signOut: () => void;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  authReady: boolean;
}

const STORAGE_KEY = 'pollaris_auth_session';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    token: null,
    user: null,
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const persist = useCallback((next: AuthState) => {
    setState(next);
    try {
      if (next.token) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, []);

  const signOut = useCallback(() => {
    setAuthError(null);
    persist({ token: null, user: null });
  }, [persist]);

  // Hydrate session from localStorage and verify token against GET /api/auth/me
  useEffect(() => {
    let active = true;

    async function hydrate() {
      let savedToken: string | null = null;
      let savedUser: AuthUser | null = null;

      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AuthState>;
          if (typeof parsed.token === 'string' && parsed.token.trim()) {
            savedToken = parsed.token;
            savedUser = parsed.user ?? null;
          }
        }
      } catch {
        // Corrupted localStorage — clear it
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      if (!savedToken) {
        if (active) setAuthReady(true);
        return;
      }

      if (active) {
        setState({ token: savedToken, user: savedUser });
      }

      try {
        const freshUser = await getMe(savedToken);
        if (active) {
          persist({ token: savedToken, user: freshUser });
        }
      } catch (err) {
        if (!active) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status === 401) {
          persist({ token: null, user: null });
        }
      } finally {
        if (active) setAuthReady(true);
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, [persist]);

  const openAuthModal = useCallback(() => {
    setAuthError(null);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthError(null);
    setIsAuthModalOpen(false);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await apiLogin({ email, password });
        persist({ token: res.token, user: res.user });
        setIsAuthModalOpen(false);
      } catch (err) {
        const apiErr = extractApiError(err);
        setAuthError(apiErr.message);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [persist],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await apiRegister(payload);
        persist({ token: res.token, user: res.user });
        setIsAuthModalOpen(false);
      } catch (err) {
        const apiErr = extractApiError(err);
        setAuthError(apiErr.message);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [persist],
  );

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    if (!state.token) return null;
    try {
      const freshUser = await getMe(state.token);
      persist({ token: state.token, user: freshUser });
      return freshUser;
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401) {
        signOut();
      }
      return null;
    }
  }, [state.token, persist, signOut]);

  return (
    <AuthContext.Provider
      value={{
        token: state.token,
        user: state.user,
        isAuthModalOpen,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        refreshUser,
        signOut,
        authLoading,
        authError,
        clearAuthError,
        authReady,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
