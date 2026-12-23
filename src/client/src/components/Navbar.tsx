'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus, LogOut, UserCircle2, ShieldAlert, Menu, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { NotificationBell } from '@/components/notifications/NotificationBell';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

export function Navbar() {
  const pathname = usePathname();
  const { user, signOut } = useAuth();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  // Automatically close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Allow closing the mobile drawer with the Escape key.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const isActivePath = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const navLinkClass = (href: string) => {
    const isActive = isActivePath(href);
    return `rounded-lg px-3 py-2 text-sm font-medium transition ${FOCUS_RING} ${
      isActive
        ? 'bg-blue-50 text-blue-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;
  };

  const mobileNavLinkClass = (href: string) => {
    const isActive = isActivePath(href);
    return `flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${FOCUS_RING} ${
      isActive
        ? 'bg-blue-50 text-blue-700'
        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    }`;
  };

  const userInitials = user
    ? (user.displayName || user.username).trim().slice(0, 2).toUpperCase()
    : '';
  const userLabel = user ? user.displayName || user.username : '';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 md:hidden ${FOCUS_RING}`}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            title={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-drawer"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <Link
            href="/"
            className={`flex items-center gap-2.5 rounded-lg font-bold tracking-tight text-slate-900 ${FOCUS_RING}`}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-extrabold text-white shadow-sm">
              P
            </span>
            <span className="text-lg">POLLARIS</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            <Link href="/" className={navLinkClass('/')}>
              Home
            </Link>
            <Link href="/explore" className={navLinkClass('/explore')}>
              Explore
            </Link>
            <Link href="/my-polls" className={navLinkClass('/my-polls')}>
              My Polls
            </Link>
            {user?.role === 'ADMIN' && (
              <Link
                href="/admin/moderation"
                className={`${navLinkClass('/admin/moderation')} inline-flex items-center gap-1.5`}
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Admin</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/create"
            aria-label="Create Poll"
            title="Create Poll"
            className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 sm:px-3.5 ${FOCUS_RING}`}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Create Poll</span>
          </Link>

          <NotificationBell />

          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/profile"
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                title="View profile"
                aria-label="View profile"
              >
                {user.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={userLabel}
                    onError={() => setAvatarFailed(true)}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                    {userInitials}
                  </span>
                )}
                <span className="hidden max-w-[120px] truncate sm:inline">{userLabel}</span>
              </Link>
              <button
                type="button"
                onClick={signOut}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${FOCUS_RING}`}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
            >
              <UserCircle2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer (< md) */}
      {mobileMenuOpen && (
        <div className="md:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 top-16 z-20 bg-slate-900/30 backdrop-blur-[1px]"
          />
          <div
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="false"
            aria-label="Mobile navigation"
            className="relative z-30 border-t border-slate-200 bg-white px-4 pb-5 pt-3 shadow-lg"
          >
            <nav aria-label="Mobile navigation links" className="flex flex-col gap-1">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass('/')}
              >
                Home
              </Link>
              <Link
                href="/explore"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass('/explore')}
              >
                Explore
              </Link>
              <Link
                href="/my-polls"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass('/my-polls')}
              >
                My Polls
              </Link>
              <Link
                href="/create"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass('/create')}
              >
                Create
              </Link>
              {user?.role === 'ADMIN' && (
                <Link
                  href="/admin/moderation"
                  onClick={() => setMobileMenuOpen(false)}
                  className={mobileNavLinkClass('/admin/moderation')}
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>Admin</span>
                </Link>
              )}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
