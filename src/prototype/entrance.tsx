import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { MathUtils, Mesh, PerspectiveCamera, PMREMGenerator, Vector3 } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from '../../public/models/lightmaps/manifest.json';
import { bindLightmaps } from '../experience/lightmaps';
import { useMuseumLoader } from '../experience/useMuseumLoader';
import './entrance.css';

const base = import.meta.env.BASE_URL;
const atlases = Object.values(manifest.atlases);
const textureUrls = atlases.map(atlas => `${base}models/lightmaps/${atlas.file}`);
// Right vestibule looking back through the doorway toward the painting.
const end = new Vector3(4.1, 1.55, -1.435);
const endTarget = new Vector3(-2.33, 1.84, -2.195);

function Museum({ loader, ready }: { loader: GLTFLoader; ready: () => void }) {
  const { scene } = useLoader(loader, `${base}models/museum.glb`);
  const textures = useTexture(textureUrls);
  useMemo(() => {
    bindLightmaps(scene, atlases, textures);
    scene.traverse(object => {
      if (object instanceof Mesh && manifest.excludedMeshes.some(name => object.name.startsWith(name))) object.layers.set(1);
    });
  }, [scene, textures]);
  useEffect(ready, [ready]);
  return <primitive object={scene} dispose={null} />;
}

function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const texture = generator.fromScene(room, .04);
    scene.environment = texture.texture;
    scene.environmentIntensity = .4;
    return () => { scene.environment = null; texture.dispose(); room.dispose(); generator.dispose(); };
  }, [gl, scene]);
  return null;
}

function Camera({ playing }: { playing: boolean }) {
  const { camera, size } = useThree();
  const elapsed = useRef(0);
  const origin = useRef(new Vector3());
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.layers.enable(1);
    camera.aspect = size.width / size.height;
    camera.fov = 2 * Math.atan(36 / (2 * 28 * Math.max(1, camera.aspect))) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    const pictureWidth = Math.min(size.width * .8, size.height * .9, 900);
    const distance = 1.44 / (2 * (pictureWidth / size.width) * camera.aspect * Math.tan(camera.fov * Math.PI / 360));
    origin.current.set(endTarget.x + distance, endTarget.y, endTarget.z);
    camera.position.copy(matchMedia('(prefers-reduced-motion: reduce)').matches ? end : origin.current);
    camera.lookAt(endTarget);
    camera.updateMatrixWorld(true);
  }, [camera, size]);
  useFrame((_, delta) => {
    if (!playing) return;
    elapsed.current = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, elapsed.current + Math.min(delta, .05) / 5);
    const t = MathUtils.smootherstep(elapsed.current, 0, 1);
    camera.position.lerpVectors(origin.current, end, t);
    camera.lookAt(endTarget);
  });
  return null;
}

function Study() {
  const [state, setState] = useState<'loading' | 'revealing' | 'ready' | 'error'>('loading');
  const ready = useCallback(() => {
    // Give the first real frame time to paint before fading the loading image.
    requestAnimationFrame(() => requestAnimationFrame(() => setState(current => current === 'loading' ? 'revealing' : current)));
  }, []);
  useEffect(() => {
    if (state !== 'revealing') return;
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200;
    const timeout = window.setTimeout(() => setState(current => current === 'revealing' ? 'ready' : current), delay);
    return () => clearTimeout(timeout);
  }, [state]);
  const error = useCallback(() => setState('error'), []);
  const loader = useMuseumLoader(error);
  return <main className="study" data-state={state} aria-label="Entrance animation study" aria-busy={state === 'loading'}>
    {loader && <Canvas camera={{ near: .05, far: 50 }} dpr={[1, 1.5]}>
      <color attach="background" args={['#272a27']} />
      <ambientLight intensity={2} layers={1} />
      <directionalLight position={[1, 3, -1]} intensity={3} layers={1} />
      <Environment />
      <Camera playing={state === 'ready'} />
      <Suspense fallback={null}><Museum loader={loader} ready={ready} /></Suspense>
    </Canvas>}
    {state !== 'ready' && <div className="study-loading" data-revealing={state === 'revealing'} role={state === 'error' ? 'alert' : 'status'} aria-label={state === 'error' ? 'The room could not be loaded. Reload to try again.' : 'Loading the room'}>
      <img src={`${base}artworks/die-welle-smb.webp`} alt="" />
      {state === 'loading' && <progress className="study-progress" aria-label="Loading the room" />}
    </div>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Study />);
