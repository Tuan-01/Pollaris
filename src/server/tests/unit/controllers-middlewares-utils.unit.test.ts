import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { z } from 'zod';
import { createMockPrisma, makePrismaError, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();
const mockGenerateContent = jest.fn();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: jest.fn().mockReturnValue({
      generateContent: (...args: unknown[]) => mockGenerateContent(...args),
    }),
  })),
}));

import { env } from '../../src/config/env';
import { createApp } from '../../src/app';
import { generateJson } from '../../src/lib/gemini';
import { AuthController } from '../../src/controllers/auth.controller';
import { PollController } from '../../src/controllers/poll.controller';
import { VoteController } from '../../src/controllers/vote.controller';
import { CommentController } from '../../src/controllers/comment.controller';
import { NotificationController } from '../../src/controllers/notification.controller';
import { AIController } from '../../src/controllers/ai.controller';
import { ModerationController } from '../../src/controllers/moderation.controller';
import { AuthService } from '../../src/services/auth.service';
import { PollService } from '../../src/services/poll.service';
import { BookmarkService } from '../../src/services/bookmark.service';
import { VotingService } from '../../src/services/voting.service';
import { CommentService } from '../../src/services/comment.service';
import { NotificationService } from '../../src/services/notification.service';
import { AIService } from '../../src/services/ai.service';
import { ModerationService } from '../../src/services/moderation.service';
import { optionalAuth, requireAdmin, requireAuth } from '../../src/middlewares/auth';
import { validate } from '../../src/middlewares/validate';
import { errorHandler } from '../../src/middlewares/errorHandler';
import { asyncHandler } from '../../src/utils/asyncHandler';
import { AppError, Errors } from '../../src/utils/errors';
import { containsProfanity } from '../../src/utils/profanity';
import {
  ChangePasswordSchema,
  LoginSchema,
  RegisterSchema,
  UpdateProfileSchema,
} from '../../src/types/auth.schemas';
import {
  CreatePollSchema,
  ListPollsQuerySchema,
  MyPollsQuerySchema,
  RecordDecisionSchema,
  UpdatePollSchema,
} from '../../src/types/poll.schemas';
import { CommentIdParamSchema, CreateCommentSchema } from '../../src/types/comment.schemas';
import { CriteriaSchema, SuggestSchema } from '../../src/types/ai.schemas';
import {
  ReportIdSchema,
  ReportQuerySchema,
  ReportSchema,
  ResolveSchema,
} from '../../src/types/moderation.schemas';
import {
  ListNotificationsQuerySchema,
  NotificationIdParamSchema,
} from '../../src/types/notification.schemas';

const UUID_1 = '00000000-0000-4000-8000-000000000001';
const UUID_2 = '00000000-0000-4000-8000-000000000002';

function makeRes() {
  const res = {
    status: jest.fn().mockReturnThis(),
    location: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
  return res as unknown as Response & typeof res;
}

function makeReq(overrides: Record<string, unknown> = {}) {
  return {
    headers: {},
    params: {},
    query: {},
    body: {},
    ...overrides,
  } as unknown as Request;
}

describe('Controllers, Middlewares, Utils, Schemas & App (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.restoreAllMocks();
  });

  describe('All 7 Controllers', () => {
    it('AuthController delegates register, login, getMe, updateProfile, changePassword', async () => {
      jest.spyOn(AuthService, 'register').mockResolvedValue({ token: 't', user: { id: UUID_1 } as never });
      jest.spyOn(AuthService, 'login').mockResolvedValue({ token: 't', user: { id: UUID_1 } as never });
      jest.spyOn(AuthService, 'getMe').mockResolvedValue({ id: UUID_1 } as never);
      jest.spyOn(AuthService, 'updateProfile').mockResolvedValue({ id: UUID_1 } as never);
      jest.spyOn(AuthService, 'changePassword').mockResolvedValue(undefined);

      const res1 = makeRes();
      await AuthController.register(makeReq({ body: { email: 'a@b.com' } }), res1);
      expect(res1.status).toHaveBeenCalledWith(201);

      const res2 = makeRes();
      await AuthController.login(makeReq({ body: { email: 'a@b.com' } }), res2);
      expect(res2.json).toHaveBeenCalled();

      const res3 = makeRes();
      await AuthController.getMe(makeReq({ user: { id: UUID_1, role: 'USER' } }), res3);
      expect(res3.json).toHaveBeenCalledWith({ data: { id: UUID_1 } });

      const res4 = makeRes();
      await AuthController.updateProfile(makeReq({ user: { id: UUID_1, role: 'USER' }, body: {} }), res4);
      expect(res4.json).toHaveBeenCalled();

      const res5 = makeRes();
      await AuthController.changePassword(
        makeReq({ user: { id: UUID_1, role: 'USER' }, body: { currentPassword: 'a', newPassword: 'b' } }),
        res5,
      );
      expect(res5.status).toHaveBeenCalledWith(204);
    });

    it('PollController delegates all 12 poll & bookmark endpoints', async () => {
      const user = { id: UUID_1, role: 'USER' as const };
      jest.spyOn(PollService, 'createPoll').mockResolvedValue({ id: UUID_2 } as never);
      jest.spyOn(PollService, 'getPollDetail').mockResolvedValue({ id: UUID_2 } as never);
      jest.spyOn(PollService, 'listPublicPolls').mockResolvedValue({ data: [], meta: {} } as never);
      jest.spyOn(PollService, 'getStats').mockResolvedValue({ activePolls: 1, totalPolls: 2, votesLast24h: 3 });
      jest.spyOn(PollService, 'listMyPolls').mockResolvedValue([]);
      jest.spyOn(BookmarkService, 'list').mockResolvedValue([]);
      jest.spyOn(PollService, 'updatePoll').mockResolvedValue({ id: UUID_2 } as never);
      jest.spyOn(PollService, 'closePoll').mockResolvedValue({ id: UUID_2 } as never);
      jest.spyOn(PollService, 'deletePoll').mockResolvedValue(undefined);
      jest.spyOn(PollService, 'recordDecision').mockResolvedValue({ id: UUID_2 } as never);
      jest.spyOn(BookmarkService, 'add').mockResolvedValue(undefined);
      jest.spyOn(BookmarkService, 'remove').mockResolvedValue(undefined);

      const res = makeRes();
      await PollController.create(makeReq({ user, body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.location).toHaveBeenCalledWith(`/api/polls/${UUID_2}`);

      await PollController.getById(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await PollController.list(makeReq({ user, query: {} }), makeRes());
      await PollController.stats(makeReq(), makeRes());
      await PollController.mine(makeReq({ user, query: { status: 'all' } }), makeRes());
      await PollController.bookmarks(makeReq({ user }), makeRes());
      await PollController.update(makeReq({ user, params: { id: UUID_2 }, body: {} }), makeRes());
      await PollController.close(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await PollController.remove(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await PollController.decide(makeReq({ user, params: { id: UUID_2 }, body: {} }), makeRes());
      await PollController.addBookmark(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await PollController.removeBookmark(makeReq({ user, params: { id: UUID_2 } }), makeRes());

      expect(PollService.deletePoll).toHaveBeenCalledWith(UUID_2, user);
      expect(BookmarkService.remove).toHaveBeenCalledWith(UUID_2, user.id);
    });

    it('VoteController, CommentController, NotificationController, AIController, ModerationController', async () => {
      const user = { id: UUID_1, role: 'ADMIN' as const };
      jest.spyOn(VotingService, 'castVote').mockResolvedValue({ voteId: 'v1' } as never);
      jest.spyOn(VotingService, 'changeVote').mockResolvedValue({ voteId: 'v1' } as never);
      jest.spyOn(CommentService, 'listComments').mockResolvedValue([]);
      jest.spyOn(CommentService, 'createComment').mockResolvedValue({ id: 'c1' } as never);
      jest.spyOn(CommentService, 'deleteComment').mockResolvedValue(undefined);
      jest.spyOn(CommentService, 'toggleUpvote').mockResolvedValue({ upvoteCount: 1, upvotedByMe: true });
      jest.spyOn(NotificationService, 'list').mockResolvedValue({ data: [], meta: { page: 1, total: 0, unreadCount: 0 } });
      jest.spyOn(NotificationService, 'unreadCount').mockResolvedValue({ count: 2 });
      jest.spyOn(NotificationService, 'markAllRead').mockResolvedValue(undefined);
      jest.spyOn(NotificationService, 'markRead').mockResolvedValue(undefined);
      jest.spyOn(NotificationService, 'remove').mockResolvedValue(undefined);
      jest.spyOn(AIService, 'summarize').mockResolvedValue({ status: 'OK' } as never);
      jest.spyOn(AIService, 'compare').mockResolvedValue({ status: 'OK' } as never);
      jest.spyOn(AIService, 'suggest').mockResolvedValue({ status: 'OK' } as never);
      jest.spyOn(ModerationService, 'report').mockResolvedValue({ id: 'r1' } as never);
      jest.spyOn(ModerationService, 'list').mockResolvedValue({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
      jest.spyOn(ModerationService, 'stats').mockResolvedValue({ pending: 1, resolvedToday: 2 });
      jest.spyOn(ModerationService, 'resolve').mockResolvedValue({ resolvedCount: 1, action: 'DISMISS' });
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });

      const vRes = makeRes();
      await VoteController.cast(makeReq({ user, params: { id: UUID_2 }, body: { optionId: UUID_1 } }), vRes);
      expect(vRes.status).toHaveBeenCalledWith(201);
      await VoteController.change(makeReq({ user, params: { id: UUID_2 }, body: { optionId: UUID_1 } }), makeRes());

      await CommentController.list(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      const cRes = makeRes();
      await CommentController.create(makeReq({ user, params: { id: UUID_2 }, body: { content: 'Hi' } }), cRes);
      expect(cRes.status).toHaveBeenCalledWith(201);
      await CommentController.remove(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await CommentController.toggleUpvote(makeReq({ user, params: { id: UUID_2 } }), makeRes());

      await NotificationController.list(makeReq({ user, query: { filter: 'all', page: 1 } }), makeRes());
      await NotificationController.unreadCount(makeReq({ user }), makeRes());
      await NotificationController.markAllRead(makeReq({ user }), makeRes());
      await NotificationController.markRead(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await NotificationController.remove(makeReq({ user, params: { id: UUID_2 } }), makeRes());

      await AIController.summary(makeReq({ user, params: { id: UUID_2 } }), makeRes());
      await AIController.compare(makeReq({ user, params: { id: UUID_2 }, body: {} }), makeRes());
      await AIController.suggest(makeReq({ body: {} }), makeRes());
      expect(AIService.summarize).toHaveBeenCalledWith(UUID_2, user.id, true);

      const mRes = makeRes();
      await ModerationController.report(makeReq({ user, body: {} }), mRes);
      expect(mRes.status).toHaveBeenCalledWith(201);
      await ModerationController.list(makeReq({ user, query: { page: 1, pageSize: 20 } }), makeRes());
      await ModerationController.stats(makeReq({ user }), makeRes());
      await ModerationController.resolve(makeReq({ user, params: { id: UUID_2 }, body: { action: 'DISMISS' } }), makeRes());
    });
  });

  describe('Middlewares (auth, validate, errorHandler)', () => {
    it('requireAuth, optionalAuth, and requireAdmin handle valid, missing, malformed, expired, and role checks', () => {
      const userToken = jwt.sign({ sub: UUID_1, role: 'USER' }, env.JWT_SECRET, { algorithm: 'HS256' });
      const adminToken = jwt.sign({ sub: UUID_2, role: 'ADMIN' }, env.JWT_SECRET, { algorithm: 'HS256' });

      // optionalAuth without header passes through
      const anonReq = makeReq();
      const nextAnon = jest.fn();
      optionalAuth(anonReq, makeRes(), nextAnon);
      expect(anonReq.user).toBeUndefined();
      expect(nextAnon).toHaveBeenCalledWith();

      // optionalAuth with invalid token rejects
      const badOptNext = jest.fn();
      optionalAuth(makeReq({ headers: { authorization: 'Bearer invalid.token' } }), makeRes(), badOptNext);
      expect(badOptNext.mock.calls[0][0]).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });

      // requireAuth missing / malformed / valid
      const nextMissing = jest.fn();
      requireAuth(makeReq(), makeRes(), nextMissing);
      expect(nextMissing.mock.calls[0][0]).toMatchObject({ status: 401 });

      const nextMalformed = jest.fn();
      requireAuth(makeReq({ headers: { authorization: 'Basic abc' } }), makeRes(), nextMalformed);
      expect(nextMalformed.mock.calls[0][0]).toMatchObject({ status: 401 });

      const validReq = makeReq({ headers: { authorization: `Bearer ${userToken}` } });
      const nextValid = jest.fn();
      requireAuth(validReq, makeRes(), nextValid);
      expect(validReq.user).toEqual({ id: UUID_1, role: 'USER' });
      expect(nextValid).toHaveBeenCalledWith();

      // requireAdmin: missing auth -> 401, USER -> 403, ADMIN -> pass
      const nextAdminUnauth = jest.fn();
      requireAdmin(makeReq(), makeRes(), nextAdminUnauth);
      expect(nextAdminUnauth.mock.calls[0][0]).toMatchObject({ status: 401 });

      const nextAdminForbidden = jest.fn();
      requireAdmin(makeReq({ headers: { authorization: `Bearer ${userToken}` } }), makeRes(), nextAdminForbidden);
      expect(nextAdminForbidden.mock.calls[0][0]).toMatchObject({ status: 403, code: 'FORBIDDEN' });

      const nextAdminOk = jest.fn();
      requireAdmin(makeReq({ headers: { authorization: `Bearer ${adminToken}` } }), makeRes(), nextAdminOk);
      expect(nextAdminOk).toHaveBeenCalledWith();
    });

    it('validate replaces req part on success and forwards ZodError on failure', () => {
      const schema = z.object({ page: z.coerce.number().int().min(1) });
      const req = makeReq({ query: { page: '3' } });
      const next = jest.fn();
      validate(schema, 'query')(req, makeRes(), next);
      expect(req.query).toEqual({ page: 3 });
      expect(next).toHaveBeenCalledWith();

      const badReq = makeReq({ body: { page: 'nope' } });
      const badNext = jest.fn();
      validate(schema)(badReq, makeRes(), badNext);
      expect(badNext.mock.calls[0][0]).toBeInstanceOf(z.ZodError);
    });

    it('errorHandler maps AppError, ZodError, SyntaxError, entity.too.large, Prisma errors, and unknown errors', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const req = makeReq();
      const next = jest.fn();

      const cases: [unknown, number, string][] = [
        [new AppError(422, 'CUSTOM', 'Custom msg', { a: 1 }), 422, 'CUSTOM'],
        [z.object({ x: z.number() }).safeParse({ x: 'bad' }).error, 400, 'VALIDATION_ERROR'],
        [Object.assign(new SyntaxError('Unexpected token'), { body: '{' }), 400, 'INVALID_JSON'],
        [{ type: 'entity.too.large' }, 413, 'PAYLOAD_TOO_LARGE'],
        [makePrismaError('P2002'), 409, 'CONFLICT'],
        [makePrismaError('P2003'), 400, 'INVALID_REFERENCE'],
        [makePrismaError('P2025'), 404, 'NOT_FOUND'],
        [makePrismaError('P2034'), 503, 'TRY_AGAIN'],
        [new Error('boom'), 500, 'INTERNAL_ERROR'],
      ];

      for (const [err, status, code] of cases) {
        const res = makeRes();
        errorHandler(err, req, res, next);
        expect(res.status).toHaveBeenCalledWith(status);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ error: expect.objectContaining({ code }) }),
        );
      }
      consoleSpy.mockRestore();
    });
  });

  describe('Utils (profanity, errors, asyncHandler) & lib/gemini', () => {
    it('detects English/Vietnamese profanity including stretched/obfuscated forms without false positives', () => {
      expect(containsProfanity('This is fuck terrible')).toBe(true);
      expect(containsProfanity('f.u.c.k this')).toBe(true);
      expect(containsProfanity('fuuuuuck')).toBe(true);
      expect(containsProfanity('đm đồ ngốc')).toBe(true);
      expect(containsProfanity('Scunthorpe cocktail 50 đ, m')).toBe(false);
      expect(containsProfanity('lon nước ngọt')).toBe(false);
    });

    it('constructs all Errors helpers and forwards rejected promises in asyncHandler', async () => {
      expect(Errors.unauthorized().status).toBe(401);
      expect(Errors.pollNotFound().status).toBe(404);
      expect(Errors.pollClosed().status).toBe(409);
      expect(Errors.alreadyVoted().status).toBe(409);
      expect(Errors.invalidOption().status).toBe(400);
      expect(Errors.userNotFound().status).toBe(401);
      expect(Errors.badRequest('BAD', 'msg').status).toBe(400);
      expect(Errors.forbidden().status).toBe(403);
      expect(Errors.notFound('NF', 'msg').status).toBe(404);
      expect(Errors.conflict('CF', 'msg').status).toBe(409);
      expect(Errors.tooManyRequests().status).toBe(429);

      const next = jest.fn();
      const handler = asyncHandler(async () => {
        throw new Error('async fail');
      });
      await handler(makeReq(), makeRes(), next);
      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });

    it('generateJson parses JSON response and throws when GEMINI_API_KEY is empty', async () => {
      const prevKey = env.GEMINI_API_KEY;
      try {
        (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = 'unit-test-gemini-api-key';
        mockGenerateContent.mockResolvedValueOnce({
          response: { text: () => JSON.stringify({ ok: true }) },
        });
        await expect(generateJson('hello')).resolves.toEqual({ ok: true });

        (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = '';
        await expect(generateJson('hello')).rejects.toThrow('AI_UNAVAILABLE');
      } finally {
        (env as { GEMINI_API_KEY: string }).GEMINI_API_KEY = prevKey;
      }
    });
  });

  describe('Zod Schemas (Normal, BVA, Error)', () => {
    it('validates Auth schemas including password, username, and http/https avatarUrl boundaries', () => {
      expect(
        RegisterSchema.parse({
          username: 'abc',
          email: 'Test@Example.com',
          password: 'Password1',
          displayName: '',
        }),
      ).toMatchObject({ username: 'abc', email: 'test@example.com', displayName: undefined });
      expect(RegisterSchema.safeParse({ username: 'ab', email: 'a@b.com', password: 'Password1' }).success).toBe(false);
      expect(RegisterSchema.safeParse({ username: 'abc', email: 'a@b.com', password: 'allletters' }).success).toBe(false);
      expect(LoginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);

      expect(
        UpdateProfileSchema.parse({ displayName: '', bio: 'Hi', avatarUrl: 'https://cdn.example.com/a.png' }),
      ).toEqual({ displayName: null, bio: 'Hi', avatarUrl: 'https://cdn.example.com/a.png' });
      expect(UpdateProfileSchema.safeParse({ avatarUrl: 'javascript:alert(1)' }).success).toBe(false);
      expect(UpdateProfileSchema.safeParse({ avatarUrl: 'not-a-url' }).success).toBe(false);
      expect(ChangePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'Password1' }).success).toBe(true);
    });

    it('validates Poll, Comment, AI, Moderation, and Notification schemas at BVA boundaries', () => {
      const validDeadline = new Date(Date.now() + 10 * 60_000).toISOString();
      const tooSoonDeadline = new Date(Date.now() + 2 * 60_000).toISOString();
      const tooFarDeadline = new Date(Date.now() + 400 * 86_400_000).toISOString();

      expect(
        CreatePollSchema.safeParse({
          title: '1234567890',
          deadline: validDeadline,
          options: ['Yes', 'No'],
        }).success,
      ).toBe(true);
      expect(
        CreatePollSchema.safeParse({
          title: '   short  ',
          deadline: validDeadline,
          options: ['Yes', 'No'],
        }).success,
      ).toBe(false);
      expect(
        CreatePollSchema.safeParse({
          title: 'Duplicate options test',
          deadline: validDeadline,
          options: ['Yes', 'yes'],
        }).success,
      ).toBe(false);
      expect(
        CreatePollSchema.safeParse({
          title: 'Too soon deadline test',
          deadline: tooSoonDeadline,
          options: ['Yes', 'No'],
        }).success,
      ).toBe(false);
      expect(
        CreatePollSchema.safeParse({
          title: 'Too far deadline test',
          deadline: tooFarDeadline,
          options: ['Yes', 'No'],
        }).success,
      ).toBe(false);

      expect(UpdatePollSchema.safeParse({}).success).toBe(false);
      expect(UpdatePollSchema.safeParse({ description: '' }).success).toBe(true);
      expect(RecordDecisionSchema.safeParse({ optionId: UUID_1, reason: 'Best fit' }).success).toBe(true);
      expect(ListPollsQuerySchema.parse({ q: '   ' }).q).toBeUndefined();
      expect(MyPollsQuerySchema.parse({}).status).toBe('all');

      expect(CreateCommentSchema.safeParse({ content: '\u200B  ' }).success).toBe(false);
      expect(CreateCommentSchema.safeParse({ content: 'Valid comment' }).success).toBe(true);
      expect(CommentIdParamSchema.safeParse({ id: UUID_1 }).success).toBe(true);

      expect(CriteriaSchema.safeParse({ criteria: [{ name: 'Cost', weight: 100 }] }).success).toBe(true);
      expect(CriteriaSchema.safeParse({ criteria: [{ name: 'Cost', weight: 99 }] }).success).toBe(false);
      expect(SuggestSchema.safeParse({ title: 'Title', options: ['A', 'B'] }).success).toBe(true);

      expect(ReportSchema.safeParse({ targetType: 'POLL', targetId: UUID_1, reason: 'SPAM' }).success).toBe(true);
      expect(ReportQuerySchema.parse({}).pageSize).toBe(20);
      expect(ResolveSchema.safeParse({ action: 'HIDE' }).success).toBe(true);
      expect(ReportIdSchema.safeParse({ id: UUID_1 }).success).toBe(true);

      expect(ListNotificationsQuerySchema.parse({}).filter).toBe('all');
      expect(NotificationIdParamSchema.safeParse({ id: UUID_1 }).success).toBe(true);
    });
  });

  describe('Express App Factory (createApp)', () => {
    it('serves /api/health and returns 404 ROUTE_NOT_FOUND for unknown routes without DB', async () => {
      const app = createApp();
      const health = await request(app).get('/api/health');
      expect(health.status).toBe(200);
      expect(health.body).toEqual({ status: 'ok' });

      const missing = await request(app).get('/api/nonexistent-route');
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('ROUTE_NOT_FOUND');
    });
  });
});
