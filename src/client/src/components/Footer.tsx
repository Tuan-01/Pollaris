import React from 'react';
import Link from 'next/link';
import { Sparkles, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-12 border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-xs font-extrabold text-white shadow-sm">
              P
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900">POLLARIS</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              Community Decision Platform
            </span>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-slate-500">
            Calm, evidence-based community polling. Verified vote tallies are always kept strictly
            separate from Google Gemini AI analysis and creator decisions.
          </p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-600">
            <Link href="/" className="transition hover:text-blue-600">
              Home
            </Link>
            <Link href="/explore" className="transition hover:text-blue-600">
              Explore
            </Link>
            <Link href="/my-polls" className="transition hover:text-blue-600">
              My Polls
            </Link>
            <Link href="/create" className="transition hover:text-blue-600">
              Create Poll
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Atomic 1-Vote Integrity
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-violet-800">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Transparent Gemini AI
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
