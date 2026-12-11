import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from 'three';
import { referencePose, sensorWidth, type Pose } from '../configuration/scene';
import { clampPitch, walk } from '../domain/walking';

const commands = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyI', 'KeyJ', 'KeyK', 'KeyL']);

export function RoomCamera({ pose, resetKey, ready }: { pose: Pose; resetKey: number; ready: boolean }) {
  const { camera, gl, size, invalidate } = useThree();
  const keys = useRef(new Set<string>());
  const active = ready && pose === 'standing';

  useLayoutEffect(() => {
    const view = referencePose(pose);
    camera.layers.enable(1);
    camera.rotation.order = 'YXZ';
    camera.position.set(...view.position);
    camera.lookAt(...view.target);
    keys.current.clear();
    invalidate();
  }, [camera, pose, resetKey, invalidate]);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.aspect = size.width / size.height;
    camera.fov = 2 * Math.atan(sensorWidth / (2 * referencePose(pose).lens * Math.max(1, camera.aspect))) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, pose, invalidate]);

  useEffect(() => {
    const canvas = gl.domElement;
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label', active ? 'Explore the museum room' : 'Seated museum reference view');
    canvas.setAttribute('aria-describedby', 'navigation-help');
    let drag: { id: number; x: number; y: number } | null = null;
    const clear = () => { keys.current.clear(); drag = null; };
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Escape') { clear(); canvas.blur(); return; }
      if (!active || event.ctrlKey || event.metaKey || event.altKey || !commands.has(event.code)) return;
      event.preventDefault();
      keys.current.add(event.code);
      invalidate();
    };
    const up = (event: KeyboardEvent) => { keys.current.delete(event.code); };
    const pointerDown = (event: PointerEvent) => {
      // Touch keeps native page scrolling until dedicated mobile controls exist.
      if (!active || event.pointerType === 'touch' || event.button !== 0 || drag) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    const pointerMove = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      camera.rotation.y -= (event.clientX - drag.x) * .003;
      camera.rotation.x = clampPitch(camera.rotation.x - (event.clientY - drag.y) * .003);
      drag.x = event.clientX; drag.y = event.clientY;
      invalidate();
    };
    const pointerUp = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('lostpointercapture', clear);
    canvas.addEventListener('blur', clear);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    return () => {
      clear();
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('lostpointercapture', clear);
      canvas.removeEventListener('blur', clear);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
    };
  }, [active, camera, gl, invalidate]);

  useFrame((_, delta) => {
    if (!active || !keys.current.size) return;
    const held = (...codes: string[]) => Number(codes.some(code => keys.current.has(code)));
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    const side = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const dt = Math.min(delta, .05);
    camera.rotation.y += (held('KeyJ') - held('KeyL')) * dt;
    camera.rotation.x = clampPitch(camera.rotation.x + (held('KeyI') - held('KeyK')) * dt);
    camera.position.set(...walk(camera.position.toArray(), camera.rotation.y, forward, side, dt));
    invalidate();
  });
  return null;
}
