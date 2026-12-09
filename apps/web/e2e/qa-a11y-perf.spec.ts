import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { signupOwner } from './supabaseMock';

const EVIDENCE_DIR = path.resolve(process.cwd(), '../../docs/QA/evidence');

test.describe('QA Phase 5: Accessibility, Visual Evidence & 4x CPU Performance', () => {
  test('checks accessibility, zero console/page errors, 360px overflow, and captures screenshots', async ({
    page,
    context,
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('status of 401')) consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'welcome.png'), fullPage: false });

    await signupOwner(page, context, { shopName: 'QA Visual Shop', username: 'qavis' });

    const routes: Array<{ path: string; shot?: string }> = [
      { path: '/bill', shot: 'bill.png' },
      { path: '/items', shot: 'items.png' },
      { path: '/items/new', shot: 'add-item.png' },
      { path: '/customers' },
      { path: '/reports' },
      { path: '/more' },
      { path: '/settings', shot: 'settings.png' },
    ];

    for (const r of routes) {
      await page.goto(r.path);
      await page.waitForTimeout(150);

      // 1. Horizontal overflow check
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `Horizontal overflow on ${r.path}`).toBe(false);

      // 2. Basic a11y audit: every visible button has accessible name, every visible img has alt
      const a11yIssues = await page.evaluate(() => {
        const issues: string[] = [];
        for (const btn of document.querySelectorAll('button')) {
          const rect = btn.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const label =
            (btn.textContent ?? '').trim() ||
            btn.getAttribute('aria-label') ||
            btn.getAttribute('title') ||
            '';
          if (!label) issues.push(`Unlabeled button: ${btn.outerHTML.slice(0, 80)}`);
          if (rect.height < 32)
            issues.push(`Too-small button (${Math.round(rect.height)}px): ${label}`);
        }
        for (const img of document.querySelectorAll('img')) {
          const rect = img.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (!img.hasAttribute('alt')) issues.push(`Img missing alt: ${img.src}`);
        }
        return issues;
      });
      expect(a11yIssues, `A11y issues on ${r.path}`).toEqual([]);

      if (r.shot) {
        await page.screenshot({ path: path.join(EVIDENCE_DIR, r.shot), fullPage: false });
      }
    }

    // 4x CPU throttle performance check on /bill
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await page.goto('/bill');
    await expect(page.getByRole('button', { name: 'Scan barcode' })).toBeVisible();
    const billLoadMs = Date.now() - t0;
    expect(billLoadMs).toBeLessThan(5000);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
