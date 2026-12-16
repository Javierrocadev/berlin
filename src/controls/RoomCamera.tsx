import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MathUtils, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { referencePose, sensorWidth } from '../configuration/scene';
import { clampPitch, walk } from '../domain/walking';
import { canSit, createBenchTrip, moveSeated, sampleBenchTrip, turnSeated,
  type BenchTrip, type CameraPose, type ContemplationTarget, type NavigationMode, type NavigationRequest, type NavigationStatus } from '../domain/bench';
import { contemplationView, plaqueView } from '../domain/contemplation';
import { creditPlaqueMeshName, creditPlaqueView } from '../domain/creditPlaque';
import { artworkInteractionDistance, artworkTargetNames, createSurfaceProximity, findTargetObjects, plaqueTargetNames } from '../experience/interactionDistance';

const commands = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyI', 'KeyJ', 'KeyK', 'KeyL']);
type Props = { onPlaqueClick: () => void; onBenchStand: () => void; onBenchClick: () => void; onFirstMove: () => void; focusRoom: RefObject<() => void>; look: RefObject<(dx: number, dy: number) => void>; request: NavigationRequest; ready: boolean; onNavigation: (state: NavigationStatus) => void; onContemplate: () => void; entrance: 'loading' | 'revealing' | 'travel' | 'done'; onEntranceComplete: () => void };

export function RoomCamera({ request, ready, onNavigation, onContemplate, onPlaqueClick, onBenchClick, onBenchStand, entrance, onEntranceComplete, onFirstMove, look, focusRoom }: Props) {
  const { camera, gl, size, scene, invalidate } = useThree();
  const previous = useRef<{ position: typeof camera.position; quaternion: typeof camera.quaternion; mode: 'standing' | 'seated' } | null>(null);
  const entranceOrigin = useRef(new Vector3());
  const entranceElapsed = useRef(0);
  const entranceEnd = useMemo(() => new Vector3(4.1, 1.55, -1.435), []);
  const entranceTarget = useMemo(() => new Vector3(-2.33, 1.84, -2.195), []);
  const keys = useRef(new Set<string>());
  const hasMoved = useRef(false);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  // Touch walking: a floating virtual stick anchored where the finger lands.
  const stick = useRef<{ id: number; x: number; y: number; forward: number; side: number } | null>(null);
  const stickView = useRef<HTMLDivElement | null>(null);
  const mode = useRef<NavigationMode>('standing');
  const contemplationTarget = useRef<ContemplationTarget | null>(null);
  const transition = useRef<{ trip: BenchTrip; elapsed: number; destination: 'standing' | 'seated' } | null>(null);
  const viewTransition = useRef<{ from: Vector3; to: Vector3; fromRotation: Quaternion; toRotation: Quaternion; fromFov: number; toFov: number; elapsed: number; destination: 'standing' | 'seated' | 'contemplation' } | null>(null);
  const reducedMotion = useRef(true);
  const processed = useRef(-1);
  const published = useRef('');
  const surfaceProximity = useRef<{ scene: typeof scene; artwork: (position: Vector3) => boolean; plaque: (position: Vector3) => boolean } | null>(null);

  const clearInputs = useCallback(() => {
    keys.current.clear();
    const pointer = drag.current;
    drag.current = null;
    if (pointer && gl.domElement.hasPointerCapture(pointer.id)) gl.domElement.releasePointerCapture(pointer.id);
    const touch = stick.current;
    stick.current = null;
    if (touch && gl.domElement.hasPointerCapture(touch.id)) gl.domElement.releasePointerCapture(touch.id);
    stickView.current?.setAttribute('data-active', 'false');
  }, [gl]);

  const publish = useCallback(() => {
    const activeTarget = mode.current === 'contemplation' ? contemplationTarget.current : null;
    const plaqueFocused = activeTarget === 'plaque' && !viewTransition.current;
    const creditFocused = activeTarget === 'credit' && !viewTransition.current;
    const state: NavigationStatus = {
      mode: mode.current,
      canSit: mode.current === 'standing' && canSit(camera.position.toArray()),
      contemplationTarget: activeTarget,
      plaqueFocused,
      creditFocused,
    };
    const signature = `${state.mode}:${state.canSit}:${state.contemplationTarget ?? ''}:${state.plaqueFocused}:${state.creditFocused}`;
    if (signature === published.current) return;
    published.current = signature;
    gl.domElement.setAttribute('aria-label', state.mode === 'seated' ? 'Explore from the museum bench' : 'Explore the museum room');
    onNavigation(state);
  }, [camera, gl, onNavigation]);

  const updateProjection = useCallback(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.aspect = size.width / size.height;
    const targetMode = viewTransition.current?.destination ?? mode.current;
    const lens = referencePose(targetMode === 'seated' ? 'seated' : 'standing').lens;
    const explorationFov = 2 * Math.atan(sensorWidth / (2 * lens * Math.max(1, camera.aspect))) * 180 / Math.PI;
    const targetFov = mode.current === 'contemplation' && contemplationTarget.current
      ? (contemplationTarget.current === 'plaque'
          ? plaqueView(camera.aspect)
          : contemplationTarget.current === 'credit'
            ? creditPlaqueView(camera.aspect)
            : contemplationView(camera.aspect)).fov
      : explorationFov;
    if (viewTransition.current) viewTransition.current.toFov = targetFov;
    else camera.fov = targetFov;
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

  const finishViewTransition = useCallback(() => {
    const trip = viewTransition.current;
    if (!trip || !(camera instanceof PerspectiveCamera)) return;
    camera.position.copy(trip.to);
    camera.quaternion.copy(trip.toRotation);
    camera.fov = trip.toFov;
    camera.updateProjectionMatrix();
    viewTransition.current = null;
    mode.current = trip.destination;
    publish();
    invalidate();
  }, [camera, invalidate, publish]);

  const travelTo = useCallback((position: Vector3, quaternion: Quaternion, fov: number, destination: 'standing' | 'seated' | 'contemplation') => {
    if (!(camera instanceof PerspectiveCamera)) return;
    clearInputs();
    viewTransition.current = { from: camera.position.clone(), to: position.clone(), fromRotation: camera.quaternion.clone(), toRotation: quaternion.clone(), fromFov: camera.fov, toFov: fov, elapsed: 0, destination };
    if (reducedMotion.current) finishViewTransition();
    else invalidate();
  }, [camera, clearInputs, finishViewTransition, invalidate]);

  const returnToExploration = useCallback(() => {
    const saved = previous.current;
    if (!saved || !(camera instanceof PerspectiveCamera)) return;
    previous.current = null;
    contemplationTarget.current = null;
    const lens = referencePose(saved.mode).lens;
    const fov = 2 * Math.atan(sensorWidth / (2 * lens * Math.max(1, camera.aspect))) * 180 / Math.PI;
    travelTo(saved.position, saved.quaternion, fov, saved.mode);
    publish();
  }, [camera, travelTo, publish]);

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
      if (query.matches && viewTransition.current) finishViewTransition();
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [settle, finishViewTransition]);

  useLayoutEffect(() => {
    if (!ready || processed.current === request.id) return;
    processed.current = request.id;
    if (request.action === 'contemplate') {
      if (transition.current || previous.current || (mode.current !== 'standing' && mode.current !== 'seated')) return;
      previous.current = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), mode: mode.current };
      clearInputs();
      mode.current = 'contemplation';
      contemplationTarget.current = 'artwork';
      const view = contemplationView(size.width / size.height);
      const target = camera.clone();
      target.rotation.set(0, Math.PI / 2, 0, 'YXZ');
      travelTo(new Vector3(...view.position), target.quaternion, view.fov, 'contemplation');
      publish();
      return;
    } else if (request.action === 'return') {
      returnToExploration();
      return;
    } else if (request.action === 'reset') {
      previous.current = null;
      contemplationTarget.current = null;
      transition.current = null;
      viewTransition.current = null;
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
  }, [request, ready, camera, gl, clearInputs, updateProjection, publish, settle, invalidate, returnToExploration, travelTo, size]);

  useEffect(() => {
    const canvas = gl.domElement;
    focusRoom.current = () => canvas.focus({ preventScroll: true });
    canvas.tabIndex = ready ? 0 : -1;
    canvas.setAttribute('aria-describedby', 'navigation-help');
    const turn = (amount: number) => {
      camera.rotation.y = mode.current === 'seated' ? turnSeated(camera.rotation.y, amount) : camera.rotation.y + amount;
    };
    const lookBy = (dx: number, dy: number) => {
      if (!ready || mode.current === 'contemplation' || transition.current || viewTransition.current) return;
      turn(-dx * .003);
      camera.rotation.x = clampPitch(camera.rotation.x - dy * .003);
      invalidate();
    };
    look.current = lookBy;
    const down = (event: KeyboardEvent) => {
      if (ready && !transition.current && mode.current === 'seated' && (event.code === 'Escape' || event.code === 'Space') && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); onBenchStand(); return; }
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
    const setInputModality = (event: PointerEvent) => {
      if (event.pointerType === 'touch') canvas.dataset.touchFocus = '';
      else delete canvas.dataset.touchFocus;
    };
    const restoreKeyboardFocus = () => { delete canvas.dataset.touchFocus; };
    const view = document.createElement('div');
    view.className = 'walk-stick';
    view.setAttribute('aria-hidden', 'true');
    view.setAttribute('data-active', 'false');
    view.appendChild(document.createElement('span'));
    canvas.parentElement?.appendChild(view);
    stickView.current = view;
    const stickRadius = 56, stickDeadZone = .15;
    const updateStick = (clientX: number, clientY: number) => {
      const touch = stick.current;
      if (!touch) return;
      const dx = clientX - touch.x, dy = clientY - touch.y;
      const distance = Math.hypot(dx, dy);
      const amount = Math.min(1, distance / stickRadius);
      const ux = distance ? dx / distance : 0, uy = distance ? dy / distance : 0;
      // Remap past the dead zone so speed ramps smoothly from zero to full.
      const speed = amount < stickDeadZone ? 0 : (amount - stickDeadZone) / (1 - stickDeadZone);
      touch.side = ux * speed;
      touch.forward = -uy * speed;
      const knob = view.firstElementChild as HTMLElement | null;
      if (knob) knob.style.transform = `translate(${ux * amount * stickRadius}px, ${uy * amount * stickRadius}px)`;
      if (distance > 8) view.setAttribute('data-active', 'true');
    };
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        if (!ready || mode.current === 'contemplation' || transition.current || viewTransition.current || stick.current) return;
        const bounds = canvas.getBoundingClientRect();
        if (event.clientY < bounds.top + bounds.height * .25) return;
        canvas.setPointerCapture(event.pointerId);
        stick.current = { id: event.pointerId, x: event.clientX, y: event.clientY, forward: 0, side: 0 };
        view.style.left = `${event.clientX - bounds.left}px`;
        view.style.top = `${event.clientY - bounds.top}px`;
        updateStick(event.clientX, event.clientY);
        invalidate();
        return;
      }
      if (!ready || mode.current === 'contemplation' || transition.current || event.button !== 0 || drag.current) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const pointerMove = (event: PointerEvent) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) press.moved = true;
      if (stick.current?.id === event.pointerId) { updateStick(event.clientX, event.clientY); invalidate(); return; }
      const pointer = drag.current;
      if (!pointer || pointer.id !== event.pointerId) return;
      lookBy(event.clientX - pointer.x, event.clientY - pointer.y);
      pointer.x = event.clientX; pointer.y = event.clientY;
      invalidate();
    };
    const pointerUp = (event: PointerEvent) => {
      if (stick.current?.id === event.pointerId) {
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        stick.current = null;
        view.setAttribute('data-active', 'false');
      }
      if (drag.current?.id === event.pointerId) clearInputs();
    };
    const lostCapture = (event: PointerEvent) => {
      if (stick.current?.id === event.pointerId) { stick.current = null; view.setAttribute('data-active', 'false'); }
      if (drag.current?.id === event.pointerId) clearInputs();
    };
    let press: { x: number; y: number; moved: boolean } | null = null;
    const rememberPress = (event: PointerEvent) => { press = event.button === 0 ? { x: event.clientX, y: event.clientY, moved: false } : null; };
    const selectAt = (clientX: number, clientY: number) => {
      if (!ready || transition.current || mode.current === 'contemplation') return;
      const bounds = canvas.getBoundingClientRect();
      const ray = new Raycaster(); ray.layers.enable(1);
      ray.setFromCamera(new Vector2((clientX - bounds.left) / bounds.width * 2 - 1,
        -(clientY - bounds.top) / bounds.height * 2 + 1), camera);
      const hit = ray.intersectObjects(scene.children, true)[0];
      if (!hit) return;
      if (!surfaceProximity.current || surfaceProximity.current.scene !== scene) {
        const artworkObjects = findTargetObjects(scene, artworkTargetNames);
        const plaqueObjects = findTargetObjects(scene, plaqueTargetNames);
        if (artworkObjects.length && plaqueObjects.length) {
          surfaceProximity.current = {
            scene,
            artwork: createSurfaceProximity(artworkObjects),
            plaque: createSurfaceProximity(plaqueObjects),
          };
        }
      }
      const artworkInRange = surfaceProximity.current ? surfaceProximity.current.artwork(camera.position) : hit.distance <= artworkInteractionDistance;
      const plaqueInRange = surfaceProximity.current ? surfaceProximity.current.plaque(camera.position) : hit.distance <= artworkInteractionDistance;
      const belongsTo = (name: string) => {
        let object: typeof hit.object | null = hit.object;
        while (object) { if (object.name.startsWith(name)) return true; object = object.parent; }
        return false;
      };
      if ((belongsTo('DieWelle_Canvas') || belongsTo('DieWelle_Mitered_Acanthus_Frame')) && artworkInRange) onContemplate();
      else if (belongsTo('DieWelle_Museum_Title_Plaque') && plaqueInRange) {
        const plaque = scene.getObjectByName('DieWelle_Museum_Title_Plaque');
        if (plaque && camera instanceof PerspectiveCamera) {
          previous.current = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), mode: mode.current as 'standing' | 'seated' };
          clearInputs();
          mode.current = 'contemplation';
          contemplationTarget.current = 'plaque';
          const center = plaque.getWorldPosition(new Vector3());
          const view = plaqueView(camera.aspect);
          const target = camera.clone();
          target.position.copy(center).addScaledVector(new Vector3(...view.normal), view.distance);
          target.lookAt(center);
          travelTo(target.position, target.quaternion, view.fov, 'contemplation');
          publish();
        }
      }
      else if (belongsTo(creditPlaqueMeshName)) {
        const credit = scene.getObjectByName(creditPlaqueMeshName);
        if (credit && camera instanceof PerspectiveCamera) {
          previous.current = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), mode: mode.current as 'standing' | 'seated' };
          clearInputs();
          mode.current = 'contemplation';
          contemplationTarget.current = 'credit';
          const center = credit.getWorldPosition(new Vector3());
          const view = creditPlaqueView(camera.aspect);
          const target = camera.clone();
          target.position.copy(center).addScaledVector(new Vector3(...view.normal), view.distance);
          target.lookAt(center);
          travelTo(target.position, target.quaternion, view.fov, 'contemplation');
          publish();
        }
      }
      else if (belongsTo('Furniture_Bench') && mode.current === 'standing' && canSit(camera.position.toArray())) onBenchClick();
    };
    const select = (event: MouseEvent) => {
      const start = press; press = null;
      if (!start || start.moved || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
      selectAt(event.clientX, event.clientY);
    };
    document.addEventListener('pointerdown', setInputModality, true);
    document.addEventListener('keydown', restoreKeyboardFocus, true);
    canvas.addEventListener('pointerdown', rememberPress);
    canvas.addEventListener('click', select);
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('lostpointercapture', lostCapture);
    canvas.addEventListener('blur', clearInputs);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    return () => {
      clearInputs();
      look.current = () => {};
      focusRoom.current = () => {};
      document.removeEventListener('pointerdown', setInputModality, true);
      document.removeEventListener('keydown', restoreKeyboardFocus, true);
      delete canvas.dataset.touchFocus;
      canvas.removeEventListener('pointerdown', rememberPress);
      canvas.removeEventListener('click', select);
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('lostpointercapture', lostCapture);
      view.remove();
      stickView.current = null;
      canvas.removeEventListener('blur', clearInputs);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, [ready, camera, gl, scene, invalidate, clearInputs, onContemplate, onPlaqueClick, onBenchClick, onBenchStand, returnToExploration, travelTo, look, focusRoom, publish]);

  useFrame((_, delta) => {
    if (entrance === 'travel') {
      entranceElapsed.current = reducedMotion.current ? 1 : Math.min(1, entranceElapsed.current + Math.min(delta, .05) / 5);
      camera.position.lerpVectors(entranceOrigin.current, entranceEnd, MathUtils.smootherstep(entranceElapsed.current, 0, 1));
      camera.lookAt(entranceTarget);
      if (entranceElapsed.current >= 1) onEntranceComplete(); else invalidate();
      return;
    }
    if (!ready) return;
    const view = viewTransition.current;
    if (view && camera instanceof PerspectiveCamera) {
      view.elapsed += Math.min(delta, .05);
      const progress = Math.min(1, view.elapsed / 1);
      const amount = MathUtils.smootherstep(progress, 0, 1);
      camera.position.lerpVectors(view.from, view.to, amount);
      camera.quaternion.slerpQuaternions(view.fromRotation, view.toRotation, amount);
      camera.fov = MathUtils.lerp(view.fromFov, view.toFov, amount);
      camera.updateProjectionMatrix();
      if (progress === 1) finishViewTransition(); else invalidate();
      return;
    }
    if (mode.current === 'contemplation') return;
    const current = transition.current;
    if (current) {
      current.elapsed += Math.min(delta, .05);
      if (current.elapsed >= current.trip.duration) settle(current.destination, current.trip.to);
      else { applyPose(sampleBenchTrip(current.trip, current.elapsed / current.trip.duration)); invalidate(); }
      return;
    }
    const touch = stick.current;
    if (!keys.current.size && !touch) return;
    const held = (...codes: string[]) => Number(codes.some(code => keys.current.has(code)));
    const forward = MathUtils.clamp(held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + (touch?.forward ?? 0), -1, 1);
    const side = MathUtils.clamp(held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + (touch?.side ?? 0), -1, 1);
    const dt = Math.min(delta, .05);
    const turn = (held('KeyJ') - held('KeyL')) * dt;
    camera.rotation.y = mode.current === 'seated' ? turnSeated(camera.rotation.y, turn) : camera.rotation.y + turn;
    camera.rotation.x = clampPitch(camera.rotation.x + (held('KeyI') - held('KeyK')) * dt);
    const previousPosition = camera.position.toArray();
    camera.position.set(...(mode.current === 'seated'
      ? moveSeated(camera.position.toArray(), side, dt)
      : walk(camera.position.toArray(), camera.rotation.y, forward, side, dt)));
    if (!hasMoved.current && Math.hypot(camera.position.x - previousPosition[0], camera.position.y - previousPosition[1], camera.position.z - previousPosition[2]) > 1e-6) { hasMoved.current = true; onFirstMove(); }
    publish();
    invalidate();
  });
  return null;
}
