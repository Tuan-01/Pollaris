'use client';

import React from 'react';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check } from 'lucide-react';
import type { PollOption, PollResults } from '@/types/poll';

interface ResultChartProps {
  options: PollOption[];
  results: PollResults;
  myVote: string | null;
}

interface Row {
  id: string;
  text: string;
  votes: number;
  percentage: number;
  isMine: boolean;
}

const BAR_HEIGHT = 14;
const LABEL_HEIGHT = 34; // two lines of text above the bar
const ROW_HEIGHT = 62;
const TOP_MARGIN = 16;

const votesLabel = (votes: number) => `${votes.toLocaleString('en')} vote${votes === 1 ? '' : 's'}`;

/** Option text and figures sit above the bar, so both keep the full chart width on narrow screens. */
function RowLabel({ row, y }: { row: Row; y: number }) {
  return (
    <foreignObject x={0} y={y - LABEL_HEIGHT - 4} width="100%" height={LABEL_HEIGHT}>
      <div className="flex h-full items-end justify-between gap-3 text-xs leading-[17px]">
        <span
          className={`line-clamp-2 min-w-0 text-slate-800 [overflow-wrap:anywhere] ${
            row.isMine ? 'font-bold' : 'font-medium'
          }`}
        >
          {row.isMine && (
            <span className="mr-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-blue-100 px-1 text-blue-800">
              <Check className="h-3 w-3" />
              Your vote
            </span>
          )}
          {row.text}
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-600">
          <strong className="text-slate-900">{row.percentage}%</strong> · {votesLabel(row.votes)}
        </span>
      </div>
    </foreignObject>
  );
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: Row }[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="max-w-[230px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="whitespace-normal font-semibold text-slate-900 [overflow-wrap:anywhere]">{row.text}</p>
      <p className="mt-1 text-slate-600">
        {votesLabel(row.votes)} ({row.percentage}%){row.isMine && ', including yours'}
      </p>
    </div>
  );
}

export function ResultChart({ options, results, myVote }: ResultChartProps) {
  const byOption = new Map(results.options.map((result) => [result.optionId, result]));
  const rows: Row[] = options.map(({ id, text }) => ({
    id,
    text,
    votes: byOption.get(id)?.voteCount ?? 0,
    percentage: byOption.get(id)?.percentage ?? 0,
    isMine: id === myVote,
  }));

  return (
    <div className="w-full min-w-0">
      <div aria-hidden="true" style={{ height: rows.length * ROW_HEIGHT + TOP_MARGIN }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: TOP_MARGIN, right: 0, bottom: 0, left: 0 }}>
            {/* The full width stands for all votes, so a bar shows the share of its option. */}
            <XAxis type="number" hide domain={[0, Math.max(1, results.totalVotes)]} />
            {/* Keyed by id: two long options may start with the same words. */}
            <YAxis type="category" dataKey="id" hide />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f8fafc' }} />
            {/* No entry animation: it starts at width 0, so captured or paused pages showed an empty chart. */}
            <Bar
              dataKey="votes"
              barSize={BAR_HEIGHT}
              radius={BAR_HEIGHT / 2}
              background={{ fill: '#f1f5f9', radius: BAR_HEIGHT / 2 }}
              isAnimationActive={false}
            >
              {rows.map((row) => (
                <Cell key={row.id} fill={row.isMine ? '#1e40af' : '#3b82f6'} />
              ))}
              <LabelList
                dataKey="id"
                content={({ index, y }) =>
                  index === undefined || !rows[index] ? null : <RowLabel row={rows[index]} y={Number(y)} />
                }
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ul className="sr-only" aria-label="Poll results">
        {rows.map((row) => (
          <li key={row.id}>
            {row.text}: {votesLabel(row.votes)}, {row.percentage}%{row.isMine && ' (your vote)'}
          </li>
        ))}
      </ul>
    </div>
  );
}
