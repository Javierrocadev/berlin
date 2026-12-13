import config from '../../reconstruction/configuration/scene-config.json';
import { toWorld } from '../configuration/scene';

// The reconstruction's canvas/frame face +X (build_blockout.py:778-786).
export function contemplationView(aspect: number) {
  const art = config.artwork_die_welle;
  const distance = Math.max(art.frame_outer_width_m.value, art.frame_outer_height_m.value) * 1.25;
  const position = toWorld([art.wall_x_m.value + art.frame_depth_m.value + distance,
    art.center_y_m.value, art.canvas_center_z_m.value]);
  // Fit the frame, not just the canvas. Change projection on resize, never cross a wall.
  const halfHeight = Math.max(art.frame_outer_height_m.value, art.frame_outer_width_m.value / Math.max(.01, aspect)) * .6;
  return { position, distance, fov: 2 * Math.atan(halfHeight / distance) * 180 / Math.PI };
}

export function plaqueView(aspect: number) {
  const plaque = config.artwork_die_welle.plaque;
  const width = plaque.width_y_m.value;
  const height = plaque.slope_length_m.value;
  const tilt = plaque.tilt_deg.value * Math.PI / 180;
  const normal: [number, number, number] = [Math.sin(tilt), Math.cos(tilt), 0];
  const faceDistance = Math.max(width, height) * 1.6;
  const distance = faceDistance + plaque.thickness_m.value / 2;
  const halfHeight = Math.max(height, width / Math.max(.01, aspect)) * .72;
  return { normal, faceDistance, distance, fov: 2 * Math.atan(halfHeight / faceDistance) * 180 / Math.PI };
}
