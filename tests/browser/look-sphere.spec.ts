import { test, expect } from '@playwright/test';
import { observeCamera, cameraPose, walkTo } from './navigation';

test('look sphere only turns camera during a captured drag', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const sphere = page.getByRole('button', { name: 'Look around' });
  await expect(sphere).toBeVisible();
  await expect.poll(async () => (await sphere.locator('path').getAttribute('d'))?.length ?? 0).toBeGreaterThan(100);
  const bounds = (await sphere.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThan(1440);
  expect(bounds.y + bounds.height).toBeLessThan(1000);
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  const before = await cameraPose(page);
  await page.mouse.move(x, y); await page.mouse.move(x + 25, y + 10);
  expect(await cameraPose(page)).toEqual(before);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 70, y + 25);
  const during = await cameraPose(page);
  expect(during.yaw).not.toBe(before.yaw);
  expect(during.pitch).not.toBe(before.pitch);
  await page.mouse.up(); const released = await cameraPose(page);
  await page.mouse.move(x + 100, y + 40);
  expect(await cameraPose(page)).toEqual(released);
  await page.mouse.move(x, y); await page.mouse.down();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.move(x + 20, y); await page.mouse.up();
  expect(await cameraPose(page)).toEqual(released);
  await sphere.focus(); await page.keyboard.press('ArrowLeft');
  expect((await cameraPose(page)).yaw).not.toBe(released.yaw);
});


test('sphere respects seated yaw limits and remains still after release outside', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Reset view' }).focus();
  await page.keyboard.press('Enter');
  await walkTo(page, .55, -1.3);
  await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-navigation', 'seated');
  const sphere = page.getByRole('button', { name: 'Look around' });
  const b = (await sphere.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 1200, y);
  expect((await cameraPose(page)).yaw).toBeCloseTo(-Math.PI / 2);
  await page.mouse.up(); const stopped = await cameraPose(page);
  await page.mouse.move(x - 200, y); expect(await cameraPose(page)).toEqual(stopped);
});

test('walking keys work while dragging the look sphere', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.keyboard.press('Enter');
  const sphere = page.getByRole('button', { name: 'Look around' });
  const b = (await sphere.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.locator('.viewer canvas').focus();
  await page.keyboard.down('w');
  await page.waitForTimeout(150);
  await page.mouse.move(x, y); await page.mouse.down();
  const before = await cameraPose(page);
  await page.mouse.move(x + 25, y + 10);
  await page.waitForTimeout(500);
  const during = await cameraPose(page);
  expect(Math.hypot(during.x - before.x, during.z - before.z)).toBeGreaterThan(.01);
  expect(during.yaw).not.toBe(before.yaw);
  await page.keyboard.up('w'); await page.mouse.up();
  const stopped = await cameraPose(page);
  await page.waitForTimeout(200);
  expect(await cameraPose(page)).toEqual(stopped);
  await page.locator('.viewer canvas').evaluate(el => (el as HTMLElement).blur());
  await page.mouse.move(x, y); await page.mouse.down();
  await expect(page.locator('.viewer canvas')).toBeFocused();
  const beforeNewKey = await cameraPose(page);
  await page.keyboard.down('w'); await page.waitForTimeout(350); await page.keyboard.up('w');
  expect(await cameraPose(page)).not.toEqual(beforeNewKey);
  for (const key of ['a', 's', 'd']) {
    const beforeKey = await cameraPose(page);
    await page.keyboard.down(key); await page.waitForTimeout(300); await page.keyboard.up(key);
    const afterKey = await cameraPose(page);
    expect(Math.hypot(afterKey.x - beforeKey.x, afterKey.z - beforeKey.z)).toBeGreaterThan(.005);
  }
  await page.mouse.up();
  await sphere.focus(); await page.keyboard.press('ArrowLeft');
  await expect(sphere).toBeFocused();
});

test('holding at the sphere edge keeps looking until release', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const sphere = page.getByRole('button', { name: 'Look around' });
  const b = (await sphere.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x, b.y + 3);
  const atEdge = await cameraPose(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  const held = await cameraPose(page);
  expect(held.pitch).toBeGreaterThan(atEdge.pitch + .02);
  expect(Math.hypot(held.x - atEdge.x, held.z - atEdge.z)).toBeGreaterThan(.01);
  await page.mouse.move(x, y);
  const centered = await cameraPose(page);
  await page.waitForTimeout(300);
  expect(await cameraPose(page)).toEqual(centered);
  await page.mouse.move(x, b.y + 3); await page.mouse.up();
  const released = await cameraPose(page);
  await page.waitForTimeout(300);
  expect(await cameraPose(page)).toEqual(released);
});


test('all sphere edges continue in their direction and blur cancels the hold', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const sphere = page.getByRole('button', { name: 'Look around' });
  const b = (await sphere.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  for (const [dx, dy, axis, sign] of [[0, -57, 'pitch', 1], [57, 0, 'yaw', -1], [0, 57, 'pitch', -1], [-57, 0, 'yaw', 1]] as const) {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy);
    const before = await cameraPose(page); await page.waitForTimeout(350); const after = await cameraPose(page);
    expect((after[axis] - before[axis]) * sign).toBeGreaterThan(.01);
    await page.mouse.up();
  }
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 57, y);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const stopped = await cameraPose(page); await page.waitForTimeout(300);
  expect(await cameraPose(page)).toEqual(stopped);
  await page.mouse.up();
});


test('holding slightly inside the sphere rim continues looking', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const sphere = page.getByRole('button', { name: 'Look around' });
  const b = (await sphere.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x, y - b.height * .34);
  const before = await cameraPose(page);
  await page.waitForTimeout(500);
  expect((await cameraPose(page)).pitch).toBeGreaterThan(before.pitch + .02);
  await page.mouse.up();
  const released = await cameraPose(page);
  await page.waitForTimeout(250);
  expect(await cameraPose(page)).toEqual(released);
});
