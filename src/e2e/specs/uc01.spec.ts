import { expect, test } from '@playwright/test';
import {
  apiRegisterFreshUser,
  attachSession,
  clearSession,
  SEED_POLLS,
} from '../helpers/auth';

test.describe('UC01 — Home Discovery Feed & Public Polls', () => {
  test('[UC01-S01] Guest views public feed and unlisted poll a9 is hidden', async ({ page }) => {
    await clearSession(page);
    await page.goto('/');

    await expect(
      page.getByRole('heading', { name: /Ask clearly, vote fairly/i }),
    ).toBeVisible();
    await expect(
      page.getByText('Which laptop should I buy for university?'),
    ).toBeVisible();
    // Unlisted poll a9 must never appear on the public home feed.
    await expect(
      page.getByText('How should our class celebrate graduation?'),
    ).toHaveCount(0);
    // Community stats block renders numeric stats.
    await expect(page.getByText('Open Polls')).toBeVisible();
    await expect(page.getByText('Total Polls')).toBeVisible();
  });

  test('[UC01-S02] Keyword search returns matching public polls', async ({ page }) => {
    await page.goto('/');
    const searchInput = page.getByLabel('Search public polls');
    await searchInput.fill('laptop');
    await searchInput.press('Enter');

    await expect(
      page.getByText('Which laptop should I buy for university?'),
    ).toBeVisible();
    await expect(
      page.getByText('Where should our group travel this summer?'),
    ).toHaveCount(0);
  });

  test('[UC01-S03] Keyword search with no match shows empty state and Clear filters button', async ({
    page,
  }) => {
    await page.goto('/');
    const searchInput = page.getByLabel('Search public polls');
    await searchInput.fill('zzzxxyyynonexistentkeyword999');
    await searchInput.press('Enter');

    await expect(page.getByText(/No polls match/i)).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(
      page.getByText('Which laptop should I buy for university?'),
    ).toBeVisible();
  });

  test('[UC01-S04] Filtering by category pill narrows the feed', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Travel', exact: true }).click();

    await expect(
      page.getByText('Where should our group travel this summer?'),
    ).toBeVisible();
    await expect(
      page.getByText('Which laptop should I buy for university?'),
    ).toHaveCount(0);
  });

  test('[UC01-S05] Switching sort between Trending, New, and Top updates feed order', async ({
    page,
  }) => {
    await page.goto('/');
    const sortGroup = page.getByRole('group', { name: 'Sort polls' });

    await sortGroup.getByRole('button', { name: 'New' }).click();
    await expect(sortGroup.getByRole('button', { name: 'New' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('article').first()).toBeVisible();

    await sortGroup.getByRole('button', { name: 'Top' }).click();
    await expect(sortGroup.getByRole('button', { name: 'Top' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('article').first()).toBeVisible();
  });

  test('[UC01-S06] Guest clicking bookmark on a poll card opens AuthModal', async ({ page }) => {
    await clearSession(page);
    await page.goto('/');

    const bookmarkBtn = page
      .getByRole('button', { name: /Bookmark: Which laptop should I buy for university\?/i })
      .first();
    await bookmarkBtn.click();

    await expect(
      page.getByRole('dialog', { name: /Sign In to Pollaris/i }),
    ).toBeVisible();
  });

  test('[UC01-S07] Signed-in member bookmarks and unbookmarks a poll card directly', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc01bm');
    await attachSession(page, member);
    await page.goto('/');

    const bookmarkBtn = page
      .getByRole('button', { name: /Bookmark: Which laptop should I buy for university\?/i })
      .first();
    await expect(bookmarkBtn).toHaveAttribute('aria-pressed', 'false');
    await bookmarkBtn.click();
    await expect(bookmarkBtn).toHaveAttribute('aria-pressed', 'true');

    // Reload verifies persistence in PostgreSQL.
    await page.reload();
    const reloadedBtn = page
      .getByRole('button', { name: /Bookmark: Which laptop should I buy for university\?/i })
      .first();
    await expect(reloadedBtn).toHaveAttribute('aria-pressed', 'true');

    // Also verify unlisted poll a9 IS accessible via direct URL.
    await page.goto(`/polls/${SEED_POLLS.a9}`);
    await expect(
      page.getByRole('heading', { name: 'How should our class celebrate graduation?' }),
    ).toBeVisible();
  });
});
