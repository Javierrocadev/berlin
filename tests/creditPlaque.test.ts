import { expect, it } from 'vitest';
import { creditPlaqueCenter, creditPlaqueContent, creditPlaqueFaceCenter, creditPlaqueNormal, creditPlaqueOutlineCenter, creditPlaqueView } from '../src/domain/creditPlaque';
import { insideRoom } from '../src/domain/walking';

it('aligns the body, face, and outline over the baked vestibule plaque', () => {
  for (const [center, x] of [[creditPlaqueFaceCenter, 4.8075], [creditPlaqueCenter, 4.8155], [creditPlaqueOutlineCenter, 4.8235]] as const) {
    expect(center[0]).toBeCloseTo(x, 8);
    expect(center[1]).toBeCloseTo(1.6, 8);
    expect(center[2]).toBeCloseTo(-1.435, 8);
  }
  expect(creditPlaqueNormal).toEqual([-1, 0, 0]);
});

it.each([.25, .6, 1, 1.44, 1.78, 4])('frames the plaque inside the room at aspect %s', aspect => {
  const view = creditPlaqueView(aspect);
  const [x, y, z] = creditPlaqueFaceCenter;
  const camera = [x + view.normal[0] * view.distance, y, z];
  expect(view.normal).toEqual([-1, 0, 0]);
  expect(view.distance).toBeCloseTo(.56 * 1.6);
  expect(insideRoom([camera[0], camera[2]])).toBe(true);
  const halfHeight = Math.tan(view.fov * Math.PI / 360) * view.distance;
  expect(Math.max((.28 / 2) / halfHeight, (.56 / 2) / (halfHeight * aspect))).toBeCloseTo(1 / 1.44, 8);
});

it('preserves the author dedication, recording credit, and profile', () => {
  expect(creditPlaqueContent.eyebrow).toBe('javierroca');
  expect(creditPlaqueContent.message).toBe('En unos días complicados esta es una pintura que me da paz, y esto intenta transportarme al mismo instante en el que tuve la oportunidad de disfrutarla, acompañada de una de las piezas musicales más bonitas que hay.');
  expect(creditPlaqueContent.musicTitle).toBe('Clair de lune');
  expect(creditPlaqueContent.linkedinUrl).toBe('https://www.linkedin.com/in/javierrocap');
  expect('musicSubtitle' in creditPlaqueContent).toBe(false);
  expect('musicLabel' in creditPlaqueContent).toBe(false);
  expect('plaqueLabel' in creditPlaqueContent).toBe(false);
});
