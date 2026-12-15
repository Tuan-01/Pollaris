export interface AuthUser {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}

export interface UpdateProfilePayload {
  displayName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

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
