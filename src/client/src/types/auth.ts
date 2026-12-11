export interface DemoUser {
  id: string;
  username: string;
  email: string;
  role: 'USER' | 'ADMIN';
  initials: string;
}

export const SEEDED_USERS: DemoUser[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    username: 'alice',
    email: 'alice@example.com',
    role: 'USER',
    initials: 'AL',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    username: 'bob',
    email: 'bob@example.com',
    role: 'USER',
    initials: 'BO',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    username: 'carol',
    email: 'carol@example.com',
    role: 'USER',
    initials: 'CA',
  },
];
