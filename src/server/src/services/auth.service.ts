import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError, Errors } from '../utils/errors';
import type { LoginInput, RegisterInput, UpdateProfileInput } from '../types/auth.schemas';

const BCRYPT_SALT_ROUNDS = 10;

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  bio: true,
  avatarUrl: true,
  role: true,
  createdAt: true,
} as const;

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  createdAt: Date;
}

export interface AuthResult {
  token: string;
  user: PublicUser;
}

export function toPublicUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export const AuthService = {
  signToken(user: { id: string; role: 'USER' | 'ADMIN' }): string {
    return jwt.sign({ sub: user.id, role: user.role }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });
  },

  async register(input: RegisterInput): Promise<AuthResult> {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: input.email, mode: 'insensitive' } },
          { username: { equals: input.username, mode: 'insensitive' } },
        ],
      },
      select: { email: true, username: true },
    });

    if (existing) {
      if (existing.email.toLowerCase() === input.email.toLowerCase()) {
        throw Errors.conflict('ACCOUNT_EXISTS', 'An account with this email already exists');
      }
      throw Errors.conflict('ACCOUNT_EXISTS', 'This username is already taken');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    try {
      const created = await prisma.user.create({
        data: {
          username: input.username,
          email: input.email,
          passwordHash,
          displayName: input.displayName ?? null,
          role: 'USER',
        },
        select: PUBLIC_USER_SELECT,
      });

      const user = toPublicUser(created);
      const token = AuthService.signToken(user);
      return { token, user };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw Errors.conflict('ACCOUNT_EXISTS', 'An account with this email or username already exists');
      }
      throw err;
    }
  },

  async login(input: LoginInput): Promise<AuthResult> {
    const found = await prisma.user.findFirst({
      where: { email: { equals: input.email, mode: 'insensitive' } },
      select: {
        ...PUBLIC_USER_SELECT,
        passwordHash: true,
      },
    });

    if (!found) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const matches = await bcrypt.compare(input.password, found.passwordHash);
    if (!matches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const user = toPublicUser(found);
    const token = AuthService.signToken(user);
    return { token, user };
  },

  async getMe(userId: string): Promise<PublicUser> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: PUBLIC_USER_SELECT,
    });

    if (!user) {
      throw Errors.userNotFound();
    }

    return toPublicUser(user);
  },

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<PublicUser> {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existing) {
      throw Errors.userNotFound();
    }

    const data: Prisma.UserUpdateInput = {};
    if (input.displayName !== undefined) data.displayName = input.displayName;
    if (input.bio !== undefined) data.bio = input.bio;
    if (input.avatarUrl !== undefined) data.avatarUrl = input.avatarUrl;

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: PUBLIC_USER_SELECT,
    });

    return toPublicUser(updated);
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw Errors.userNotFound();
    }

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  },
};
