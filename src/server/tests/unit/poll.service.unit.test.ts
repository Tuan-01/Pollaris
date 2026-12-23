import { PollCategory, PollStatus, PollVisibility, ResultPolicy } from '@prisma/client';
import { createMockPrisma, makePrismaError, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

jest.mock('../../src/services/notification.service', () => ({
  NotificationService: {
    notify: jest.fn().mockResolvedValue(undefined),
  },
}));

import {
  PollService,
  canViewPoll,
  computeResults,
  isPollOpen,
  resultsVisibility,
  shortTitle,
} from '../../src/services/poll.service';
import { NotificationService } from '../../src/services/notification.service';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-06-10T12:00:00.000Z');
const PAST = new Date('2026-05-01T12:00:00.000Z');

const CREATOR = { id: '00000000-0000-4000-8000-000000000001', role: 'USER' as const };
const OTHER = { id: '00000000-0000-4000-8000-000000000002', role: 'USER' as const };
const ADMIN = { id: '00000000-0000-4000-8000-000000000099', role: 'ADMIN' as const };
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const OPT_1 = '00000000-0000-4000-8000-000000000101';
const OPT_2 = '00000000-0000-4000-8000-000000000102';

function makePollRow(overrides: Record<string, unknown> = {}) {
  return {
    id: POLL_ID,
    creatorId: CREATOR.id,
    title: 'Which database should we adopt?',
    description: 'Need strong ACID support.',
    category: PollCategory.TECHNOLOGY,
    visibility: PollVisibility.PUBLIC,
    resultPolicy: ResultPolicy.ALWAYS,
    status: PollStatus.ACTIVE,
    deadline: FUTURE,
    finalOptionId: null,
    finalReason: null,
    decidedAt: null,
    closedAt: null,
    isHidden: false,
    createdAt: NOW,
    updatedAt: NOW,
    creator: { id: CREATOR.id, username: 'alice' },
    options: [
      { id: OPT_1, pollId: POLL_ID, text: 'PostgreSQL', order: 1, voteCount: 3 },
      { id: OPT_2, pollId: POLL_ID, text: 'MySQL', order: 2, voteCount: 1 },
    ],
    finalOption: null,
    votes: [],
    bookmarks: [],
    _count: { comments: 4 },
    ...overrides,
  };
}

describe('PollService & Pure Helpers (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    mockPrisma.$queryRaw.mockResolvedValue([{ now: NOW }]);
  });

  describe('pure helpers (isPollOpen, computeResults, resultsVisibility, canViewPoll, shortTitle)', () => {
    it('evaluates isPollOpen across boundary timestamps (BVA)', () => {
      expect(isPollOpen({ status: PollStatus.ACTIVE, deadline: FUTURE }, NOW)).toBe(true);
      expect(isPollOpen({ status: PollStatus.ACTIVE, deadline: NOW }, NOW)).toBe(false);
      expect(isPollOpen({ status: PollStatus.ACTIVE, deadline: PAST }, NOW)).toBe(false);
      expect(isPollOpen({ status: PollStatus.CLOSED, deadline: FUTURE }, NOW)).toBe(false);
    });

    it('computes rounded percentages and handles zero votes (Normal & BVA)', () => {
      expect(
        computeResults([
          { id: OPT_1, voteCount: 0 },
          { id: OPT_2, voteCount: 0 },
        ]),
      ).toEqual({
        totalVotes: 0,
        options: [
          { optionId: OPT_1, voteCount: 0, percentage: 0 },
          { optionId: OPT_2, voteCount: 0, percentage: 0 },
        ],
      });

      expect(
        computeResults([
          { id: OPT_1, voteCount: 2 },
          { id: OPT_2, voteCount: 1 },
        ]),
      ).toEqual({
        totalVotes: 3,
        options: [
          { optionId: OPT_1, voteCount: 2, percentage: 66.7 },
          { optionId: OPT_2, voteCount: 1, percentage: 33.3 },
        ],
      });
    });

    it('enforces all 3 result policies for guest, voter, and creator', () => {
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_CLOSE }, CREATOR.id, false, true)).toBeNull();
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.ALWAYS }, undefined, false, true)).toBeNull();
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_VOTE }, OTHER.id, false, true)).toBe('VOTE_TO_SEE_RESULTS');
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_VOTE }, OTHER.id, true, true)).toBeNull();
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_VOTE }, OTHER.id, false, false)).toBeNull();
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_CLOSE }, OTHER.id, true, true)).toBe('RESULTS_AFTER_CLOSE');
      expect(resultsVisibility({ creatorId: CREATOR.id, resultPolicy: ResultPolicy.AFTER_CLOSE }, OTHER.id, false, false)).toBeNull();
    });

    it('checks canViewPoll for hidden polls and shortTitle boundary at 120 chars (BVA)', () => {
      expect(canViewPoll({ isHidden: false, creatorId: CREATOR.id }, undefined)).toBe(true);
      expect(canViewPoll({ isHidden: true, creatorId: CREATOR.id }, undefined)).toBe(false);
      expect(canViewPoll({ isHidden: true, creatorId: CREATOR.id }, OTHER)).toBe(false);
      expect(canViewPoll({ isHidden: true, creatorId: CREATOR.id }, CREATOR)).toBe(true);
      expect(canViewPoll({ isHidden: true, creatorId: CREATOR.id }, ADMIN)).toBe(true);

      const exact120 = 'a'.repeat(120);
      expect(shortTitle(exact120)).toBe(exact120);
      const over120 = 'a'.repeat(121);
      expect(shortTitle(over120)).toHaveLength(120);
      expect(shortTitle(over120).endsWith('…')).toBe(true);
    });
  });

  describe('createPoll', () => {
    it('creates poll with options and returns PollDetail (Normal)', async () => {
      mockPrisma.poll.create.mockResolvedValue(makePollRow());

      const detail = await PollService.createPoll(CREATOR.id, {
        title: 'Which database should we adopt?',
        description: 'Need strong ACID support.',
        category: PollCategory.TECHNOLOGY,
        visibility: PollVisibility.PUBLIC,
        resultPolicy: ResultPolicy.ALWAYS,
        deadline: FUTURE,
        options: ['PostgreSQL', 'MySQL'],
      });

      expect(detail.id).toBe(POLL_ID);
      expect(detail.isCreator).toBe(true);
      expect(detail.isOpen).toBe(true);
      expect(detail.results?.totalVotes).toBe(4);
    });

    it('maps P2003 to 401 userNotFound and rethrows other errors (Error)', async () => {
      mockPrisma.poll.create.mockRejectedValueOnce(makePrismaError('P2003'));
      await expect(
        PollService.createPoll(CREATOR.id, {
          title: 'Which database should we adopt?',
          category: PollCategory.GENERAL,
          visibility: PollVisibility.PUBLIC,
          resultPolicy: ResultPolicy.ALWAYS,
          deadline: FUTURE,
          options: ['A', 'B'],
        }),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });

      mockPrisma.poll.create.mockRejectedValueOnce(new Error('timeout'));
      await expect(
        PollService.createPoll(CREATOR.id, {
          title: 'Which database should we adopt?',
          category: PollCategory.GENERAL,
          visibility: PollVisibility.PUBLIC,
          resultPolicy: ResultPolicy.ALWAYS,
          deadline: FUTURE,
          options: ['A', 'B'],
        }),
      ).rejects.toThrow('timeout');
    });
  });

  describe('getPollDetail', () => {
    it('hides results according to AFTER_VOTE and AFTER_CLOSE policies', async () => {
      mockPrisma.poll.findUnique.mockResolvedValueOnce(
        makePollRow({ resultPolicy: ResultPolicy.AFTER_VOTE }),
      );
      const afterVote = await PollService.getPollDetail(POLL_ID, OTHER);
      expect(afterVote.results).toBeNull();
      expect(afterVote.resultsHiddenReason).toBe('VOTE_TO_SEE_RESULTS');

      mockPrisma.poll.findUnique.mockResolvedValueOnce(
        makePollRow({ resultPolicy: ResultPolicy.AFTER_CLOSE }),
      );
      const afterClose = await PollService.getPollDetail(POLL_ID, OTHER);
      expect(afterClose.results).toBeNull();
      expect(afterClose.resultsHiddenReason).toBe('RESULTS_AFTER_CLOSE');
    });

    it('includes finalDecision when recorded and hides hidden polls from non-owners', async () => {
      mockPrisma.poll.findUnique.mockResolvedValueOnce(
        makePollRow({
          status: PollStatus.CLOSED,
          finalOptionId: OPT_1,
          finalOption: { id: OPT_1, text: 'PostgreSQL' },
          finalReason: 'Best relational guarantees',
          decidedAt: NOW,
        }),
      );
      const detail = await PollService.getPollDetail(POLL_ID, OTHER);
      expect(detail.finalDecision).toEqual({
        optionId: OPT_1,
        optionText: 'PostgreSQL',
        reason: 'Best relational guarantees',
        decidedAt: NOW,
      });

      mockPrisma.poll.findUnique.mockResolvedValueOnce(makePollRow({ isHidden: true }));
      await expect(PollService.getPollDetail(POLL_ID, OTHER)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });

      mockPrisma.poll.findUnique.mockResolvedValueOnce(makePollRow({ isHidden: true }));
      const adminView = await PollService.getPollDetail(POLL_ID, ADMIN);
      expect(adminView.id).toBe(POLL_ID);
    });
  });

  describe('listPublicPolls, getStats, listMyPolls', () => {
    it('supports search with LIKE escaping, category, status, sort, and pagination', async () => {
      mockPrisma.poll.count.mockResolvedValue(25);
      mockPrisma.poll.findMany.mockResolvedValue([makePollRow({ bookmarks: [{ pollId: POLL_ID }] })]);

      const res = await PollService.listPublicPolls(
        { q: '100%_ACID', category: PollCategory.TECHNOLOGY, status: 'closed', sort: 'new', page: 2, pageSize: 10 },
        OTHER.id,
      );

      expect(res.meta).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
      expect(res.data[0].isBookmarked).toBe(true);
      expect(mockPrisma.poll.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 }),
      );

      mockPrisma.poll.count.mockResolvedValue(1);
      mockPrisma.poll.findMany.mockResolvedValue([makePollRow()]);
      await PollService.listPublicPolls({ status: 'all', sort: 'trending', page: 1, pageSize: 12 });
      expect(mockPrisma.poll.findMany).toHaveBeenCalled();
    });

    it('returns public stats and filters my polls by status', async () => {
      mockPrisma.poll.count.mockResolvedValueOnce(5).mockResolvedValueOnce(12);
      mockPrisma.vote.count.mockResolvedValueOnce(42);
      const stats = await PollService.getStats();
      expect(stats).toEqual({ activePolls: 5, totalPolls: 12, votesLast24h: 42 });

      mockPrisma.poll.findMany.mockResolvedValue([makePollRow()]);
      const mine = await PollService.listMyPolls(CREATOR.id, 'active');
      expect(mine).toHaveLength(1);
    });
  });

  describe('updatePoll, closePoll, recordDecision, deletePoll', () => {
    const lockedOpen = {
      id: POLL_ID,
      creatorId: CREATOR.id,
      title: 'Original title here',
      isHidden: false,
      resultPolicy: ResultPolicy.ALWAYS,
      deadline: FUTURE,
      finalOptionId: null,
      isOpen: true,
      now: NOW,
    };

    it('updates poll metadata and enforces closed / has-votes / owner guards', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]).mockResolvedValueOnce([{ now: NOW }]);
      mockPrisma.vote.findFirst.mockResolvedValueOnce(null);
      mockPrisma.poll.update.mockResolvedValueOnce({});
      mockPrisma.poll.findUnique.mockResolvedValueOnce(makePollRow({ title: 'Updated title here' }));

      const updated = await PollService.updatePoll(POLL_ID, CREATOR, {
        title: 'Updated title here',
        description: '',
      });
      expect(updated.title).toBe('Updated title here');

      // Non-creator forbidden
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]);
      await expect(
        PollService.updatePoll(POLL_ID, OTHER, { category: PollCategory.TRAVEL }),
      ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

      // Closed poll rejected
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...lockedOpen, isOpen: false }]);
      await expect(
        PollService.updatePoll(POLL_ID, CREATOR, { category: PollCategory.TRAVEL }),
      ).rejects.toMatchObject({ status: 409, code: 'POLL_CLOSED' });

      // Has votes + title change rejected
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]);
      mockPrisma.vote.findFirst.mockResolvedValueOnce({ id: 'v1' });
      await expect(
        PollService.updatePoll(POLL_ID, CREATOR, { title: 'Changed after vote' }),
      ).rejects.toMatchObject({ status: 409, code: 'POLL_HAS_VOTES' });

      // Has votes + shortened deadline rejected
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]);
      mockPrisma.vote.findFirst.mockResolvedValueOnce({ id: 'v1' });
      await expect(
        PollService.updatePoll(POLL_ID, CREATOR, { deadline: new Date('2026-06-05T12:00:00.000Z') }),
      ).rejects.toMatchObject({ status: 409, code: 'POLL_HAS_VOTES' });
    });

    it('closes an open poll early and notifies voters; rejects already closed', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]).mockResolvedValueOnce([{ now: NOW }]);
      mockPrisma.poll.update.mockResolvedValueOnce({});
      mockPrisma.vote.findMany.mockResolvedValueOnce([{ userId: OTHER.id }]);
      mockPrisma.poll.findUnique.mockResolvedValueOnce(makePollRow({ status: PollStatus.CLOSED }));

      const closed = await PollService.closePoll(POLL_ID, CREATOR);
      expect(closed.status).toBe(PollStatus.CLOSED);
      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({ recipientId: OTHER.id, type: 'POLL_CLOSED', pollId: POLL_ID }),
      );

      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...lockedOpen, isOpen: false }]);
      await expect(PollService.closePoll(POLL_ID, CREATOR)).rejects.toMatchObject({
        status: 409,
        code: 'POLL_CLOSED',
      });
    });

    it('records final decision only after close, once, and for a valid option', async () => {
      // Still open
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedOpen]);
      await expect(
        PollService.recordDecision(POLL_ID, CREATOR, { optionId: OPT_1, reason: 'Too soon' }),
      ).rejects.toMatchObject({ status: 409, code: 'POLL_STILL_OPEN' });

      // Already decided
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...lockedOpen, isOpen: false, finalOptionId: OPT_1 }]);
      await expect(
        PollService.recordDecision(POLL_ID, CREATOR, { optionId: OPT_2, reason: 'Second try' }),
      ).rejects.toMatchObject({ status: 409, code: 'DECISION_ALREADY_RECORDED' });

      // Invalid option
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...lockedOpen, isOpen: false }]);
      mockPrisma.pollOption.findFirst.mockResolvedValueOnce(null);
      await expect(
        PollService.recordDecision(POLL_ID, CREATOR, { optionId: OPT_2, reason: 'Wrong opt' }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OPTION' });

      // Normal success
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([{ ...lockedOpen, isOpen: false }])
        .mockResolvedValueOnce([{ now: NOW }]);
      mockPrisma.pollOption.findFirst.mockResolvedValueOnce({ id: OPT_2 });
      mockPrisma.poll.update.mockResolvedValueOnce({});
      mockPrisma.poll.findUnique.mockResolvedValueOnce(
        makePollRow({
          status: PollStatus.CLOSED,
          finalOptionId: OPT_2,
          finalOption: { id: OPT_2, text: 'MySQL' },
          finalReason: 'Lower ops cost',
          decidedAt: NOW,
        }),
      );

      const decided = await PollService.recordDecision(POLL_ID, CREATOR, {
        optionId: OPT_2,
        reason: 'Lower ops cost',
      });
      expect(decided.finalDecision?.optionId).toBe(OPT_2);
    });

    it('allows creator or admin to delete poll, rejects other users and missing polls', async () => {
      mockPrisma.poll.findUnique.mockResolvedValueOnce(null);
      await expect(PollService.deletePoll(POLL_ID, CREATOR)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });

      mockPrisma.poll.findUnique.mockResolvedValueOnce({ creatorId: CREATOR.id, isHidden: false });
      await expect(PollService.deletePoll(POLL_ID, OTHER)).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });

      mockPrisma.poll.findUnique.mockResolvedValueOnce({ creatorId: CREATOR.id, isHidden: false });
      mockPrisma.poll.deleteMany.mockResolvedValueOnce({ count: 1 });
      await PollService.deletePoll(POLL_ID, ADMIN);
      expect(mockPrisma.poll.deleteMany).toHaveBeenCalledWith({ where: { id: POLL_ID } });

      mockPrisma.poll.findUnique.mockResolvedValueOnce({ creatorId: CREATOR.id, isHidden: false });
      mockPrisma.poll.deleteMany.mockResolvedValueOnce({ count: 0 });
      await expect(PollService.deletePoll(POLL_ID, CREATOR)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });
    });
  });
});
