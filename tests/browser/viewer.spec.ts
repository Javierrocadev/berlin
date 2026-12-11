import { expect, test } from '@playwright/test';

test('loads local GLB, decoder and lightmaps, and switches both reference poses', async ({ page }, testInfo) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push(request.url()));
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('aria-busy', 'false', { timeout: 30000 });
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready');
  expect(errors).toEqual([]);
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('standing.png') });
  await page.getByRole('button', { name: 'Seated · 1.18 m' }).click();
  await expect(page.getByRole('button', { name: 'Seated · 1.18 m' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('seated.png') });
  await page.getByRole('button', { name: 'Standing · 1.55 m' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Standing · 1.55 m' })).toHaveAttribute('aria-pressed', 'true');
  expect(requests.some(url => url.includes('draco_decoder.wasm'))).toBe(true);
  expect(requests.filter(url => /lightmap_.*webp/.test(url))).toHaveLength(4);
  expect(requests.filter(url => /^https?:/.test(url)).every(url => url.startsWith('http://127.0.0.1:4173/'))).toBe(true);
  expect(errors).toEqual([]);
});

test('failed model loading retains readable content and offers retry', async ({ page }) => {
  await page.route('**/museum.glb', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Reload and retry' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByRole('heading', { name: 'The Wave', exact: true })).toBeVisible();
});

test('failed decoder loading offers retry rather than a falsely ready view', async ({ page }) => {
  await page.route('**/draco_decoder.wasm', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Reload and retry' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('aria-busy', 'false');
});

test('standing exploration moves, looks, stops on blur and resets', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const canvas = page.locator('canvas');
  await page.keyboard.press('Tab');
  await expect(canvas).toBeFocused();
  const initial = await canvas.screenshot();
  await page.keyboard.down('w');
  await page.waitForTimeout(400); // Deliberate held-input duration, not a readiness wait.
  await page.keyboard.up('w');
  const walked = await canvas.screenshot();
  expect(walked.equals(initial)).toBe(false);
  await page.keyboard.down('j');
  await page.waitForTimeout(300);
  await page.keyboard.up('j');
  expect((await canvas.screenshot()).equals(walked)).toBe(false);
  await page.keyboard.down('w');
  await page.getByRole('button', { name: 'Reset view' }).focus();
  await page.keyboard.up('w');
  const stopped = await canvas.screenshot();
  await page.waitForTimeout(300);
  expect((await canvas.screenshot()).equals(stopped)).toBe(true);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await canvas.focus();
  expect((await canvas.screenshot()).equals(initial)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(canvas).not.toBeFocused();
});

test('pointer look preserves the seated reference lock', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const canvas = page.locator('canvas');
  await canvas.focus();
  const initial = await canvas.screenshot();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 200, bounds.y + 200);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 350, bounds.y + 250, { steps: 6 });
  await page.mouse.up();
  expect((await canvas.screenshot()).equals(initial)).toBe(false);
  await page.getByRole('button', { name: 'Seated · 1.18 m' }).click();
  const seated = await canvas.screenshot();
  await page.mouse.move(bounds.x + 200, bounds.y + 200);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 350, bounds.y + 250, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('w');
  // Compare scene pixels with the same focus state, excluding the canvas focus ring.
  await page.getByRole('button', { name: 'Seated · 1.18 m' }).focus();
  expect((await canvas.screenshot()).equals(seated)).toBe(true);
});
