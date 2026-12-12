import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MathUtils, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { referencePose, sensorWidth } from '../configuration/scene';
import { clampPitch, walk } from '../domain/walking';
import { canSit, createBenchTrip, moveSeated, sampleBenchTrip, turnSeated,
  type BenchTrip, type CameraPose, type NavigationMode, type NavigationRequest, type NavigationStatus } from '../domain/bench';
import { contemplationView } from '../domain/contemplation';

const commands = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyI', 'KeyJ', 'KeyK', 'KeyL']);
type Props = { request: NavigationRequest; ready: boolean; onNavigation: (state: NavigationStatus) => void; onContemplate: () => void; entrance: 'loading' | 'revealing' | 'travel' | 'done'; onEntranceComplete: () => void };

export function RoomCamera({ request, ready, onNavigation, onContemplate, entrance, onEntranceComplete }: Props) {
  const { camera, gl, size, scene, invalidate } = useThree();
  const previous = useRef<{ position: typeof camera.position; quaternion: typeof camera.quaternion; mode: 'standing' | 'seated' } | null>(null);
  const entranceOrigin = useRef(new Vector3());
  const entranceElapsed = useRef(0);
  const entranceEnd = useMemo(() => new Vector3(4.1, 1.55, -1.435), []);
  const entranceTarget = useMemo(() => new Vector3(-2.33, 1.84, -2.195), []);
  const keys = useRef(new Set<string>());
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const mode = useRef<NavigationMode>('standing');
  const transition = useRef<{ trip: BenchTrip; elapsed: number; destination: 'standing' | 'seated' } | null>(null);
  const reducedMotion = useRef(true);
  const processed = useRef(-1);
  const published = useRef('');

  const clearInputs = useCallback(() => {
    keys.current.clear();
    const pointer = drag.current;
    drag.current = null;
    if (pointer && gl.domElement.hasPointerCapture(pointer.id)) gl.domElement.releasePointerCapture(pointer.id);
  }, [gl]);

  const publish = useCallback(() => {
    const state = { mode: mode.current, canSit: mode.current === 'standing' && canSit(camera.position.toArray()) };
    const signature = state.mode + ':' + state.canSit;
    if (signature === published.current) return;
    published.current = signature;
    gl.domElement.setAttribute('aria-label', state.mode === 'seated' ? 'Explore from the museum bench' : 'Explore the museum room');
    onNavigation(state);
  }, [camera, gl, onNavigation]);

  const updateProjection = useCallback(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.aspect = size.width / size.height;
    const lens = referencePose(mode.current === 'seated' ? 'seated' : 'standing').lens;
    camera.fov = 2 * Math.atan(sensorWidth / (2 * lens * Math.max(1, camera.aspect))) * 180 / Math.PI;
    if (mode.current === 'contemplation') camera.fov = contemplationView(camera.aspect).fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);

  const applyPose = useCallback((view: CameraPose) => {
    camera.position.set(...view.position);
    camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
  }, [camera]);

  const settle = useCallback((destination: 'standing' | 'seated', view: CameraPose) => {
    transition.current = null;
    mode.current = destination;
    clearInputs();
    applyPose(view);
    updateProjection();
    publish();
  }, [applyPose, clearInputs, updateProjection, publish]);

  const returnToExploration = useCallback(() => {
    const saved = previous.current;
    if (!saved) return;
    previous.current = null;
    mode.current = saved.mode;
    clearInputs();
    camera.position.copy(saved.position);
    camera.quaternion.copy(saved.quaternion);
    updateProjection();
    publish();
  }, [camera, clearInputs, updateProjection, publish]);

  useLayoutEffect(() => {
    camera.layers.enable(1);
    camera.rotation.order = 'YXZ';
    processed.current = 0;
    invalidate();
  }, [camera, invalidate]);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || entrance === 'done' || entrance === 'travel') return;
    const aspect = size.width / size.height;
    const fov = 2 * Math.atan(sensorWidth / (2 * referencePose('standing').lens * Math.max(1, aspect)));
    const pictureWidth = Math.min(size.width * .8, size.height * .9, 900);
    const distance = 1.44 / (2 * (pictureWidth / size.width) * aspect * Math.tan(fov / 2));
    entranceOrigin.current.set(entranceTarget.x + distance, entranceTarget.y, entranceTarget.z);
    camera.position.copy(entranceOrigin.current);
    camera.lookAt(entranceTarget);
    invalidate();
  }, [camera, entrance, size, entranceTarget, invalidate]);

  useLayoutEffect(updateProjection, [updateProjection]);
  useLayoutEffect(() => { if (entrance === 'done' && entranceElapsed.current < 1) { camera.position.copy(entranceEnd); camera.lookAt(entranceTarget); entranceElapsed.current = 1; invalidate(); } else if (entrance === 'travel') invalidate(); }, [entrance, camera, entranceEnd, entranceTarget, invalidate]);

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reducedMotion.current = query.matches;
      const current = transition.current;
      if (query.matches && current) settle(current.destination, current.trip.to);
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [settle]);

  useLayoutEffect(() => {
    if (!ready || processed.current === request.id) return;
    processed.current = request.id;
    if (request.action === 'contemplate') {
      if (transition.current || previous.current || (mode.current !== 'standing' && mode.current !== 'seated')) return;
      previous.current = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), mode: mode.current };
      clearInputs();
      mode.current = 'contemplation';
      camera.position.set(...contemplationView(size.width / size.height).position);
      camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
      updateProjection();
      publish();
      return;
    } else if (request.action === 'return') {
      returnToExploration();
      return;
    } else if (request.action === 'reset') {
      previous.current = null;
      transition.current = null;
      mode.current = 'standing';
      clearInputs();
      const view = referencePose('standing');
      camera.position.set(...view.position);
      camera.lookAt(...view.target);
      updateProjection();
      publish();
    } else {
      if (mode.current === 'contemplation') return;
      if (transition.current || (request.action === 'sit' ? mode.current !== 'standing' : mode.current !== 'seated')) return;
      const trip = createBenchTrip(request.action, { position: camera.position.toArray(), yaw: camera.rotation.y, pitch: camera.rotation.x });
      if (!trip) return;
      const destination = request.action === 'sit' ? 'seated' : 'standing';
      clearInputs();
      if (reducedMotion.current || !request.animate) settle(destination, trip.to);
      else {
        transition.current = { trip, elapsed: 0, destination };
        mode.current = request.action === 'sit' ? 'sittingDown' : 'standingUp';
        publish();
        invalidate();
      }
    }
    if (request.id > 0) gl.domElement.focus({ preventScroll: true });
  }, [request, ready, camera, gl, clearInputs, updateProjection, publish, settle, invalidate, returnToExploration, size]);

  useEffect(() => {
    const canvas = gl.domElement;
    canvas.tabIndex = ready ? 0 : -1;
    canvas.setAttribute('aria-describedby', 'navigation-help');
    const turn = (amount: number) => {
      camera.rotation.y = mode.current === 'seated' ? turnSeated(camera.rotation.y, amount) : camera.rotation.y + amount;
    };
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        if (mode.current === 'contemplation') { event.preventDefault(); returnToExploration(); }
        else { clearInputs(); canvas.blur(); }
        return;
      }
      if (!ready || mode.current === 'contemplation' || transition.current || event.ctrlKey || event.metaKey || event.altKey || !commands.has(event.code)) return;
      event.preventDefault();
      keys.current.add(event.code);
      invalidate();
    };
    const up = (event: KeyboardEvent) => { keys.current.delete(event.code); };
    const pointerDown = (event: PointerEvent) => {
      // Touch keeps native page scrolling until dedicated mobile controls exist.
      if (!ready || mode.current === 'contemplation' || transition.current || event.pointerType === 'touch' || event.button !== 0 || drag.current) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const pointerMove = (event: PointerEvent) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) press.moved = true;
      const pointer = drag.current;
      if (!pointer || pointer.id !== event.pointerId) return;
      turn(-(event.clientX - pointer.x) * .003);
      camera.rotation.x = clampPitch(camera.rotation.x - (event.clientY - pointer.y) * .003);
      pointer.x = event.clientX; pointer.y = event.clientY;
      invalidate();
    };
    const pointerUp = (event: PointerEvent) => { if (drag.current?.id === event.pointerId) clearInputs(); };
    let press: { x: number; y: number; moved: boolean } | null = null;
    const rememberPress = (event: PointerEvent) => { press = event.button === 0 ? { x: event.clientX, y: event.clientY, moved: false } : null; };
    const select = (event: MouseEvent) => {
      const start = press; press = null;
      if (!ready || transition.current || mode.current === 'contemplation' || !start || start.moved || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
      const bounds = canvas.getBoundingClientRect();
      const ray = new Raycaster(); ray.layers.enable(1);
      ray.setFromCamera(new Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1,
        -(event.clientY - bounds.top) / bounds.height * 2 + 1), camera);
      const hit = ray.intersectObjects(scene.children, true)[0];
      if (hit?.object.name.startsWith('DieWelle_Canvas')) onContemplate();
    };
    canvas.addEventListener('pointerdown', rememberPress);
    canvas.addEventListener('click', select);
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('lostpointercapture', clearInputs);
    canvas.addEventListener('blur', clearInputs);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    return () => {
      clearInputs();
      canvas.removeEventListener('pointerdown', rememberPress);
      canvas.removeEventListener('click', select);
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('lostpointercapture', clearInputs);
      canvas.removeEventListener('blur', clearInputs);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [ready, camera, gl, scene, invalidate, clearInputs, onContemplate, returnToExploration]);

  useFrame((_, delta) => {
    if (entrance === 'travel') {
      entranceElapsed.current = reducedMotion.current ? 1 : Math.min(1, entranceElapsed.current + Math.min(delta, .05) / 5);
      camera.position.lerpVectors(entranceOrigin.current, entranceEnd, MathUtils.smootherstep(entranceElapsed.current, 0, 1));
      camera.lookAt(entranceTarget);
      if (entranceElapsed.current >= 1) onEntranceComplete(); else invalidate();
      return;
    }
    if (!ready || mode.current === 'contemplation') return;
    const current = transition.current;
    if (current) {
      current.elapsed += Math.min(delta, .05);
      if (current.elapsed >= current.trip.duration) settle(current.destination, current.trip.to);
      else { applyPose(sampleBenchTrip(current.trip, current.elapsed / current.trip.duration)); invalidate(); }
      return;
    }
    if (!keys.current.size) return;
    const held = (...codes: string[]) => Number(codes.some(code => keys.current.has(code)));
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    const side = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const dt = Math.min(delta, .05);
    const turn = (held('KeyJ') - held('KeyL')) * dt;
    camera.rotation.y = mode.current === 'seated' ? turnSeated(camera.rotation.y, turn) : camera.rotation.y + turn;
    camera.rotation.x = clampPitch(camera.rotation.x + (held('KeyI') - held('KeyK')) * dt);
    camera.position.set(...(mode.current === 'seated'
      ? moveSeated(camera.position.toArray(), side, dt)
      : walk(camera.position.toArray(), camera.rotation.y, forward, side, dt)));
    publish();
    invalidate();
  });
  return null;
}
