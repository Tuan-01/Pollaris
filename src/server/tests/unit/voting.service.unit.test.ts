import { ResultPolicy } from '@prisma/client';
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

import { VotingService } from '../../src/services/voting.service';
import { PollService, type PollDetail } from '../../src/services/poll.service';
import { NotificationService } from '../../src/services/notification.service';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-06-10T12:00:00.000Z');
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const VOTER = { id: '00000000-0000-4000-8000-000000000002', role: 'USER' as const };
const CREATOR_ID = '00000000-0000-4000-8000-000000000001';
const OPT_1 = '00000000-0000-4000-8000-000000000101';
const OPT_2 = '00000000-0000-4000-8000-000000000102';
const VOTE_ID = '00000000-0000-4000-8000-000000000201';

const LOCKED_OPEN_POLL = {
  id: POLL_ID,
  creatorId: CREATOR_ID,
  title: 'Best frontend framework?',
  isHidden: false,
  resultPolicy: ResultPolicy.ALWAYS,
  deadline: FUTURE,
  finalOptionId: null,
  isOpen: true,
  now: NOW,
};

const FAKE_DETAIL = { id: POLL_ID, myVote: OPT_1 } as unknown as PollDetail;

describe('VotingService (Unit)', () => {
  let getPollDetailSpy: jest.SpyInstance;

  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    getPollDetailSpy = jest.spyOn(PollService, 'getPollDetail').mockResolvedValue(FAKE_DETAIL);
  });

  afterEach(() => {
    getPollDetailSpy.mockRestore();
  });

  describe('castVote', () => {
    it('casts a vote atomically, increments tally, notifies creator, and returns poll detail (Normal)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([LOCKED_OPEN_POLL]);
      mockPrisma.vote.create.mockResolvedValueOnce({ id: VOTE_ID, user: { username: 'bob' } });
      mockPrisma.pollOption.update.mockResolvedValueOnce({ id: OPT_1 });

      const result = await VotingService.castVote(POLL_ID, VOTER, OPT_1);

      expect(mockPrisma.pollOption.update).toHaveBeenCalledWith({
        where: { id_pollId: { id: OPT_1, pollId: POLL_ID } },
        data: { voteCount: { increment: 1 } },
        select: { id: true },
      });
      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: CREATOR_ID,
          actorId: VOTER.id,
          pollId: POLL_ID,
          type: 'NEW_VOTE',
        }),
      );
      expect(result).toEqual({ voteId: VOTE_ID, optionId: OPT_1, poll: FAKE_DETAIL });
    });

    it('rejects when poll is closed or missing (Error)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...LOCKED_OPEN_POLL, isOpen: false }]);
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_1)).rejects.toMatchObject({
        status: 409,
        code: 'POLL_CLOSED',
      });

      mockPrisma.$queryRaw.mockResolvedValueOnce([]);
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_1)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });
    });

    it('maps P2002 to ALREADY_VOTED, P2003 to INVALID_OPTION or UNAUTHORIZED, and rethrows unknown (Error)', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([LOCKED_OPEN_POLL]);

      mockPrisma.vote.create.mockRejectedValueOnce(makePrismaError('P2002'));
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_1)).rejects.toMatchObject({
        status: 409,
        code: 'ALREADY_VOTED',
      });

      mockPrisma.vote.create.mockRejectedValueOnce(
        makePrismaError('P2003', { field_name: 'votes_option_id_poll_id_fkey' }),
      );
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_2)).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_OPTION',
      });

      mockPrisma.vote.create.mockRejectedValueOnce(
        makePrismaError('P2003', { field_name: 'votes_user_id_fkey' }),
      );
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_1)).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHORIZED',
      });

      mockPrisma.vote.create.mockRejectedValueOnce(new Error('db crash'));
      await expect(VotingService.castVote(POLL_ID, VOTER, OPT_1)).rejects.toThrow('db crash');
    });
  });

  describe('changeVote', () => {
    it('moves vote from old option to new option atomically without changing total voters (Normal)', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([LOCKED_OPEN_POLL])
        .mockResolvedValueOnce([{ id: VOTE_ID, optionId: OPT_1 }])
        .mockResolvedValueOnce([{ id: OPT_1 }, { id: OPT_2 }]);
      mockPrisma.vote.update.mockResolvedValueOnce({ id: VOTE_ID });
      mockPrisma.pollOption.update.mockResolvedValue({ id: OPT_2 });

      const result = await VotingService.changeVote(POLL_ID, VOTER, OPT_2);

      expect(mockPrisma.vote.update).toHaveBeenCalledWith({
        where: { id: VOTE_ID },
        data: { optionId: OPT_2 },
        select: { id: true },
      });
      expect(mockPrisma.pollOption.update).toHaveBeenNthCalledWith(1, {
        where: { id: OPT_1 },
        data: { voteCount: { decrement: 1 } },
        select: { id: true },
      });
      expect(mockPrisma.pollOption.update).toHaveBeenNthCalledWith(2, {
        where: { id: OPT_2 },
        data: { voteCount: { increment: 1 } },
        select: { id: true },
      });
      expect(result.voteId).toBe(VOTE_ID);
      expect(result.optionId).toBe(OPT_2);
    });

    it('is a no-op when changing to the same option (BVA)', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([LOCKED_OPEN_POLL])
        .mockResolvedValueOnce([{ id: VOTE_ID, optionId: OPT_1 }]);

      const result = await VotingService.changeVote(POLL_ID, VOTER, OPT_1);
      expect(mockPrisma.vote.update).not.toHaveBeenCalled();
      expect(mockPrisma.pollOption.update).not.toHaveBeenCalled();
      expect(result.voteId).toBe(VOTE_ID);
    });

    it('rejects when poll is closed, user has no vote, or target option invalid (Error)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ ...LOCKED_OPEN_POLL, isOpen: false }]);
      await expect(VotingService.changeVote(POLL_ID, VOTER, OPT_2)).rejects.toMatchObject({
        status: 409,
        code: 'POLL_CLOSED',
      });

      mockPrisma.$queryRaw
        .mockResolvedValueOnce([LOCKED_OPEN_POLL])
        .mockResolvedValueOnce([]);
      await expect(VotingService.changeVote(POLL_ID, VOTER, OPT_2)).rejects.toMatchObject({
        status: 404,
        code: 'NO_EXISTING_VOTE',
      });

      mockPrisma.$queryRaw
        .mockResolvedValueOnce([LOCKED_OPEN_POLL])
        .mockResolvedValueOnce([{ id: VOTE_ID, optionId: OPT_1 }])
        .mockResolvedValueOnce([{ id: OPT_1 }]);
      await expect(VotingService.changeVote(POLL_ID, VOTER, OPT_2)).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_OPTION',
      });
    });
  });
});
