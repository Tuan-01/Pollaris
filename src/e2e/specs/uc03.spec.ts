import { expect, test } from '@playwright/test';
import { SEED_POLLS } from '../helpers/auth';

test.describe('UC03 — Explore Polls & AI Decision Summary', () => {
  test('[UC03-S01] Explore page lists active polls and filters by category', async ({ page }) => {
    await page.goto('/explore');
    await expect(page.getByRole('heading', { name: 'Explore Polls' })).toBeVisible();
    await expect(
      page.getByText('Which laptop should I buy for university?').first(),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Community', exact: true }).click();
    await expect(
      page.getByText('Which community activity should we organize next month?').first(),
    ).toBeVisible();
  });

  test('[UC03-S02] Explore sidebar renders Live Community Opinion for spotlight poll', async ({
    page,
  }) => {
    await page.goto('/explore');
    await expect(page.getByRole('heading', { name: 'In the spotlight' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Live Community Opinion' })).toBeVisible();
  });

  test('[UC03-S03] AI Summary on poll detail displays pros/cons and clickable citation chips on OK', async ({
    page,
  }) => {
    const citedCommentId = '00000000-0000-4000-8000-0000000a2c01';
    await page.route(`**/api/polls/${SEED_POLLS.a2}/ai-summary`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'OK',
            summary: 'Students value 16 GB RAM and long battery life for CS coursework.',
            prosCons: [
              {
                optionId: '00000000-0000-4000-8000-00000000a201',
                optionText: 'MacBook Air M2 (8 GB RAM)',
                pros: [{ text: 'All-day battery and silent fanless design', commentIds: [citedCommentId] }],
                cons: [{ text: 'Above 20M VND budget', commentIds: [citedCommentId] }],
              },
            ],
            sentimentScore: 0.45,
            missingInformation: ['Software compatibility per course'],
            basedOnComments: 9,
            cached: false,
            generatedAt: new Date().toISOString(),
          },
        }),
      });
    });

    await page.goto(`/polls/${SEED_POLLS.a2}`);
    await page.getByRole('button', { name: /Generate AI Summary/i }).click();

    await expect(
      page.getByText('Students value 16 GB RAM and long battery life for CS coursework.'),
    ).toBeVisible();
    await expect(page.getByText('All-day battery and silent fanless design')).toBeVisible();

    const citationChip = page.getByRole('button', { name: 'Jump to cited comment #1' }).first();
    await expect(citationChip).toBeVisible();
    await citationChip.click();
    await expect(page.locator(`#comment-${citedCommentId}`)).toBeVisible();
  });

  test('[UC03-S04] AI Summary handles INSUFFICIENT_DATA and UNAVAILABLE gracefully', async ({
    page,
  }) => {
    // Poll a1 has 0 comments in seed -> real backend returns INSUFFICIENT_DATA without Gemini key.
    await page.goto(`/polls/${SEED_POLLS.a1}`);
    await page.getByRole('button', { name: /Generate AI Summary/i }).click();
    await expect(page.getByText(/Not enough community discussion yet/i)).toBeVisible();

    // Mock UNAVAILABLE on poll a2
    await page.route(`**/api/polls/${SEED_POLLS.a2}/ai-summary`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'UNAVAILABLE',
            summary: '',
            prosCons: [],
            sentimentScore: null,
            missingInformation: [],
            basedOnComments: 9,
            cached: false,
            generatedAt: new Date().toISOString(),
          },
        }),
      });
    });
    await page.goto(`/polls/${SEED_POLLS.a2}`);
    await page.getByRole('button', { name: /Generate AI Summary/i }).click();
    await expect(page.getByText(/AI analysis is temporarily unavailable/i)).toBeVisible();
  });

  test('[UC03-S05] Mobile viewport 390x844 opens Hamburger drawer and renders Explore without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/explore');

    await expect(page.getByRole('heading', { name: 'Explore Polls' })).toBeVisible();
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Mobile navigation' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'My Polls' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
