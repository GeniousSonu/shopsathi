import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

const LANGUAGES = ['en', 'hi', 'bn', 'or'] as const;

test.describe('M12: 360px viewport overflow check across all 4 languages', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('renders key screens with zero horizontal overflow in en, hi, bn, or', async ({
    page,
    context,
  }) => {
    await signupOwner(page, context, { shopName: '360 Bazaar', username: 'uncle360' });

    const routes = ['/bill', '/items', '/customers', '/more'];

    for (const lang of LANGUAGES) {
      await page
        .getByLabel(/Language|भाषा|ভাষা|ଭାଷା/)
        .last()
        .selectOption(lang);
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
