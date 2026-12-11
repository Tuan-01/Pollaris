'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';

export function NotificationBell() {
  return (
    <Link
      href="/notifications"
      className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
      title="Notifications"
      aria-label="Notifications"
    >
      <Bell className="h-4 w-4" />
    </Link>
  );
}

export default NotificationBell;
