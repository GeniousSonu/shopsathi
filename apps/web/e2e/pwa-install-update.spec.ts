import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';
import { openSection } from './nav';

/**
 * The install card must always show a correct state. Headless Chromium never fires
 * `beforeinstallprompt`, which is exactly the case most likely to leave a dead button on a
 * real phone, so the default state is asserted first and the promptable state is then
 * driven by dispatching the real event.
 */
test.describe('PWA install and update surfaces in Settings', () => {
  test('install card always shows a usable state, and reflects install events', async ({
    page,
    context,
  }) => {
    await signupOwner(page, context, { shopName: 'PWA Shop', username: 'unclepwa' });
    await openSection(page, '/settings');

    const card = page.getByRole('heading', { name: 'Install app', level: 2 }).locator('..');
    await expect(card).toBeVisible();

    // No prompt event in this browser: instructions must be shown rather than nothing,
    // and rather than a button that could not work.
    await expect(page.getByText('How to install')).toBeVisible();
    await expect(
      page.getByText(/Open your browser menu|Tap the Share button|install icon in the address bar/),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
    // The reasons to install are always worth stating.
    await expect(page.getByText('Works with no internet')).toBeVisible();

    // Now behave like a browser that does offer the prompt.
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt') as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      };
      event.prompt = () => Promise.resolve();
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(event);
    });

    const installButton = page.getByRole('button', { name: 'Install app' });
    await expect(installButton).toBeVisible();
    // A real tap target, not a text link.
    const box = await installButton.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);

    // Accepting the prompt flips the card to the installed state.
    await installButton.click();
    await expect(page.getByText('Installed', { exact: true })).toBeVisible();
    await expect(page.getByText(/installed on this device/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
  });

  test('install card reports installed when running as a standalone app', async ({
    page,
    context,
  }) => {
    // An installed app reports display-mode: standalone; the card must not keep nagging.
    await context.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = ((query: string) =>
        query.includes('display-mode: standalone')
          ? {
              matches: true,
              media: query,
              addEventListener: () => {},
              removeEventListener: () => {},
              addListener: () => {},
              removeListener: () => {},
              onchange: null,
              dispatchEvent: () => false,
            }
          : original(query)) as typeof window.matchMedia;
    });

    await signupOwner(page, context, { shopName: 'Standalone Shop', username: 'unclestand' });
    await openSection(page, '/settings');

    await expect(page.getByRole('heading', { name: 'Install app', level: 2 })).toBeVisible();
    await expect(page.getByText('Installed', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Install app' })).toHaveCount(0);
  });

  test('update card shows the running version and can be checked on demand', async ({
    page,
    context,
  }) => {
    await signupOwner(page, context, { shopName: 'Update Shop', username: 'uncleupd' });
    await openSection(page, '/settings');

    await expect(page.getByRole('heading', { name: 'App updates', level: 2 })).toBeVisible();
    // The promise the card makes to the shopkeeper.
    await expect(page.getByText(/never updates in the middle of a sale/)).toBeVisible();
    await expect(page.getByText('Version', { exact: true })).toBeVisible();

    const check = page.getByRole('button', { name: /Check for updates|Checking/ });
    await expect(check).toBeVisible();
    await check.click();
    // Whatever the outcome, it must not get stuck on "Checking..." forever.
    await expect(page.getByRole('button', { name: 'Check for updates' })).toBeVisible({
      timeout: 15_000,
    });
  });
});
