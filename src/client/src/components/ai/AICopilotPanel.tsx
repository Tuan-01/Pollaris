'use client';

import { useState } from 'react';
import { Loader2, Sparkles, Wand2, FileText, ListPlus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { suggestAI } from '@/lib/api/ai';
import type { AISuggestion } from '@/types/ai';
import { extractApiError } from '@/lib/api/client';

export interface AICopilotPanelProps {
  title: string;
  description: string;
  options: string[];
  onApplyTitle: (t: string) => void;
  onApplyDescription: (d: string) => void;
  onAddOption: (o: string) => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2';

export function AICopilotPanel(p: AICopilotPanelProps) {
  const { token, openAuthModal } = useAuth();
  const [result, setResult] = useState<AISuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (!token) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setResult(null);
    setError('');
    try {
      setResult(await suggestAI({ title: p.title, description: p.description, options: p.options }, token));
    } catch (e) {
      setError(extractApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-busy={busy}
      className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50/70 p-5 shadow-card"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>AI Copilot</span>
          </h3>
          <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-violet-800">
            Google Gemini
          </span>
        </div>
        <p className="text-xs leading-relaxed text-violet-950/80">
          Polish your wording for neutrality and uncover missing choices before publishing.
        </p>
      </div>

      <button
        type="button"
        disabled={busy || !p.title.trim()}
        onClick={run}
        className={`inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-150 hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{busy ? 'Generating…' : 'Ask AI Copilot'}</span>
      </button>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {error}
        </p>
      )}

      {result?.status === 'UNAVAILABLE' && (
        <p
          role="status"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-600"
        >
          AI suggestions are temporarily unavailable. You can continue creating your poll.
        </p>
      )}

      {result?.status === 'OK' && (
        <div className="space-y-3 text-sm">
          <p className="text-[11px] font-semibold text-violet-800">
            AI-generated – powered by Google Gemini
          </p>

          {result.refinedTitle && (
            <div className="space-y-2 rounded-xl border border-violet-200/90 bg-white p-3.5 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-violet-700">
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Refined Title
                </span>
                <button
                  type="button"
                  onClick={() => p.onApplyTitle(result.refinedTitle!)}
                  className={`rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 ${FOCUS_RING}`}
                >
                  Apply Fix
                </button>
              </div>
              <p className="text-sm font-medium leading-snug text-slate-800">
                {result.refinedTitle}
              </p>
            </div>
          )}

          {result.suggestedDescription && (
            <div className="space-y-2 rounded-xl border border-violet-200/90 bg-white p-3.5 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-violet-700">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Suggested Context
                </span>
                <button
                  type="button"
                  onClick={() => p.onApplyDescription(result.suggestedDescription!)}
                  className={`rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 ${FOCUS_RING}`}
                >
                  Use
                </button>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{result.suggestedDescription}</p>
            </div>
          )}

          {result.suggestedOptions.length > 0 && (
            <div className="space-y-2 rounded-xl border border-violet-200/90 bg-white p-3.5 shadow-card">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-violet-700">
                <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Suggested Choices
              </span>
              <ul className="space-y-2">
                {result.suggestedOptions.map((o) => {
                  const isDisabled =
                    p.options.length >= 10 ||
                    p.options.some((v) => v.trim().toLowerCase() === o.toLowerCase());
                  return (
                    <li
                      key={o}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs text-slate-800"
                    >
                      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{o}</span>
                      <button
                        type="button"
                        disabled={isDisabled}
                        onClick={() => p.onAddOption(o)}
                        className={`shrink-0 rounded-md bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
                      >
                        + Insert
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default AICopilotPanel;
