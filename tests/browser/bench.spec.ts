import { expect, test, type Page } from '@playwright/test';
import { cameraPose, dragLook, observeCamera, walkTo } from './navigation';

const viewer = (page: Page) => page.getByRole('region', { name: 'Museum reference viewer' });
const mode = (page: Page, expected: string) => expect(viewer(page)).toHaveAttribute('data-navigation', expected);

test.beforeEach(async ({ page }) => {
  await observeCamera(page);
  await page.goto('/');
  await expect(viewer(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeDisabled();
  await walkTo(page, .55, -1.3);
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeEnabled();
});

test('sits smoothly, slides to both rail ends, clamps look and stands safely', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  await page.evaluate(() => { window.__museumFrames = []; });
  await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.getByRole('button', { name: 'Sit on bench' }).click();
  await mode(page, 'sittingDown');
  await mode(page, 'seated');
  const frames = await page.evaluate(() => window.__museumFrames!);
  expect(frames.some(p => p.y > 1.18 && p.y < 1.55)).toBe(true);
  expect(frames.every(p => p.y >= 1.18 && p.y <= 1.55 && p.z <= -.22)).toBe(true);
  const seated = await cameraPose(page);
  expect([seated.y, seated.z]).toEqual([1.18, -.22]);
  await page.setViewportSize({ width: 1100, height: 800 });
  expect(await cameraPose(page)).toEqual(seated);
  await expect(page.locator('canvas')).toBeFocused();
  await page.keyboard.down('w');
  await page.waitForTimeout(300);
  await page.keyboard.up('w');
  expect(await cameraPose(page)).toEqual(seated);
  await page.keyboard.down('d');
  await page.waitForTimeout(100);
  await page.getByRole('button', { name: 'Stand up' }).focus();
  await page.keyboard.up('d');
  const blurred = await cameraPose(page);
  await page.waitForTimeout(200);
  expect(await cameraPose(page)).toEqual(blurred);
  await page.locator('canvas').focus();
  for (const [key, x] of [['d', 1.55], ['ArrowLeft', -1.55]] as const) {
    await page.keyboard.down(key);
    await expect.poll(async () => (await cameraPose(page)).x, { timeout: 15000 }).toBe(x);
    await page.waitForTimeout(150);
    await page.keyboard.up(key);
    const p = await cameraPose(page);
    expect([p.x, p.y, p.z]).toEqual([x, 1.18, -.22]);
  }
  for (const [key, limit] of [['j', Math.PI / 2], ['l', -Math.PI / 2]] as const) {
    await page.keyboard.down(key);
    await expect.poll(async () => (await cameraPose(page)).yaw, { timeout: 10000 }).toBe(limit);
    await page.keyboard.up(key);
  }
  await dragLook(page, -1500);
  expect((await cameraPose(page)).yaw).toBeCloseTo(Math.PI / 2);
  await dragLook(page, 1500);
  expect((await cameraPose(page)).yaw).toBeCloseTo(-Math.PI / 2);
  // Return toward the painting for a useful seated capture.
  await dragLook(page, -750);
  await page.locator('canvas').screenshot({ path: testInfo.outputPath('seated-bench.png') });
  await page.getByRole('button', { name: 'Stand up' }).focus(); await page.getByRole('button', { name: 'Stand up' }).click();
  await mode(page, 'standingUp');
  await mode(page, 'standing');
  const standing = await cameraPose(page);
  expect([standing.x, standing.y, standing.z]).toEqual([-1.55, 1.55, -.95]);
  await walkTo(page, 0, -4.6);
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeEnabled();
  await expect(page.locator('canvas')).toHaveAttribute('data-bench-highlight', 'true');
  await walkTo(page, 0, -5.6);
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeDisabled();
  await expect(page.locator('canvas')).toHaveAttribute('data-bench-highlight', 'false');
});

test('keyboard and reduced-motion actions reach usable stable destinations without travel', async ({ page }) => {
  for (const keyboard of [true, false]) {
    if (!keyboard) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { window.__museumFrames = []; });
    const sit = page.getByRole('button', { name: 'Sit on bench' });
    if (keyboard) { await sit.focus(); await page.keyboard.press('Enter'); } else { await sit.focus(); await sit.click(); }
    await mode(page, 'seated');
    expect((await cameraPose(page)).y).toBe(1.18);
    expect(await page.evaluate(() => window.__museumFrames!.some(p => p.y > 1.18 && p.y < 1.55))).toBe(false);
    await expect(page.locator('canvas')).toBeFocused();
    const stand = page.getByRole('button', { name: 'Stand up' });
    if (keyboard) { await stand.focus(); await page.keyboard.press('Enter'); } else { await stand.focus(); await stand.click(); }
    await mode(page, 'standing');
    expect((await cameraPose(page)).y).toBe(1.55);
  }
});

test('reset cancels in-flight sitting and live reduced motion settles once', async ({ page }) => {
  await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.getByRole('button', { name: 'Sit on bench' }).click();
  await mode(page, 'sittingDown');
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeDisabled();
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  await mode(page, 'standing');
  const reset = await cameraPose(page);
  expect([reset.x, reset.y, reset.z]).toEqual([.55, 1.55, -2.65]);
  await page.waitForTimeout(1200); // Longer than the canceled trip; it must not resume.
  expect(await cameraPose(page)).toEqual(reset);
  await walkTo(page, .55, -1.3);
  await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.getByRole('button', { name: 'Sit on bench' }).click();
  await mode(page, 'sittingDown');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mode(page, 'seated');
  const settled = await cameraPose(page);
  await page.waitForTimeout(500);
  expect(await cameraPose(page)).toEqual(settled);
});

test('clicking the nearby bench sits without treating a drag as a click', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const canvas = page.locator('canvas');
  const bounds = (await canvas.boundingBox())!;
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  const pose = await cameraPose(page);
  const desired = Math.atan2(-(.55 - pose.x), -(-.14 - pose.z));
  const delta = Math.atan2(Math.sin(pose.yaw - desired), Math.cos(pose.yaw - desired));
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + delta / .003, y + 250); await page.mouse.up();
  const point = await page.evaluate(() => {
    const { camera } = window.__museumProbe!;
    const target = camera.position.clone().set(.55, .44, -.14).project(camera);
    return { x: target.x, y: target.y };
  });
  const bx = bounds.x + (point.x + 1) * bounds.width / 2;
  const by = bounds.y + (1 - point.y) * bounds.height / 2;
  await page.mouse.move(bx, by); await page.mouse.down(); await page.mouse.move(bx + 8, by); await page.mouse.move(bx, by); await page.mouse.up();
  await mode(page, 'standing');
  await page.mouse.click(bx, by);
  await mode(page, 'seated');
});

test('Escape and Space stand up from the bench', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const key of ['Escape', 'Space']) {
    await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.keyboard.press('Enter');
    await mode(page, 'seated');
    await page.locator('canvas').focus();
    await page.keyboard.press(key);
    await mode(page, 'standing');
  }
});

test('bench outline follows seating availability', async ({ page }) => {
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-bench-highlight', 'true');
  await page.getByRole('button', { name: 'Sit on bench' }).focus(); await page.keyboard.press('Enter');
  await mode(page, 'seated');
  await expect(canvas).toHaveAttribute('data-bench-highlight', 'false');
});
