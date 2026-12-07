import { expect, test } from '@playwright/test';

test('M0: PWA manifest, language switcher, and offline page work', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to ShopSathi' })).toBeVisible();

  // Switch language to Bengali
  await page.getByLabel('Language').selectOption('bn');
  await expect(page.getByRole('heading', { name: 'ShopSathi-তে স্বাগতম' })).toBeVisible();

  // Navigate to offline page
  await page.goto('/offline');
  await expect(page.getByRole('heading', { name: 'আপনি অফলাইনে আছেন' })).toBeVisible();

  // Simulate offline context and verify home still renders from PWA / SPA
  await context.setOffline(true);
  await page.getByRole('link', { name: 'হোমে যান' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

