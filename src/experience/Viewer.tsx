import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { AgXToneMapping, Mesh, Object3D, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from '../../public/models/lightmaps/manifest.json';
import type { NavigationRequest, NavigationStatus } from '../domain/bench';
import { museumLighting } from '../domain/lighting';
import { RoomCamera } from '../controls/RoomCamera';
import { createArtworkOutline, createOutline, createPlaqueOutline } from './outline';
import { artworkTargetNames, createSurfaceProximity, findTargetObjects, plaqueTargetNames } from './interactionDistance';
import { applyLightmapScale, applyWindowBlindsLighting, bindLightmaps } from './lightmaps';
import { createMuseumEnvironmentTexture } from './lightingEnvironment';
import { useMuseumLoader } from './useMuseumLoader';
import { CreditPlaque } from './CreditPlaque';

const base = import.meta.env.BASE_URL;
const atlases = Object.values(manifest.atlases);
const textureUrls = atlases.map(atlas => `${base}models/lightmaps/${atlas.file}`);

function Museum({
  onReady,
  onDownloadProgress,
  loader,
  ready,
  navigation,
}: {
  onReady: () => void;
  onDownloadProgress: (event: ProgressEvent<EventTarget>) => void;
  loader: GLTFLoader;
  ready: boolean;
  navigation: NavigationStatus;
}) {
  const { scene } = useLoader(loader, `${base}models/museum.glb`, undefined, onDownloadProgress);
  const textures = useTexture(textureUrls);
  const { gl, invalidate, camera } = useThree();
  // This viewer has a single scene instance; loader-cached resources stay shared.
  useMemo(() => {
    const maxAnisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
    bindLightmaps(scene, atlases, textures, maxAnisotropy);
    applyLightmapScale(scene, museumLighting.lightMapScale);
    applyWindowBlindsLighting(scene, museumLighting.blinds.emissive, museumLighting.blinds.emissiveIntensity);
    // Unbaked surfaces receive separate fill, avoiding double-lighting the atlases.
    scene.traverse(object => {
      if (object instanceof Mesh && manifest.excludedMeshes.some(name => object.name.startsWith(name))) object.layers.set(1);
    });
  }, [scene, textures, gl]);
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
  const stable = ready && (navigation.mode === 'standing' || navigation.mode === 'seated');
  useEffect(() => {
    if (!stable) { outlines[0]?.setVisible(false); outlines[1]?.setVisible(false); }
    outlines[2]?.setVisible(stable && navigation.canSit);
    gl.domElement.dataset.benchHighlight = String(stable && navigation.canSit);
    gl.domElement.dataset.creditHighlight = String(stable);
    if (!stable) {
      gl.domElement.dataset.plaqueHighlight = 'false';
      gl.domElement.dataset.artworkHighlight = 'false';
    }
    lastPosition.current.set(Infinity, Infinity, Infinity);
    invalidate();
  }, [outlines, gl, stable, navigation.canSit, invalidate]);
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
  return <>
    <primitive object={scene} dispose={null} />
    <CreditPlaque visibleOutline={stable} />
  </>;
}

function LightingRig() {
  const { gl, scene, invalidate } = useThree();
  const roomKeyTarget = useMemo(() => new Object3D(), []);

  useLayoutEffect(() => {
    roomKeyTarget.position.set(...museumLighting.roomKeyLight.target);
    roomKeyTarget.updateMatrixWorld();
  }, [roomKeyTarget]);

  useEffect(() => {
    const target = createMuseumEnvironmentTexture(gl);
    gl.toneMapping = AgXToneMapping;
    gl.toneMappingExposure = museumLighting.exposure;
    scene.environment = target.texture;
    scene.environmentIntensity = museumLighting.environmentIntensity;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, invalidate]);

  return <>
    <color attach="background" args={[museumLighting.background]} />
    <primitive object={roomKeyTarget} />
    <directionalLight
      position={museumLighting.roomKeyLight.position}
      target={roomKeyTarget}
      color={museumLighting.roomKeyLight.color}
      intensity={museumLighting.roomKeyLight.intensity}
    />
    <ambientLight color={museumLighting.excludedFill.ambient.color} intensity={museumLighting.excludedFill.ambient.intensity} layers={1} />
    <directionalLight
      position={museumLighting.excludedFill.directional.position}
      color={museumLighting.excludedFill.directional.color}
      intensity={museumLighting.excludedFill.directional.intensity}
      layers={1}
    />
  </>;
}

export default function Viewer({
  request,
  ready,
  onNavigation,
  onReady,
  onDownloadProgress,
  onError,
  onContemplate,
  onPlaqueClick,
  onBenchClick,
  onBenchStand,
  navigation,
  entrance,
  onEntranceComplete,
  onFirstMove,
  look,
  focusRoom,
}: {
  onPlaqueClick: () => void;
  navigation: NavigationStatus;
  onBenchStand: () => void;
  onBenchClick: () => void;
  onFirstMove: () => void;
  focusRoom: RefObject<() => void>;
  look: RefObject<(dx: number, dy: number) => void>;
  entrance: 'loading' | 'revealing' | 'travel' | 'done';
  onEntranceComplete: () => void;
  onContemplate: () => void;
  request: NavigationRequest;
  ready: boolean;
  onNavigation: (state: NavigationStatus) => void;
  onReady: () => void;
  onDownloadProgress: (event: ProgressEvent<EventTarget>) => void;
  onError: () => void;
}) {
  const loader = useMuseumLoader(onError);
  if (!loader) return null;
  return <Canvas
    frameloop="demand"
    dpr={[1, 2]}
    gl={{ toneMapping: AgXToneMapping, toneMappingExposure: museumLighting.exposure }}
    camera={{ near: .05, far: 50 }}
    fallback={<p className="notice">WebGL is unavailable. Read about the painting below.</p>}
    aria-label="Reconstructed museum room containing Die Welle"
  >
    <LightingRig />
    <RoomCamera request={request} ready={ready} onNavigation={onNavigation} onContemplate={onContemplate} onPlaqueClick={onPlaqueClick} onBenchClick={onBenchClick} onBenchStand={onBenchStand} entrance={entrance} onEntranceComplete={onEntranceComplete} onFirstMove={onFirstMove} look={look} focusRoom={focusRoom} />
    <Suspense fallback={null}>
      <Museum onReady={onReady} onDownloadProgress={onDownloadProgress} loader={loader} ready={ready} navigation={navigation} />
    </Suspense>
  </Canvas>;
}
