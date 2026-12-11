import { Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Texture } from 'three';

type Atlas = { materials: string[]; lightMapIntensity: number };

export function bindLightmaps(scene: Object3D, atlases: Atlas[], textures: Texture[]) {
  const bindings = new Map(atlases.flatMap((atlas, index) => atlas.materials.map(name => [name, { atlas, texture: textures[index] }] as const)));
  const found = new Set<string>();
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      const binding = bindings.get(material.name);
      if (!binding) continue;
      if (!(material instanceof MeshStandardMaterial)) throw new Error(`Unsupported material: ${material.name}`);
      if (!object.geometry.getAttribute('uv1')) throw new Error(`Missing uv1: ${object.name}`);
      if (!binding.texture) throw new Error(`Missing lightmap: ${material.name}`);
      binding.texture.channel = 1;
      binding.texture.flipY = false;
      binding.texture.colorSpace = SRGBColorSpace;
      binding.texture.needsUpdate = true;
      material.lightMap = binding.texture;
      material.lightMapIntensity = binding.atlas.lightMapIntensity;
      material.needsUpdate = true;
      found.add(material.name);
    }
  });
  for (const name of bindings.keys()) if (!found.has(name)) throw new Error(`Missing lightmap material: ${name}`);
}
