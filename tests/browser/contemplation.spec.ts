import { expect, test } from '@playwright/test';
import type { Mesh } from 'three';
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
  await walkTo(page, -1.2, -2.2);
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
  await page.getByRole('button', { name: 'Return to exploration' }).focus(); await page.getByRole('button', { name: 'Return to exploration' }).click();
  expect((await cameraPose(page)).x).toBe(before.x);
  await expect(page.locator('canvas')).toBeFocused();
  await page.getByRole('button', { name: 'Contemplate the painting' }).focus(); await page.getByRole('button', { name: 'Contemplate the painting' }).click();
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  expect((await cameraPose(page)).x).toBe(.55);
  await expect(page.locator('canvas')).toBeFocused();
});

test('returns exactly to either vestibule without held input or stale snapshots', async ({ page }) => {
  test.setTimeout(90000);
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Reset view' }).focus(); await page.getByRole('button', { name: 'Reset view' }).click();
  for (const [x, z] of [[-4.1, -4.885], [3.9, -1.435]]) {
    await walkTo(page, 0, z); await walkTo(page, x, z);
    const before = await cameraPose(page);
    for (let repeat = 0; repeat < 2; repeat++) {
      await page.getByRole('button', { name: 'Contemplate the painting' }).focus(); await page.getByRole('button', { name: 'Contemplate the painting' }).click();
      await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
      await page.getByRole('button', { name: 'Return to exploration' }).focus(); await page.getByRole('button', { name: 'Return to exploration' }).click();
      const after = await cameraPose(page);
      expect([after.x, after.y, after.z]).toEqual([before.x, before.y, before.z]);
      expect(after.yaw).toBeCloseTo(before.yaw, 14);
    }
    await walkTo(page, 0, z);
  }
});


test('plaque opens a centered information card and closes with Escape', async ({ page }) => {
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const open = page.getByRole('button', { name: 'Open artwork information' });
  await open.focus(); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Artwork information' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Gustave Courbet')).toBeVisible();
  await expect(dialog.getByText('Die Welle')).toBeVisible();
  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
});


test('clicking the highlighted plaque centers the model', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await walkTo(page, -1.2, -2.2);
  await walkTo(page, -1.2, -3.27);
  const turn = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const target = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!.getWorldPosition(camera.position.clone()).sub(camera.position);
    const yaw = Math.atan2(-target.x, -target.z);
    const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z));
    return { x: Math.atan2(Math.sin(camera.rotation.y - yaw), Math.cos(camera.rotation.y - yaw)) / .003, y: (camera.rotation.x - pitch) / .003 };
  });
  const canvas = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width / 2 + turn.x, canvas.y + canvas.height / 2 + turn.y);
  await page.mouse.up();
  const point = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
    const point = plaque.getWorldPosition(camera.position.clone()).project(camera);
    return { x: point.x, y: point.y };
  });
  await expect(page.locator('canvas')).toHaveAttribute('data-plaque-highlight', 'true');
  const link = page.getByRole('link', { name: 'Ver en el catálogo del museo' });
  await expect(link).not.toBeVisible();
  const standingFov = await page.evaluate(() => window.__museumProbe!.camera.fov);
  const b = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(b.x + (point.x + 1) * b.width / 2, b.y + (1 - point.y) * b.height / 2);
  await expect.poll(() => page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
    const center = plaque.getWorldPosition(camera.position.clone()).project(camera);
    return Math.hypot(center.x, center.y);
  })).toBeLessThan(.02);
  const facing = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
    const direction = camera.position.clone().sub(plaque.getWorldPosition(camera.position.clone())).normalize();
    return direction.toArray();
  });
  expect(facing[0]).toBeCloseTo(Math.sin(38 * Math.PI / 180), 2);
  expect(facing[1]).toBeCloseTo(Math.cos(38 * Math.PI / 180), 2);
  expect(facing[2]).toBeCloseTo(0, 2);
  expect(await page.evaluate(() => window.__museumProbe!.camera.fov)).toBeLessThan(standingFov);
  await expect(page.getByRole('dialog', { name: 'Artwork information' })).not.toBeVisible();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('lang', 'es');
  await expect(link).toHaveAttribute('href', 'https://search.smb.museum/en/object/obj-965168');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  for (const [width, height] of [[1440, 1000], [400, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(([w, h]) => {
      const rect = document.querySelector('canvas')?.getBoundingClientRect();
      const { scene, camera } = window.__museumProbe!;
      if (!rect || Math.abs(rect.width - w) > 1 || Math.abs(rect.height - h) > 1 || Math.abs(camera.aspect - w / h) > .01) return false;
      const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
      const vertex = camera.position.clone();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = -Infinity;
      plaque.traverse(child => {
        if (!('isMesh' in child) || !(child as Mesh).isMesh || child.name === 'interaction-outline') return;
        const mesh = child as Mesh;
        const pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          vertex.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          mesh.localToWorld(vertex).project(camera);
          minX = Math.min(minX, vertex.x); maxX = Math.max(maxX, vertex.x);
          minY = Math.min(minY, vertex.y); maxY = Math.max(maxY, vertex.y);
          maxZ = Math.max(maxZ, vertex.z);
        }
      });
      return Math.max(Math.abs(minX), Math.abs(maxX)) < .85
        && Math.max(Math.abs(minY), Math.abs(maxY)) < .85
        && maxZ < 1
        && Math.max(maxX - minX, maxY - minY) / 2 > .60;
    }, [width, height] as const)).toBe(true);
    const canvasBox = (await page.locator('canvas').boundingBox())!;
    const ndc = await page.evaluate(() => {
      const { scene, camera } = window.__museumProbe!;
      const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
      const vertex = camera.position.clone();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      plaque.traverse(child => {
        if (!('isMesh' in child) || !(child as Mesh).isMesh || child.name === 'interaction-outline') return;
        const mesh = child as Mesh;
        const pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          vertex.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          mesh.localToWorld(vertex).project(camera);
          minX = Math.min(minX, vertex.x); maxX = Math.max(maxX, vertex.x);
          minY = Math.min(minY, vertex.y); maxY = Math.max(maxY, vertex.y);
        }
      });
      return { minX, maxX, minY, maxY };
    });
    const plaqueRect = {
      left: canvasBox.x + (ndc.minX + 1) * canvasBox.width / 2,
      right: canvasBox.x + (ndc.maxX + 1) * canvasBox.width / 2,
      top: canvasBox.y + (1 - ndc.maxY) * canvasBox.height / 2,
      bottom: canvasBox.y + (1 - ndc.minY) * canvasBox.height / 2,
    };
    const linkBox = (await link.boundingBox())!;
    expect(linkBox.x).toBeGreaterThanOrEqual(plaqueRect.left - 1);
    expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(plaqueRect.right + 1);
    expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(plaqueRect.bottom + 1);
    expect(linkBox.y).toBeGreaterThanOrEqual(plaqueRect.top + (plaqueRect.bottom - plaqueRect.top) * .65);
    expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await expect(link).not.toBeVisible();
  expect(await page.evaluate(() => window.__museumProbe!.camera.fov)).toBeCloseTo(2 * Math.atan(36 / (2 * 28)) * 180 / Math.PI, 4);
});


test('artwork, plaque and bench share 4 m highlight and click detection from reset view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Reset view' }).focus();
  await page.getByRole('button', { name: 'Reset view' }).click();
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-artwork-highlight', 'true');
  await expect(canvas).toHaveAttribute('data-plaque-highlight', 'true');
  await expect(canvas).toHaveAttribute('data-bench-highlight', 'true');
  const bounds = (await canvas.boundingBox())!;
  const project = (name: string, offset?: [number, number, number]) => page.evaluate(([targetName, local]) => {
    const { scene, camera } = window.__museumProbe!;
    const object = scene.getObjectByName(targetName)!;
    const point = local ? camera.position.clone().set(...local) : object.getWorldPosition(camera.position.clone());
    if (local) object.localToWorld(point);
    point.project(camera);
    return { x: point.x, y: point.y };
  }, [name, offset] as const);
  const link = page.getByRole('link', { name: 'Ver en el catálogo del museo' });
  const painting = await project('DieWelle_Canvas', [.075, 0, 0]);
  await page.mouse.click(bounds.x + (painting.x + 1) * bounds.width / 2, bounds.y + (1 - painting.y) * bounds.height / 2);
  await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
  await expect(link).not.toBeVisible();
  await page.keyboard.press('Escape');
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  const plaque = await project('DieWelle_Museum_Title_Plaque');
  await page.mouse.click(bounds.x + (plaque.x + 1) * bounds.width / 2, bounds.y + (1 - plaque.y) * bounds.height / 2);
  await expect(region(page)).toHaveAttribute('data-navigation', 'contemplation');
  await expect.poll(() => page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const target = scene.getObjectByName('DieWelle_Museum_Title_Plaque')!;
    const center = target.getWorldPosition(camera.position.clone()).project(camera);
    return Math.hypot(center.x, center.y);
  })).toBeLessThan(.02);
  await expect(link).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  await expect(link).not.toBeVisible();
});

test('distant artwork and plaque cannot be selected', async ({ page }) => {
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  await expect(page.locator('canvas')).toHaveAttribute('data-artwork-highlight', 'false');
  await expect(page.locator('canvas')).toHaveAttribute('data-plaque-highlight', 'false');
  for (const name of ['DieWelle_Canvas', 'DieWelle_Museum_Title_Plaque']) {
    const point = await page.evaluate(name => {
      const { scene, camera } = window.__museumProbe!;
      const object = scene.getObjectByName(name)!;
      const point = object.getWorldPosition(camera.position.clone()).project(camera);
      return { x: point.x, y: point.y };
    }, name);
    const bounds = (await page.locator('canvas').boundingBox())!;
    await page.mouse.click(bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2);
    await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  }
});

test('painting travel renders intermediate frames in both directions', async ({ page }) => {
  await observeCamera(page); await page.goto('/');
  await expect(region(page)).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  const before = await cameraPose(page);
  await page.evaluate(() => { window.__museumFrames = []; });
  await page.getByRole('button', { name: 'Contemplate the painting' }).click();
  await page.waitForTimeout(1400);
  const target = await cameraPose(page);
  let frames = await page.evaluate(() => window.__museumFrames!);
  expect(frames.some(p => Math.abs(p.x - before.x) > .01 && Math.abs(p.x - target.x) > .01)).toBe(true);
  await page.evaluate(() => { window.__museumFrames = []; });
  await page.getByRole('button', { name: 'Return to exploration' }).click();
  await expect(region(page)).toHaveAttribute('data-navigation', 'standing');
  frames = await page.evaluate(() => window.__museumFrames!);
  expect(frames.some(p => Math.abs(p.x - before.x) > .01 && Math.abs(p.x - target.x) > .01)).toBe(true);
  expect((await cameraPose(page)).x).toBe(before.x);
});
