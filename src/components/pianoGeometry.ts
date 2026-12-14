type Point = { x: number; y: number };

type BlackKeySpec = {
  frontLeft: Point;
  frontRight: Point;
  topOffset: Point;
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

function lineIntersect(p1: Point, p2: Point, p3: Point, p4: Point) {
  const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
  const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
  return {
    x: p1.x + (p2.x - p1.x) * t,
    y: p1.y + (p2.y - p1.y) * t,
    t,
  };
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function formatPoints(points: Point[]): string {
  return points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
}

const blackKeySpecs: BlackKeySpec[] = [
  {
    frontLeft: { x: 138, y: 432 },
    frontRight: { x: 204, y: 472 },
    topOffset: { x: 34, y: -58 },
    strokeWidth: 6,
  },
  {
    frontLeft: { x: 288, y: 526 },
    frontRight: { x: 364, y: 574 },
    topOffset: { x: 40, y: -66 },
    strokeWidth: 7.5,
  },
  {
    frontLeft: { x: 468, y: 638 },
    frontRight: { x: 562, y: 696 },
    topOffset: { x: 46, y: -74 },
    strokeWidth: 9,
  },
];

const dividerWidths = [10.5, 11.5, 12.5];

const backStart: Point = { x: 330, y: 145 };
const backEnd: Point = { x: 1025, y: 395 };
const blackFrontStart: Point = { x: 138, y: 432 };
const blackFrontEnd: Point = { x: 562, y: 696 };
const VP2 = lineIntersect(backStart, backEnd, blackFrontStart, blackFrontEnd);
const frontAnchor = extendFromCenter({ x: 171, y: 452 }, 0.22);

const topLeftStart: Point = { x: 170, y: 348 };
const rightStart: Point = { x: 965, y: 374 };
const backFarLeft = lineIntersect(topLeftStart, VP, backStart, backEnd);
const backFarRight = lineIntersect(rightStart, VP, backStart, backEnd);
const frontFarLeft = lineIntersect(topLeftStart, VP, frontAnchor, VP2);
const frontFarRight = lineIntersect(rightStart, VP, frontAnchor, VP2);

const keyFootprints = blackKeySpecs.map(spec => {
  const fBL = spec.frontLeft;
  const fBR = spec.frontRight;
  const skirtBL: Point = { x: fBL.x - 10, y: fBL.y + 4 };
  const skirtBR: Point = { x: fBR.x + 6, y: fBR.y + 8 };
  const bBL = lineIntersect(fBL, VP, backStart, backEnd);
  const bBR = lineIntersect(fBR, VP, backStart, backEnd);
  const frontCenter: Point = {
    x: (fBL.x + fBR.x) / 2,
    y: (fBL.y + fBR.y) / 2,
  };
  const divEnd = lineIntersect(frontCenter, VP, frontAnchor, VP2);
  return { skirtBL, skirtBR, bBL, bBR, frontCenter, divEnd };
});

const backLine = {
  x1: round1(backFarLeft.x),
  y1: round1(backFarLeft.y),
  x2: round1(backFarRight.x),
  y2: round1(backFarRight.y),
  strokeWidth: 16,
};

const innerDividers = keyFootprints.map((footprint, idx) => ({
  x1: round1(footprint.frontCenter.x),
  y1: round1(footprint.frontCenter.y),
  x2: round1(footprint.divEnd.x),
  y2: round1(footprint.divEnd.y),
  strokeWidth: dividerWidths[idx],
}));

const whiteKeyPolygons: Point[][] = [
  [
    backFarLeft,
    keyFootprints[0].bBL,
    keyFootprints[0].skirtBL,
    keyFootprints[0].frontCenter,
    keyFootprints[0].divEnd,
    frontFarLeft,
  ],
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
  [
    keyFootprints[2].bBR,
    backFarRight,
    frontFarRight,
    keyFootprints[2].divEnd,
    keyFootprints[2].frontCenter,
    keyFootprints[2].skirtBR,
  ],
];

const whiteKeys = whiteKeyPolygons.map((poly, idx) => ({
  polygonPoints: formatPoints(poly),
  hingeX: `${((poly[0].x + poly[1].x) / 2).toFixed(1)}px`,
  hingeY: `${((poly[0].y + poly[1].y) / 2).toFixed(1)}px`,
  pressRot: `${(-5.2 - idx * 0.35).toFixed(2)}deg`,
  pressSkew: `${(-5.4 - idx * 0.4).toFixed(2)}deg`,
  pressScaleY: `${(0.945 - idx * 0.006).toFixed(3)}`,
}));

const blackKeys = blackKeySpecs.map((spec, idx) => {
  const fBL = spec.frontLeft;
  const fBR = spec.frontRight;
  const fTL: Point = { x: fBL.x + spec.topOffset.x, y: fBL.y + spec.topOffset.y };
  const fTR: Point = { x: fBR.x + spec.topOffset.x, y: fBR.y + spec.topOffset.y };

  const { bBL, bBR, skirtBL, skirtBR } = keyFootprints[idx];
  const bTL = projectTowardVP(fTL, bBL.t);
  const bTR = projectTowardVP(fTR, bBR.t);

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
      x1: round1(fTL.x + 2),
      y1: round1(fTL.y + 1),
      x2: round1(bTL.x - 2),
      y2: round1(bTL.y + 2),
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

/** Precomputed 2-point perspective geometry for the 4-white / 3-black ink piano icon. */
export const pianoGeometry = {
  backLine,
  innerDividers,
  whiteKeys,
  blackKeys,
};
