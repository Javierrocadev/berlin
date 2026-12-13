type Point = { x: number; y: number };

type BlackKeySpec = {
  frontLeft: Point;
  frontRight: Point;
  topOffset: Point;
  backT: number;
  dividerExtendT: number;
  strokeWidth: number;
};

const VP: Point = { x: 1125, y: -35 };

function projectTowardVP(point: Point, t: number): Point {
  return {
    x: point.x + (VP.x - point.x) * t,
    y: point.y + (VP.y - point.y) * t,
  };
}

function extendFromCenter(center: Point, t: number): Point {
  return {
    x: center.x - (VP.x - center.x) * t,
    y: center.y - (VP.y - center.y) * t,
  };
}

function formatPoints(points: Point[]): string {
  return points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
}

const blackKeySpecs: BlackKeySpec[] = [
  {
    frontLeft: { x: 138, y: 432 },
    frontRight: { x: 204, y: 472 },
    topOffset: { x: 34, y: -58 },
    backT: 0.425,
    dividerExtendT: 0.48,
    strokeWidth: 6,
  },
  {
    frontLeft: { x: 288, y: 526 },
    frontRight: { x: 364, y: 574 },
    topOffset: { x: 40, y: -66 },
    backT: 0.495,
    dividerExtendT: 0.65,
    strokeWidth: 7.5,
  },
  {
    frontLeft: { x: 468, y: 638 },
    frontRight: { x: 562, y: 696 },
    topOffset: { x: 46, y: -74 },
    backT: 0.568,
    dividerExtendT: 0.85,
    strokeWidth: 9,
  },
];

const dividerWidths = [9.5, 11, 12.5];

const topLeftStart: Point = { x: 170, y: 348 };
const topLeftEnd = extendFromCenter(topLeftStart, 0.24);
const rightStart: Point = { x: 965, y: 374 };
const rightEnd = extendFromCenter(rightStart, 0.56);

const keyFootprints = blackKeySpecs.map(spec => {
  const fBL = spec.frontLeft;
  const fBR = spec.frontRight;
  const skirtBL: Point = { x: fBL.x - 10, y: fBL.y + 4 };
  const skirtBR: Point = { x: fBR.x + 6, y: fBR.y + 8 };
  const bBL = projectTowardVP(fBL, spec.backT);
  const bBR = projectTowardVP(fBR, spec.backT);
  const frontCenter: Point = {
    x: (fBL.x + fBR.x) / 2,
    y: (fBL.y + fBR.y) / 2,
  };
  const divEnd = extendFromCenter(frontCenter, spec.dividerExtendT);
  return { skirtBL, skirtBR, bBL, bBR, frontCenter, divEnd };
});

const dividers = [
  {
    x1: Number(topLeftStart.x.toFixed(1)),
    y1: Number(topLeftStart.y.toFixed(1)),
    x2: Number(topLeftEnd.x.toFixed(1)),
    y2: Number(topLeftEnd.y.toFixed(1)),
    strokeWidth: 9,
  },
  ...keyFootprints.map((footprint, idx) => ({
    x1: Number(footprint.frontCenter.x.toFixed(1)),
    y1: Number(footprint.frontCenter.y.toFixed(1)),
    x2: Number(footprint.divEnd.x.toFixed(1)),
    y2: Number(footprint.divEnd.y.toFixed(1)),
    strokeWidth: dividerWidths[idx],
  })),
  {
    x1: Number(rightStart.x.toFixed(1)),
    y1: Number(rightStart.y.toFixed(1)),
    x2: Number(rightEnd.x.toFixed(1)),
    y2: Number(rightEnd.y.toFixed(1)),
    strokeWidth: 14,
  },
];

const whiteKeyPolygons: Point[][] = [
  [
    keyFootprints[0].bBR,
    keyFootprints[1].bBL,
    keyFootprints[1].skirtBL,
    keyFootprints[1].frontCenter,
    keyFootprints[1].divEnd,
    keyFootprints[0].divEnd,
    keyFootprints[0].frontCenter,
    keyFootprints[0].skirtBR,
  ],
  [
    keyFootprints[1].bBR,
    keyFootprints[2].bBL,
    keyFootprints[2].skirtBL,
    keyFootprints[2].frontCenter,
    keyFootprints[2].divEnd,
    keyFootprints[1].divEnd,
    keyFootprints[1].frontCenter,
    keyFootprints[1].skirtBR,
  ],
];

const whiteKeys = whiteKeyPolygons.map((poly, idx) => ({
  polygonPoints: formatPoints(poly),
  hingeX: `${((poly[0].x + poly[1].x) / 2).toFixed(1)}px`,
  hingeY: `${((poly[0].y + poly[1].y) / 2).toFixed(1)}px`,
  pressRot: `${(-5.8 - idx * 0.45).toFixed(2)}deg`,
  pressSkew: `${(-6.2 - idx * 0.5).toFixed(2)}deg`,
  pressScaleY: `${(0.935 - idx * 0.008).toFixed(3)}`,
}));

const blackKeys = blackKeySpecs.map((spec, idx) => {
  const fBL = spec.frontLeft;
  const fBR = spec.frontRight;
  const fTL: Point = { x: fBL.x + spec.topOffset.x, y: fBL.y + spec.topOffset.y };
  const fTR: Point = { x: fBR.x + spec.topOffset.x, y: fBR.y + spec.topOffset.y };

  const bBL = projectTowardVP(fBL, spec.backT);
  const bBR = projectTowardVP(fBR, spec.backT);
  const bTL = projectTowardVP(fTL, spec.backT);
  const bTR = projectTowardVP(fTR, spec.backT);

  const skirtBL: Point = { x: fBL.x - 10, y: fBL.y + 4 };
  const skirtBR: Point = { x: fBR.x + 6, y: fBR.y + 8 };

  return {
    slotClipPoints: formatPoints([
      skirtBL,
      skirtBR,
      bBR,
      { x: bTR.x + 12, y: bTR.y - 18 },
      { x: bTL.x - 12, y: bTL.y - 18 },
      { x: fTL.x - 16, y: fTL.y - 16 },
      { x: fBL.x - 14, y: fBL.y - 6 },
    ]),
    footprintPoints: formatPoints([skirtBL, skirtBR, bBR, bBL]),
    faces: {
      base: formatPoints([skirtBL, skirtBR, bBR, bBL]),
      front: formatPoints([fBL, fBR, fTR, fTL]),
      left: formatPoints([fBL, fTL, bTL, bBL]),
      right: formatPoints([fBR, fTR, bTR, bBR]),
      top: formatPoints([fTL, fTR, bTR, bTL]),
    },
    bevelPolyline: formatPoints([
      { x: fBL.x + 3, y: fBL.y - 4 },
      { x: fTL.x + 1, y: fTL.y + 1 },
      { x: fTR.x - 2, y: fTR.y + 1 },
      { x: fBR.x - 2, y: fBR.y - 5 },
    ]),
    bevelEdgeLine: {
      x1: Number((fTL.x + 2).toFixed(1)),
      y1: Number((fTL.y + 1).toFixed(1)),
      x2: Number((bTL.x - 2).toFixed(1)),
      y2: Number((bTL.y + 2).toFixed(1)),
    },
    bevelCorner: formatPoints([
      { x: fTL.x - 4, y: fTL.y + 4 },
      { x: fTL.x + 14, y: fTL.y - 5 },
      { x: fTL.x + 4, y: fTL.y + 20 },
    ]),
    strokeWidth: spec.strokeWidth,
    hingeX: `${((bBL.x + bBR.x) / 2).toFixed(1)}px`,
    hingeY: `${((bBL.y + bBR.y) / 2).toFixed(1)}px`,
    pressRot: `${(-5.2 - idx * 0.4).toFixed(2)}deg`,
    pressSkew: `${(-5.5 - idx * 0.5).toFixed(2)}deg`,
    pressScaleY: `${(0.94 - idx * 0.01).toFixed(3)}`,
  };
});

/** Precomputed perspective geometry for the ink piano icon. */
export const pianoGeometry = {
  backLine: { x1: 330, y1: 145, x2: 1025, y2: 395, strokeWidth: 16 },
  dividers,
  whiteKeys,
  blackKeys,
};
