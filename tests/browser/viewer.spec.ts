import { expect, test } from '@playwright/test';
import type { Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

declare global {
  interface Window {
    __THREE_DEVTOOLS__?: EventTarget;
    __museumProbe?: { camera: PerspectiveCamera; scene: Scene };
  }
}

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

test('walks through both side doors and returns using the production controls', async ({ page }, testInfo) => {
  test.setTimeout(120000);
  // Observe the actual rendered camera; no runtime debug hook or camera mutation.
  await page.addInitScript(() => {
    const observer = new EventTarget();
    window.__THREE_DEVTOOLS__ = observer;
    observer.addEventListener('observe', event => {
      const renderer = (event as CustomEvent).detail as WebGLRenderer;
      if (typeof renderer.render !== 'function') return;
      const render = renderer.render;
      renderer.render = function (scene, camera) {
        if (camera.type === 'PerspectiveCamera' && (camera as PerspectiveCamera).far === 50) {
          window.__museumProbe = { camera: camera as PerspectiveCamera, scene: scene as Scene };
        }
        render.call(this, scene, camera);
      };
    });
  });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Museum reference viewer' })).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const canvas = page.locator('canvas');
  const pose = () => page.evaluate(() => {
    const camera = window.__museumProbe!.camera;
    return { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y };
  });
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
  async function walkTo(x: number, z: number) {
    const current = await pose();
    const desiredYaw = Math.atan2(-(x - current.x), -(z - current.z));
    const delta = Math.atan2(Math.sin(current.yaw - desiredYaw), Math.cos(current.yaw - desiredYaw));
    // Pointer capture permits a large yaw change outside the canvas without teleporting.
    const bounds = (await canvas.boundingBox())!;
    const originX = bounds.x + bounds.width / 2, originY = bounds.y + bounds.height / 2;
    await page.mouse.move(originX, originY);
    await page.mouse.down();
    await page.mouse.move(originX + delta / .003, originY);
    await page.mouse.up();
    await canvas.focus();
    await page.keyboard.down('w');
    try {
      await expect.poll(async () => {
        const p = await pose();
        expect(p.y).toBe(1.55);
        return Math.hypot(p.x - x, p.z - z);
      }, { timeout: 20000, intervals: [20] }).toBeLessThan(.10);
    } finally { await page.keyboard.up('w'); }
  }
  await walkTo(0, -4.885);
  await walkTo(-4.1, -4.885);
  await canvas.screenshot({ path: testInfo.outputPath('left-vestibule.png') });
  await walkTo(0, -4.885);
  await walkTo(0, -1.435);
  await walkTo(3.9, -1.435);
  await canvas.screenshot({ path: testInfo.outputPath('right-vestibule.png') });
  await walkTo(0, -1.435);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(async () => { const p = await pose(); return [p.x, p.y, p.z]; }).toEqual([.55, 1.55, -2.65]);
});
