import config from '../../reconstruction/configuration/scene-config.json';
import { benchInteractionDistance, referencePose, toWorld } from '../configuration/scene';
import { insideMainRoom, standingHeight } from './walking';

export type CameraPose = { position: [number, number, number]; yaw: number; pitch: number };
export type BenchTrip = { from: CameraPose; to: CameraPose; via: CameraPose['position']; duration: number };
export type NavigationMode = 'standing' | 'sittingDown' | 'seated' | 'standingUp' | 'contemplation';
export type ContemplationTarget = 'artwork' | 'plaque' | 'credit';
export type NavigationStatus = {
  mode: NavigationMode;
  canSit: boolean;
  contemplationTarget?: ContemplationTarget | null;
  plaqueFocused?: boolean;
  creditFocused?: boolean;
};
export type NavigationRequest = { id: number; action: 'sit' | 'stand' | 'reset' | 'contemplate' | 'return'; animate: boolean };
const seat = config.navigation.seated;
const bench = config.bench;
const benchHalfWidth = bench.width_x_m.value / 2;
const benchFrontY = bench.center_y_m.value + bench.depth_y_m.value / 2;
const benchBackY = bench.center_y_m.value - bench.depth_y_m.value / 2;
const benchTopZ = bench.seat_top_z_m.value;
const approachY = Math.min(...config.navigation.standing.walkable_polygon_xy.map(point => point[1]));
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const railX = (x: number) => clamp(x, seat.rail_x_min_m, seat.rail_x_max_m);
const seatedPosition = (x: number) => toWorld([railX(x), seat.rail_y_m, seat.eye_height_z_m]);
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, i) => value - b[i]));
const angle = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
const yawCenter = seat.yaw_center_deg * Math.PI / 180; // Zero faces browser -Z, into the room.
const yawLimit = seat.yaw_sweep_deg * Math.PI / 360;

function distanceToBench(position: number[]) {
  const dx = Math.max(0, Math.abs(position[0]) - benchHalfWidth);
  const dy = Math.max(0, position[1] - benchTopZ);
  const y = -position[2];
  const dz = y > benchFrontY ? y - benchFrontY : y < benchBackY ? benchBackY - y : 0;
  return Math.hypot(dx, dy, dz);
}

export const canSit = (position: number[]) => position.every(Number.isFinite)
  && Math.abs(position[1] - standingHeight) < 1e-6
  && insideMainRoom([position[0], position[2]])
  && distanceToBench(position) <= benchInteractionDistance + 1e-8;

export const moveSeated = (position: number[], side: number, dt: number): CameraPose['position'] =>
  seatedPosition(position[0] + clamp(side, -1, 1) * .6 * clamp(dt, 0, .05));

export const turnSeated = (yaw: number, delta: number) =>
  yawCenter + clamp(angle(yaw - yawCenter) + delta, -yawLimit, yawLimit);

export function createBenchTrip(action: 'sit' | 'stand', from: CameraPose): BenchTrip | null {
  if (action === 'sit' && !canSit(from.position)) return null;
  if (action === 'stand' && distance(from.position, seatedPosition(from.position[0])) > 1e-6) return null;
  const approach = toWorld([railX(from.position[0]), approachY, standingHeight]);
  const position = action === 'sit' ? seatedPosition(from.position[0]) : approach;
  let yaw = from.yaw, pitch = from.pitch;
  if (action === 'sit') {
    const target = referencePose('seated').target;
    const dx = target[0] - position[0], dy = target[1] - position[1], dz = target[2] - position[2];
    yaw = turnSeated(Math.atan2(-dx, -dz), 0);
    pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }
  const length = distance(from.position, approach) + distance(approach, position);
  // Camera travel follows walking-scale speed, not a short UI microinteraction.
  return { from, via: approach, to: { position, yaw, pitch }, duration: Math.max(.5, length / 1.2) };
}

function easeInOut(progress: number) {
  // Solve the shared design curve cubic-bezier(.77, 0, .175, 1) for its time axis.
  let low = 0, high = 1;
  for (let i = 0; i < 16; i++) {
    const t = (low + high) / 2;
    const x = 3 * (1 - t) ** 2 * t * .77 + 3 * (1 - t) * t ** 2 * .175 + t ** 3;
    if (x < progress) low = t; else high = t;
  }
  const t = (low + high) / 2;
  return 3 * (1 - t) * t ** 2 + t ** 3;
}

export function sampleBenchTrip(trip: BenchTrip, progress: number): CameraPose {
  if (progress <= 0) return trip.from;
  if (progress >= 1) return trip.to;
  const amount = easeInOut(progress);
  const first = distance(trip.from.position, trip.via), second = distance(trip.via, trip.to.position);
  const travelled = amount * (first + second);
  const [a, b, t] = travelled < first
    ? [trip.from.position, trip.via, travelled / first] as const
    : [trip.via, trip.to.position, second ? (travelled - first) / second : 1] as const;
  return {
    position: a.map((value, i) => value + (b[i] - value) * t) as CameraPose['position'],
    yaw: trip.from.yaw + angle(trip.to.yaw - trip.from.yaw) * amount,
    pitch: trip.from.pitch + (trip.to.pitch - trip.from.pitch) * amount,
  };
}
