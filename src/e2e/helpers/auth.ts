import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API_URL = process.env.E2E_API_URL || 'http://localhost:4000';
export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

export const SEED_USERS = {
  alice: { email: 'alice@example.com', password: 'Password123!', username: 'alice' },
  bob: { email: 'bob@example.com', password: 'Password123!', username: 'bob' },
  carol: { email: 'carol@example.com', password: 'Password123!', username: 'carol' },
  admin: { email: 'admin@pollaris.app', password: 'Admin123!', username: 'admin' },
} as const;

const seedId = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

export const SEED_POLLS = {
  a1: seedId('a1'),
  a2: seedId('a2'),
  a3: seedId('a3'),
  a4: seedId('a4'),
  a5: seedId('a5'),
  a6: seedId('a6'),
  a7: seedId('a7'),
  a8: seedId('a8'),
  a9: seedId('a9'),
} as const;

export interface AuthSession {
  token: string;
  user: {
    id: string;
    username: string;
    email: string;
    displayName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    role: 'USER' | 'ADMIN';
    createdAt: string;
  };
}

let seq = 0;
export function uniqueSuffix(prefix = 'e2e'): string {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq}`;
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<AuthSession> {
  const res = await request.post(`${API_URL}/api/auth/login`, {
    data: { email, password },
  });
  expect(res.status(), `API login failed for ${email}: ${await res.text()}`).toBe(200);
  const body = (await res.json()) as { data: AuthSession };
  return body.data;
}

export async function apiRegisterFreshUser(
  request: APIRequestContext,
  prefix = 'user',
): Promise<AuthSession & { password: string }> {
  const tag = uniqueSuffix(prefix).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
  const password = 'Password123!';
  const email = `${tag.toLowerCase()}@e2e.pollaris.local`;
  const res = await request.post(`${API_URL}/api/auth/register`, {
    data: {
      username: tag,
      email,
      password,
      displayName: `Test ${tag}`,
    },
  });
  expect(res.status(), `API register failed: ${await res.text()}`).toBe(201);
  const body = (await res.json()) as { data: AuthSession };
  return { ...body.data, password };
}

export async function attachSession(page: Page, session: AuthSession): Promise<void> {
  if (page.url() === 'about:blank' || !page.url().startsWith(BASE_URL)) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
  }
  await page.evaluate((payload) => {
    window.localStorage.setItem('pollaris_auth_session', JSON.stringify(payload));
  }, session);
}

export async function clearSession(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => {
    window.localStorage.removeItem('pollaris_auth_session');
    window.localStorage.removeItem('pollaris_create_poll_draft');
  });
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
}

export interface CreatedPollDto {
  id: string;
  title: string;
  options: { id: string; text: string; order: number }[];
}

export async function apiCreatePoll(
  request: APIRequestContext,
  token: string,
  overrides: Partial<{
    title: string;
    description: string;
    category: string;
    visibility: 'PUBLIC' | 'UNLISTED';
    resultPolicy: 'ALWAYS' | 'AFTER_VOTE' | 'AFTER_CLOSE';
    deadline: string;
    options: string[];
  }> = {},
): Promise<CreatedPollDto> {
  const tag = uniqueSuffix('poll');
  const res = await request.post(`${API_URL}/api/polls`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      title: overrides.title ?? `Automated test poll ${tag}?`,
      description: overrides.description ?? 'Created by E2E helper for isolated testing.',
      category: overrides.category ?? 'TECHNOLOGY',
      visibility: overrides.visibility ?? 'PUBLIC',
      resultPolicy: overrides.resultPolicy ?? 'ALWAYS',
      deadline: overrides.deadline ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
      options: overrides.options ?? ['Option Alpha', 'Option Beta', 'Option Gamma'],
    },
  });
  expect(res.status(), `API createPoll failed: ${await res.text()}`).toBe(201);
  const body = (await res.json()) as { data: CreatedPollDto };
  return body.data;
}

export async function apiClosePoll(
  request: APIRequestContext,
  token: string,
  pollId: string,
): Promise<void> {
  const res = await request.patch(`${API_URL}/api/polls/${pollId}/close`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status(), `API closePoll failed: ${await res.text()}`).toBe(200);
}

export async function apiCastVote(
  request: APIRequestContext,
  token: string,
  pollId: string,
  optionId: string,
): Promise<void> {
  const res = await request.post(`${API_URL}/api/polls/${pollId}/vote`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { optionId },
  });
  expect(res.status(), `API castVote failed: ${await res.text()}`).toBe(201);
}

export async function apiCreateComment(
  request: APIRequestContext,
  token: string,
  pollId: string,
  content: string,
  optionId?: string,
): Promise<{ id: string }> {
  const res = await request.post(`${API_URL}/api/polls/${pollId}/comments`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { content, ...(optionId ? { optionId } : {}) },
  });
  expect(res.status(), `API createComment failed: ${await res.text()}`).toBe(201);
  const body = (await res.json()) as { data: { id: string } };
  return body.data;
}

export async function apiCreateReport(
  request: APIRequestContext,
  token: string,
  targetType: 'POLL' | 'COMMENT',
  targetId: string,
  reason: 'SPAM' | 'HARASSMENT' | 'MISINFORMATION' | 'OFF_TOPIC' | 'OTHER' = 'SPAM',
  details?: string,
): Promise<{ id: string }> {
  const res = await request.post(`${API_URL}/api/reports`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { targetType, targetId, reason, ...(details ? { details } : {}) },
  });
  expect(res.status(), `API createReport failed: ${await res.text()}`).toBe(201);
  const body = (await res.json()) as { data: { id: string } };
  return body.data;
}
