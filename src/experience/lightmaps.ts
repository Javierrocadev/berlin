import { Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Texture } from 'three';

type Atlas = { materials: string[]; lightMapIntensity: number };
const standardTextureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'emissiveMap'] as const;

function clampAnisotropy(maxAnisotropy: number) {
  const value = Number.isFinite(maxAnisotropy) ? Math.floor(maxAnisotropy) : 1;
  return Math.max(1, Math.min(16, value));
}

/** Enable clamped anisotropic filtering across all PBR and lightmap textures in a scene. */
export function configureTextureAnisotropy(scene: Object3D, maxAnisotropy: number) {
  const anisotropy = clampAnisotropy(maxAnisotropy);
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      for (const slot of standardTextureSlots) {
        const texture = material[slot];
        if (!texture) continue;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
      }
    }
  });
}

function installBakedIblGuard(material: MeshStandardMaterial) {
  if (material.userData.bakedIblPatched) return;
  material.userData.bakedIblPatched = true;
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);
    // Baked lightmaps already contain indirect diffuse bounce; zero dielectric IBL diffuse while keeping specular reflections.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#ifdef USE_LIGHTMAP\n  iblIrradiance *= material.metalness;\n#endif\n#include <lights_fragment_end>',
    );
  };
  material.customProgramCacheKey = () => 'baked-lightmap-no-ibl-diffuse';
}

export function bindLightmaps(scene: Object3D, atlases: Atlas[], textures: Texture[], maxAnisotropy = 1) {
  const anisotropy = clampAnisotropy(maxAnisotropy);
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
      binding.texture.anisotropy = anisotropy;
      binding.texture.needsUpdate = true;
      material.lightMap = binding.texture;
      material.userData.baseLightMapIntensity = binding.atlas.lightMapIntensity;
      material.lightMapIntensity = binding.atlas.lightMapIntensity;
      installBakedIblGuard(material);
      material.needsUpdate = true;
      found.add(material.name);
    }
  });
  for (const name of bindings.keys()) if (!found.has(name)) throw new Error(`Missing lightmap material: ${name}`);
  configureTextureAnisotropy(scene, anisotropy);
}

/** Rescale baked lightmap intensities relative to the manifest baseline without losing original ratios. */
export function applyLightmapScale(scene: Object3D, scale: number) {
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      const baseIntensity = material.userData.baseLightMapIntensity;
      if (typeof baseIntensity === 'number') {
        material.lightMapIntensity = baseIntensity * scale;
      }
    }
  });
}

/** Update window blinds emission to match daylight vs twilight exterior illumination. */
export function applyWindowBlindsLighting(scene: Object3D, emissiveHex: string, emissiveIntensity: number) {
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const isBlindsMesh = object.name.startsWith('Arch_Window_Blinds');
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      if (!isBlindsMesh && !material.name.startsWith('P3_blind_backlit')) continue;
      material.emissive.set(emissiveHex);
      material.emissiveIntensity = emissiveIntensity;
    }
  });
}
