'use client';

import React, { useState } from 'react';
import { X, KeyRound, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { SEEDED_USERS } from '@/types/auth';

export function AuthModal() {
  const {
    isAuthModalOpen,
    closeAuthModal,
    user,
    signInAsDemoUser,
    signInWithCustomToken,
    signOut,
    authLoading,
    authError,
  } = useAuth();
  const [customToken, setCustomToken] = useState('');

  if (!isAuthModalOpen) return null;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    signInWithCustomToken(customToken);
    setCustomToken('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Sign In to Pollaris</h2>
            <p className="mt-1 text-xs text-slate-500">
              Sprint 4 Dev Auth: select a seeded PostgreSQL user or paste a JWT Bearer token.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {authError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {authError}
          </div>
        )}

        <div className="mt-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            <span>Seeded Accounts (from prisma/seed.ts)</span>
          </div>

          <div className="mt-2.5 space-y-2">
            {SEEDED_USERS.map((demo) => {
              const isActive = user?.id === demo.id;
              return (
                <button
                  key={demo.id}
                  type="button"
                  disabled={authLoading}
                  onClick={() => signInAsDemoUser(demo.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                      {demo.initials}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{demo.username}</div>
                      <div className="text-xs text-slate-500">{demo.email}</div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isActive ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isActive ? 'Active' : 'Use'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="my-5 border-t border-slate-200" />

        <form onSubmit={handleCustomSubmit} className="space-y-2.5">
          <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <KeyRound className="h-3.5 w-3.5 text-slate-500" />
            <span>Or Paste Custom JWT Token</span>
          </label>
          <textarea
            rows={2}
            value={customToken}
            onChange={(e) => setCustomToken(e.target.value)}
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  signOut();
                  closeAuthModal();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                <User className="h-3.5 w-3.5" />
                Continue as Guest
              </button>
            ) : (
              <span className="text-xs text-slate-400">Currently browsing as Guest</span>
            )}
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Apply Token
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
