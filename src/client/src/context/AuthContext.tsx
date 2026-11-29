'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { SEEDED_USERS, type DemoUser } from '@/types/poll';

interface AuthState {
  token: string | null;
  user: DemoUser | null;
  isCustomToken: boolean;
}

interface AuthContextValue extends AuthState {
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signInAsDemoUser: (userId: string) => Promise<void>;
  signInWithCustomToken: (token: string, label?: string) => void;
  signOut: () => void;
  authLoading: boolean;
  authError: string | null;
}

const STORAGE_KEY = 'pollaris_auth_session';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    token: null,
    user: null,
    isCustomToken: false,
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as AuthState;
        if (parsed.token) {
          setState(parsed);
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }, []);

  const persist = useCallback((next: AuthState) => {
    setState(next);
    try {
      if (next.token) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const signInAsDemoUser = useCallback(
    async (userId: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/dev-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId }),
        });
        if (!res.ok) {
          throw new Error('Could not issue demo JWT token');
        }
        const data = (await res.json()) as { token: string; user: DemoUser };
        persist({ token: data.token, user: data.user, isCustomToken: false });
        setIsAuthModalOpen(false);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
      } finally {
        setAuthLoading(false);
      }
    },
    [persist],
  );

  const signInWithCustomToken = useCallback(
    (token: string, label = 'Custom JWT') => {
      const trimmed = token.trim().replace(/^Bearer\s+/i, '');
      if (!trimmed) {
        setAuthError('Please enter a valid JWT token.');
        return;
      }
      setAuthError(null);
      persist({
        token: trimmed,
        user: {
          id: 'custom',
          username: label,
          email: 'custom-jwt@pollaris.local',
          role: 'USER',
          initials: 'JW',
        },
        isCustomToken: true,
      });
      setIsAuthModalOpen(false);
    },
    [persist],
  );

  const signOut = useCallback(() => {
    persist({ token: null, user: null, isCustomToken: false });
  }, [persist]);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        isAuthModalOpen,
        openAuthModal: () => setIsAuthModalOpen(true),
        closeAuthModal: () => setIsAuthModalOpen(false),
        signInAsDemoUser,
        signInWithCustomToken,
        signOut,
        authLoading,
        authError,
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

export { SEEDED_USERS };
