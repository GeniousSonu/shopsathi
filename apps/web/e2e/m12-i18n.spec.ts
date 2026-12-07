import { expect, test } from '@playwright/test';

const LANGUAGES = ['en', 'hi', 'bn', 'or'] as const;

test.describe('M12: 360px viewport overflow check across all 4 languages', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('renders key screens with zero horizontal overflow in en, hi, bn, or', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Shop name').fill('360 Bazaar');
    await page.getByLabel('Your name').fill('Uncle');
    await page.getByLabel('Username').fill('uncle360');
    await page.getByLabel('Password (min 8 characters)').fill('secret1234');
    await page.getByRole('button', { name: 'Create new shop' }).click();
    await page.getByLabel('I have saved these recovery codes safely').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Start billing' }).click();

    const routes = ['/bill', '/items', '/customers', '/more'];

    for (const lang of LANGUAGES) {
      await page.getByLabel(/Language|भाषा|ভাষা|ଭାଷା/).selectOption(lang);
      for (const route of routes) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow, `Horizontal overflow on ${route} in ${lang}`).toBe(false);
      }
    }
  });
});

