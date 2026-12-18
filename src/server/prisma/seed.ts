/**
 * Demo seed for PA5: four accounts, nine polls covering every category, votes and a threaded
 * discussion. Safe to run repeatedly and on a database that already holds real data:
 *   - every demo record has a fixed id (or a natural unique key), so nothing is duplicated;
 *   - records that already exist keep their content; only missing demo records are added;
 *   - tallies grow only by the votes actually inserted, so vote_count always equals COUNT(votes);
 *   - everything runs in one transaction, so a failed seed leaves the database unchanged.
 * Demo account passwords are restored to the documented values on every run.
 */
import {
  PollCategory,
  PollStatus,
  PollVisibility,
  Prisma,
  PrismaClient,
  ResultPolicy,
  Role,
} from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const BCRYPT_SALT_ROUNDS = 10;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Builds a fixed, valid v4-shaped UUID from a short hexadecimal suffix. */
const seedId = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

const USERS = {
  alice: {
    id: seedId('1'),
    email: 'alice@example.com',
    password: 'Password123!',
    role: Role.USER,
    displayName: 'Alice Nguyen',
    bio: 'First-year computer science student who asks the community before every big purchase.',
  },
  bob: {
    id: seedId('2'),
    email: 'bob@example.com',
    password: 'Password123!',
    role: Role.USER,
    displayName: 'Bob Tran',
    bio: 'Backend developer, weekend traveller and the one who always plans the group trips.',
  },
  carol: {
    id: seedId('3'),
    email: 'carol@example.com',
    password: 'Password123!',
    role: Role.USER,
    displayName: 'Carol Le',
    bio: 'Design student. Food lover, beginner badminton player, very careful with money.',
  },
  admin: {
    id: seedId('4'),
    email: 'admin@pollaris.app',
    password: 'Admin123!',
    role: Role.ADMIN,
    displayName: 'Pollaris Admin',
    bio: 'Keeps the Pollaris community friendly and on topic.',
  },
};

type Username = keyof typeof USERS;
const USERNAMES = Object.keys(USERS) as Username[];

interface SeedComment {
  /** Stable number within the poll; part of the comment id. Never renumber existing comments. */
  no: number;
  author: Username;
  hoursAfterPoll: number;
  content: string;
  /** Option tag, as a 1-based option order. */
  option?: number;
  /** Parent comment number; must be listed before the reply. */
  replyTo?: number;
}

interface SeedPoll {
  /** Hexadecimal id suffix: a1 … a9. */
  key: string;
  creator: Username;
  title: string;
  description: string;
  category: PollCategory;
  visibility?: PollVisibility;
  resultPolicy?: ResultPolicy;
  createdDaysAgo: number;
  /** Days from now; negative means the deadline has already passed. */
  deadlineInDays: number;
  /** Set when the creator closed the poll before its deadline. */
  closedDaysAgo?: number;
  decision?: { option: number; reason: string; daysAgo: number };
  options: string[];
  /** Chosen option (1-based order) per voter. */
  votes: Partial<Record<Username, number>>;
  comments?: SeedComment[];
}

const POLLS: SeedPoll[] = [
  {
    // Existing PA4 poll: the client links to this id (SEEDED_POLL_ID), so keep its id and options.
    key: 'a1',
    creator: 'alice',
    title: 'Which language should I learn first for a backend job?',
    description: 'Budget: free resources only. Time: ~6 months.',
    category: PollCategory.TECHNOLOGY,
    createdDaysAgo: 3,
    deadlineInDays: 21,
    options: ['TypeScript', 'Python', 'Java'],
    votes: { bob: 1, carol: 2, admin: 1 },
  },
  {
    key: 'a2',
    creator: 'alice',
    title: 'Which laptop should I buy for university?',
    description:
      'I start a computer science degree next month and need one laptop for four years. Budget is 20 million VND, ' +
      'slightly more if it is really worth it. I carry it to campus every day, run VS Code, Docker and a few ' +
      'browser tabs, and only play light games. Battery life and reliability matter more to me than looks.',
    category: PollCategory.TECHNOLOGY,
    createdDaysAgo: 5,
    deadlineInDays: 30,
    options: [
      'MacBook Air M2 (8 GB RAM)',
      'Lenovo ThinkPad T14 (used, 16 GB RAM)',
      'ASUS Vivobook 15 OLED (16 GB RAM)',
      'Acer Nitro 5 gaming laptop',
    ],
    votes: { alice: 2, bob: 2, carol: 1, admin: 3 },
    comments: [
      {
        no: 1,
        author: 'carol',
        hoursAfterPoll: 3,
        option: 1,
        content:
          'I have used the MacBook Air M2 for a year. The battery survives a full day of lectures without the ' +
          'charger and it is completely silent because there is no fan. The downside is the price: a new one is ' +
          'already above your 20 million budget.',
      },
      {
        no: 2,
        author: 'bob',
        hoursAfterPoll: 6,
        option: 2,
        content:
          'A used ThinkPad T14 costs around 12 to 14 million, so you would still have money left for a monitor. ' +
          'The keyboard is excellent for long coding sessions and spare parts are easy to find. Just check the ' +
          'battery health before you pay.',
      },
      {
        no: 3,
        author: 'alice',
        hoursAfterPoll: 8,
        replyTo: 1,
        content:
          'Thanks, the silence is really tempting. Is 8 GB of RAM enough when you have Docker and a browser open ' +
          'at the same time?',
      },
      {
        no: 4,
        author: 'carol',
        hoursAfterPoll: 10,
        replyTo: 3,
        content:
          'Honestly, no. With two containers and about fifteen tabs it starts swapping and feels slow. For web ' +
          'projects alone it is fine, but the RAM cannot be upgraded later.',
      },
      {
        no: 5,
        author: 'admin',
        hoursAfterPoll: 20,
        option: 3,
        content:
          'The Vivobook OLED is a balanced choice: 16 GB of RAM, a new device with a full warranty, and it stays ' +
          'under 18 million. The screen is beautiful, but expect only five to six hours of battery and a plastic ' +
          'body that flexes a little.',
      },
      {
        no: 6,
        author: 'bob',
        hoursAfterPoll: 27,
        option: 4,
        content:
          'I would avoid the Nitro 5 for daily campus use. It is the fastest option for games and compiling, but ' +
          'it weighs more than 2 kg, the fans are loud in a quiet library and the battery lasts about three hours.',
      },
      {
        no: 7,
        author: 'admin',
        hoursAfterPoll: 45,
        content:
          'Whatever you choose, do not go below 16 GB of RAM if you plan to use Docker for four years. Also ask ' +
          'your faculty whether any course needs Windows-only software before you pick a Mac.',
      },
      {
        no: 8,
        author: 'carol',
        hoursAfterPoll: 52,
        option: 2,
        content:
          'I voted for the Mac, but if money is tight the ThinkPad is the sensible pick. My brother has had his ' +
          'for five years, and replacing the battery and SSD was cheap. Its screen is dull compared with the OLED, ' +
          'though.',
      },
      {
        no: 9,
        author: 'alice',
        hoursAfterPoll: 70,
        content:
          'My main worry about a used laptop is the short shop warranty, usually only three months. One repair ' +
          'could cancel out the savings compared with buying a new machine.',
      },
    ],
  },
  {
    key: 'a3',
    creator: 'bob',
    title: 'Where should our group travel this summer?',
    description:
      'Six friends, four days in July, about 5 million VND per person including transport from Ho Chi Minh City. ' +
      'Half of us want the beach, the other half want cool weather and good food.',
    category: PollCategory.TRAVEL,
    resultPolicy: ResultPolicy.AFTER_VOTE,
    createdDaysAgo: 4,
    deadlineInDays: 25,
    options: ['Da Nang and Hoi An', 'Da Lat', 'Phu Quoc', 'Quy Nhon'],
    votes: { alice: 1, bob: 4, carol: 1 },
    comments: [
      {
        no: 1,
        author: 'alice',
        hoursAfterPoll: 5,
        option: 1,
        content:
          'Da Nang gives us both sides: the beach in the morning and Hoi An old town in the evening. Flights are ' +
          'frequent too, so it is easier to find a cheap one.',
      },
      {
        no: 2,
        author: 'carol',
        hoursAfterPoll: 12,
        option: 2,
        content:
          'July is the rainy season in Da Lat. It is lovely and cool, but we might spend every afternoon stuck in ' +
          'a cafe.',
      },
    ],
  },
  {
    // Decided poll: the recorded decision deliberately differs from the vote leader (UC11).
    key: 'a4',
    creator: 'carol',
    title: 'Which restaurant should we choose for the team dinner?',
    description:
      'Dinner for eight people on Friday near District 1. Budget is 300,000 VND per person, one of us is ' +
      'vegetarian, and we need a table where we can actually hear each other.',
    category: PollCategory.FOOD,
    createdDaysAgo: 14,
    deadlineInDays: -6,
    closedDaysAgo: 8,
    decision: {
      option: 2,
      reason:
        'The hotpot place won the vote, but it could not seat eight people on Friday. The vegetarian-friendly ' +
        'Vietnamese restaurant had a quiet private room and stayed within our budget.',
      daysAgo: 7,
    },
    options: [
      'Mushroom hotpot buffet',
      'Vietnamese home-style restaurant',
      'Korean barbecue',
      'Pizza and pasta place',
    ],
    votes: { alice: 1, bob: 1, carol: 2, admin: 3 },
    comments: [
      {
        no: 1,
        author: 'bob',
        hoursAfterPoll: 4,
        option: 3,
        content:
          'Barbecue is fun, but there is almost nothing for a vegetarian and we will all smell of smoke afterwards.',
      },
    ],
  },
  {
    // Closed early by its creator and still waiting for a final decision.
    key: 'a5',
    creator: 'bob',
    title: 'Which movie should we watch this weekend?',
    description:
      'Movie night at my place on Saturday, starting at 8 pm. Nobody wants a three-hour film, and two people ' +
      'dislike horror.',
    category: PollCategory.ENTERTAINMENT,
    createdDaysAgo: 9,
    deadlineInDays: -1,
    closedDaysAgo: 2,
    options: ['Spirited Away', 'Inside Out 2', 'Knives Out', 'The Grand Budapest Hotel'],
    votes: { alice: 1, bob: 3, carol: 1, admin: 2 },
  },
  {
    key: 'a6',
    creator: 'carol',
    title: 'Which sport should beginners start with?',
    description:
      'I sit at a desk all day and want to exercise twice a week after class. I have no experience, I would like ' +
      'to spend under 500,000 VND a month, and I would love to meet new people.',
    category: PollCategory.SPORTS,
    resultPolicy: ResultPolicy.AFTER_CLOSE,
    createdDaysAgo: 2,
    deadlineInDays: 18,
    options: ['Badminton', 'Swimming', 'Running', 'Table tennis'],
    votes: { alice: 1, bob: 3, admin: 2 },
    comments: [
      {
        no: 1,
        author: 'alice',
        hoursAfterPoll: 7,
        option: 1,
        content:
          'Badminton is the most social one. Courts near campus cost about 40,000 VND per person when four people ' +
          'share, and you can rent a racket at first.',
      },
    ],
  },
  {
    // Ended by reaching its deadline: the status stays ACTIVE and the API derives isOpen = false.
    key: 'a7',
    creator: 'alice',
    title: 'Should I live alone or share an apartment?',
    description:
      'My dorm contract ends soon. A studio near campus is 4.5 million VND a month; sharing a two-bedroom ' +
      'apartment with two classmates is 2.5 million each, but I study late and sleep lightly.',
    category: PollCategory.LIFESTYLE,
    createdDaysAgo: 12,
    deadlineInDays: -3,
    options: ['Live alone in a studio', 'Share an apartment with classmates', 'Stay in the dorm one more year'],
    votes: { bob: 2, carol: 2, admin: 1 },
  },
  {
    key: 'a8',
    creator: 'bob',
    title: 'Which community activity should we organize next month?',
    description:
      'Our student club has 25 volunteers, one free Sunday and 3 million VND. We want something useful for the ' +
      'neighbourhood that first-time volunteers can join without training.',
    category: PollCategory.COMMUNITY,
    createdDaysAgo: 6,
    deadlineInDays: 14,
    options: [
      'Clean up the canal near campus',
      'Collect books for a rural school',
      'Run a free computer class for seniors',
    ],
    votes: { alice: 2, bob: 1, carol: 2, admin: 3 },
  },
  {
    key: 'a9',
    creator: 'carol',
    title: 'How should our class celebrate graduation?',
    description:
      'Private poll for our class of 30, please only share the link in the class group. We have about 400,000 VND ' +
      'per person and want everyone to be able to join.',
    category: PollCategory.GENERAL,
    visibility: PollVisibility.UNLISTED,
    createdDaysAgo: 1,
    deadlineInDays: 28,
    options: ['Dinner party at a restaurant', 'One-day beach trip to Vung Tau', 'Picnic and photo shoot on campus'],
    votes: { alice: 3, carol: 3 },
  },
];

/**
 * Refuses to continue when somebody else already owns a demo username or email: taking over a real
 * account (and resetting its password) would be worse than stopping.
 */
async function assertNoForeignAccounts(tx: Prisma.TransactionClient) {
  const foreign = await tx.user.findFirst({
    where: {
      id: { notIn: USERNAMES.map((name) => USERS[name].id) },
      OR: USERNAMES.flatMap((name) => [
        { username: { equals: name, mode: 'insensitive' as const } },
        { email: { equals: USERS[name].email, mode: 'insensitive' as const } },
      ]),
    },
    select: { id: true, username: true, email: true },
  });
  if (foreign) {
    throw new Error(
      `Account ${foreign.username} <${foreign.email}> (${foreign.id}) uses a demo username or email but was not ` +
        'created by this seed. Rename or remove it, then run the seed again. Nothing was changed.',
    );
  }
}

async function seedUser(tx: Prisma.TransactionClient, username: Username) {
  const { id, email, password, role, displayName, bio } = USERS[username];
  const existing = await tx.user.findUnique({ where: { id } });
  const passwordIsValid = existing !== null && (await bcrypt.compare(password, existing.passwordHash));
  const passwordHash = passwordIsValid
    ? existing.passwordHash
    : await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  await tx.user.upsert({
    where: { id },
    update: {
      username,
      email,
      role,
      passwordHash,
      // Keep profile edits made in the app; only fill in what is still empty.
      displayName: existing?.displayName ?? displayName,
      bio: existing?.bio ?? bio,
    },
    create: { id, username, email, role, passwordHash, displayName, bio },
  });
}

async function seedPoll(tx: Prisma.TransactionClient, seed: SeedPoll, now: Date) {
  const pollId = seedId(seed.key);
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
  const deadline = new Date(now.getTime() + seed.deadlineInDays * DAY);

  const poll = await tx.poll.upsert({
    where: { id: pollId },
    update: {},
    create: {
      id: pollId,
      creatorId: USERS[seed.creator].id,
      title: seed.title,
      description: seed.description,
      category: seed.category,
      visibility: seed.visibility,
      resultPolicy: seed.resultPolicy,
      status: seed.closedDaysAgo === undefined ? PollStatus.ACTIVE : PollStatus.CLOSED,
      closedAt: seed.closedDaysAgo === undefined ? null : daysAgo(seed.closedDaysAgo),
      deadline,
      createdAt: daysAgo(seed.createdDaysAgo),
      options: {
        create: seed.options.map((text, i) => ({ id: seedId(`${seed.key}0${i + 1}`), text, order: i + 1 })),
      },
    },
    include: { options: { orderBy: { order: 'asc' } } },
  });

  // The PA4 seed gave options random ids, so always use the stored ids, never the computed ones.
  const optionIds = poll.options.map((option) => option.id);
  if (poll.options.map((option) => option.text).join('\n') !== seed.options.join('\n')) {
    console.warn(`Poll ${pollId} exists with different options; left unchanged.`);
    return;
  }

  // Demo polls meant to be open would otherwise expire on databases seeded weeks ago.
  const expired = poll.status === PollStatus.ACTIVE && poll.deadline <= now;
  if (expired && seed.deadlineInDays > 0 && !poll.finalOptionId) {
    await tx.poll.update({ where: { id: pollId }, data: { deadline } });
    poll.deadline = deadline;
  }

  // The final option can only be set once the options exist.
  if (seed.decision && !poll.finalOptionId) {
    await tx.poll.update({
      where: { id: pollId },
      data: {
        finalOptionId: optionIds[seed.decision.option - 1],
        finalReason: seed.decision.reason,
        decidedAt: daysAgo(seed.decision.daysAgo),
      },
    });
  }

  const votingEnd = Math.min(now.getTime(), (poll.closedAt ?? poll.deadline).getTime());
  const insertedVotes = await tx.vote.createManyAndReturn({
    data: USERNAMES.flatMap((name, i) => {
      const option = seed.votes[name];
      if (option === undefined) return [];
      return {
        id: seedId(`${seed.key}e${i + 1}`),
        pollId,
        userId: USERS[name].id,
        optionId: optionIds[option - 1],
        createdAt: new Date(Math.min(poll.createdAt.getTime() + (i + 1) * 2 * HOUR, votingEnd)),
      };
    }),
    skipDuplicates: true, // a member who already voted keeps their own choice
    select: { optionId: true },
  });
  for (const optionId of optionIds) {
    const added = insertedVotes.filter((vote) => vote.optionId === optionId).length;
    if (added > 0) {
      await tx.pollOption.update({ where: { id: optionId }, data: { voteCount: { increment: added } } });
    }
  }

  const commentId = (no: number) => seedId(`${seed.key}c${String(no).padStart(2, '0')}`);
  for (const comment of seed.comments ?? []) {
    await tx.comment.upsert({
      where: { id: commentId(comment.no) },
      update: {},
      create: {
        id: commentId(comment.no),
        pollId,
        userId: USERS[comment.author].id,
        parentId: comment.replyTo === undefined ? null : commentId(comment.replyTo),
        optionId: comment.option === undefined ? null : optionIds[comment.option - 1],
        content: comment.content,
        createdAt: new Date(poll.createdAt.getTime() + comment.hoursAfterPoll * HOUR),
      },
    });
  }
}

async function main() {
  await prisma.$transaction(
    async (tx) => {
      await assertNoForeignAccounts(tx);
      for (const username of USERNAMES) await seedUser(tx, username);
      const now = new Date();
      for (const poll of POLLS) await seedPoll(tx, poll, now);
    },
    { maxWait: 10_000, timeout: 120_000 }, // generous: remote databases add latency to every query
  );

  console.log('Seeded accounts:', USERNAMES.map((name) => `${name} <${USERS[name].email}>`).join(', '));
  console.log('Seeded polls:', POLLS.map((poll) => seedId(poll.key)).join(', '));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
