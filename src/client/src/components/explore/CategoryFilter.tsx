import { useEffect, useRef } from 'react';
import { POLL_CATEGORIES, type PollCategory } from '@/types/poll';
import { CATEGORY_ICONS } from './categories';

interface CategoryFilterProps {
  value: PollCategory | null;
  onChange: (category: PollCategory | null) => void;
}

export function CategoryFilter({ value, onChange }: CategoryFilterProps) {
  const rowRef = useRef<HTMLDivElement>(null);

  // On small screens the selected pill may start outside the visible part of the row.
  useEffect(() => {
    const row = rowRef.current;
    const selected = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && selected) row.scrollLeft = selected.offsetLeft - (row.clientWidth - selected.offsetWidth) / 2;
  }, [value]);

  const pill = (active: boolean) =>
    `inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
      active
        ? 'border-blue-600 bg-blue-600 text-white'
        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
    }`;

  return (
    <div className="relative">
      {/* One scrollable row on small screens, wrapped rows from lg on. */}
      <div
        ref={rowRef}
        role="group"
        aria-label="Filter by category"
        className="-mx-1 flex gap-2 overflow-x-auto p-1 pr-12 [scrollbar-width:none] lg:flex-wrap lg:pr-1 [&::-webkit-scrollbar]:hidden"
      >
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
          className={pill(value === null)}
        >
          All
        </button>
        {POLL_CATEGORIES.map((category) => {
          const Icon = CATEGORY_ICONS[category.value];
          const active = value === category.value;
          return (
            <button
              key={category.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(category.value)}
              className={pill(active)}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {category.label}
            </button>
          );
        })}
      </div>
      {/* Hints that the row continues to the right. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -right-1 w-12 bg-gradient-to-l from-slate-50 lg:hidden"
      />
    </div>
  );
}
