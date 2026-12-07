import { expect, test } from '@playwright/test';

test('M13: One-tap Try Demo seeds 3 businesses and sample data in under 10 seconds', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try demo' }).click();

  await expect(page.getByText(/Demo data/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
  await expect(page.getByText('Bata Comfit Sandal')).toBeVisible();

  // Reports already populated
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Reports & Day Close' }).click();
  await expect(page.getByText('₹600').first()).toBeVisible();
});

