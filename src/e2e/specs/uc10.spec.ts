import { expect, test } from '@playwright/test';
import {
  apiRegisterFreshUser,
  attachSession,
  SEED_POLLS,
} from '../helpers/auth';

test.describe('UC10 — Personal Criteria AI Comparison', () => {
  test('[UC10-S01] Member navigates from poll detail to /polls/[id]/criteria and sees privacy notice', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc10nav');
    await attachSession(page, member);
    await page.goto(`/polls/${SEED_POLLS.a2}`);

    await page.getByRole('link', { name: /Compare with Personal Criteria/i }).first().click();
    await expect(page).toHaveURL(new RegExp(`/polls/${SEED_POLLS.a2}/criteria$`));
    await expect(
      page.getByRole('heading', { name: 'Personal Criteria Comparison' }),
    ).toBeVisible();
    await expect(page.getByText(/never stored/i)).toBeVisible();
  });

  test('[UC10-S02] Adjusting weights away from 100% displays warning and disables recalculation', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc10wt');
    await attachSession(page, member);
    await page.goto(`/polls/${SEED_POLLS.a2}/criteria`);

    await expect(page.getByText('Total: 100%')).toBeVisible();
    await page.getByRole('button', { name: 'Remove criterion 3' }).click();

    await expect(page.getByText('Total: 80%')).toBeVisible();
    await expect(page.getByText(/total exactly 100%/i)).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Recalculate Gemini Comparison/i }),
    ).toBeDisabled();
  });

  test('[UC10-S03] Adding, removing, and resetting criteria respects BVA range 1..6', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc10bva');
    await attachSession(page, member);
    await page.goto(`/polls/${SEED_POLLS.a2}/criteria`);

    const addBtn = page.getByRole('button', { name: 'Add criterion' });
    await addBtn.click();
    await addBtn.click();
    await addBtn.click();
    await expect(addBtn).toBeDisabled(); // Reached max 6 criteria

    await page.getByRole('button', { name: 'Reset Weights' }).click();
    await expect(page.getByText('Total: 100%')).toBeVisible();
    await expect(addBtn).toBeEnabled();
  });

  test('[UC10-S04] Mocked OK comparison renders rankings, scores, and compact [Ref #1] chips', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc10ok');
    await attachSession(page, member);

    await page.route(`**/api/polls/${SEED_POLLS.a2}/ai-compare`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'OK',
            rankings: [
              {
                optionId: '00000000-0000-4000-8000-00000000a202',
                optionText: 'Lenovo ThinkPad T14 (used, 16 GB RAM)',
                score: 88,
                rationale: 'Strong value under budget with 16 GB RAM for Docker.',
                evidenceCommentIds: ['00000000-0000-4000-8000-0000000a2c02'],
              },
              {
                optionId: '00000000-0000-4000-8000-00000000a201',
                optionText: 'MacBook Air M2 (8 GB RAM)',
                score: 71,
                rationale: 'Best battery life but exceeds budget.',
                evidenceCommentIds: ['00000000-0000-4000-8000-0000000a2c01'],
              },
            ],
            missingInformation: ['Exact warranty duration'],
            disclaimer: "AI comparison based only on this poll's comments. The final choice is yours.",
          },
        }),
      });
    });

    await page.goto(`/polls/${SEED_POLLS.a2}/criteria`);
    await page.getByRole('button', { name: /Recalculate Gemini Comparison/i }).click();

    await expect(page.getByText('Recommended Match')).toBeVisible();
    await expect(page.getByText('88/100')).toBeVisible();
    await expect(page.getByText('[Ref #1]').first()).toBeVisible();
    await expect(page.getByText('Exact warranty duration')).toBeVisible();
  });

  test('[UC10-S05] Criteria comparison degrades cleanly on INSUFFICIENT_DATA and UNAVAILABLE', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc10deg');
    await attachSession(page, member);

    // Poll a1 has 0 comments -> real backend returns INSUFFICIENT_DATA.
    await page.goto(`/polls/${SEED_POLLS.a1}/criteria`);
    await page.getByRole('button', { name: /Recalculate Gemini Comparison/i }).click();
    await expect(page.getByText(/Not enough community discussion yet/i)).toBeVisible();

    // Mock UNAVAILABLE on poll a2
    await page.route(`**/api/polls/${SEED_POLLS.a2}/ai-compare`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            status: 'UNAVAILABLE',
            rankings: [],
            missingInformation: [],
            disclaimer: "AI comparison based only on this poll's comments. The final choice is yours.",
          },
        }),
      });
    });

    await page.goto(`/polls/${SEED_POLLS.a2}/criteria`);
    await page.getByRole('button', { name: /Recalculate Gemini Comparison/i }).click();
    await expect(page.getByText(/temporarily unavailable/i)).toBeVisible();
  });
});
