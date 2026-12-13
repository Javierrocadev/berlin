import config from '../../reconstruction/configuration/scene-config.json';
import cameras from '../../reconstruction/camera-calibration/camera-config.json';

export type Pose = 'standing' | 'seated';
export const sensorWidth = cameras.sensor_width_mm;
export const interactionDistance = 4.0;
export const benchInteractionDistance = 5.0;

export function toWorld(point: number[]): [number, number, number] {
  if (point.length !== 3 || !point.every(Number.isFinite)) throw new Error('Invalid camera coordinates');
  return [point[0], point[2], -point[1]];
}

export function referencePose(pose: Pose) {
  const entry = config.navigation[pose];
  const position = toWorld(entry.initial_position_m);
  const target = toWorld(entry.initial_target_m);
  if (!Number.isFinite(entry.lens_mm) || entry.lens_mm <= 0 || !Number.isFinite(sensorWidth) || sensorWidth <= 0) {
    throw new Error('Invalid camera lens or sensor');
  }
  if (position.every((value, index) => value === target[index])) throw new Error('Camera target equals position');
  return { position, target, lens: entry.lens_mm };
}
