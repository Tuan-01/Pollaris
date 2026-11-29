/**
 * Development seed: three users and one open poll. Idempotent (upserts by fixed ids).
 * Passwords are placeholders — real hashing belongs to the Auth module.
 */
import { PrismaClient, PollCategory } from '@prisma/client';

const prisma = new PrismaClient();

const USERS = [
  { id: '00000000-0000-4000-8000-000000000001', username: 'alice', email: 'alice@example.com' },
  { id: '00000000-0000-4000-8000-000000000002', username: 'bob', email: 'bob@example.com' },
  { id: '00000000-0000-4000-8000-000000000003', username: 'carol', email: 'carol@example.com' },
];
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';

async function main() {
  for (const u of USERS) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: {},
      create: { ...u, passwordHash: 'seed-not-a-real-hash' },
    });
  }

  await prisma.poll.upsert({
    where: { id: POLL_ID },
    update: {},
    create: {
      id: POLL_ID,
      creatorId: USERS[0].id,
      title: 'Which language should I learn first for a backend job?',
      description: 'Budget: free resources only. Time: ~6 months.',
      category: PollCategory.TECHNOLOGY,
      deadline: new Date(Date.now() + 7 * 86_400_000),
      options: {
        create: [
          { text: 'TypeScript', order: 1 },
          { text: 'Python', order: 2 },
          { text: 'Java', order: 3 },
        ],
      },
    },
  });

  console.log('Seeded users:', USERS.map((u) => `${u.username}=${u.id}`).join(', '));
  console.log('Seeded poll:', POLL_ID);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
