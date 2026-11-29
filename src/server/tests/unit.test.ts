/**
 * Pure unit tests — no database needed.
 */
import { PollStatus } from '@prisma/client';
import { computeResults, isPollOpen } from '../src/services/poll.service';
import { CastVoteSchema, CreatePollSchema, PollIdParamSchema } from '../src/types/poll.schemas';
import { inDays, validPollBody } from './helpers';

describe('CreatePollSchema', () => {
  it('accepts a valid poll and applies defaults / normalisation', () => {
    const parsed = CreatePollSchema.parse(
      validPollBody({ title: '   Which   laptop should I buy?  ', category: undefined, options: [' A ', 'B'] }),
    );
    expect(parsed.title).toBe('Which laptop should I buy?');
    expect(parsed.category).toBe('GENERAL');
    expect(parsed.visibility).toBe('PUBLIC');
    expect(parsed.resultPolicy).toBe('ALWAYS');
    expect(parsed.options).toEqual(['A', 'B']);
    expect(parsed.deadline).toBeInstanceOf(Date);
  });

  it.each([
    ['title too short', { title: 'Short?' }],
    ['title too long', { title: 'x'.repeat(251) }],
    ['only one option', { options: ['Only one'] }],
    ['eleven options', { options: Array.from({ length: 11 }, (_, i) => `Option ${i}`) }],
    ['blank option', { options: ['A', '   '] }],
    ['duplicate options (case-insensitive)', { options: ['Pizza', ' pizza '] }],
    ['deadline in the past', { deadline: inDays(-1) }],
    ['deadline within 5 minutes', { deadline: new Date(Date.now() + 60_000).toISOString() }],
    ['deadline too far', { deadline: inDays(400) }],
    ['invalid deadline', { deadline: 'not-a-date' }],
    ['unknown category', { category: 'POLITICS' }],
    ['unknown field', { multipleChoice: true }],
  ])('rejects %s', (_label, overrides) => {
    expect(CreatePollSchema.safeParse(validPollBody(overrides)).success).toBe(false);
  });
});

describe('id / vote schemas', () => {
  it('requires UUIDs', () => {
    expect(PollIdParamSchema.safeParse({ id: '123' }).success).toBe(false);
    expect(CastVoteSchema.safeParse({ optionId: 'abc' }).success).toBe(false);
    expect(CastVoteSchema.safeParse({ optionId: '00000000-0000-4000-8000-000000000001' }).success).toBe(true);
  });
});

describe('computeResults', () => {
  it('handles zero votes', () => {
    const r = computeResults([
      { id: 'a', voteCount: 0 },
      { id: 'b', voteCount: 0 },
    ]);
    expect(r.totalVotes).toBe(0);
    expect(r.options.map((o) => o.percentage)).toEqual([0, 0]);
  });

  it('computes percentages rounded to one decimal', () => {
    const r = computeResults([
      { id: 'a', voteCount: 1 },
      { id: 'b', voteCount: 2 },
    ]);
    expect(r.totalVotes).toBe(3);
    expect(r.options.map((o) => o.percentage)).toEqual([33.3, 66.7]);
  });
});

describe('isPollOpen', () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);
  it('is open only when ACTIVE and before the deadline', () => {
    expect(isPollOpen({ status: PollStatus.ACTIVE, deadline: future })).toBe(true);
    expect(isPollOpen({ status: PollStatus.ACTIVE, deadline: past })).toBe(false);
    expect(isPollOpen({ status: PollStatus.CLOSED, deadline: future })).toBe(false);
  });
});
