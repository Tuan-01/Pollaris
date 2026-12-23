import { expect, test } from '@playwright/test';
import {
  apiRegisterFreshUser,
  attachSession,
  uniqueSuffix,
} from '../helpers/auth';

function localDateTimeOffset(minutesFromNow: number): string {
  const d = new Date(Date.now() + minutesFromNow * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

test.describe('UC02 — Create & Publish Poll + Draft + AI Copilot', () => {
  test('[UC02-S01] Member creates a valid public poll and redirects to /polls/[id]', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02ok');
    await attachSession(page, member);
    await page.goto('/create');

    const title = `E2E Poll ${uniqueSuffix('create')}: Which cloud host is best?`;
    await page.getByLabel(/Poll Title/i).fill(title);
    await page.getByLabel(/Context \/ Description/i).fill('Budget under $20/month.');
    await page.getByRole('textbox', { name: 'Option 1', exact: true }).fill('Render');
    await page.getByRole('textbox', { name: 'Option 2', exact: true }).fill('Railway');
    await page.getByRole('button', { name: /Add Option/i }).click();
    await page.getByRole('textbox', { name: 'Option 3', exact: true }).fill('Fly.io');

    await page.getByRole('button', { name: 'Publish Poll Now' }).click();

    await expect(page).toHaveURL(/\/polls\/[0-9a-f-]+\?created=1/i);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(/Poll published successfully/i)).toBeVisible();
  });

  test('[UC02-S02] Validation blocks short or extra-whitespace title below 10 normalized chars (BVA)', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02bva');
    await attachSession(page, member);
    await page.goto('/create');

    await page.getByLabel(/Poll Title/i).fill('   short   ');
    await page.getByRole('textbox', { name: 'Option 1', exact: true }).fill('Yes');
    await page.getByRole('textbox', { name: 'Option 2', exact: true }).fill('No');
    await expect(page.getByText('5/250 chars')).toBeVisible();

    await page.getByRole('button', { name: 'Publish Poll Now' }).click();
    await expect(page.getByText('Poll title must be at least 10 characters.')).toBeVisible();
  });

  test('[UC02-S03] Validation rejects duplicate or missing voting options', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02dup');
    await attachSession(page, member);
    await page.goto('/create');

    await page.getByLabel(/Poll Title/i).fill('Valid question for duplicate options test?');
    await page.getByRole('textbox', { name: 'Option 1', exact: true }).fill('PostgreSQL');
    await page.getByRole('textbox', { name: 'Option 2', exact: true }).fill('postgresql');

    await page.getByRole('button', { name: 'Publish Poll Now' }).click();
    await expect(page.getByText('Duplicate options are not allowed.')).toBeVisible();

    await page.getByRole('textbox', { name: 'Option 2', exact: true }).fill('');
    await page.getByRole('button', { name: 'Publish Poll Now' }).click();
    await expect(
      page.getByText('Please provide at least 2 non-empty voting options.'),
    ).toBeVisible();
  });

  test('[UC02-S04] Validation rejects closing deadline less than 5 minutes in the future', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02dl');
    await attachSession(page, member);
    await page.goto('/create');

    await page.getByLabel(/Poll Title/i).fill('Valid question with invalid deadline?');
    await page.getByRole('textbox', { name: 'Option 1', exact: true }).fill('Choice A');
    await page.getByRole('textbox', { name: 'Option 2', exact: true }).fill('Choice B');
    await page.getByLabel(/Poll Expiration Schedule/i).fill(localDateTimeOffset(1));

    await page.getByRole('button', { name: 'Publish Poll Now' }).click();
    await expect(
      page.getByText('Closing deadline must be at least 5 minutes in the future.'),
    ).toBeVisible();
  });

  test('[UC02-S05] Auto-save draft restores after reload and Clear draft resets form', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02drf');
    await attachSession(page, member);
    await page.goto('/create');

    const draftTitle = 'Draft question persisted across page reload?';
    await page.getByLabel(/Poll Title/i).fill(draftTitle);
    await page.getByRole('textbox', { name: 'Option 1', exact: true }).fill('Draft Option A');
    await expect(page.getByText(/Draft saved/i)).toBeVisible();

    await page.reload();
    await expect(page.getByLabel(/Poll Title/i)).toHaveValue(draftTitle);
    await expect(page.getByRole('textbox', { name: 'Option 1', exact: true })).toHaveValue('Draft Option A');

    await page.getByRole('button', { name: 'Clear draft' }).click();
    await expect(page.getByLabel(/Poll Title/i)).toHaveValue('');
  });

  test('[UC02-S06] AI Copilot applies suggestions on OK and degrades gracefully on UNAVAILABLE', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc02ai');
    await attachSession(page, member);
    await page.goto('/create');

    await page.route('**/api/ai/suggest', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'OK',
            refinedTitle: 'Which CI provider best fits a small student team?',
            suggestedDescription: 'Focus on free tier limits and build speed.',
            suggestedOptions: ['GitHub Actions', 'GitLab CI'],
          },
        }),
      });
    });

    await page.getByLabel(/Poll Title/i).fill('Best CI tool?');
    await page.getByRole('button', { name: 'Ask AI Copilot' }).click();

    await expect(
      page.getByText('Which CI provider best fits a small student team?'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Apply Fix' }).click();
    await expect(page.getByLabel(/Poll Title/i)).toHaveValue(
      'Which CI provider best fits a small student team?',
    );
    await page.getByRole('button', { name: 'Use' }).click();
    await expect(page.getByLabel(/Context \/ Description/i)).toHaveValue(
      'Focus on free tier limits and build speed.',
    );
    await page.getByRole('button', { name: '+ Insert' }).first().click();
    await expect(page.getByRole('textbox', { name: 'Option 1', exact: true })).toHaveValue('GitHub Actions');

    // Now simulate graceful UNAVAILABLE fallback
    await page.unroute('**/api/ai/suggest');
    await page.route('**/api/ai/suggest', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'UNAVAILABLE',
            refinedTitle: null,
            suggestedDescription: null,
            suggestedOptions: [],
          },
        }),
      });
    });

    await page.getByRole('button', { name: 'Ask AI Copilot' }).click();
    await expect(page.getByText(/temporarily unavailable/i)).toBeVisible();
  });
});
