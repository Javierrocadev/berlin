import { expect, test } from '@playwright/test';
import { observeCamera, walkTo } from './navigation';

const trackName = 'Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg';

test('lazy-loads music on play, renders single-SVG circular piano top-right, respects reduced motion, and persists in contemplation', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', request => requests.push(request.url()));

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeCamera(page);
  await page.goto('/');

  const region = page.getByRole('region', { name: 'Museum reference viewer' });
  await expect(region).toHaveAttribute('data-state', 'ready', { timeout: 30000 });
  expect(requests.some(url => url.includes('/music/'))).toBe(false);

  const playButton = page.getByRole('button', { name: 'Play music' });
  await expect(playButton).toBeVisible();
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  await expect(playButton.locator('svg')).toHaveCount(1);
  expect(
    await playButton.locator('.piano-key').evaluateAll(els => els.length === 7 && els.every(el => getComputedStyle(el).animationName === 'none'))
  ).toBe(true);
  expect(
    await playButton.locator('.piano-white-key').evaluateAll(els =>
      els.length === 4 &&
      els.every(el => {
        const s = getComputedStyle(el);
        const o = parseFloat(s.opacity);
        return s.fill === 'rgb(255, 255, 255)' && o > 0 && o < 0.5;
      })
    )
  ).toBe(true);

  const viewport = page.viewportSize()!;
  const bounds = (await playButton.boundingBox())!;
  const borderRadius = await playButton.evaluate(el => getComputedStyle(el).borderRadius);
  expect(borderRadius).toBe('50%');
  expect(await playButton.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  expect(await playButton.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('0px');
  expect(await playButton.locator('.piano-black-key-0 polygon').first().evaluate(el => getComputedStyle(el).fill)).toBe('rgb(0, 0, 0)');
  expect(bounds.width).toBe(bounds.height);
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.x).toBeGreaterThan(viewport.width * 0.85);
  expect(bounds.y).toBeLessThan(100);

  await playButton.click();

  const pauseButton = page.getByRole('button', { name: 'Pause music' });
  await expect(pauseButton).toBeVisible();
  await expect(pauseButton).toHaveAttribute('data-playing', 'true');
  expect(await pauseButton.locator('.piano-black-key-0 polygon').first().evaluate(el => getComputedStyle(el).fill)).toBe('rgb(0, 0, 0)');
  expect(requests.some(url => url.includes(trackName))).toBe(true);
  expect(
    await pauseButton.locator('.piano-key').evaluateAll(els => els.every(el => getComputedStyle(el).animationName === 'none'))
  ).toBe(true);
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => ({ paused: el.paused, loop: el.loop }))).toEqual({
    paused: false,
    loop: true,
  });

  await walkTo(page, -1.2, -2.2);
  const paintingPoint = await page.evaluate(() => {
    const { scene, camera } = window.__museumProbe!;
    const point = camera.position.clone().set(.075, 0, 0);
    scene.getObjectByName('DieWelle_Canvas')!.localToWorld(point);
    return [point.x, point.y, point.z] as [number, number, number];
  });
  const turn = await page.evaluate(([tx, ty, tz]) => {
    const { camera } = window.__museumProbe!;
    const dx = tx - camera.position.x, dy = ty - camera.position.y, dz = tz - camera.position.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return {
      x: Math.atan2(Math.sin(camera.rotation.y - yaw), Math.cos(camera.rotation.y - yaw)) / .003,
      y: (camera.rotation.x - pitch) / .003,
    };
  }, paintingPoint);
  const canvasBox = (await page.locator('canvas').boundingBox())!;
  const cx = canvasBox.x + canvasBox.width / 2, cy = canvasBox.y + canvasBox.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + turn.x, cy + turn.y);
  await page.mouse.up();
  const projected = await page.evaluate(([tx, ty, tz]) => {
    const { camera } = window.__museumProbe!;
    const v = camera.position.clone().set(tx, ty, tz).project(camera);
    return { x: v.x, y: v.y };
  }, paintingPoint);
  await page.mouse.click(canvasBox.x + (projected.x + 1) * canvasBox.width / 2, canvasBox.y + (1 - projected.y) * canvasBox.height / 2);
  await expect(region).toHaveAttribute('data-navigation', 'contemplation');
  await expect(pauseButton).toBeVisible();
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(false);

  await pauseButton.click();
  await expect(playButton).toBeVisible();
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  await expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.volume)).toBe(0);

  expect(errors).toEqual([]);
});

test('animates CSS piano keys only while playing and ignores Space on canvas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');

  const region = page.getByRole('region', { name: 'Museum reference viewer' });
  await expect(region).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  const playButton = page.getByRole('button', { name: 'Play music' });
  const key = playButton.locator('.piano-black-key-0');
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  expect(await key.evaluate(el => getComputedStyle(el).animationName)).toBe('none');

  await page.locator('canvas').focus();
  await page.keyboard.press('Space');
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
  expect(await key.evaluate(el => getComputedStyle(el).animationName)).toBe('none');

  await playButton.click();

  const pauseButton = page.getByRole('button', { name: 'Pause music' });
  await expect(pauseButton).toHaveAttribute('data-playing', 'true');
  expect(await pauseButton.locator('.piano-black-key-0 polygon').first().evaluate(el => getComputedStyle(el).fill)).toBe('rgb(0, 0, 0)');
  expect(await pauseButton.locator('.piano-black-key-0').evaluate(el => getComputedStyle(el).animationName)).toBe('piano-press-once');
  expect(await pauseButton.locator('.piano-white-key-0').evaluate(el => getComputedStyle(el).animationName)).toBe('piano-white-press-once');
  expect(await pauseButton.locator('.piano-white-key-3').evaluate(el => getComputedStyle(el).animationName)).toBe('piano-white-press-once');
  expect(
    new Set(await pauseButton.locator('.piano-key').evaluateAll(els => els.map(el => getComputedStyle(el).animationDuration))).size
  ).toBe(7);
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(false);

  await pauseButton.click();
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  expect(await playButton.locator('.piano-black-key-0').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(await playButton.locator('.piano-white-key-0').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(await playButton.locator('.piano-white-key-3').evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  await expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
});

test('fades out volume smoothly before pausing, restores volume on replay, and cancels fade on mid-fade resume', async ({ page }) => {
  type AudioProbe = {
    volumeChanges: Array<{ volume: number; paused: boolean }>;
    pauseVolumes: number[];
  };

  await page.goto('/');

  const region = page.getByRole('region', { name: 'Museum reference viewer' });
  await expect(region).toHaveAttribute('data-state', 'ready', { timeout: 30000 });

  const playButton = page.getByRole('button', { name: 'Play music' });
  const pauseButton = page.getByRole('button', { name: 'Pause music' });

  await playButton.click();
  await expect(pauseButton).toBeVisible();
  await expect(pauseButton).toHaveAttribute('data-playing', 'true');
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => ({ paused: el.paused, volume: el.volume }))).toEqual({
    paused: false,
    volume: 1,
  });

  await page.locator('audio').evaluate((el: HTMLAudioElement) => {
    const probe: AudioProbe = { volumeChanges: [], pauseVolumes: [] };
    (window as unknown as { __audioProbe?: AudioProbe }).__audioProbe = probe;
    el.addEventListener('volumechange', () => {
      probe.volumeChanges.push({ volume: el.volume, paused: el.paused });
    });
    el.addEventListener('pause', () => {
      probe.pauseVolumes.push(el.volume);
    });
  });

  await pauseButton.click();
  await expect(playButton).toHaveAttribute('data-playing', 'false');
  await expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);

  const probe = await page.evaluate(() => (window as unknown as { __audioProbe?: AudioProbe }).__audioProbe!);
  const intermediate = probe.volumeChanges.filter(entry => !entry.paused && entry.volume > 0 && entry.volume < 1);
  expect(intermediate.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < intermediate.length; i++) {
    expect(intermediate[i].volume).toBeLessThan(intermediate[i - 1].volume);
  }
  expect(probe.pauseVolumes.at(-1)).toBe(0);

  await playButton.click();
  await expect(pauseButton).toBeVisible();
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => ({ paused: el.paused, volume: el.volume }))).toEqual({
    paused: false,
    volume: 1,
  });

  await pauseButton.click();
  await expect
    .poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.volume), { intervals: [30, 50, 50], timeout: 2000 })
    .toBeLessThan(0.95);
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => el.paused)).toBe(false);

  await playButton.click();
  await expect(pauseButton).toBeVisible();
  await expect(pauseButton).toHaveAttribute('data-playing', 'true');
  await expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.volume)).toBe(1);

  await page.waitForTimeout(1000);
  expect(await page.locator('audio').evaluate((el: HTMLAudioElement) => ({ paused: el.paused, volume: el.volume }))).toEqual({
    paused: false,
    volume: 1,
  });
});
