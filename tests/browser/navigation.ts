import { expect, type Page } from '@playwright/test';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

type ObservedPose = { x: number; y: number; z: number; yaw: number; pitch: number };
declare global {
  interface Window {
    __THREE_DEVTOOLS__?: EventTarget;
    __museumProbe?: { camera: PerspectiveCamera; scene: Scene };
    __museumFrames?: ObservedPose[];
  }
}

export async function observeCamera(page: Page) {
  // Read-only observation of the rendered camera, never a production debug API.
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
          window.__museumFrames?.push({ x: camera.position.x, y: camera.position.y, z: camera.position.z,
            yaw: camera.rotation.y, pitch: camera.rotation.x });
        }
        render.call(this, scene, camera);
      };
    });
  });
}

export const cameraPose = (page: Page) => page.evaluate(() => {
  const camera = window.__museumProbe!.camera;
  return { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y, pitch: camera.rotation.x };
});

export async function dragLook(page: Page, pixels: number) {
  const canvas = page.locator('canvas');
  const bounds = (await canvas.boundingBox())!;
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + pixels, y);
  await page.mouse.up();
}

export async function walkTo(page: Page, x: number, z: number) {
  const current = await cameraPose(page);
  const desired = Math.atan2(-(x - current.x), -(z - current.z));
  const delta = Math.atan2(Math.sin(current.yaw - desired), Math.cos(current.yaw - desired));
  await dragLook(page, delta / .003);
  await page.locator('canvas').focus();
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const p = await cameraPose(page);
      expect(p.y).toBe(1.55);
      return Math.hypot(p.x - x, p.z - z);
    }, { timeout: 20000, intervals: [20] }).toBeLessThan(.10);
  } finally { await page.keyboard.up('w'); }
}
