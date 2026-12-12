import { expect, test } from '@playwright/test';
import { cameraPose, observeCamera, walkTo } from './navigation';

const region = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Museum reference viewer' });
test('contemplation restores standing and seated views and blocks movement', async ({ page }) => {
  await observeCamera(page);
  await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  for (const seated of [false, true]) {
    if (seated) {
      await walkTo(page, .55, -1.3);
      await page.getByRole('button', { name: 'Sit on bench' }).focus();
      await page.keyboard.press('Enter');
      await expect(region(page)).toHaveAttribute('data-navigation', 'seated');
    }
    const before = await cameraPose(page);
    const quaternion = await page.evaluate(() => window.__museumProbe!.camera.quaternion.toArray());
    const enter = page.getByRole('button', { name: 'Contemplate the painting' });
    await enter.focus(); await page.keyboard.press('Enter');
    await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
    await expect(page.getByRole('button', { name: 'Return to exploration' })).toBeFocused();
    const still = await cameraPose(page);
    await page.locator('canvas').focus();
    await page.keyboard.down('w'); await page.waitForTimeout(100); await page.keyboard.up('w');
    expect(await cameraPose(page)).toEqual(still);
    await page.setViewportSize({ width: seated ? 1000 : 650, height: 900 });
    await page.keyboard.press('Escape');
    await expect(region(page)).toHaveAttribute('data-navigation', seated ? 'seated' : 'standing');
    const after = await cameraPose(page);
    expect([after.x, after.y, after.z]).toEqual([before.x, before.y, before.z]);
    expect(after.yaw).toBeCloseTo(before.yaw, 14);
    expect(after.pitch).toBeCloseTo(before.pitch, 14);
    expect(await page.evaluate(() => window.__museumProbe!.camera.quaternion.toArray())).toEqual(quaternion);
    await expect(enter).toBeFocused();
  }
});

test('canvas selection, frame fit, return button and reset remain usable', async ({ page }, info) => {
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const before = await cameraPose(page);
  const center = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const mesh = scene.getObjectByName('DieWelle_Canvas')!;
    const point = camera.position.clone().set(.075, 0, 0);
    mesh.localToWorld(point); point.project(camera);
    return { x: point.x, y: point.y };
  });
  const bounds = (await page.locator('canvas').boundingBox())!;
  const x = bounds.x + (center.x + 1) * bounds.width / 2, y = bounds.y + (1 - center.y) * bounds.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 30, y); await page.mouse.move(x, y); await page.mouse.up();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await page.mouse.click(x, y);
  await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
  for (const width of [400, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => {
      const { camera } = window.__museumProbe!;
      return [[-2.295, 1.098, -1.3065], [-2.295, 2.582, -3.0835]].every(p => {
        const projected = camera.position.clone().set(p[0], p[1], p[2]).project(camera);
        return Math.abs(projected.x) < .9 && Math.abs(projected.y) < .9 && Math.abs(projected.z) < 1;
      });
    })).toBe(true);
  }
  await page.locator('canvas').screenshot({ path: info.outputPath('contemplation.png') });
  await page.getByRole('button', { name: 'Return to exploration' }).click();
  expect((await cameraPose(page)).x).toBe(before.x);
  await expect(page.locator('canvas')).toBeFocused();
  await page.getByRole('button', { name: 'Contemplate the painting' }).click();
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  expect((await cameraPose(page)).x).toBe(.55);
  await expect(page.locator('canvas')).toBeFocused();
});

test('returns exactly to either vestibule without held input or stale snapshots', async ({ page }) => {
  test.setTimeout(90000);
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Reset view' }).click();
  for (const [x, z] of [[-4.1, -4.885], [3.9, -1.435]]) {
    await walkTo(page, 0, z); await walkTo(page, x, z);
    const before = await cameraPose(page);
    for (let repeat = 0; repeat < 2; repeat++) {
      await page.getByRole('button', { name: 'Contemplate the painting' }).click();
      await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
      await page.getByRole('button', { name: 'Return to exploration' }).click();
      const after = await cameraPose(page);
      expect([after.x, after.y, after.z]).toEqual([before.x, before.y, before.z]);
      expect(after.yaw).toBeCloseTo(before.yaw, 14);
    }
    await walkTo(page, 0, z);
  }
});
