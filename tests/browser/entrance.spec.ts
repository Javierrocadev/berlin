import { test, expect } from '@playwright/test';
import { observeCamera, cameraPose } from './navigation';

test('loads behind artwork then allows skipping the entrance into the vestibule', async ({ page }) => {
  await observeCamera(page);
  await page.route('**/museum.glb', async route => { await new Promise(resolve => setTimeout(resolve, 1200)); await route.continue(); });
  await page.goto('/');
  await expect(page.getByRole('progressbar', { name: 'Loading the room' })).toBeVisible();
  await expect(page.locator('.entrance-overlay img')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip entrance' })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Skip entrance' }).focus(); await page.getByRole('button', { name: 'Skip entrance' }).click();
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready');
  const pose = await cameraPose(page);
  expect([pose.x, pose.y, pose.z]).toEqual([4.1, 1.55, -1.435]);
  await page.locator('canvas').focus();
  await page.keyboard.down('w'); await page.waitForTimeout(300); await page.keyboard.up('w');
  expect(await cameraPose(page)).not.toEqual(pose);
});

test('motion-reduced entry resolves directly and reset keeps its original destination', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const pose = await cameraPose(page);
  expect([pose.x, pose.y, pose.z]).toEqual([4.1, 1.55, -1.435]);
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  const reset = await cameraPose(page);
  expect([reset.x, reset.y, reset.z]).toEqual([.55, 1.55, -2.65]);
});

test('loading failure offers retry without exposing a false ready state', async ({ page }) => {
  await page.route('**/museum.glb', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Reload and retry' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'error');
  await expect(page.getByRole('button', { name: 'Skip entrance' })).toHaveCount(0);
});

test('entrance title remains until the visitor changes position', async ({ page }) => {
  await observeCamera(page);
  await page.route('**/museum.glb', async route => { await new Promise(resolve => setTimeout(resolve, 1200)); await route.continue(); });
  await page.goto('/');
  const title = page.locator('.entrance-title');
  await expect(page.getByRole('progressbar', { name: 'Loading the room' })).toBeVisible();
  await expect(title).toHaveCount(0);
  await expect(title).toBeVisible({ timeout: 30000 });
  await expect(title).toContainText('The Wave');
  await expect(title).toContainText('Alte Nationalgalerie');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.locator('canvas').focus();
  await page.keyboard.down('j'); await page.waitForTimeout(300); await page.keyboard.up('j');
  await expect(title).toBeVisible();
  await page.keyboard.down('w');
  await expect(title).toHaveCount(0);
  await page.keyboard.up('w');
});
