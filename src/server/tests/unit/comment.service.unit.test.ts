import { PollStatus, ResultPolicy } from '@prisma/client';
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

import { CommentService } from '../../src/services/comment.service';
import { NotificationService } from '../../src/services/notification.service';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-06-10T12:00:00.000Z');
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const CREATOR = { id: '00000000-0000-4000-8000-000000000001', role: 'USER' as const };
const AUTHOR = { id: '00000000-0000-4000-8000-000000000002', role: 'USER' as const };
const OTHER = { id: '00000000-0000-4000-8000-000000000003', role: 'USER' as const };
const ADMIN = { id: '00000000-0000-4000-8000-000000000099', role: 'ADMIN' as const };
const OPT_1 = '00000000-0000-4000-8000-000000000101';
const C1 = '00000000-0000-4000-8000-000000000301';
const C2 = '00000000-0000-4000-8000-000000000302';
const C3 = '00000000-0000-4000-8000-000000000303';

function makeCommentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: C1,
    userId: AUTHOR.id,
    parentId: null,
    content: 'Great trade-off analysis.',
    upvoteCount: 2,
    isDeleted: false,
    isHidden: false,
    createdAt: NOW,
    user: { id: AUTHOR.id, username: 'bob', displayName: 'Bob' },
    option: { id: OPT_1, text: 'PostgreSQL' },
    upvotes: [{ userId: AUTHOR.id }],
    ...overrides,
  };
}

describe('CommentService (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    mockPrisma.$queryRaw.mockResolvedValue([{ now: NOW }]);
  });

  describe('listComments', () => {
    it('builds nested tree with verified voter badges, deleted placeholder, and skips hidden comments (Normal & BVA)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValue({
        creatorId: CREATOR.id,
        isHidden: false,
        resultPolicy: ResultPolicy.ALWAYS,
        status: PollStatus.ACTIVE,
        deadline: FUTURE,
        votes: [],
      });
      mockPrisma.comment.findMany.mockResolvedValue([
        makeCommentRow({ id: C1, parentId: null, isDeleted: true }),
        makeCommentRow({ id: C2, parentId: C1, isHidden: true, createdAt: new Date(NOW.getTime() + 1000) }),
        makeCommentRow({ id: C3, parentId: C2, userId: OTHER.id, upvotes: [], createdAt: new Date(NOW.getTime() + 2000) }),
      ]);
      mockPrisma.vote.findMany.mockResolvedValue([
        { userId: OTHER.id, option: { id: OPT_1, text: 'PostgreSQL' } },
      ]);

      const tree = await CommentService.listComments(POLL_ID, AUTHOR);

      expect(tree).toHaveLength(1);
      expect(tree[0].isDeleted).toBe(true);
      expect(tree[0].content).toBe('[deleted]');
      expect(tree[0].replies).toHaveLength(1);
      expect(tree[0].replies[0].id).toBe(C3);
      expect(tree[0].replies[0].voterBadge).toEqual({ optionId: OPT_1, optionText: 'PostgreSQL' });
      expect(tree[0].replies[0].upvotedByMe).toBe(false);
    });

    it('hides voter badges when resultPolicy hides results and rejects missing/hidden poll (Error)', async () => {
      mockPrisma.poll.findUnique.mockResolvedValueOnce({
        creatorId: CREATOR.id,
        isHidden: false,
        resultPolicy: ResultPolicy.AFTER_CLOSE,
        status: PollStatus.ACTIVE,
        deadline: FUTURE,
        votes: [],
      });
      mockPrisma.comment.findMany.mockResolvedValueOnce([makeCommentRow()]);

      const tree = await CommentService.listComments(POLL_ID, OTHER);
      expect(mockPrisma.vote.findMany).not.toHaveBeenCalled();
      expect(tree[0].voterBadge).toBeNull();

      mockPrisma.poll.findUnique.mockResolvedValueOnce(null);
      await expect(CommentService.listComments(POLL_ID, OTHER)).rejects.toMatchObject({
        status: 404,
        code: 'POLL_NOT_FOUND',
      });
    });
  });

  describe('createComment', () => {
    const lockedPoll = {
      id: POLL_ID,
      creatorId: CREATOR.id,
      title: 'Best database?',
      isHidden: false,
      resultPolicy: ResultPolicy.ALWAYS,
      deadline: FUTURE,
      finalOptionId: null,
      isOpen: true,
      now: NOW,
    };

    it('rejects profanity before touching database (Error)', async () => {
      await expect(
        CommentService.createComment(POLL_ID, AUTHOR, { content: 'This is bullshit' }),
      ).rejects.toMatchObject({ status: 400, code: 'INAPPROPRIATE_CONTENT' });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates root comment with option tag, attaches voter badge, and notifies poll creator (Normal)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedPoll]);
      mockPrisma.pollOption.findFirst.mockResolvedValueOnce({ id: OPT_1 });
      mockPrisma.comment.create.mockResolvedValueOnce(makeCommentRow());
      mockPrisma.vote.findUnique.mockResolvedValueOnce({ option: { id: OPT_1, text: 'PostgreSQL' } });

      const node = await CommentService.createComment(POLL_ID, AUTHOR, {
        content: 'Great trade-off analysis.',
        optionId: OPT_1,
      });

      expect(node.voterBadge).toEqual({ optionId: OPT_1, optionText: 'PostgreSQL' });
      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: CREATOR.id,
          type: 'NEW_COMMENT',
          pollId: POLL_ID,
        }),
      );
    });

    it('creates reply and notifies both parent author and creator when different (Normal)', async () => {
      mockPrisma.$queryRaw
        .mockResolvedValueOnce([lockedPoll])
        .mockResolvedValueOnce([{ userId: OTHER.id, available: true }]);
      mockPrisma.comment.create.mockResolvedValueOnce(makeCommentRow({ id: C2, parentId: C1 }));
      mockPrisma.vote.findUnique.mockResolvedValueOnce(null);

      await CommentService.createComment(POLL_ID, AUTHOR, {
        content: 'I agree with your point.',
        parentId: C1,
      });

      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({ recipientId: OTHER.id, type: 'COMMENT_REPLY' }),
      );
      expect(NotificationService.notify).toHaveBeenCalledWith(
        expect.objectContaining({ recipientId: CREATOR.id, type: 'NEW_COMMENT' }),
      );
    });

    it('rejects invalid option, unavailable parent, or missing user FK (Error)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedPoll]);
      mockPrisma.pollOption.findFirst.mockResolvedValueOnce(null);
      await expect(
        CommentService.createComment(POLL_ID, AUTHOR, { content: 'Valid text', optionId: OPT_1 }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OPTION' });

      mockPrisma.$queryRaw
        .mockResolvedValueOnce([lockedPoll])
        .mockResolvedValueOnce([{ userId: OTHER.id, available: false }]);
      await expect(
        CommentService.createComment(POLL_ID, AUTHOR, { content: 'Reply', parentId: C1 }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_PARENT' });

      mockPrisma.$queryRaw.mockResolvedValueOnce([lockedPoll]);
      mockPrisma.comment.create.mockRejectedValueOnce(makePrismaError('P2003'));
      await expect(
        CommentService.createComment(POLL_ID, AUTHOR, { content: 'Valid text' }),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    });
  });

  describe('deleteComment', () => {
    it('soft deletes for owner or admin; rejects non-owner or hidden/missing comment', async () => {
      mockPrisma.comment.findUnique.mockResolvedValueOnce(null);
      await expect(CommentService.deleteComment(C1, AUTHOR)).rejects.toMatchObject({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
      });

      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        userId: AUTHOR.id,
        isHidden: true,
        poll: { isHidden: false, creatorId: CREATOR.id },
      });
      await expect(CommentService.deleteComment(C1, OTHER)).rejects.toMatchObject({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
      });

      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        userId: AUTHOR.id,
        isHidden: false,
        poll: { isHidden: false, creatorId: CREATOR.id },
      });
      await expect(CommentService.deleteComment(C1, OTHER)).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });

      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        userId: AUTHOR.id,
        isHidden: false,
        poll: { isHidden: false, creatorId: CREATOR.id },
      });
      mockPrisma.comment.updateMany.mockResolvedValueOnce({ count: 1 });
      await CommentService.deleteComment(C1, ADMIN);
      expect(mockPrisma.comment.updateMany).toHaveBeenCalledWith({
        where: { id: C1, isDeleted: false },
        data: { isDeleted: true },
      });
    });
  });

  describe('toggleUpvote', () => {
    it('adds upvote when not yet upvoted and removes when already upvoted (Normal)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { available: true, isHidden: false, creatorId: CREATOR.id },
      ]);
      mockPrisma.commentUpvote.deleteMany.mockResolvedValueOnce({ count: 0 });
      mockPrisma.commentUpvote.create.mockResolvedValueOnce({});
      mockPrisma.comment.update.mockResolvedValueOnce({ upvoteCount: 3 });

      const added = await CommentService.toggleUpvote(C1, AUTHOR);
      expect(added).toEqual({ upvoteCount: 3, upvotedByMe: true });

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { available: true, isHidden: false, creatorId: CREATOR.id },
      ]);
      mockPrisma.commentUpvote.deleteMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.comment.update.mockResolvedValueOnce({ upvoteCount: 2 });

      const removed = await CommentService.toggleUpvote(C1, AUTHOR);
      expect(removed).toEqual({ upvoteCount: 2, upvotedByMe: false });
    });

    it('throws 404 when comment unavailable and maps P2003 to 401 (Error)', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);
      await expect(CommentService.toggleUpvote(C1, AUTHOR)).rejects.toMatchObject({
        status: 404,
        code: 'COMMENT_NOT_FOUND',
      });

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { available: true, isHidden: false, creatorId: CREATOR.id },
      ]);
      mockPrisma.commentUpvote.deleteMany.mockResolvedValueOnce({ count: 0 });
      mockPrisma.commentUpvote.create.mockRejectedValueOnce(makePrismaError('P2003'));
      await expect(CommentService.toggleUpvote(C1, AUTHOR)).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHORIZED',
      });
    });
  });
});
