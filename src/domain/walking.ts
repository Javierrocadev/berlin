import config from '../../reconstruction/configuration/scene-config.json';

type Point = [number, number];
const polygon: Point[] = config.navigation.standing.walkable_polygon_xy.map(([x, y]) => [x, -y]);
export const standingHeight = config.navigation.standing.eye_height_z_m;
export const clampPitch = (pitch: number) => Math.max(-Math.PI / 2 + .02, Math.min(Math.PI / 2 - .02, pitch));

export function insideRoom(point: number[]) {
  const sides = polygon.map(([x, z], i) => {
    const next = polygon[(i + 1) % polygon.length];
    return (next[0] - x) * (point[1] - z) - (next[1] - z) * (point[0] - x);
  });
  return sides.every(value => value >= -1e-8) || sides.every(value => value <= 1e-8);
}

function contain(target: Point): Point {
  if (insideRoom(target)) return target;
  // The configured polygon is convex and already inset from walls/bench.
  // Closest-point projection preserves tangential motion along each boundary.
  let closest = polygon[0];
  let distance = Infinity;
  polygon.forEach(([x, z], i) => {
    const end = polygon[(i + 1) % polygon.length];
    const dx = end[0] - x, dz = end[1] - z;
    const t = Math.max(0, Math.min(1, ((target[0] - x) * dx + (target[1] - z) * dz) / (dx * dx + dz * dz)));
    const point: Point = [x + t * dx, z + t * dz];
    const squared = (point[0] - target[0]) ** 2 + (point[1] - target[1]) ** 2;
    if (squared < distance) { closest = point; distance = squared; }
  });
  return closest;
}

export function walk(position: number[], yaw: number, forward: number, side: number, dt: number): [number, number, number] {
  const scale = 1.2 * Math.max(0, Math.min(.05, dt)) / Math.max(1, Math.hypot(forward, side));
  const [x, z] = contain([
    position[0] + (side * Math.cos(yaw) - forward * Math.sin(yaw)) * scale,
    position[2] + (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * scale,
  ]);
  return [x, standingHeight, z];
}
