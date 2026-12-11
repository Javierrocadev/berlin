import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Texture } from 'three';
import { toWorld, referencePose } from '../src/configuration/scene';
import { bindLightmaps } from '../src/experience/lightmaps';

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
