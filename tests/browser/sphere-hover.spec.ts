import { test, expect } from '@playwright/test';
import { observeCamera, cameraPose } from './navigation';

test('mouse press enlarges nearby dots, hover does not, and release resets', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const button = page.getByRole('button', { name: 'Look around' });
  const path = button.locator('svg path');
  const bounds = (await button.boundingBox())!;
  const initial = await path.getAttribute('d');
  const before = await cameraPose(page);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  expect(await path.getAttribute('d')).toBe(initial);
  await page.mouse.down();
  const hovered = await path.getAttribute('d');
  expect(hovered).not.toBe(initial);
  const radii = (d: string) => [...d.matchAll(/ A ([\d.]+) [\d.]+ /g)].map(match => Number(match[1]));
  const original = radii(initial!), changed = radii(hovered!);
  const ratios = changed.map((radius, i) => radius / original[i]);
  expect(ratios.filter(ratio => ratio > 1.01).length).toBeGreaterThan(1);
  expect(Math.max(...ratios)).toBeCloseTo(2.1);
  expect(Math.max(...ratios)).toBeLessThan(3);
  expect(await cameraPose(page)).toEqual(before);
  await page.mouse.up();
  await expect(path).toHaveAttribute('d', initial!);
});

test('touch input does not activate hover growth', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const button = page.getByRole('button', { name: 'Look around' });
  const path = button.locator('svg path');
  const before = await path.getAttribute('d');
  await button.dispatchEvent('pointermove', { pointerType: 'touch', clientX: 100, clientY: 100 });
  expect(await path.getAttribute('d')).toBe(before);
});
