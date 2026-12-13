import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { Mesh, PMREMGenerator, Vector3 } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from '../../public/models/lightmaps/manifest.json';
import type { NavigationRequest, NavigationStatus } from '../domain/bench';
import { RoomCamera } from '../controls/RoomCamera';
import { createArtworkOutline, createOutline, createPlaqueOutline } from './outline';
import { artworkTargetNames, createSurfaceProximity, findTargetObjects, plaqueTargetNames } from './interactionDistance';
import { bindLightmaps } from './lightmaps';
import { useMuseumLoader } from './useMuseumLoader';

const base = import.meta.env.BASE_URL;
const atlases = Object.values(manifest.atlases);
const textureUrls = atlases.map(atlas => `${base}models/lightmaps/${atlas.file}`);
function Museum({ onReady, loader, ready, navigation }: { onReady: () => void; loader: GLTFLoader; ready: boolean; navigation: NavigationStatus }) {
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
  const { gl, invalidate, camera } = useThree();
  const proximity = useMemo(() => [
    createSurfaceProximity(findTargetObjects(scene, artworkTargetNames)),
    createSurfaceProximity(findTargetObjects(scene, plaqueTargetNames)),
  ], [scene]);
  const lastPosition = useRef(new Vector3(Infinity, Infinity, Infinity));
  const outlines = useMemo(() => {
    const names = ['DieWelle_Mitered_Acanthus_Frame', 'DieWelle_Museum_Title_Plaque', 'Furniture_Bench'];
    return names.map(name => {
      const object = scene.getObjectByName(name);
      if (!object) return null;
      if (name === 'DieWelle_Mitered_Acanthus_Frame') {
        const painting = scene.getObjectByName('DieWelle_Canvas');
        return painting ? createArtworkOutline(object, painting) : null;
      }
      return name === 'DieWelle_Museum_Title_Plaque' ? createPlaqueOutline(object) : createOutline(object);
    });
  }, [scene]);
  useEffect(() => () => { outlines.forEach(outline => outline?.dispose()); }, [outlines]);
  useEffect(() => {
    const stable = ready && (navigation.mode === 'standing' || navigation.mode === 'seated');
    if (!stable) { outlines[0]?.setVisible(false); outlines[1]?.setVisible(false); }
    outlines[2]?.setVisible(stable && navigation.canSit);
    gl.domElement.dataset.benchHighlight = String(stable && navigation.canSit);
    if (!stable) {
      gl.domElement.dataset.plaqueHighlight = 'false';
      gl.domElement.dataset.artworkHighlight = 'false';
    }
    lastPosition.current.set(Infinity, Infinity, Infinity);
    invalidate();
  }, [outlines, gl, ready, navigation.mode, navigation.canSit, invalidate]);
  useFrame(() => {
    if (!ready || (navigation.mode !== 'standing' && navigation.mode !== 'seated') || lastPosition.current.equals(camera.position)) return;
    lastPosition.current.copy(camera.position);
    const artwork = proximity[0](camera.position);
    const plaque = proximity[1](camera.position);
    outlines[0]?.setVisible(artwork);
    outlines[1]?.setVisible(plaque);
    gl.domElement.dataset.plaqueHighlight = String(plaque);
    gl.domElement.dataset.artworkHighlight = String(artwork);
  });
  useEffect(onReady, [onReady]);
  return <primitive object={scene} dispose={null} />;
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

export default function Viewer({ request, ready, onNavigation, onReady, onError, onContemplate, onPlaqueClick, onBenchClick, onBenchStand, navigation, entrance, onEntranceComplete, onFirstMove, look, focusRoom }: {
  onPlaqueClick: () => void; navigation: NavigationStatus; onBenchStand: () => void; onBenchClick: () => void; onFirstMove: () => void; focusRoom: RefObject<() => void>; look: RefObject<(dx: number, dy: number) => void>; entrance: 'loading' | 'revealing' | 'travel' | 'done'; onEntranceComplete: () => void; onContemplate: () => void; request: NavigationRequest; ready: boolean; onNavigation: (state: NavigationStatus) => void; onReady: () => void; onError: () => void;
}) {
  const loader = useMuseumLoader(onError);
  if (!loader) return null;
  return <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ near: .05, far: 50 }}
    fallback={<p className="notice">WebGL is unavailable. Read about the painting below.</p>}
    aria-label="Reconstructed museum room containing Die Welle">
    <color attach="background" args={['#272a27']} />
    <ambientLight intensity={2} layers={1} />
    <directionalLight position={[1, 3, -1]} intensity={3} layers={1} />
    <Reflections />
    <RoomCamera request={request} ready={ready} onNavigation={onNavigation} onContemplate={onContemplate} onPlaqueClick={onPlaqueClick} onBenchClick={onBenchClick} onBenchStand={onBenchStand} entrance={entrance} onEntranceComplete={onEntranceComplete} onFirstMove={onFirstMove} look={look} focusRoom={focusRoom} />
    <Suspense fallback={null}>
      <Museum onReady={onReady} loader={loader} ready={ready} navigation={navigation} />
    </Suspense>
  </Canvas>;
}
