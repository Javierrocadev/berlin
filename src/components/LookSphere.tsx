import { useEffect, useId, useRef, type PointerEvent, type KeyboardEvent } from 'react';

type Props = { onLook: (dx: number, dy: number) => void; onPointerStart: () => void; disabled: boolean };

// A compact 2D projection of a sphere: no WebGL context or idle animation.
export function LookSphere({ onLook, onPointerStart, disabled }: Props) {
  const path = useRef<SVGPathElement>(null);
  const gradient = useId();
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const continuous = useRef<{ frame: number; last: number | null; x: number; y: number }>({ frame: 0, last: null, x: 0, y: 0 });
  const angles = useRef({ x: 0, y: 0 });
  const draw = () => {
    if (!path.current) return;
    const size = 240, center = size / 2, radius = size * .39, distance = 4.6;
    const parts: string[] = [];
    for (let row = 1; row < 19; row++) {
      const phi = Math.PI * row / 19, ring = Math.sin(phi);
      for (let col = 0; col < 38; col++) {
        const theta = Math.PI * 2 * col / 38 + (row % 2) * Math.PI / 38;
        const px = ring * Math.sin(theta), py = Math.cos(phi), pz = ring * Math.cos(theta);
        const cy = Math.cos(angles.current.y), sy = Math.sin(angles.current.y);
        const cx = Math.cos(angles.current.x), sx = Math.sin(angles.current.x);
        const x = px * cy + pz * sy, z0 = -px * sy + pz * cy;
        const y = py * cx - z0 * sx, z = py * sx + z0 * cx;
        const facing = (distance * z - 1) / (distance - z);
        if (facing <= 0) continue;
        const perspective = distance / (distance - z), projection = radius * Math.sqrt(distance * distance - 1) / distance;
        const sxp = x * perspective * projection, syp = y * perspective * projection;
        const r = radius * .054 * (.25 + .75 * Math.pow(ring, .62)) * (.62 + .38 * facing) * perspective / (distance / (distance - 1));
        const a = Math.atan2(syp, sxp), rx = Math.max(.15, r * (.32 + .68 * facing));
        const ox = rx * Math.cos(a), oy = rx * Math.sin(a);
        const x0 = center + sxp, y0 = center + syp, angle = a * 180 / Math.PI;
        parts.push(`M ${x0 + ox} ${y0 + oy} A ${rx} ${Math.max(.15, r)} ${angle} 1 0 ${x0 - ox} ${y0 - oy} A ${rx} ${Math.max(.15, r)} ${angle} 1 0 ${x0 + ox} ${y0 + oy} Z`);
      }
    }
    path.current.setAttribute('d', parts.join(' '));
  };
  useEffect(() => { draw(); }, []);
  const stopContinuous = () => {
    cancelAnimationFrame(continuous.current.frame);
    continuous.current = { frame: 0, last: null, x: 0, y: 0 };
  };
  useEffect(() => {
    const stop = () => { pointer.current = null; stopContinuous(); };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, []);
  useEffect(() => { if (disabled) { pointer.current = null; stopContinuous(); } }, [disabled]);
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
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0 || pointer.current) return;
    event.preventDefault();
    onPointerStart();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    updateEdge(event);
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    const p = pointer.current;
    if (!p || p.id !== event.pointerId) return;
    move(event.clientX - p.x, event.clientY - p.y);
    p.x = event.clientX; p.y = event.clientY;
    updateEdge(event);
  };
  const end = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    stopContinuous();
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
    <svg viewBox="0 0 240 240" aria-hidden="true">
      <defs><radialGradient id={gradient}><stop offset="0%" stopColor="#ebeef1" /><stop offset="63%" stopColor="#a8b0b8" /><stop offset="100%" stopColor="#585f67" /></radialGradient></defs>
      <path ref={path} fill={`url(#${gradient})`} />
    </svg>
  </button>;
}
