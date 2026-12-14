import { expect, test, type Locator, type Page } from '@playwright/test';
import { cameraPose, observeCamera, walkTo } from './navigation';

const region = (page: Page) => page.getByRole('region', { name: 'Museum reference viewer' });

async function boxesOverlap(first: Locator, second: Locator) {
  const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
  if (!a || !b) return false;
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function lookAtWorldPoint(page: Page, point: [number, number, number]) {
  const turn = await page.evaluate(([tx, ty, tz]) => {
    const { camera } = window.__museumProbe!;
    const dx = tx - camera.position.x, dy = ty - camera.position.y, dz = tz - camera.position.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return {
      x: Math.atan2(Math.sin(camera.rotation.y - yaw), Math.cos(camera.rotation.y - yaw)) / .003,
      y: (camera.rotation.x - pitch) / .003,
    };
  }, point);
  const canvas = (await page.locator('canvas').boundingBox())!;
  const cx = canvas.x + canvas.width / 2, cy = canvas.y + canvas.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + turn.x, cy + turn.y);
  await page.mouse.up();
}

async function clickWorldPoint(page: Page, point: [number, number, number]) {
  const projected = await page.evaluate(([tx, ty, tz]) => {
    const { camera } = window.__museumProbe!;
    const v = camera.position.clone().set(tx, ty, tz).project(camera);
    return { x: v.x, y: v.y };
  }, point);
  const canvas = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(canvas.x + (projected.x + 1) * canvas.width / 2, canvas.y + (1 - projected.y) * canvas.height / 2);
}

test('idle standing hides state actions and Tab never opens text or control panels', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  await expect(page.locator('.museum-controls')).toHaveCount(0);
  await expect(page.locator('.artwork-copy')).toHaveCount(0);
  await expect(page.locator('.state-action')).toHaveCount(0);

  await page.locator('canvas').focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    await expect(page.locator('.museum-controls')).toHaveCount(0);
    await expect(page.locator('.artwork-copy')).toHaveCount(0);
    await expect(page.locator('.state-action')).toHaveCount(0);
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(await page.locator('header').evaluate(el => getComputedStyle(el).clipPath)).not.toBe('none');
  }
});

test('sitting shows Levantarse automatically without Tab and exits cleanly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  await walkTo(page, .55, -1.3);
  await lookAtWorldPoint(page, [.55, .44, -.14]);
  await clickWorldPoint(page, [.55, .44, -.14]);
  await expect(region(page)).toHaveAttribute('data-navigation', 'seated');

  const standButton = page.getByRole('button', { name: 'Levantarse' });
  await expect(standButton).toBeVisible();
  await expect(standButton).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Dejar de ver el cuadro' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Dejar de ver la placa' })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => boxesOverlap(standButton, page.getByRole('button', { name: 'Look around' }))).toBe(false);

  await standButton.click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await expect(standButton).toHaveCount(0);
  await expect(page.locator('canvas')).toBeFocused();
});

test('painting contemplation shows Dejar de ver el cuadro automatically and restores view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  await walkTo(page, -1.2, -2.2);
  const paintingPoint = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const p = camera.position.clone().set(.075, 0, 0);
    scene.getObjectByName('DieWelle_Canvas')!.localToWorld(p);
    return [p.x, p.y, p.z] as [number, number, number];
  });
  await lookAtWorldPoint(page, paintingPoint);
  const before = await cameraPose(page);
  await clickWorldPoint(page, paintingPoint);
  await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');

  const exitPainting = page.getByRole('button', { name: 'Dejar de ver el cuadro' });
  await expect(exitPainting).toBeVisible();
  await expect(exitPainting).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button', { name: 'Dejar de ver la placa' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Levantarse' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver en el catálogo del museo' })).toHaveCount(0);

  await exitPainting.click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await expect(exitPainting).toHaveCount(0);
  const after = await cameraPose(page);
  expect([after.x, after.y, after.z]).toEqual([before.x, before.y, before.z]);
  expect(after.yaw).toBeCloseTo(before.yaw, 14);
  await expect(page.locator('canvas')).toBeFocused();
});

test('plaque contemplation shows Dejar de ver la placa without overlapping the catalogue link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  await walkTo(page, -1.2, -2.2);
  await walkTo(page, -1.2, -3.27);
  const plaquePoint = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const p = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!.getWorldPosition(camera.position.clone());
    return [p.x, p.y, p.z] as [number, number, number];
  });
  await lookAtWorldPoint(page, plaquePoint);
  await expect(page.locator('canvas')).toHaveAttribute('data-plaque-highlight', 'true');
  await clickWorldPoint(page, plaquePoint);
  await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');

  const exitPlaque = page.getByRole('button', { name: 'Dejar de ver la placa' });
  const catalogueLink = page.getByRole('link', { name: 'Ver en el catálogo del museo' });
  await expect(exitPlaque).toBeVisible();
  await expect(exitPlaque).toHaveAttribute('lang', 'es');
  await expect(catalogueLink).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dejar de ver el cuadro' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Levantarse' })).toHaveCount(0);

  for (const [width, height] of [[1440, 1000], [400, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(([w, h]) => {
      const rect = document.querySelector('canvas')?.getBoundingClientRect();
      const { camera } = window.__museumProbe!;
      return Boolean(rect && Math.abs(rect.width - w) <= 1 && Math.abs(rect.height - h) <= 1 && Math.abs(camera.aspect - w / h) <= .01);
    }, [width, height] as const)).toBe(true);
    expect(await boxesOverlap(exitPlaque, catalogueLink)).toBe(false);
  }

  await exitPlaque.click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await expect(exitPlaque).toHaveCount(0);
  await expect(catalogueLink).toHaveCount(0);
  await expect(page.locator('canvas')).toBeFocused();
});
