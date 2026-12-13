import { test, expect } from '@playwright/test';

async function ready(page: import('@playwright/test').Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
}

test('walking hint disappears when the room receives a walking key', async ({ page }) => {
  await ready(page);
  const hint = page.locator('.walking-hint');
  await expect(hint).toBeVisible();
  await expect(hint.locator('kbd')).toHaveText(['W', 'A', 'S', 'D']);
  const [w, a, s, d] = await Promise.all(['W', 'A', 'S', 'D'].map(key => hint.getByText(key, { exact: true }).boundingBox()));
  expect(w!.y).toBeLessThan(s!.y);
  expect(w!.x).toBe(s!.x);
  expect(a!.y).toBe(s!.y);
  expect(d!.y).toBe(s!.y);
  expect(a!.x).toBeLessThan(s!.x);
  expect(d!.x).toBeGreaterThan(s!.x);
  await page.locator('.viewer canvas').focus();
  await page.keyboard.press('w');
  await expect(hint).toHaveCount(0);
});

test('walking hint disappears after a short time without input', async ({ page }) => {
  await ready(page);
  const hint = page.locator('.walking-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveCount(0, { timeout: 10000 });
});
