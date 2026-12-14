import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Mesh, MeshBasicMaterial } from 'three';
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

test('credit plaque outline stays active without range limit and opens centered note overlay from afar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  const externalRequests = () => requests.filter(url => !url.startsWith('http://127.0.0.1:4173/'));

  await observeCamera(page);
  await page.goto('/');
  const viewer = region(page);
  const canvas = page.locator('canvas');
  const overlay = page.locator('.credit-overlay');
  const plaque = 'Vestibule_Credit_Plaque';
  const face: [number, number, number] = [4.8075, 1.6, -1.435];
  await expect(viewer).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  expect(externalRequests()).toEqual([]);
  await expect(canvas).toHaveAttribute('data-credit-highlight', 'true');
  await expect(overlay).toHaveCount(0);
  expect(await page.evaluate(name => {
    const { scene } = window.__museumProbe!;
    const mesh = scene.getObjectByName(name) as Mesh | undefined;
    const body = scene.getObjectByName(`${name}_Body`) as Mesh | undefined;
    if (!mesh || !body) return null;
    const material = mesh.material as MeshBasicMaterial;
    return { hasMap: material.map !== null, opacity: material.opacity, bodyVisible: body.visible };
  }, plaque)).toEqual({ hasMap: false, opacity: 0, bodyVisible: true });

  await walkTo(page, -0.5, -1.435);
  const far = await cameraPose(page);
  expect(Math.hypot(far.x - face[0], far.z - face[2])).toBeGreaterThan(5);
  await expect(canvas).toHaveAttribute('data-credit-highlight', 'true');
  await expect.poll(() => page.evaluate(name => {
    const { scene, camera } = window.__museumProbe!;
    let visible = false;
    scene.getObjectByName(name)!.parent!.traverse(node => {
      if (node.name === 'interaction-outline' && Math.abs(node.getWorldPosition(camera.position.clone()).x - 4.8235) < .02) {
        visible ||= node.visible;
      }
    });
    return visible;
  }, plaque)).toBe(true);

  await lookAtWorldPoint(page, face);
  const before = await cameraPose(page);
  await clickWorldPoint(page, face);
  await expect(viewer).toHaveAttribute('data-navigation', 'contemplation');
  await expect(canvas).toHaveAttribute('data-credit-highlight', 'false');
  await expect.poll(() => page.evaluate(name => {
    const { scene, camera } = window.__museumProbe!;
    const center = scene.getObjectByName(name)!.getWorldPosition(camera.position.clone()).project(camera);
    return Math.hypot(center.x, center.y);
  }, plaque)).toBeLessThan(.02);
  await expect(overlay).toBeVisible();
  for (const text of ['javierroca', 'En unos días complicados', 'Clair de lune']) {
    await expect(overlay).toContainText(text);
  }
  for (const omitted of ['Claude Debussy', 'Suite bergamasque', 'Música']) {
    await expect(overlay).not.toContainText(omitted);
  }
  const link = overlay.getByRole('link', { name: 'Ver perfil en LinkedIn' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://www.linkedin.com/in/javierrocap');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const leave = page.getByRole('button', { name: 'Dejar de ver la nota' });
  await expect(leave).toBeVisible();
  await expect(leave).toHaveAttribute('lang', 'es');

  const card = overlay.locator('.credit-card');
  const music = page.locator('.music-toggle');
  for (const [width, height] of [[1440, 1000], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(([w, h]) => {
      const rect = document.querySelector('canvas')?.getBoundingClientRect();
      const { camera } = window.__museumProbe!;
      return Boolean(rect && Math.abs(rect.width - w) <= 1 && Math.abs(rect.height - h) <= 1 && Math.abs(camera.aspect - w / h) <= .01);
    }, [width, height] as const)).toBe(true);
    await expect(card).toBeVisible();
    await expect(music).toBeVisible();
    const canvasBox = (await canvas.boundingBox())!;
    const ndc = await page.evaluate(name => {
      const { scene, camera } = window.__museumProbe!;
      const mesh = scene.getObjectByName(name) as Mesh;
      const pos = mesh.geometry.getAttribute('position');
      const vertex = camera.position.clone();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        vertex.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        mesh.localToWorld(vertex).project(camera);
        minX = Math.min(minX, vertex.x); maxX = Math.max(maxX, vertex.x);
        minY = Math.min(minY, vertex.y); maxY = Math.max(maxY, vertex.y);
      }
      return { minX, maxX, minY, maxY };
    }, plaque);
    const plaqueRect = {
      x: canvasBox.x + (ndc.minX + 1) * canvasBox.width / 2,
      y: canvasBox.y + (1 - ndc.maxY) * canvasBox.height / 2,
      width: (ndc.maxX - ndc.minX) * canvasBox.width / 2,
      height: (ndc.maxY - ndc.minY) * canvasBox.height / 2,
    };
    const box = (await card.boundingBox())!;
    expect(Math.abs(box.x - plaqueRect.x)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.y - plaqueRect.y)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.width - plaqueRect.width)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.height - plaqueRect.height)).toBeLessThanOrEqual(4);
    const scrollState = await card.evaluate(el => {
      const style = getComputedStyle(el);
      return {
        scrollH: el.scrollHeight,
        clientH: el.clientHeight,
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
        overflowY: style.overflowY,
        backgroundColor: style.backgroundColor,
        color: style.color,
      };
    });
    expect(scrollState.scrollH).toBeLessThanOrEqual(scrollState.clientH + 1);
    expect(scrollState.scrollW).toBeLessThanOrEqual(scrollState.clientW + 1);
    expect(scrollState.overflowY).toBe('hidden');
    expect(scrollState.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(scrollState.color).toBe('rgb(22, 20, 17)');
    expect(await boxesOverlap(card, leave)).toBe(false);
    expect(await boxesOverlap(card, music)).toBe(false);
  }

  await page.keyboard.press('Escape');
  await expect(viewer).toHaveAttribute('data-navigation', 'standing');
  await expect(overlay).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-credit-highlight', 'true');
  const after = await cameraPose(page);
  expect([after.x, after.y, after.z]).toEqual([before.x, before.y, before.z]);
  expect(after.yaw).toBeCloseTo(before.yaw, 14);

  await clickWorldPoint(page, face);
  await expect(leave).toBeVisible();
  await leave.click();
  await expect(viewer).toHaveAttribute('data-navigation', 'standing');
  await expect(overlay).toHaveCount(0);
  await expect(canvas).toBeFocused();
  expect(externalRequests()).toEqual([]);
  expect(errors).toEqual([]);
});
