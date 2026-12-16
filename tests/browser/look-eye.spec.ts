import { test, expect } from '@playwright/test';
import { observeCamera, cameraPose } from './navigation';

test('sphere is displayed and responds to look input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const button = page.getByRole('button', { name: 'Look around' });
  const svg = button.locator('svg');
  await expect(svg).toHaveAttribute('viewBox', '0 0 240 240');
  const path = svg.locator('path');
  const initial = await path.getAttribute('d');
  expect((initial?.match(/M /g) ?? []).length).toBe(118);
  const radii = [...(initial ?? '').matchAll(/ A ([\d.]+) [\d.]+ /g)].map(match => Number(match[1]));
  expect(Math.min(...radii)).toBeGreaterThan(1.6);
  const before = await cameraPose(page);
  await button.focus(); await page.keyboard.press('ArrowLeft');
  expect((await cameraPose(page)).yaw).not.toBe(before.yaw);
  await expect.poll(() => path.getAttribute('d')).not.toBe(initial);
});

