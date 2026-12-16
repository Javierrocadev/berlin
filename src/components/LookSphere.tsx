import { eyeGraphic } from './eyeGraphic';
import { useEffect, useId, useRef, type PointerEvent, type KeyboardEvent } from 'react';

type Props = { onLook: (dx: number, dy: number) => void; onPointerStart: () => void; disabled: boolean; eye?: boolean };

// A compact 2D projection of a sphere: no WebGL context or idle animation.
export function LookSphere({ onLook, onPointerStart, disabled, eye = false }: Props) {
  const path = useRef<SVGPathElement>(null);
  const gradient = useId();
  const eyeScene = useRef<SVGGElement>(null);
  const eyeFilter = useId();
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const continuous = useRef<{ frame: number; last: number | null; x: number; y: number }>({ frame: 0, last: null, x: 0, y: 0 });
  const angles = useRef({ x: 0, y: 0 });
  const hover = useRef<{ x: number; y: number } | null>(null);
  const draw = () => {
    if (eyeScene.current) {
      eyeScene.current.innerHTML = eyeGraphic(angles.current.y / .3, angles.current.x / .3);
      return;
    }
    if (!path.current) return;
    const size = 240, center = size / 2, radius = size * .39, distance = 4.6;
    const dots: { x: number; y: number; r: number; rx: number; angle: number }[] = [];
    for (let row = 1; row < 14; row++) {
      const phi = Math.PI * row / 14, ring = Math.sin(phi);
      for (let col = 0; col < 26; col++) {
        const theta = Math.PI * 2 * col / 26 + (row % 2) * Math.PI / 26;
        const px = ring * Math.sin(theta), py = Math.cos(phi), pz = ring * Math.cos(theta);
        const cy = Math.cos(angles.current.y), sy = Math.sin(angles.current.y);
        const cx = Math.cos(angles.current.x), sx = Math.sin(angles.current.x);
        const x = px * cy + pz * sy, z0 = -px * sy + pz * cy;
        const y = py * cx - z0 * sx, z = py * sx + z0 * cx;
        const facing = (distance * z - 1) / (distance - z);
        if (facing <= 0) continue;
        const perspective = distance / (distance - z), projection = radius * Math.sqrt(distance * distance - 1) / distance;
        const sxp = x * perspective * projection, syp = y * perspective * projection;
        const r = radius * .108 * (.45 + .55 * Math.pow(ring, .62)) * (.62 + .38 * facing) * perspective / (distance / (distance - 1));
        const a = Math.atan2(syp, sxp), rx = Math.max(.15, r * (.5 + .5 * facing));
        dots.push({ x: center + sxp, y: center + syp, r, rx, angle: a });
      }
    }
    const cursor = hover.current;
    const distances = cursor ? dots.map(dot => Math.hypot(dot.x - cursor.x, dot.y - cursor.y)) : [];
    const nearest = cursor ? Math.min(...distances) : Infinity;
    const parts = dots.map((dot, index) => {
      const distance = distances[index] ?? Infinity;
      const scale = distance === nearest && distance < 45 ? 2.1 : 1 + .6 * Math.max(0, 1 - distance / 45);
      const rx = dot.rx * scale, r = dot.r * scale;
      const ox = rx * Math.cos(dot.angle), oy = rx * Math.sin(dot.angle);
      const angle = dot.angle * 180 / Math.PI;
      return `M ${dot.x + ox} ${dot.y + oy} A ${rx} ${Math.max(.15, r)} ${angle} 1 0 ${dot.x - ox} ${dot.y - oy} A ${rx} ${Math.max(.15, r)} ${angle} 1 0 ${dot.x + ox} ${dot.y + oy} Z`;
    });
    path.current.setAttribute('d', parts.join(' '));
  };
  useEffect(() => { draw(); }, []);
  const stopContinuous = () => {
    cancelAnimationFrame(continuous.current.frame);
    continuous.current = { frame: 0, last: null, x: 0, y: 0 };
  };
  useEffect(() => {
    const stop = () => { pointer.current = null; stopContinuous(); if (hover.current) { hover.current = null; draw(); } };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, []);
  useEffect(() => { if (disabled) { pointer.current = null; stopContinuous(); if (hover.current) { hover.current = null; draw(); } } }, [disabled]);
  const move = (dx: number, dy: number) => {
    onLook(dx, dy);
    angles.current.y += dx * .003;
    angles.current.x += dy * .003;
    draw();
  };
  const tick = (time: number) => {
    const state = continuous.current;
    if (!pointer.current || (!state.x && !state.y)) { stopContinuous(); return; }
    if (state.last !== null) {
      const dt = Math.min((time - state.last) / 1000, .05);
      move(state.x * 240 * dt, state.y * 240 * dt);
    }
    state.last = time;
    state.frame = requestAnimationFrame(tick);
  };
  const updateEdge = (event: PointerEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (bounds.left + bounds.width / 2);
    const y = event.clientY - (bounds.top + bounds.height / 2);
    const distance = Math.hypot(x, y);
    const edge = Math.min(bounds.width, bounds.height) * .30;
    if (distance < edge || !distance) { stopContinuous(); return; }
    continuous.current.x = x / distance;
    continuous.current.y = y / distance;
    if (!continuous.current.frame) continuous.current.frame = requestAnimationFrame(tick);
  };
  const updatePress = (event: PointerEvent<HTMLButtonElement>) => {
    if (eye || event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    hover.current = { x: (event.clientX - bounds.left) * 240 / bounds.width, y: (event.clientY - bounds.top) * 240 / bounds.height };
  };
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0 || pointer.current) return;
    event.preventDefault();
    if (event.pointerType !== 'mouse' && hover.current) { hover.current = null; draw(); }
    onPointerStart();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    updatePress(event);
    if (hover.current) draw();
    updateEdge(event);
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    const p = pointer.current;
    if (!p || p.id !== event.pointerId) return;
    updatePress(event);
    move(event.clientX - p.x, event.clientY - p.y);
    p.x = event.clientX; p.y = event.clientY;
    updateEdge(event);
  };
  const end = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    stopContinuous();
    if (hover.current) { hover.current = null; draw(); }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    const deltas: Record<string, [number, number]> = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30] };
    const delta = deltas[event.key];
    if (!delta || disabled) return;
    event.preventDefault(); move(...delta);
  };
  return <button className="look-sphere" aria-label="Look around" aria-describedby="look-sphere-help" disabled={disabled}
    onPointerDown={down} onPointerMove={drag} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={key}>
    {eye ? <svg viewBox="-520 -400 1040 800" aria-hidden="true">
      <defs><filter id={eyeFilter} filterUnits="userSpaceOnUse" x="-520" y="-400" width="1040" height="800">
        <feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G" />
      </filter></defs>
      <g ref={eyeScene} filter={`url(#${eyeFilter})`} />
    </svg> : <svg viewBox="0 0 240 240" aria-hidden="true">
      <defs><radialGradient id={gradient}><stop offset="0%" stopColor="#ebeef1" /><stop offset="63%" stopColor="#a8b0b8" /><stop offset="100%" stopColor="#585f67" /></radialGradient></defs>
      <path ref={path} fill={`url(#${gradient})`} />
    </svg>}
  </button>;
}
