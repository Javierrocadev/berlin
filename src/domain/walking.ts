import config from '../../reconstruction/configuration/scene-config.json';
import { toWorld } from '../configuration/scene';

type Point = [number, number];
const worldPoint = ([x, y]: number[]): Point => {
  const [worldX, , worldZ] = toWorld([x, y, 0]);
  return [worldX, worldZ];
};
const polygon = config.navigation.standing.walkable_polygon_xy.map(worldPoint);
const clearance = config.navigation.standing.wall_clearance_m;
const outerWall = config.room.half_width_m.value + config.room.wall_thickness_m.value;
// Matches the near return-wall depth in build_blockout.py:add_doorway_and_vestibule.
const returnDepth = .10;
function rectangle(x0: number, x1: number, y0: number, y1: number) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(worldPoint);
}
const vestibules = [
  { side: -1, start: config.left_wall_segments.doorway_1_y_start_m.value,
    end: config.left_wall_segments.doorway_1_y_end_m.value, size: config.left_wall_segments.vestibule_1 },
  { side: 1, start: config.right_wall_segments.doorway_2_y_start_m.value,
    end: config.right_wall_segments.doorway_2_y_end_m.value, size: config.right_wall_segments.vestibule_2 },
];
const regions = [polygon, ...vestibules.flatMap(({ side, start, end, size }) => {
  const near = outerWall + returnDepth + clearance;
  const far = outerWall + size.depth_x_m.value - clearance;
  const middle = (start + end) / 2;
  const halfWidth = size.width_y_m.value / 2 - clearance;
  // Overlap the main-room chamfer and the inset vestibule; internal seams are not walls.
  const approach = Math.min(...polygon.map(([x]) => Math.abs(x)));
  return [
    rectangle(side * approach, side * (near + .10), start + clearance, end - clearance),
    rectangle(side * near, side * far, middle - halfWidth, middle + halfWidth),
  ];
})];
const epsilon = 1e-8;
const edges = regions.flatMap(points => points.map((a, i) => [a, points[(i + 1) % points.length]]));
const planes = regions.map(points => {
  const area = points.reduce((sum, [x, z], i) => {
    const next = points[(i + 1) % points.length];
    return sum + x * next[1] - next[0] * z;
  }, 0);
  const sign = Math.sign(area);
  return points.map(([x, z], i) => {
    const next = points[(i + 1) % points.length];
    const a = -(next[1] - z) * sign, b = (next[0] - x) * sign;
    return [a, b, -a * x - b * z];
  });
});
export const standingHeight = config.navigation.standing.eye_height_z_m;
export const clampPitch = (pitch: number) => Math.max(-Math.PI / 2 + .02, Math.min(Math.PI / 2 - .02, pitch));

export function insideMainRoom(point: number[]) {
  return planes[0].every(([a, b, c]) => a * point[0] + b * point[1] + c >= -epsilon);
}

export function insideRoom(point: number[]) {
  return planes.some(region => region.every(([a, b, c]) => a * point[0] + b * point[1] + c >= -epsilon));
}

function reachable(start: Point, end: Point) {
  // Clip the whole segment against each convex region, then merge covered intervals.
  // Endpoint membership alone would allow shortcuts through concave doorway corners.
  const intervals = planes.flatMap(region => {
    let enter = 0, exit = 1;
    for (const [a, b, c] of region) {
      const origin = a * start[0] + b * start[1] + c;
      const delta = a * (end[0] - start[0]) + b * (end[1] - start[1]);
      if (Math.abs(delta) < epsilon) {
        if (origin < -epsilon) return [];
      } else if (delta > 0) enter = Math.max(enter, -origin / delta);
      else exit = Math.min(exit, -origin / delta);
      if (enter > exit + epsilon) return [];
    }
    return [[enter, exit]];
  }).sort((a, b) => a[0] - b[0]);
  let covered = 0;
  for (const [enter, exit] of intervals) {
    if (enter > covered + epsilon) break;
    covered = Math.max(covered, exit);
  }
  return covered >= 1 - epsilon;
}

const distanceSquared = (a: Point, b: Point) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function contain(start: Point, target: Point): Point {
  if (reachable(start, target)) return target;
  let closest = start;
  const step = distanceSquared(start, target);
  let distance = step;
  // Choose the closest reachable edge projection, preserving wall sliding without
  // teleporting to a nearby region through its return wall. Corners are candidates too.
  for (const [[x, z], end] of edges) {
    const dx = end[0] - x, dz = end[1] - z;
    const t = Math.max(0, Math.min(1, ((target[0] - x) * dx + (target[1] - z) * dz) / (dx * dx + dz * dz)));
    const point: Point = [x + t * dx, z + t * dz];
    for (const candidate of [point, end]) {
      const squared = distanceSquared(candidate, target);
      if (squared < distance && distanceSquared(start, candidate) <= step + epsilon && reachable(start, candidate)) {
        closest = candidate;
        distance = squared;
      }
    }
  }
  return closest;
}

export function walk(position: number[], yaw: number, forward: number, side: number, dt: number): [number, number, number] {
  const scale = 1.2 * Math.max(0, Math.min(.05, dt)) / Math.max(1, Math.hypot(forward, side));
  const [x, z] = contain([position[0], position[2]], [
    position[0] + (side * Math.cos(yaw) - forward * Math.sin(yaw)) * scale,
    position[2] + (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * scale,
  ]);
  return [x, standingHeight, z];
}
