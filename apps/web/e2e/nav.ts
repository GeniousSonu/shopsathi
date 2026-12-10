import { expect, type Page } from '@playwright/test';

/** The app's primary navigation: bottom tabs on phones, sidebar on wide screens. */
export function appNav(page: Page) {
  return page
    .getByRole('navigation', { name: 'Primary' })
    .or(page.getByRole('navigation', { name: 'Sidebar' }));
}

/**
 * True once the app shell has rendered and the wide-screen sidebar is the active layout.
 * Waits for whichever navigation the viewport uses first, so callers never race the first
 * paint and fall through to the wrong layout.
 */
async function hasSidebar(page: Page): Promise<boolean> {
  await expect(appNav(page).first()).toBeVisible();
  return page.getByRole('navigation', { name: 'Sidebar' }).isVisible();
}

/**
 * Open a destination that lives behind the "More" tab on phones and directly in the
 * sidebar on wide screens, so one spec stays valid on both layouts. Matched by route
 * rather than by label: the two layouts word some destinations differently (the sidebar
 * says "Reports", the More page "Reports & Day Close") and labels are translated.
 */
export async function openSection(page: Page, routePath: string): Promise<void> {
  if (await hasSidebar(page)) {
    await page
      .getByRole('navigation', { name: 'Sidebar' })
      .locator(`a[href="${routePath}"]`)
      .click();
  } else {
    await page.getByRole('link', { name: 'More' }).click();
    await page.getByRole('main').locator(`a[href="${routePath}"]`).click();
  }
  await expect(page).toHaveURL(new RegExp(`${routePath}(\\?|$|/)`));
}

/** Log out from either layout: the sidebar footer button or the More page button. */
export async function logOut(page: Page): Promise<void> {
  if (!(await hasSidebar(page))) {
    await page.getByRole('link', { name: 'More' }).click();
  }
  await page.getByRole('button', { name: 'Log out', exact: true }).first().click();
}

/**
 * Reveal the full navigation surface: on phones the extra destinations live on the "More"
 * page, on wide screens they are already in the sidebar. Use before asserting that a
 * restricted destination is absent for a role.
 */
export async function openNavMenu(page: Page): Promise<void> {
  if (await hasSidebar(page)) return;
  await page.getByRole('link', { name: 'More' }).click();
}
