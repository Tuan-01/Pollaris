'use client';

import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import type { PollOption, PollResults } from '@/types/poll';

interface ResultChartProps {
  options: PollOption[];
  results: PollResults;
  myVote: string | null;
}

export function ResultChart({ options, results, myVote }: ResultChartProps) {
  const resultMap = new Map(results.options.map((r) => [r.optionId, r]));

  const data = options.map((opt, index) => {
    const stat = resultMap.get(opt.id);
    return {
      id: opt.id,
      name: opt.text.length > 22 ? `${opt.text.slice(0, 22)}...` : opt.text,
      fullText: opt.text,
      votes: stat?.voteCount ?? 0,
      percentage: stat?.percentage ?? 0,
      isMine: myVote === opt.id,
      index,
    };
  });

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
          <YAxis
            type="category"
            dataKey="name"
            width={130}
            tick={{ fontSize: 12, fill: '#334155' }}
          />
          <Tooltip
            formatter={(value: number, _name: string, item: { payload?: { percentage?: number } }) => [
              `${value} vote${value === 1 ? '' : 's'} (${item.payload?.percentage ?? 0}%)`,
              'Votes',
            ]}
            contentStyle={{
              borderRadius: '0.75rem',
              borderColor: '#e2e8f0',
              fontSize: '12px',
            }}
          />
          <Bar dataKey="votes" radius={[0, 6, 6, 0]} maxBarSize={28}>
            {data.map((entry) => (
              <Cell
                key={entry.id}
                fill={entry.isMine ? '#2563eb' : '#93c5fd'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
