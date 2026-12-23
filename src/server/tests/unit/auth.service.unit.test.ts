import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createMockPrisma, makePrismaError, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

jest.mock('bcryptjs', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

import { AuthService, toPublicUser } from '../../src/services/auth.service';
import { env } from '../../src/config/env';

const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;

const BASE_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'alice_dev',
  email: 'alice@example.com',
  displayName: 'Alice',
  bio: 'Decision maker',
  avatarUrl: 'https://example.com/alice.png',
  role: 'USER' as const,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

describe('AuthService (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
  });

  describe('toPublicUser & signToken', () => {
    it('strips extra fields such as passwordHash and signs valid HS256 JWT', () => {
      const pub = toPublicUser({ ...BASE_USER, passwordHash: 'secret-hash' } as unknown as typeof BASE_USER);
      expect(pub).toEqual(BASE_USER);
      expect((pub as unknown as Record<string, unknown>).passwordHash).toBeUndefined();

      const token = AuthService.signToken({ id: BASE_USER.id, role: 'ADMIN' });
      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as {
        sub: string;
        role: string;
      };
      expect(decoded.sub).toBe(BASE_USER.id);
      expect(decoded.role).toBe('ADMIN');
    });
  });

  describe('register', () => {
    it('registers a new user, hashes password, returns token without passwordHash (Normal)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      (mockedBcrypt.hash as jest.Mock).mockResolvedValue('$2a$10$hashed');
      mockPrisma.user.create.mockResolvedValue(BASE_USER);

      const result = await AuthService.register({
        username: 'alice_dev',
        email: 'alice@example.com',
        password: 'Password123',
        displayName: 'Alice',
      });

      expect(mockedBcrypt.hash).toHaveBeenCalledWith('Password123', 10);
      expect(result.user).toEqual(BASE_USER);
      expect((result.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
      expect(typeof result.token).toBe('string');
    });

    it('defaults displayName to null when omitted (BVA)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      (mockedBcrypt.hash as jest.Mock).mockResolvedValue('$2a$10$hashed');
      mockPrisma.user.create.mockResolvedValue({ ...BASE_USER, displayName: null });

      const result = await AuthService.register({
        username: 'bob',
        email: 'bob@example.com',
        password: 'Password1',
      });

      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ displayName: null, role: 'USER' }),
        }),
      );
      expect(result.user.displayName).toBeNull();
    });

    it('rejects duplicate email case-insensitively with 409 ACCOUNT_EXISTS (Error)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({
        email: 'ALICE@example.com',
        username: 'someone_else',
      });

      await expect(
        AuthService.register({
          username: 'new_user',
          email: 'alice@example.com',
          password: 'Password123',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'ACCOUNT_EXISTS' });
    });

    it('rejects duplicate username with 409 ACCOUNT_EXISTS (Error)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({
        email: 'other@example.com',
        username: 'alice_dev',
      });

      await expect(
        AuthService.register({
          username: 'alice_dev',
          email: 'new@example.com',
          password: 'Password123',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'ACCOUNT_EXISTS' });
    });

    it('maps Prisma race-condition P2002 to 409 ACCOUNT_EXISTS and rethrows unknown errors (Error)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      (mockedBcrypt.hash as jest.Mock).mockResolvedValue('$2a$10$hashed');
      mockPrisma.user.create.mockRejectedValueOnce(makePrismaError('P2002'));

      await expect(
        AuthService.register({
          username: 'race_user',
          email: 'race@example.com',
          password: 'Password123',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'ACCOUNT_EXISTS' });

      const genericErr = new Error('DB down');
      mockPrisma.user.create.mockRejectedValueOnce(genericErr);
      await expect(
        AuthService.register({
          username: 'race_user',
          email: 'race@example.com',
          password: 'Password123',
        }),
      ).rejects.toThrow('DB down');
    });
  });

  describe('login', () => {
    it('returns token and public user without passwordHash for valid credentials (Normal)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({ ...BASE_USER, passwordHash: 'stored-hash' });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      const res = await AuthService.login({ email: 'alice@example.com', password: 'Password123' });

      expect(res.user).toEqual(BASE_USER);
      expect((res.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
      expect(res.token).toBeTruthy();
    });

    it('throws 401 INVALID_CREDENTIALS when user not found (Error)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);

      await expect(
        AuthService.login({ email: 'missing@example.com', password: 'Password123' }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    });

    it('throws 401 INVALID_CREDENTIALS when password does not match (Error)', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({ ...BASE_USER, passwordHash: 'stored-hash' });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        AuthService.login({ email: 'alice@example.com', password: 'WrongPassword1' }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    });
  });

  describe('getMe', () => {
    it('returns public user profile (Normal)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(BASE_USER);
      const user = await AuthService.getMe(BASE_USER.id);
      expect(user).toEqual(BASE_USER);
    });

    it('throws 401 UNAUTHORIZED when user no longer exists (Error)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(AuthService.getMe(BASE_USER.id)).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHORIZED',
      });
    });
  });

  describe('updateProfile', () => {
    it('updates provided profile fields including nullable clears (Normal & BVA)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: BASE_USER.id });
      mockPrisma.user.update.mockResolvedValue({
        ...BASE_USER,
        displayName: 'Alice Updated',
        bio: null,
        avatarUrl: null,
      });

      const updated = await AuthService.updateProfile(BASE_USER.id, {
        displayName: 'Alice Updated',
        bio: null,
        avatarUrl: null,
      });

      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: BASE_USER.id },
          data: { displayName: 'Alice Updated', bio: null, avatarUrl: null },
        }),
      );
      expect(updated.displayName).toBe('Alice Updated');
      expect(updated.bio).toBeNull();
    });

    it('throws 401 when user does not exist (Error)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(
        AuthService.updateProfile(BASE_USER.id, { displayName: 'Ghost' }),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    });
  });

  describe('changePassword', () => {
    it('verifies current password and saves new bcrypt hash (Normal)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: BASE_USER.id, passwordHash: 'old-hash' });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);
      (mockedBcrypt.hash as jest.Mock).mockResolvedValue('new-hash');
      mockPrisma.user.update.mockResolvedValue({});

      await AuthService.changePassword(BASE_USER.id, 'OldPass123', 'NewPass456');

      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: BASE_USER.id },
        data: { passwordHash: 'new-hash' },
      });
    });

    it('throws 401 when user missing or current password wrong (Error)', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        AuthService.changePassword(BASE_USER.id, 'OldPass123', 'NewPass456'),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });

      mockPrisma.user.findUnique.mockResolvedValueOnce({ id: BASE_USER.id, passwordHash: 'old-hash' });
      (mockedBcrypt.compare as jest.Mock).mockResolvedValueOnce(false);
      await expect(
        AuthService.changePassword(BASE_USER.id, 'WrongPass1', 'NewPass456'),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    });
  });
});
