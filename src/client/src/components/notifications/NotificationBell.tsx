'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getUnreadCount } from '@/lib/api/notifications';

export const NOTIFICATIONS_UPDATED_EVENT = 'pollaris:notifications-updated';

export function emitNotificationsUpdated(count?: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ count?: number }>(NOTIFICATIONS_UPDATED_EVENT, {
      detail: { count },
    }),
  );
}

const POLL_INTERVAL_MS = 30_000;

export function NotificationBell() {
  const { token, user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchUnreadCount = useCallback(async () => {
    if (!token || !user) {
      setUnreadCount(0);
      return;
    }
    try {
      const count = await getUnreadCount(token);
      setUnreadCount(count);
    } catch {
      // Silently ignore transient polling errors
    }
  }, [token, user]);

  useEffect(() => {
    if (!token || !user) {
      setUnreadCount(0);
      return;
    }

    void fetchUnreadCount();

    const intervalId = window.setInterval(() => {
      void fetchUnreadCount();
    }, POLL_INTERVAL_MS);

    const handleUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ count?: number }>;
      if (typeof customEvent.detail?.count === 'number') {
        setUnreadCount(Math.max(0, customEvent.detail.count));
      } else {
        void fetchUnreadCount();
      }
    };

    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
    };
  }, [token, user, fetchUnreadCount]);

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <Link
      href="/notifications"
      className="relative inline-flex items-center justify-center rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
      title={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
      aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
    >
      <Bell className="h-4 w-4" />
      {token && user && unreadCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
          {badgeText}
        </span>
      )}
    </Link>
  );
}

export default NotificationBell;
