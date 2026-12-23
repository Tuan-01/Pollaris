import { expect, test } from '@playwright/test';
import {
  apiRegisterFreshUser,
  attachSession,
  clearSession,
  SEED_USERS,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC07 — Registration, Login, Profile & Password', () => {
  test('[UC07-S01] New user registers via /login Register tab and lands signed in', async ({
    page,
  }) => {
    await clearSession(page);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Register' }).click();

    const tag = uniqueSuffix('reg').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 22);
    await page.getByLabel('Username').fill(tag);
    await page.getByLabel('Email address').fill(`${tag.toLowerCase()}@e2e.pollaris.local`);
    await page.getByLabel(/Display Name/i).fill(`Member ${tag}`);
    await page.getByLabel('Password', { exact: true }).fill('StrongPass123!');
    await page.getByLabel('Confirm Password').fill('StrongPass123!');

    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'View profile' })).toBeVisible();
  });

  test('[UC07-S02] Registering with duplicate email shows conflict error', async ({ page }) => {
    await clearSession(page);
    await page.goto('/login');
    await page.getByRole('button', { name: 'Register' }).click();

    const tag = uniqueSuffix('dup').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 22);
    await page.getByLabel('Username').fill(tag);
    await page.getByLabel('Email address').fill(SEED_USERS.alice.email);
    await page.getByLabel('Password', { exact: true }).fill('StrongPass123!');
    await page.getByLabel('Confirm Password').fill('StrongPass123!');

    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText(/already exists/i)).toBeVisible();
  });

  test('[UC07-S03] Signing in with wrong password shows generic invalid credentials error', async ({
    page,
  }) => {
    await clearSession(page);
    await page.goto('/login');

    await page.getByLabel('Email address').fill(SEED_USERS.bob.email);
    await page.getByLabel('Password', { exact: true }).fill('WrongPassword999!');
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByText(/Invalid email or password/i)).toBeVisible();
  });

  test('[UC07-S04] Member updates displayName, bio, and avatarUrl on /profile', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc07prof');
    await attachSession(page, member);
    await page.goto('/profile');

    await page.getByLabel('Display Name').fill('Updated Profile Name');
    await page.getByLabel('Bio').fill('Testing Pollaris profile editing.');
    await page.getByLabel('Avatar URL').fill('https://example.com/avatar.png');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(page.getByText('Profile updated successfully.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Display Name')).toHaveValue('Updated Profile Name');
    await expect(page.getByLabel('Bio')).toHaveValue('Testing Pollaris profile editing.');
  });

  test('[UC07-S05] Member changes password on /profile and logs in with new password', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc07pwd');
    await attachSession(page, member);
    await page.goto('/profile');

    const newPwd = 'BrandNewPass456!';
    await page.getByLabel('Current Password').fill(member.password);
    await page.getByLabel('New Password', { exact: true }).fill(newPwd);
    await page.getByLabel('Confirm New Password').fill(newPwd);
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText('Password updated successfully.')).toBeVisible();

    await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await page.goto('/login');
    await page.getByLabel('Email address').fill(member.user.email);
    await page.getByLabel('Password', { exact: true }).fill(newPwd);
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'View profile' })).toBeVisible();
  });

  test('[UC07-S06] Member signs out and session is removed from localStorage', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc07out');
    await attachSession(page, member);
    await page.goto('/');

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign In' })).toBeVisible();

    const stored = await page.evaluate(() => window.localStorage.getItem('pollaris_auth_session'));
    expect(stored).toBeNull();
  });
});
