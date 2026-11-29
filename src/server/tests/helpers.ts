import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

export const app = createApp();
export { prisma };

export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE votes, poll_options, polls, users RESTART IDENTITY CASCADE');
}

export async function createUser(name = `u_${randomUUID().slice(0, 8)}`) {
  return prisma.user.create({
    data: { username: name, email: `${name}@test.local`, passwordHash: 'x' },
  });
}

export async function createUsers(n: number) {
  const data = Array.from({ length: n }, (_, i) => {
    const name = `bulk_${i}_${randomUUID().slice(0, 6)}`;
    return { id: randomUUID(), username: name, email: `${name}@test.local`, passwordHash: 'x' };
  });
  await prisma.user.createMany({ data });
  return data;
}

export function tokenFor(userId: string, role: 'USER' | 'ADMIN' = 'USER') {
  return jwt.sign({ sub: userId, role }, process.env.JWT_SECRET!, { algorithm: 'HS256', expiresIn: '1h' });
}

export const auth = (userId: string) => ({ Authorization: `Bearer ${tokenFor(userId)}` });

export const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

export function validPollBody(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Which laptop should I buy for university?',
    description: 'Budget around 20 million VND',
    category: 'TECHNOLOGY',
    deadline: inDays(3),
    options: ['MacBook Air M2', 'ThinkPad X1', 'Dell XPS 13'],
    ...overrides,
  };
}

/** Creates a poll through the API and returns its detail payload. */
export async function createPollViaApi(creatorId: string, overrides: Record<string, unknown> = {}) {
  const res = await request(app).post('/api/polls').set(auth(creatorId)).send(validPollBody(overrides));
  if (res.status !== 201) throw new Error(`createPollViaApi failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as {
    id: string;
    options: { id: string; text: string; order: number }[];
  };
}
