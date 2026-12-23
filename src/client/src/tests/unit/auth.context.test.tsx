import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import type { AuthUser } from '@/types/auth';

const mockGetMe = vi.fn();
const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock('@/lib/api/auth', () => ({
  getMe: (...args: unknown[]) => mockGetMe(...args),
  login: (...args: unknown[]) => mockLogin(...args),
  register: (...args: unknown[]) => mockRegister(...args),
}));

const USER: AuthUser = {
  id: 'u-1',
  username: 'alice',
  email: 'alice@example.com',
  displayName: 'Alice',
  bio: null,
  avatarUrl: null,
  role: 'USER',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

function make401Error() {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code: 'UNAUTHORIZED', message: 'Invalid token' } },
  });
}

describe('AuthContext (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('throws when useAuth is called outside AuthProvider (Error)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used inside AuthProvider');
    spy.mockRestore();
  });

  it('hydrates stored session via getMe and updates user (Normal)', async () => {
    window.localStorage.setItem(
      'pollaris_auth_session',
      JSON.stringify({ token: 'saved-tok', user: USER }),
    );
    const updatedUser = { ...USER, displayName: 'Alice Fresh' };
    mockGetMe.mockResolvedValueOnce(updatedUser);

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(result.current.token).toBe('saved-tok');
    expect(result.current.user?.displayName).toBe('Alice Fresh');
  });

  it('signs out automatically when stored token returns 401 and recovers from corrupted localStorage (Error)', async () => {
    window.localStorage.setItem(
      'pollaris_auth_session',
      JSON.stringify({ token: 'expired-tok', user: USER }),
    );
    mockGetMe.mockRejectedValueOnce(make401Error());

    const { result, unmount } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.authReady).toBe(true));
    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(window.localStorage.getItem('pollaris_auth_session')).toBeNull();
    unmount();

    // Corrupted JSON in localStorage
    window.localStorage.setItem('pollaris_auth_session', '{not-valid-json');
    const second = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(second.result.current.authReady).toBe(true));
    expect(second.result.current.user).toBeNull();
  });

  it('handles login, register, modal open/close error reset, refreshUser, and signOut (Normal & Error)', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.authReady).toBe(true));

    // Login failure sets authError; opening/closing modal clears authError
    mockLogin.mockRejectedValueOnce(new Error('Invalid credentials'));
    let loginThrew = false;
    await act(async () => {
      try {
        await result.current.login('alice@example.com', 'wrong');
      } catch {
        loginThrew = true;
      }
    });
    expect(loginThrew).toBe(true);
    expect(result.current.authError).toBe('Invalid credentials');

    act(() => result.current.openAuthModal());
    expect(result.current.isAuthModalOpen).toBe(true);
    expect(result.current.authError).toBeNull();

    // Login success persists session and closes modal
    mockLogin.mockResolvedValueOnce({ token: 'tok-login', user: USER });
    await act(async () => {
      await result.current.login('alice@example.com', 'Password1');
    });
    expect(result.current.token).toBe('tok-login');
    expect(result.current.isAuthModalOpen).toBe(false);

    // refreshUser success and 401 signOut
    mockGetMe.mockResolvedValueOnce({ ...USER, bio: 'Updated bio' });
    await act(async () => {
      await result.current.refreshUser();
    });
    expect(result.current.user?.bio).toBe('Updated bio');

    mockGetMe.mockRejectedValueOnce(make401Error());
    await act(async () => {
      await result.current.refreshUser();
    });
    expect(result.current.token).toBeNull();

    // Register success
    mockRegister.mockResolvedValueOnce({ token: 'tok-reg', user: USER });
    await act(async () => {
      await result.current.register({
        username: 'alice',
        email: 'alice@example.com',
        password: 'Password1',
      });
    });
    expect(result.current.token).toBe('tok-reg');

    // Manual signOut & clearAuthError
    act(() => result.current.closeAuthModal());
    act(() => result.current.clearAuthError());
    act(() => result.current.signOut());
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
  });
});
