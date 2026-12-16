import { downloadPercent } from '../src/experience/downloadProgress';
import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Texture } from 'three';
import { toWorld, referencePose } from '../src/configuration/scene';
import { bindLightmaps, applyLightmapScale, applyWindowBlindsLighting } from '../src/experience/lightmaps';
import { museumLighting } from '../src/domain/lighting';
import { walk, insideRoom, standingHeight, clampPitch } from '../src/domain/walking';
import { canSit, moveSeated, turnSeated, createBenchTrip, sampleBenchTrip } from '../src/domain/bench';

describe('reference camera contract', () => {
  it('converts Blender coordinates once and preserves configured heights', () => {
    expect(toWorld([2, 3, 4])).toEqual([2, 4, -3]);
    expect(referencePose('standing').position).toEqual([0.55, 1.55, -2.65]);
    expect(referencePose('seated').position).toEqual([0.65, 1.18, -0.22]);
  });
  it('rejects invalid coordinates instead of placing an unsafe camera', () => {
    expect(() => toWorld([NaN, 0, 0])).toThrow();
    expect(() => toWorld([1, 2])).toThrow();
  });
});

describe('standing navigation', () => {
  it('moves on the eye-height plane and normalizes diagonal movement', () => {
    const straight = walk([0, 0, -3], 0, 1, 0, .05);
    const diagonal = walk([0, 0, -3], 0, 1, 1, .05);
    expect(straight[1]).toBe(standingHeight);
    expect(straight[2]).toBeLessThan(-3);
    expect(Math.hypot(diagonal[0], diagonal[2] + 3)).toBeCloseTo(Math.abs(straight[2] + 3));
  });
  it('contains movement at straight walls and chamfered apse corners', () => {
    for (const yaw of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      let position: [number, number, number] = [0, standingHeight, -3];
      for (let i = 0; i < 500; i++) position = walk(position, yaw, 1, 1, .05);
      expect(insideRoom([position[0], position[2]])).toBe(true);
      expect(position[1]).toBe(standingHeight);
    }
  });
  it('slides along walls and clamps elapsed time after a pause', () => {
    const slide = walk([1.855, standingHeight, -3], 0, 1, 1, .05);
    expect(slide[0]).toBeCloseTo(1.855);
    expect(slide[2]).toBeLessThan(-3);
    expect(walk([0, standingHeight, -3], 0, 1, 0, 20)).toEqual(walk([0, standingHeight, -3], 0, 1, 0, .05));
    expect(clampPitch(5)).toBeLessThan(Math.PI / 2);
    expect(clampPitch(-5)).toBeGreaterThan(-Math.PI / 2);
  });

  function move(position: [number, number, number], side: number, forward = 0, frames = 100) {
    for (let i = 0; i < frames; i++) {
      position = walk(position, 0, forward, side, .05);
      expect(position[1]).toBe(standingHeight);
      expect(insideRoom([position[0], position[2]])).toBe(true);
    }
    return position;
  }

  it.each([[-1, -4.885, -4.675], [1, -1.435, 4.275]])(
    'enters vestibule %s through its doorway and returns without seam barriers', (side, z, back) => {
      const entered = move([0, standingHeight, z], side);
      expect(entered[0]).toBeCloseTo(back);
      expect(entered[2]).toBeCloseTo(z);
      const returned = move(entered, -side, 0, 60);
      expect(Math.abs(returned[0])).toBeLessThan(1.855);
      expect(returned[2]).toBeCloseTo(z);
    },
  );

  it('keeps solid walls and the bench approach closed beside the doors', () => {
    for (const [side, z] of [[-1, -3], [-1, -6], [1, -3]]) {
      const stopped = move([0, standingHeight, z], side);
      expect(Math.abs(stopped[0])).toBeLessThanOrEqual(1.855 + 1e-8);
    }
    expect(insideRoom([2.5, -.8])).toBe(false);
    expect(insideRoom([0, -.4])).toBe(false);
  });

  it.each([[-1, -4.1, -4.885, -3.835, -5.935], [1, 3.9, -1.435, -.585, -2.285]])(
    'contains and slides inside vestibule %s with paused and diagonal input', (_, x, z, south, north) => {
      const up = move([x, standingHeight, z], 0, 1);
      const down = move([x, standingHeight, z], 0, -1);
      expect(up[2]).toBeCloseTo(north);
      expect(down[2]).toBeCloseTo(south);
      const slide = walk(up, 0, 1, .2, .05);
      expect(slide[2]).toBeCloseTo(north);
      expect(slide[0]).toBeGreaterThan(x);
      expect(walk(up, 0, 1, .2, 20)).toEqual(slide);
    },
  );

  it('does not cut a concave doorway corner between two valid endpoints', () => {
    // Both endpoints are inside a region, but their segment crosses the wall clearance.
    const start: [number, number, number] = [1.84, standingHeight, -1.77];
    const target = [1.89, -1.755];
    expect(insideRoom(target)).toBe(true);
    const result = walk(start, 0, -.3, 1, 1 / 24);
    for (let t = 0; t <= 1; t += .01) {
      expect(insideRoom([start[0] + (result[0] - start[0]) * t, start[2] + (result[2] - start[2]) * t])).toBe(true);
    }
    expect(Math.hypot(result[0] - start[0], result[2] - start[2])).toBeLessThanOrEqual(.05 + 1e-8);
  });
});

describe('bench navigation', () => {
  it('moves along the rail without leaving its endpoints or seated height', () => {
    expect(moveSeated([1.54, 7, 9], 1, .05)).toEqual([1.55, 1.18, -.22]);
    expect(moveSeated([-1.54, 7, 9], -1, .05)).toEqual([-1.55, 1.18, -.22]);
    expect(moveSeated([0, 1.18, -.22], 1, 20)).toEqual(moveSeated([0, 1.18, -.22], 1, .05));
    expect(moveSeated([0, 1.18, -.22], 0, .05)).toEqual([0, 1.18, -.22]);
  });
  it('limits keyboard and large pointer turns to the same forward hemisphere', () => {
    expect(turnSeated(0, 100)).toBeCloseTo(Math.PI / 2);
    expect(turnSeated(0, -100)).toBeCloseTo(-Math.PI / 2);
    expect(turnSeated(Math.PI / 2, .2)).toBeCloseTo(Math.PI / 2);
    expect(turnSeated(-Math.PI / 2, -.2)).toBeCloseTo(-Math.PI / 2);
    expect(turnSeated(Math.PI * 2 + .2, .1)).toBeCloseTo(.3);
  });
  it('allows sitting from farther in front while keeping the route within the room', () => {
    for (const position of [[.55, 1.55, -1.8], [.55, 1.55, -2.65], [1.75, 1.55, -1.3], [0, 1.55, -5.27]] as [number, number, number][]) {
      const start = { position, yaw: 0, pitch: 0 };
      expect(canSit(start.position)).toBe(true);
      const trip = createBenchTrip('sit', start);
      expect(trip).not.toBeNull();
      for (let t = 0; t <= 1; t += .05) {
        const [px, height, z] = sampleBenchTrip(trip!, t).position;
        expect(height).toBeGreaterThanOrEqual(1.18);
        expect(height).toBeLessThanOrEqual(1.55);
        if (z <= -.95) expect(insideRoom([px, z])).toBe(true);
      }
      expect(sampleBenchTrip(trip!, 1).position).toEqual([Math.max(-1.55, Math.min(1.55, position[0])), 1.18, -.22]);
    }
  });
  it('only offers sitting within the safe front approach, not from either vestibule', () => {
    for (const x of [-1.55, 0, 1.55]) expect(canSit([x, 1.55, -1.3])).toBe(true);
    for (const point of [[0, 1.55, -5.28], [.55, 1.55, -5.6], [-4, 1.55, -4.885], [3.9, 1.55, -1.435], [1.9, 1.55, -1.11]]) {
      expect(canSit(point)).toBe(false);
      expect(createBenchTrip('sit', { position: point as [number, number, number], yaw: 0, pitch: 0 })).toBeNull();
    }
  });
  it.each([-1.55, 0, 1.55])('uses a safe reversible approach at rail X=%s', x => {
    const start = { position: [x, 1.55, -1.4] as [number, number, number], yaw: Math.PI, pitch: -.2 };
    const sit = createBenchTrip('sit', start)!;
    expect(sampleBenchTrip(sit, 0)).toEqual(start);
    const seated = sampleBenchTrip(sit, 1);
    expect(seated.position).toEqual([x, 1.18, -.22]);
    expect(Math.abs(seated.yaw)).toBeLessThanOrEqual(Math.PI / 2);
    const stand = createBenchTrip('stand', seated)!;
    for (const trip of [sit, stand]) {
      for (let t = 0; t <= 1; t += .01) {
        const [px, height, z] = sampleBenchTrip(trip, t).position;
        expect(px).toBe(x);
        expect(height).toBeGreaterThanOrEqual(1.18);
        expect(height).toBeLessThanOrEqual(1.55);
        if (z <= -.95) expect(insideRoom([px, z])).toBe(true);
        else expect(z).toBeLessThanOrEqual(-.22);
      }
    }
    expect(sampleBenchTrip(stand, 1).position).toEqual([x, 1.55, -.95]);
    expect(sampleBenchTrip(stand, 1).yaw).toBe(seated.yaw);
  });
});

describe('external lightmaps', () => {
  function fixture(uv = true) {
    const scene = new Scene();
    const material = new MeshStandardMaterial();
    material.name = 'wall';
    const geometry = new PlaneGeometry();
    if (uv) geometry.setAttribute('uv1', geometry.attributes.uv.clone());
    scene.add(new Mesh(geometry, material));
    return { scene, material };
  }
  const atlases = [{ materials: ['wall'], lightMapIntensity: 4 }];
  it('binds by material, preserves AO, and uses the secondary UV channel', () => {
    const { scene, material } = fixture();
    const ao = new Texture();
    material.aoMap = ao;
    const texture = new Texture();
    bindLightmaps(scene, atlases, [texture]);
    expect(material.lightMap).toBe(texture);
    expect(material.aoMap).toBe(ao);
    expect(texture.channel).toBe(1);
    expect(texture.flipY).toBe(false);
    expect(material.lightMapIntensity).toBe(4);
    expect(material.userData.baseLightMapIntensity).toBe(4);
    expect(material.customProgramCacheKey()).toBe('baked-lightmap-no-ibl-diffuse');
    const mockShader = { fragmentShader: '#include <lights_fragment_end>' };
    material.onBeforeCompile(mockShader as never, {} as never);
    expect(mockShader.fragmentShader).toContain('iblIrradiance *= material.metalness;');
  });
  it('rescales baked lightmaps and updates window blind emissive properties', () => {
    const { scene, material } = fixture();
    bindLightmaps(scene, atlases, [new Texture()]);
    const blindMaterial = new MeshStandardMaterial();
    blindMaterial.name = 'P3_blind_backlit';
    const blinds = new Mesh(new PlaneGeometry(), blindMaterial);
    blinds.name = 'Arch_Window_Blinds';
    scene.add(blinds);

    applyLightmapScale(scene, 0.78);
    expect(material.lightMapIntensity).toBeCloseTo(4 * 0.78, 6);
    applyLightmapScale(scene, 0.92);
    expect(material.lightMapIntensity).toBeCloseTo(4 * 0.92, 6);

    applyWindowBlindsLighting(scene, '#a6bac4', 0.85);
    expect(blindMaterial.emissive.getHexString()).toBe('a6bac4');
    expect(blindMaterial.emissiveIntensity).toBeCloseTo(0.85, 6);
  });
  it('fails clearly when a required UV set or material is absent', () => {
    expect(() => bindLightmaps(fixture(false).scene, atlases, [new Texture()])).toThrow(/uv1/);
    expect(() => bindLightmaps(new Scene(), atlases, [new Texture()])).toThrow(/wall/);
  });
  it('applies clamped anisotropy across lightmaps and PBR maps including unbaked meshes', () => {
    const { scene, material } = fixture();
    const map = new Texture();
    const normalMap = new Texture();
    const roughnessMap = new Texture();
    const aoMap = new Texture();
    material.map = map;
    material.normalMap = normalMap;
    material.roughnessMap = roughnessMap;
    material.aoMap = aoMap;

    const unbakedMaterial = new MeshStandardMaterial();
    unbakedMaterial.name = 'excluded_artwork';
    const unbakedMap = new Texture();
    unbakedMaterial.map = unbakedMap;
    scene.add(new Mesh(new PlaneGeometry(), unbakedMaterial));

    const lightmap = new Texture();
    bindLightmaps(scene, atlases, [lightmap], 8);
    expect([lightmap, map, normalMap, roughnessMap, aoMap, unbakedMap].map(t => t.anisotropy)).toEqual([8, 8, 8, 8, 8, 8]);

    bindLightmaps(scene, atlases, [lightmap], 32);
    expect([lightmap, map, unbakedMap].map(t => t.anisotropy)).toEqual([16, 16, 16]);

    bindLightmaps(scene, atlases, [lightmap]);
    expect([lightmap, map, unbakedMap].map(t => t.anisotropy)).toEqual([1, 1, 1]);
  });
});
import { contemplationView, plaqueView } from '../src/domain/contemplation';
import { PAUSE_FADE_MS, RESUME_FADE_MS, sampleAudioFade } from '../src/domain/audioFade';
describe('contemplation framing', () => {
  it('fits the entire frame with margin without entering walls at all aspects', () => {
    for (const aspect of [.25, .6, 1, 2, 4]) {
      const view = contemplationView(aspect);
      expect(insideRoom([view.position[0], view.position[2]])).toBe(true);
      const halfHeight = Math.tan(view.fov * Math.PI / 360) * view.distance;
      expect(halfHeight).toBeGreaterThan(1.484 / 2);
      expect(halfHeight * aspect).toBeGreaterThan(1.777 / 2);
      expect(view.distance).toBeGreaterThan(.16);
    }
  });
  it('zooms into the plaque with margin and fills ~69% of the limiting viewport axis', () => {
    for (const aspect of [.25, .6, 1, 1.44, 1.78, 4]) {
      const view = plaqueView(aspect);
      expect(view.faceDistance).toBeGreaterThan(.2);
      expect(view.distance).toBeGreaterThan(view.faceDistance);
      expect(view.fov).toBeGreaterThan(0);
      expect(view.fov).toBeLessThan(180);
      expect(view.normal[0]).toBeCloseTo(Math.sin(38 * Math.PI / 180), 6);
      expect(view.normal[1]).toBeCloseTo(Math.cos(38 * Math.PI / 180), 6);
      expect(view.normal[2]).toBe(0);
      const halfHeight = Math.tan(view.fov * Math.PI / 360) * view.faceDistance;
      expect(halfHeight).toBeGreaterThan(.116 / 2);
      expect(halfHeight * aspect).toBeGreaterThan(.175 / 2);
      expect(Math.max((.116 / 2) / halfHeight, (.175 / 2) / (halfHeight * aspect))).toBeCloseTo(1 / 1.44, 6);
    }
  });
});

describe('audio fade curve', () => {
  it('tapers fade-out quadratically from full volume to silence', () => {
    expect(sampleAudioFade(1, 0, 0, PAUSE_FADE_MS)).toBe(1);
    expect(sampleAudioFade(1, 0, PAUSE_FADE_MS / 2, PAUSE_FADE_MS)).toBeCloseTo(.25, 6);
    expect(sampleAudioFade(1, 0, PAUSE_FADE_MS, PAUSE_FADE_MS)).toBe(0);

    let previous = sampleAudioFade(1, 0, 0, PAUSE_FADE_MS);
    for (let step = 1; step <= 10; step++) {
      const current = sampleAudioFade(1, 0, PAUSE_FADE_MS * step / 10, PAUSE_FADE_MS);
      expect(current).toBeLessThan(previous);
      previous = current;
    }
  });

  it('ramps mid-fade resume monotonically up to full volume', () => {
    expect(sampleAudioFade(.3, 1, 0, RESUME_FADE_MS)).toBeCloseTo(.3, 6);
    expect(sampleAudioFade(.3, 1, RESUME_FADE_MS, RESUME_FADE_MS)).toBe(1);

    let previous = sampleAudioFade(.3, 1, 0, RESUME_FADE_MS);
    for (let step = 1; step <= 10; step++) {
      const current = sampleAudioFade(.3, 1, RESUME_FADE_MS * step / 10, RESUME_FADE_MS);
      expect(current).toBeGreaterThan(previous);
      previous = current;
    }
  });

  it('clamps out-of-range inputs and degenerate durations safely', () => {
    expect(sampleAudioFade(1, 0, -50, PAUSE_FADE_MS)).toBe(1);
    expect(sampleAudioFade(1, 0, PAUSE_FADE_MS + 100, PAUSE_FADE_MS)).toBe(0);
    expect(sampleAudioFade(1, 0, 100, 0)).toBe(0);
    expect(sampleAudioFade(1.5, -0.5, -10, PAUSE_FADE_MS)).toBe(1);
    expect(sampleAudioFade(1.5, -0.5, PAUSE_FADE_MS + 10, PAUSE_FADE_MS)).toBe(0);
    expect(sampleAudioFade(-0.5, 1.5, PAUSE_FADE_MS / 2, PAUSE_FADE_MS)).toBeLessThanOrEqual(1);
    expect(sampleAudioFade(-0.5, 1.5, PAUSE_FADE_MS / 2, PAUSE_FADE_MS)).toBeGreaterThanOrEqual(0);
  });
});

describe('museum lighting calibration', () => {
  it('calibrates overcast daylight near Blender exposure with positive key light and blind emission', () => {
    expect(museumLighting.exposure).toBeCloseTo(0.78, 2);
    expect(museumLighting.lightMapScale).toBeGreaterThan(0);
    expect(museumLighting.lightMapScale).toBeLessThanOrEqual(1);
    expect(museumLighting.blinds.emissiveIntensity).toBeGreaterThan(0.5);
    expect(museumLighting.roomKeyLight.intensity).toBeGreaterThan(0);
  });
});


describe('model download progress', () => {
  it('only reports a percentage when the download size is known', () => {
    expect(downloadPercent({ lengthComputable: true, loaded: 25, total: 100 })).toBe(25);
    expect(downloadPercent({ lengthComputable: false, loaded: 25, total: 100 })).toBeNull();
    expect(downloadPercent({ lengthComputable: true, loaded: 0, total: 0 })).toBeNull();
    expect(downloadPercent({ lengthComputable: true, loaded: 100, total: 100 })).toBe(100);
  });
});
