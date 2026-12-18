import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

const DEBOUNCE_MS = 300;
export const SEARCH_MAX_LENGTH = 100; // limit of GET /api/polls

interface ExploreSearchProps {
  value: string;
  onChange: (q: string) => void;
}

export function ExploreSearch({ value, onChange }: ExploreSearchProps) {
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  /** The last query this field sent or received; anything else in `value` came from outside. */
  const submitted = useRef(value);

  const submit = (next: string) => {
    if (next === submitted.current) return;
    submitted.current = next;
    onChange(next);
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;

  useEffect(() => {
    const timer = setTimeout(() => submitRef.current(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // The query was changed elsewhere ("Clear search", browser navigation), not by typing.
  useEffect(() => {
    if (value !== submitted.current) {
      submitted.current = value;
      setText(value);
    }
  }, [value]);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(text.trim());
      }}
      className="relative"
    >
      <label htmlFor="explore-search" className="sr-only">
        Search polls
      </label>
      <Search
        className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        id="explore-search"
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={SEARCH_MAX_LENGTH}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search questions and descriptions"
        className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-base text-slate-900 shadow-sm placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:text-sm"
      />
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setText('');
            submit('');
            inputRef.current?.focus();
          }}
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
