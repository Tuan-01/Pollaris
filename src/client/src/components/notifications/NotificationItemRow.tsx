'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Lock,
  MessageSquare,
  MoreVertical,
  Reply,
  ShieldCheck,
  Sparkles,
  Trash2,
  Vote,
} from 'lucide-react';
import type { NotificationItem, NotificationType } from '@/types/notification';

interface NotificationItemRowProps {
  item: NotificationItem;
  onOpen: (item: NotificationItem) => void;
  onMarkRead: (id: string) => void;
  onRemove: (id: string) => void;
  busy?: boolean;
}

const TYPE_META: Record<
  NotificationType,
  { label: string; icon: React.ComponentType<{ className?: string }>; iconBg: string; iconColor: string }
> = {
  NEW_VOTE: {
    label: 'Vote',
    icon: Vote,
    iconBg: 'bg-blue-100',
    iconColor: 'text-blue-600',
  },
  POLL_CLOSED: {
    label: 'Poll Closed',
    icon: Lock,
    iconBg: 'bg-slate-200',
    iconColor: 'text-slate-700',
  },
  NEW_COMMENT: {
    label: 'Comment',
    icon: MessageSquare,
    iconBg: 'bg-emerald-100',
    iconColor: 'text-emerald-600',
  },
  COMMENT_REPLY: {
    label: 'Reply',
    icon: Reply,
    iconBg: 'bg-teal-100',
    iconColor: 'text-teal-600',
  },
  AI_READY: {
    label: 'AI Summary',
    icon: Sparkles,
    iconBg: 'bg-violet-100',
    iconColor: 'text-violet-600',
  },
  REPORT_RESOLVED: {
    label: 'Moderation',
    icon: ShieldCheck,
    iconBg: 'bg-amber-100',
    iconColor: 'text-amber-700',
  },
};

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 45) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1 ? '1 minute ago' : `${diffMinutes} minutes ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function NotificationItemRow({
  item,
  onOpen,
  onMarkRead,
  onRemove,
  busy = false,
}: NotificationItemRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const meta = TYPE_META[item.type] ?? TYPE_META.NEW_VOTE;
  const Icon = meta.icon;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item);
        }
      }}
      className={`group relative flex items-start gap-3.5 px-4 py-4 transition first:rounded-t-2xl last:rounded-b-2xl sm:px-5 ${
        item.isRead
          ? 'bg-white hover:bg-slate-50'
          : 'bg-blue-50/45 hover:bg-blue-50/80'
      } ${item.pollId ? 'cursor-pointer' : 'cursor-default'} ${busy ? 'opacity-60' : ''}`}
    >
      {/* Type icon */}
      <div
        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg} ${meta.iconColor}`}
      >
        <Icon className="h-5 w-5" />
      </div>

      {/* Main content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {meta.label}
          </span>
          <span className="text-xs text-slate-400">{formatRelativeTime(item.createdAt)}</span>
          {!item.isRead && (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-blue-600"
              title="Unread"
              aria-label="Unread notification"
            />
          )}
        </div>

        <p
          className={`mt-1.5 break-words text-sm leading-relaxed ${
            item.isRead ? 'text-slate-600' : 'font-medium text-slate-900'
          }`}
        >
          {item.content}
        </p>

        {item.pollId && (
          <p className="mt-1 text-xs font-medium text-blue-600 group-hover:underline">
            View poll →
          </p>
        )}
      </div>

      {/* Context menu (⋮) */}
      <div
        ref={menuRef}
        className="relative shrink-0"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          aria-label="Notification actions"
          aria-expanded={menuOpen}
        >
          <MoreVertical className="h-4 w-4" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-9 z-20 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
            <button
              type="button"
              disabled={item.isRead || busy}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                onMarkRead(item.id);
              }}
              className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Mark as read</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                onRemove(item.id);
              }}
              className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
