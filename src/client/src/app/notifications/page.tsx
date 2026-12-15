'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCheck,
  Compass,
  Loader2,
  LogIn,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/api/notifications';
import { extractApiError } from '@/lib/api/client';
import type { NotificationFilter, NotificationItem } from '@/types/notification';
import { emitNotificationsUpdated } from '@/components/notifications/NotificationBell';
import { NotificationItemRow } from '@/components/notifications/NotificationItemRow';

const FILTER_OPTIONS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'polls', label: 'Polls' },
  { value: 'comments', label: 'Comments' },
  { value: 'system', label: 'System' },
];

export default function NotificationsPage() {
  const router = useRouter();
  const { token, user, authReady, openAuthModal } = useAuth();

  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (targetFilter: NotificationFilter, targetPage: number, append: boolean) => {
      if (!token || !user) return;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await listNotifications({ filter: targetFilter, page: targetPage }, token);
        setItems((prev) => {
          if (!append) return res.data;
          const seen = new Set(prev.map((n) => n.id));
          const merged = [...prev];
          for (const nextItem of res.data) {
            if (!seen.has(nextItem.id)) merged.push(nextItem);
          }
          return merged;
        });
        setPage(res.meta.page);
        setTotal(res.meta.total);
        setUnreadCount(res.meta.unreadCount);
        emitNotificationsUpdated(res.meta.unreadCount);
      } catch (err) {
        setError(extractApiError(err).message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, user],
  );

  useEffect(() => {
    if (!authReady || !token || !user) return;
    void fetchPage(filter, 1, false);
  }, [authReady, token, user, filter, fetchPage]);

  const handleFilterChange = (nextFilter: NotificationFilter) => {
    if (nextFilter === filter) return;
    setFilter(nextFilter);
    setPage(1);
  };

  const handleMarkAllRead = async () => {
    if (!token || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    setError(null);
    try {
      await markAllNotificationsRead(token);
      setUnreadCount(0);
      emitNotificationsUpdated(0);
      if (filter === 'unread') {
        setItems([]);
        setTotal(0);
      } else {
        setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    const target = items.find((item) => item.id === id);
    if (!target || target.isRead) return;

    setBusyId(id);
    setError(null);
    try {
      await markNotificationRead(id, token);
      const nextUnread = Math.max(0, unreadCount - 1);
      setUnreadCount(nextUnread);
      emitNotificationsUpdated(nextUnread);

      if (filter === 'unread') {
        setItems((prev) => prev.filter((item) => item.id !== id));
        setTotal((prev) => Math.max(0, prev - 1));
      } else {
        setItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
        );
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string) => {
    if (!token) return;
    const target = items.find((item) => item.id === id);
    setBusyId(id);
    setError(null);
    try {
      await deleteNotification(id, token);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
      if (target && !target.isRead) {
        const nextUnread = Math.max(0, unreadCount - 1);
        setUnreadCount(nextUnread);
        emitNotificationsUpdated(nextUnread);
      }
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (token && !item.isRead) {
      try {
        await markNotificationRead(item.id, token);
        const nextUnread = Math.max(0, unreadCount - 1);
        setUnreadCount(nextUnread);
        emitNotificationsUpdated(nextUnread);
        setItems((prev) =>
          filter === 'unread'
            ? prev.filter((n) => n.id !== item.id)
            : prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
        );
      } catch {
        // Still allow navigation even if marking read fails transiently
      }
    }

    if (item.pollId) {
      router.push(`/polls/${item.pollId}`);
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading notifications...
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Bell className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">Sign in to view notifications</h1>
          <p className="mt-2 text-sm text-slate-500">
            Stay updated when people vote on your polls, reply to your comments, or when polls you
            participated in close.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In</span>
            </button>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Go to Login Page
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const hasMore = items.length < total;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifications</h1>
          {unreadCount > 0 && (
            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              {unreadCount} unread
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={unreadCount === 0 || markingAll}
          onClick={handleMarkAllRead}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markingAll ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCheck className="h-4 w-4 text-blue-600" />
          )}
          <span>Mark all as read</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleFilterChange(opt.value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                active
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{opt.label}</span>
              {opt.value === 'unread' && unreadCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[11px] font-bold ${
                    active ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchPage(filter, 1, false)}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* List / Loading / Empty State */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <BellOff className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            {filter === 'unread' ? "You're all caught up!" : 'No notifications yet'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500">
            {filter === 'unread'
              ? 'You have no unread notifications right now.'
              : 'When someone votes on your polls, comments, or a poll closes, updates will appear here.'}
          </p>
          <Link
            href="/explore"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Compass className="h-4 w-4" />
            <span>Explore Polls</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-xs divide-y divide-slate-100">
            {items.map((item) => (
              <NotificationItemRow
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onOpen={handleOpenNotification}
                onMarkRead={handleMarkRead}
                onRemove={handleRemove}
              />
            ))}
          </div>

          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-xs text-slate-500">
              Showing {items.length} of {total} {total === 1 ? 'notification' : 'notifications'}
            </p>

            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchPage(filter, page + 1, true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{loadingMore ? 'Loading...' : 'Load more'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
