import { createHash } from 'crypto';
import { PollStatus, ResultPolicy } from '@prisma/client';
import { createMockPrisma, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();
const mockGenerateJson = jest.fn();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

jest.mock('../../src/lib/gemini', () => ({
  generateJson: (...args: unknown[]) => mockGenerateJson(...args),
}));

jest.mock('../../src/services/notification.service', () => ({
  NotificationService: {
    notify: jest.fn().mockResolvedValue(undefined),
  },
}));

import { AIService } from '../../src/services/ai.service';
import { cleanText, evidencePrompt, uniqueComments } from '../../src/services/ai.prompt';
import { NotificationService } from '../../src/services/notification.service';
import { env } from '../../src/config/env';

const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const CREATOR_ID = '00000000-0000-4000-8000-000000000001';
const VIEWER_ID = '00000000-0000-4000-8000-000000000002';
const OPT_1 = '00000000-0000-4000-8000-000000000101';
const OPT_2 = '00000000-0000-4000-8000-000000000102';
const C1 = '00000000-0000-4000-8000-000000000301';
const C2 = '00000000-0000-4000-8000-000000000302';
const C3 = '00000000-0000-4000-8000-000000000303';

const BASE_POLL = {
  id: POLL_ID,
  creatorId: CREATOR_ID,
  title: 'Which laptop for CS students?',
  description: 'Need battery life and portability.',
  isHidden: false,
  status: PollStatus.ACTIVE,
  resultPolicy: ResultPolicy.ALWAYS,
  deadline: new Date(Date.now() + 86_400_000),
  options: [
    { id: OPT_1, text: 'MacBook Air', order: 1, voteCount: 5 },
    { id: OPT_2, text: 'ThinkPad X1', order: 2, voteCount: 3 },
  ],
};

const THREE_COMMENTS = [
  { id: C1, content: 'MacBook Air has amazing battery life.', optionId: OPT_1 },
  { id: C2, content: 'ThinkPad X1 keyboard is great for coding.', optionId: OPT_2 },
  { id: C3, content: 'MacBook Air is lightweight for campus.', optionId: OPT_1 },
];

const VALID_SUMMARY_JSON = {
  summary: 'Voters praise battery life on MacBook Air and keyboard feel on ThinkPad X1.',
  prosCons: [
    {
      optionId: OPT_1,
      optionText: 'Wrong label overridden by service',
      pros: [{ text: 'Strong battery life', commentIds: [C1, C3] }],
      cons: [],
    },
    {
      optionId: OPT_2,
      optionText: 'ThinkPad X1',
      pros: [{ text: 'Great keyboard', commentIds: [C2] }],
      cons: [],
    },
  ],
  sentimentScore: 0.75,
  missingInformation: ['Long-term repair cost'],
};

const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('AIService & ai.prompt (Unit)', () => {
  const originalKey = env.GEMINI_API_KEY;

  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = 'unit-test-gemini-api-key';
  });

  afterAll(() => {
    (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = originalKey;
  });

  describe('ai.prompt helpers', () => {
    it('sanitizes control/HTML characters, deduplicates comments, and formats evidence prompt', () => {
      expect(cleanText('  <b>Hi</b> "x" & \u0000\u0007test  ')).toBe('&lt;b&gt;Hi&lt;/b&gt; &quot;x&quot; &amp; test');

      const deduped = uniqueComments([
        { id: C1, content: 'Great battery!', optionId: OPT_1 },
        { id: C2, content: '  great   battery! ', optionId: OPT_1 },
        { id: C3, content: '   ', optionId: null },
      ]);
      expect(deduped).toHaveLength(1);
      expect(deduped[0].id).toBe(C1);

      const prompt = evidencePrompt(BASE_POLL, THREE_COMMENTS, [{ optionId: OPT_1, voteCount: 5 }]);
      expect(prompt).toContain('<poll_data>');
      expect(prompt).toContain('verifiedTallies');
      expect(prompt).toContain(`<user_comment id="${C1}"`);
    });
  });

  describe('summarize', () => {
    it('throws 404 when poll missing or hidden from viewer (Error)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValueOnce(null);
      await expect(AIService.summarize(POLL_ID, VIEWER_ID)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });

      mockPrisma.poll.findUnique.mockResolvedValueOnce({ ...BASE_POLL, isHidden: true });
      await expect(AIService.summarize(POLL_ID, VIEWER_ID)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });
    });

    it('returns INSUFFICIENT_DATA for 0 or 2 unique comments (BVA)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue(BASE_POLL);

      mockPrisma.comment.findMany.mockResolvedValueOnce([]);
      const res0 = await AIService.summarize(POLL_ID, VIEWER_ID);
      expect(res0.status).toBe('INSUFFICIENT_DATA');
      expect(res0.basedOnComments).toBe(0);

      mockPrisma.comment.findMany.mockResolvedValueOnce(THREE_COMMENTS.slice(0, 2));
      const res2 = await AIService.summarize(POLL_ID, VIEWER_ID);
      expect(res2.status).toBe('INSUFFICIENT_DATA');
      expect(res2.basedOnComments).toBe(2);
      expect(mockGenerateJson).not.toHaveBeenCalled();
    });

    it('returns UNAVAILABLE when GEMINI_API_KEY is empty (Error)', async () => {
      (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = '   ';
      mockPrisma.poll.findUnique.mockResolvedValueOnce(BASE_POLL);
      mockPrisma.comment.findMany.mockResolvedValueOnce(THREE_COMMENTS);

      const res = await AIService.summarize(POLL_ID, VIEWER_ID);
      expect(res.status).toBe('UNAVAILABLE');
      expect(mockGenerateJson).not.toHaveBeenCalled();
    });

    it('generates, validates, saves, and notifies AI_READY on boundary 3 comments (Normal & BVA)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue(BASE_POLL);
      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockPrisma.aIAnalysis.findFirst.mockResolvedValueOnce(null);
      mockGenerateJson.mockResolvedValueOnce(VALID_SUMMARY_JSON);
      const generatedAt = new Date('2026-06-01T12:00:00.000Z');
      mockPrisma.aIAnalysis.create.mockResolvedValueOnce({ generatedAt });

      const res = await AIService.summarize(POLL_ID, VIEWER_ID);

      expect(res.status).toBe('OK');
      expect(res.cached).toBe(false);
      expect(res.basedOnComments).toBe(3);
      // Authoritative optionText replaces AI text
      expect(res.prosCons[0].optionText).toBe('MacBook Air');
      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: CREATOR_ID,
          actorId: VIEWER_ID,
          pollId: POLL_ID,
          type: 'AI_READY',
        }),
      );
    });

    it('still returns OK if NotificationService.notify throws (Error isolation)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue(BASE_POLL);
      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockPrisma.aIAnalysis.findFirst.mockResolvedValueOnce(null);
      mockGenerateJson.mockResolvedValueOnce(VALID_SUMMARY_JSON);
      mockPrisma.aIAnalysis.create.mockResolvedValueOnce({ generatedAt: new Date() });
      (NotificationService.notify as jest.Mock).mockRejectedValueOnce(new Error('Notify failed'));

      const res = await AIService.summarize(POLL_ID, CREATOR_ID);
      expect(res.status).toBe('OK');
      expect(res.cached).toBe(false);
    });

    it('returns cached summary without calling Gemini or sending AI_READY when fresh and context matches (Normal)', async () => {
      const tallies = BASE_POLL.options.map((o) => ({ optionId: o.id, voteCount: o.voteCount }));
      const ctx = sha({
        title: BASE_POLL.title,
        description: BASE_POLL.description,
        options: BASE_POLL.options.map((o) => ({ id: o.id, text: o.text })),
        tallies,
      });
      const fingerprints = THREE_COMMENTS.map((c) => sha(c));

      mockPrisma.poll.findUnique.mockResolvedValueOnce(BASE_POLL);
      mockPrisma.comment.findMany.mockResolvedValueOnce(THREE_COMMENTS);
      mockPrisma.aIAnalysis.findFirst.mockResolvedValueOnce({
        summaryText: VALID_SUMMARY_JSON.summary,
        prosCons: { version: 1, context: ctx, comments: fingerprints, items: VALID_SUMMARY_JSON.prosCons },
        sentimentScore: 0.75,
        missingInformation: ['Long-term repair cost'],
        commentCount: 3,
        generatedAt: new Date(Date.now() - 60_000),
      });

      const res = await AIService.summarize(POLL_ID, VIEWER_ID);
      expect(res.status).toBe('OK');
      expect(res.cached).toBe(true);
      expect(mockGenerateJson).not.toHaveBeenCalled();
      expect(NotificationService.notify).not.toHaveBeenCalled();
    });

    it('bypasses cache when stale (> 15 min) or contextHash mismatches (e.g. AFTER_VOTE guest) (BVA)', async () => {
      const afterVotePoll = { ...BASE_POLL, resultPolicy: ResultPolicy.AFTER_VOTE };
      mockPrisma.poll.findUnique.mockResolvedValue(afterVotePoll);
      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockPrisma.vote.findUnique.mockResolvedValue(null);
      mockPrisma.aIAnalysis.findFirst.mockResolvedValueOnce({
        summaryText: 'Old',
        prosCons: { version: 1, context: 'different-context', comments: [], items: [] },
        sentimentScore: 0,
        missingInformation: [],
        commentCount: 3,
        generatedAt: new Date(Date.now() - 20 * 60_000),
      });
      mockGenerateJson.mockResolvedValueOnce(VALID_SUMMARY_JSON);
      mockPrisma.aIAnalysis.create.mockResolvedValueOnce({ generatedAt: new Date() });

      const res = await AIService.summarize(POLL_ID, VIEWER_ID);
      expect(res.status).toBe('OK');
      expect(res.cached).toBe(false);
      expect(mockGenerateJson).toHaveBeenCalledTimes(1);
    });

    it('returns UNAVAILABLE on AI timeout, fake citation, missing option, or TOCTOU evidence change (Error)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue(BASE_POLL);
      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockPrisma.aIAnalysis.findFirst.mockResolvedValue(null);

      // Timeout
      mockGenerateJson.mockRejectedValueOnce(new Error('AI_TIMEOUT'));
      expect((await AIService.summarize(POLL_ID, VIEWER_ID)).status).toBe('UNAVAILABLE');

      // Fake citation ID
      mockGenerateJson.mockResolvedValueOnce({
        ...VALID_SUMMARY_JSON,
        prosCons: [
          {
            optionId: OPT_1,
            optionText: 'MacBook Air',
            pros: [{ text: 'Hallucinated', commentIds: ['00000000-0000-4000-8000-000000009999'] }],
            cons: [],
          },
          VALID_SUMMARY_JSON.prosCons[1],
        ],
      });
      expect((await AIService.summarize(POLL_ID, VIEWER_ID)).status).toBe('UNAVAILABLE');

      // Missing option
      mockGenerateJson.mockResolvedValueOnce({
        ...VALID_SUMMARY_JSON,
        prosCons: [VALID_SUMMARY_JSON.prosCons[0]],
      });
      expect((await AIService.summarize(POLL_ID, VIEWER_ID)).status).toBe('UNAVAILABLE');

      // Evidence changed mid-generation (TOCTOU)
      mockPrisma.comment.findMany
        .mockResolvedValueOnce(THREE_COMMENTS)
        .mockResolvedValueOnce(THREE_COMMENTS.slice(1));
      mockGenerateJson.mockResolvedValueOnce(VALID_SUMMARY_JSON);
      expect((await AIService.summarize(POLL_ID, VIEWER_ID)).status).toBe('UNAVAILABLE');
    });
  });

  describe('compare', () => {
    it('returns INSUFFICIENT_DATA with < 3 comments, sorted rankings on OK, and UNAVAILABLE on invalid output', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue(BASE_POLL);

      mockPrisma.comment.findMany.mockResolvedValueOnce(THREE_COMMENTS.slice(0, 2));
      const insuff = await AIService.compare(POLL_ID, { criteria: [{ name: 'Battery', weight: 100 }] }, VIEWER_ID);
      expect(insuff.status).toBe('INSUFFICIENT_DATA');

      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockGenerateJson.mockResolvedValueOnce({
        rankings: [
          { optionId: OPT_2, optionText: 'ThinkPad X1', score: 65, rationale: 'Good keyboard', evidenceCommentIds: [C2] },
          { optionId: OPT_1, optionText: 'MacBook Air', score: 92, rationale: 'Best battery', evidenceCommentIds: [C1] },
        ],
        missingInformation: ['Price'],
      });
      const ok = await AIService.compare(POLL_ID, { criteria: [{ name: 'Battery', weight: 100 }] }, VIEWER_ID);
      expect(ok.status).toBe('OK');
      expect(ok.rankings[0].optionId).toBe(OPT_1);
      expect(ok.rankings[0].score).toBe(92);

      // Evidence tampered during compare
      mockPrisma.comment.findMany
        .mockResolvedValueOnce(THREE_COMMENTS)
        .mockResolvedValueOnce([THREE_COMMENTS[0], THREE_COMMENTS[1]]);
      mockGenerateJson.mockResolvedValueOnce({
        rankings: [
          { optionId: OPT_1, optionText: 'MacBook Air', score: 80, rationale: 'Ok', evidenceCommentIds: [C1] },
          { optionId: OPT_2, optionText: 'ThinkPad X1', score: 70, rationale: 'Ok', evidenceCommentIds: [C2] },
        ],
        missingInformation: [],
      });
      const toctou = await AIService.compare(POLL_ID, { criteria: [{ name: 'Battery', weight: 100 }] }, VIEWER_ID);
      expect(toctou.status).toBe('UNAVAILABLE');

      // Error fallback
      mockPrisma.comment.findMany.mockResolvedValue(THREE_COMMENTS);
      mockGenerateJson.mockRejectedValueOnce(new Error('invalid json'));
      const errRes = await AIService.compare(POLL_ID, { criteria: [{ name: 'Battery', weight: 100 }] }, VIEWER_ID);
      expect(errRes.status).toBe('UNAVAILABLE');
    });
  });

  describe('suggest', () => {
    it('filters duplicate options case-insensitively and degrades gracefully on error', async () => {
      mockGenerateJson.mockResolvedValueOnce({
        refinedTitle: 'Which laptop best fits CS coursework?',
        suggestedDescription: 'Consider battery life and OS.',
        suggestedOptions: ['macbook air', 'Dell XPS 13', 'dell xps 13'],
      });

      const ok = await AIService.suggest({
        title: 'Best laptop?',
        options: ['MacBook Air', 'ThinkPad X1'],
      });
      expect(ok.status).toBe('OK');
      expect(ok.suggestedOptions).toEqual(['Dell XPS 13']);

      mockGenerateJson.mockRejectedValueOnce(new Error('AI_UNAVAILABLE'));
      const fail = await AIService.suggest({ title: 'Best laptop?', options: ['A', 'B'] });
      expect(fail).toEqual({
        status: 'UNAVAILABLE',
        refinedTitle: null,
        suggestedDescription: null,
        suggestedOptions: [],
      });
    });
  });
});
