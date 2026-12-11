import { Suspense, useEffect, useLayoutEffect, useMemo } from 'react';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { Mesh, PerspectiveCamera, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from '../../public/models/lightmaps/manifest.json';
import { referencePose, sensorWidth, type Pose } from '../configuration/scene';
import { bindLightmaps } from './lightmaps';
import { useMuseumLoader } from './useMuseumLoader';

const base = import.meta.env.BASE_URL;
const atlases = Object.values(manifest.atlases);
const textureUrls = atlases.map(atlas => `${base}models/lightmaps/${atlas.file}`);

function Museum({ onReady, loader }: { onReady: () => void; loader: GLTFLoader }) {
  const { scene } = useLoader(loader, `${base}models/museum.glb`);
  const textures = useTexture(textureUrls);
  // This viewer has a single scene instance; loader-cached resources stay shared.
  useMemo(() => {
    bindLightmaps(scene, atlases, textures);
    // Unbaked surfaces receive separate fill, avoiding double-lighting the atlases.
    scene.traverse(object => {
      if (object instanceof Mesh && manifest.excludedMeshes.some(name => object.name.startsWith(name))) object.layers.set(1);
    });
  }, [scene, textures]);
  useEffect(onReady, [onReady]);
  return <primitive object={scene} dispose={null} />;
}

function ReferenceCamera({ pose }: { pose: Pose }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    const view = referencePose(pose);
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.layers.enable(1);
    camera.position.set(...view.position);
    camera.lookAt(...view.target);
    camera.aspect = size.width / size.height;
    // Blender AUTO sensor fit uses the larger image dimension.
    camera.fov = 2 * Math.atan(sensorWidth / (2 * view.lens * Math.max(1, camera.aspect))) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, pose, invalidate]);
  return null;
}

function Reflections() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.4;
    invalidate();
    return () => { scene.environment = null; target.dispose(); room.dispose(); generator.dispose(); };
  }, [gl, scene, invalidate]);
  return null;
}

export default function Viewer({ pose, onReady, onError }: { pose: Pose; onReady: () => void; onError: () => void }) {
  const loader = useMuseumLoader(onError);
  if (!loader) return null;
  return <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ near: .05, far: 50 }}
    fallback={<p className="notice">WebGL is unavailable. Read about the painting below.</p>}
    aria-label="Reconstructed museum room containing Die Welle">
    <color attach="background" args={['#272a27']} />
    <ambientLight intensity={2} layers={1} />
    <directionalLight position={[1, 3, -1]} intensity={3} layers={1} />
    <Reflections />
    <ReferenceCamera pose={pose} />
    <Suspense fallback={null}>
      <Museum onReady={onReady} loader={loader} />
    </Suspense>
  </Canvas>;
}
