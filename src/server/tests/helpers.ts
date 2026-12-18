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

export const auth = (userId: string, role: 'USER' | 'ADMIN' = 'USER') => ({
  Authorization: `Bearer ${tokenFor(userId, role)}`,
});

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

/**
 * Lets the deadline pass without closing the poll. Uses the database clock, which is what the API trusts, with a
 * wide margin: the clock of a WSL or VM database can step back by a minute or more while a test runs.
 */
export async function expirePoll(pollId: string) {
  await prisma.$executeRaw`UPDATE polls SET deadline = now() - interval '1 hour' WHERE id = ${pollId}::uuid`;
}

/** Casts votes through the API, one new user per entry; each entry is an option index. */
export async function voteAs(poll: { id: string; options: { id: string }[] }, optionIndexes: number[]) {
  const voters = await createUsers(optionIndexes.length);
  for (const [i, voter] of voters.entries()) {
    const res = await request(app)
      .post(`/api/polls/${poll.id}/vote`)
      .set(auth(voter.id))
      .send({ optionId: poll.options[optionIndexes[i]].id });
    if (res.status !== 201) throw new Error(`voteAs failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return voters;
}

/** Fails unless every cached tally equals the number of stored votes; returns the number of votes. */
export async function assertTalliesMatchVotes(pollId: string) {
  const options = await prisma.pollOption.findMany({ where: { pollId }, include: { _count: { select: { votes: true } } } });
  for (const option of options) expect(option.voteCount).toBe(option._count.votes);
  return options.reduce((sum, option) => sum + option.voteCount, 0);
}

export const hidePoll = (pollId: string) => prisma.poll.update({ where: { id: pollId }, data: { isHidden: true } });

/**
 * Database time that ignores short forward spikes of the database clock (seen on WSL). Needed only where a test sets
 * a deadline close to the present; everything else can use expirePoll.
 */
export async function steadyDatabaseNow(): Promise<Date> {
  let offset = Infinity;
  for (let i = 0; i < 8; i++) {
    const [{ now }] = await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    offset = Math.min(offset, now.getTime() - performance.now());
    await new Promise((r) => setTimeout(r, 80));
  }
  return new Date(offset + performance.now());
}
