import { expect, test, type Page } from '@playwright/test';
import type { Mesh } from 'three';
import { observeCamera, cameraPose, walkTo } from './navigation';

// Postprocessing can differ by one 8-bit channel value across otherwise identical frames.
async function imagesMatch(page: Page, first: { toString(encoding: 'base64'): string }, second: { toString(encoding: 'base64'): string }) {
  return page.evaluate(async ([a, b]) => {
    const images = await Promise.all([a, b].map(data => new Promise<HTMLImageElement>(resolve => {
      const image = new Image(); image.onload = () => resolve(image); image.src = `data:image/png;base64,${data}`;
    })));
    if (images[0].width !== images[1].width || images[0].height !== images[1].height) return false;
    const canvas = document.createElement('canvas'); canvas.width = images[0].width; canvas.height = images[0].height;
    const context = canvas.getContext('2d')!;
    context.drawImage(images[0], 0, 0); const before = context.getImageData(0, 0, canvas.width, canvas.height).data;
    context.drawImage(images[1], 0, 0); const after = context.getImageData(0, 0, canvas.width, canvas.height).data;
    return before.every((value, index) => Math.abs(value - after[index]) <= 1);
  }, [first.toString('base64'), second.toString('base64')]);
}

test.beforeEach(async ({ page }) => observeCamera(page));

test('loads local assets and presents guarded navigation controls', async ({ page }, testInfo) => {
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
  await expect(page.getByRole('button', { name: 'Sit on bench' })).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText('Standing · 1.55 m');
  await page.getByRole('button', { name: 'Reset view' }).focus();
  await page.keyboard.press('Enter');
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
  await page.addStyleTag({ content: '.walking-hint, .entrance-title { visibility: hidden; }' });
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  // These existing navigation checks start from the original reset pose.
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  const canvas = page.locator('canvas');
  await canvas.focus();
  await page.keyboard.press('Shift');
  await expect(canvas).toBeFocused();
  const initialPose = await cameraPose(page);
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
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  await canvas.focus();
  await page.keyboard.press('Shift');
  expect(await cameraPose(page)).toEqual(initialPose);
  expect(await imagesMatch(page, initial, await canvas.screenshot())).toBe(true);
  await page.keyboard.press('Escape');
  await expect(canvas).not.toBeFocused();
});

test('pointer look can reset to the original standing view', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  // These existing navigation checks start from the original reset pose.
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  const canvas = page.locator('canvas');
  await canvas.focus();
  await page.keyboard.press('Shift'); // Match keyboard focus-visible state before both captures.
  const initialPose = await cameraPose(page);
  const initial = await canvas.screenshot();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 200, bounds.y + 200);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 350, bounds.y + 250, { steps: 6 });
  await page.mouse.up();
  expect((await canvas.screenshot()).equals(initial)).toBe(false);
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  await canvas.focus();
  await page.keyboard.press('Shift');
  expect(await cameraPose(page)).toEqual(initialPose);
  expect(await imagesMatch(page, initial, await canvas.screenshot())).toBe(true);
});

test('walks through both side doors and returns using the production controls', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  // These existing navigation checks start from the original reset pose.
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  const canvas = page.locator('canvas');
  // Confirm the decoded/exported GLB really has floor under both passage routes.
  const floorCoverage = await page.evaluate(() => {
    const samples = [[-2.6, -4.885], [-4.1, -4.885], [2.6, -1.435], [3.9, -1.435]];
    const covered = samples.map(() => false);
    window.__museumProbe!.scene.traverse(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const positions = mesh.geometry.attributes.position, indices = mesh.geometry.index;
      const count = indices ? indices.count : positions.count;
      for (let i = 0; i < count; i += 3) {
        const triangle = [0, 1, 2].map(offset => mesh.position.clone()
          .fromBufferAttribute(positions, indices ? indices.getX(i + offset) : i + offset).applyMatrix4(mesh.matrixWorld));
        if (!triangle.every(p => Math.abs(p.y) < .02)) continue;
        samples.forEach(([x, z], sample) => {
          const sides = triangle.map((a, corner) => {
            const b = triangle[(corner + 1) % 3];
            return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
          });
          const area = triangle[0].clone().sub(triangle[1]).cross(triangle[2].clone().sub(triangle[1])).length();
          if (area > 1e-8 && (sides.every(v => v >= -1e-8) || sides.every(v => v <= 1e-8))) covered[sample] = true;
        });
      }
    });
    return covered;
  });
  expect(floorCoverage).toEqual([true, true, true, true]);
  await walkTo(page, 0, -4.885);
  await walkTo(page, -4.1, -4.885);
  await canvas.screenshot({ path: testInfo.outputPath('left-vestibule.png') });
  await walkTo(page, 0, -4.885);
  await walkTo(page, 0, -1.435);
  await walkTo(page, 3.9, -1.435);
  await canvas.screenshot({ path: testInfo.outputPath('right-vestibule.png') });
  await walkTo(page, 0, -1.435);
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(async () => { const p = await cameraPose(page); return [p.x, p.y, p.z]; }).toEqual([.55, 1.55, -2.65]);
});
