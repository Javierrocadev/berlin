import config from '../../reconstruction/configuration/scene-config.json';
import { toWorld } from '../configuration/scene';

const hw = config.room.half_width_m.value;
const wt = config.room.wall_thickness_m.value;
const depth = config.right_wall_segments.vestibule_2.depth_x_m.value;
const yMid = (config.right_wall_segments.doorway_2_y_start_m.value + config.right_wall_segments.doorway_2_y_end_m.value) / 2;
const plaqueBackX = hw + wt + depth - 0.002;
const plaqueZ = 1.6;

export const creditPlaqueMeshName = 'Vestibule_Credit_Plaque';
export const creditPlaqueBodyMeshName = 'Vestibule_Credit_Plaque_Body';
export const creditPlaqueSize = { width: 0.56, height: 0.28, thickness: 0.015 } as const;
export const creditPlaqueOutlinePadding = 0.02;
export const creditPlaqueNormal: readonly [number, number, number] = [-1, 0, 0];
export const creditPlaqueCenter = toWorld([plaqueBackX - creditPlaqueSize.thickness / 2, yMid, plaqueZ]);
export const creditPlaqueFaceCenter = toWorld([plaqueBackX - creditPlaqueSize.thickness - 0.0005, yMid, plaqueZ]);
export const creditPlaqueOutlineCenter = toWorld([plaqueBackX + 0.0005, yMid, plaqueZ]);

export const creditPlaqueContent = {
  eyebrow: 'javierroca',
  message: 'En unos días complicados esta es una pintura que me da paz, y esto intenta transportarme al mismo instante en el que tuve la oportunidad de disfrutarla, acompañada de una de las piezas musicales más bonitas que hay.',
  musicTitle: 'Clair de lune',
  linkedinLabel: 'Ver perfil en LinkedIn',
  linkedinUrl: 'https://www.linkedin.com/in/javierrocap',
} as const;

export function creditPlaqueView(aspect: number) {
  const { width, height } = creditPlaqueSize;
  const normal: [number, number, number] = [...creditPlaqueNormal];
  const faceDistance = Math.max(width, height) * 1.6;
  const distance = faceDistance;
  const halfHeight = Math.max(height, width / Math.max(.01, aspect)) * .72;
  return { normal, faceDistance, distance, fov: 2 * Math.atan(halfHeight / faceDistance) * 180 / Math.PI };
}
