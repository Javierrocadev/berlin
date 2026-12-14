import {
  Color,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

type PanelSpec = {
  size: [number, number];
  position: [number, number, number];
  rotation: [number, number, number];
  color: [number, number, number];
};

const roomEnvironmentPanels: PanelSpec[] = [
  // Floor (-Y) and vaulted ceiling (+Y)
  { size: [5, 11], position: [0, -2.5, 0], rotation: [-Math.PI / 2, 0, 0], color: [0.24, 0.17, 0.13] },
  { size: [5, 11], position: [0, 3.5, 0], rotation: [Math.PI / 2, 0, 0], color: [0.85, 0.81, 0.72] },
  // Window bay (+Z) overcast skylight
  { size: [3.8, 3.6], position: [0, 0.8, 5.5], rotation: [0, Math.PI, 0], color: [2.3, 2.5, 2.75] },
  { size: [5, 6], position: [0, 0.5, 5.55], rotation: [0, Math.PI, 0], color: [0.58, 0.58, 0.52] },
  // Apse (-Z) upper wall, dado, and gilded frieze accent
  { size: [5, 3.5], position: [0, 0.8, -5.5], rotation: [0, 0, 0], color: [0.36, 0.09, 0.045] },
  { size: [5, 1.5], position: [0, -1.75, -5.5], rotation: [0, 0, 0], color: [0.04, 0.075, 0.045] },
  { size: [5, 0.8], position: [0, 2.95, -5.5], rotation: [0, 0, 0], color: [0.24, 0.21, 0.11] },
  // Left wall (-X) and Right wall (+X)
  { size: [11, 3.5], position: [-2.5, 0.8, 0], rotation: [0, Math.PI / 2, 0], color: [0.36, 0.09, 0.045] },
  { size: [11, 1.5], position: [-2.5, -1.75, 0], rotation: [0, Math.PI / 2, 0], color: [0.04, 0.075, 0.045] },
  { size: [11, 0.8], position: [-2.5, 2.95, 0], rotation: [0, Math.PI / 2, 0], color: [0.24, 0.21, 0.11] },
  { size: [11, 3.5], position: [2.5, 0.8, 0], rotation: [0, -Math.PI / 2, 0], color: [0.36, 0.09, 0.045] },
  { size: [11, 1.5], position: [2.5, -1.75, 0], rotation: [0, -Math.PI / 2, 0], color: [0.04, 0.075, 0.045] },
  { size: [11, 0.8], position: [2.5, 2.95, 0], rotation: [0, -Math.PI / 2, 0], color: [0.24, 0.21, 0.11] },
];

/** Generate a prefiltered PMREM environment matching the Alte Nationalgalerie room geometry and palette. */
export function createMuseumEnvironmentTexture(gl: WebGLRenderer): WebGLRenderTarget {
  const generator = new PMREMGenerator(gl);
  const envScene = new Scene();
  const geometries: PlaneGeometry[] = [];
  const materials: MeshBasicMaterial[] = [];

  for (const spec of roomEnvironmentPanels) {
    const geometry = new PlaneGeometry(spec.size[0], spec.size[1]);
    const material = new MeshBasicMaterial({
      color: new Color(spec.color[0], spec.color[1], spec.color[2]),
      toneMapped: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
    mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
    envScene.add(mesh);
    geometries.push(geometry);
    materials.push(material);
  }

  try {
    return generator.fromScene(envScene, 0.04);
  } finally {
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    generator.dispose();
  }
}
