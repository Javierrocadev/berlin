import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Texture } from 'three';
import { toWorld, referencePose } from '../src/configuration/scene';
import { bindLightmaps } from '../src/experience/lightmaps';
import { walk, insideRoom, standingHeight, clampPitch } from '../src/domain/walking';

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
  });
  it('fails clearly when a required UV set or material is absent', () => {
    expect(() => bindLightmaps(fixture(false).scene, atlases, [new Texture()])).toThrow(/uv1/);
    expect(() => bindLightmaps(new Scene(), atlases, [new Texture()])).toThrow(/wall/);
  });
});
