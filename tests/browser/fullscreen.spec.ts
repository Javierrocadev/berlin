import { test, expect } from '@playwright/test';

test('loading and room occupy the viewport without surrounding text', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/museum.glb', async route => { await new Promise(resolve => setTimeout(resolve, 1200)); await route.continue(); });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Museum reference viewer' });
  const viewer = page.locator('.viewer');
  await expect(page.getByRole('progressbar', { name: 'Loading the room' })).toBeVisible();
  for (const viewport of [{ width: 1100, height: 750 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => viewer.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    const header = page.locator('header');
    expect(await header.evaluate(el => getComputedStyle(el).clipPath)).not.toBe('none');
  }
  await expect(region).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(async () => page.locator('canvas').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expect(page.locator('.museum-controls')).toHaveCount(0);
  await expect(page.locator('.artwork-copy')).toHaveCount(0);
  await expect(page.locator('.state-action')).toHaveCount(0);
  await page.locator('canvas').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Look around' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.museum-controls')).toHaveCount(0);
  await expect(page.locator('.artwork-copy')).toHaveCount(0);
  await expect(page.locator('.state-action')).toHaveCount(0);
  expect(await page.locator('header').evaluate(el => getComputedStyle(el).clipPath)).not.toBe('none');
});
