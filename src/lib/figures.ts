/**
 * Outline drawings of every skill and drill. A body is a few joint positions in a 120 × 100 box (the floor is at
 * y = 94, y grows downward). Elbows and knees are solved from fixed limb lengths, so proportions stay the same.
 */
export type P = readonly [number, number];
/**
 * A limb either reaches toward a point (the elbow or knee is solved), follows two absolute angles in degrees, or goes
 * to a point through a given joint (`to`, `joint`; straight if no joint), for a limb pointing toward or away from the
 * viewer that looks shorter.
 */
export type Limb = P | { a: readonly [number, number] } | { to: P; joint?: P };
export type Toe = number | 'point' | 'none';

export interface Body {
  sh: P;
  hip: P;
  /** Second shoulder and hip, for front and top views. */
  sh2?: P;
  hip2?: P;
  hand: Limb;
  hand2?: Limb;
  foot: Limb;
  foot2?: Limb;
  /** Which side the elbow or knee bends to: 1 is clockwise from the root-to-target line. */
  elbow?: 1 | -1;
  elbow2?: 1 | -1;
  knee?: 1 | -1;
  knee2?: 1 | -1;
  head?: P;
  /** Side of the neck the face is on: 1 is clockwise from the hip-to-shoulder direction. */
  front?: 1 | -1;
  /** Curves the spine: positive rounds the back, negative arches it. */
  arch?: number;
  toe?: Toe;
  toe2?: Toe;
}

export interface FigureSpec {
  body: Body;
  /** Other key positions, drawn faintly behind. */
  ghosts?: Body[];
  floor?: boolean;
  wall?: number;
  /** A bar seen end-on. */
  bar?: P;
  /** A bar seen from the front. */
  line?: readonly [P, P];
  /** Boxes as [x, top, width], standing on the floor. */
  boxes?: readonly (readonly [number, number, number])[];
  /** Gymnastic rings as [x, y], hanging from straps; a third number moves the top of the strap to that x. */
  rings?: readonly (readonly [number, number, number?])[];
}

export const FLOOR = 94;
const F = FLOOR;
const LEN = { ua: 13, fa: 13, th: 17, sh: 17, foot: 5, neck: 8 };

const rad = (d: number) => (d * Math.PI) / 180;
const dirOf = (d: number): P => [Math.cos(rad(d)), Math.sin(rad(d))];
const add = (p: P, v: P, s = 1): P => [p[0] + v[0] * s, p[1] + v[1] * s];
const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const angleOf = (a: P, b: P) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isPoint = (l: Limb): l is P => Array.isArray(l);

function limb(root: P, spec: Limb, l1: number, l2: number, bend: number): P[] {
  if ('to' in spec) return [root, spec.joint ?? mid(root, spec.to), spec.to];
  if (!isPoint(spec)) {
    const m = add(root, dirOf(spec.a[0]), l1);
    return [root, m, add(m, dirOf(spec.a[1]), l2)];
  }
  const dx = spec[0] - root[0];
  const dy = spec[1] - root[1];
  const d = clamp(Math.hypot(dx, dy), 0.5, l1 + l2 - 0.01);
  const phi = Math.atan2(dy, dx);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [root, [root[0] + l1 * Math.cos(phi + bend * a), root[1] + l1 * Math.sin(phi + bend * a)], [root[0] + d * Math.cos(phi), root[1] + d * Math.sin(phi)]];
}

function withToe(pts: P[], toe: Toe | undefined, frontal: boolean, front: number): P[] {
  const t = toe ?? (frontal ? 'none' : undefined);
  if (t === 'none') return pts;
  const shin = angleOf(pts[1], pts[2]);
  const a = t === 'point' ? shin : typeof t === 'number' ? t : shin - 90 * front;
  return [...pts, add(pts[2], dirOf(a), LEN.foot)];
}

export interface Solved {
  spine: { from: P; ctrl: P; to: P };
  /** Shoulder and hip lines in front and top views. */
  girdle: [P, P][];
  head: P;
  eye?: P;
  /** Arms and legs; `far` ones are drawn lighter, behind the body. */
  limbs: { pts: P[]; far: boolean }[];
}

export function solve(b: Body): Solved {
  const front = b.front ?? 1;
  const frontal = !!b.sh2;
  const sh2 = b.sh2 ?? b.sh;
  const hip2 = b.hip2 ?? b.hip;
  const shMid = mid(b.sh, sh2);
  const hipMid = mid(b.hip, hip2);
  const neck = angleOf(hipMid, shMid);
  const head = b.head ?? add(shMid, dirOf(neck), LEN.neck);
  const ctrl = add(mid(hipMid, shMid), dirOf(neck - 90 * front), 2 * (b.arch ?? 0));
  const arm = limb(b.sh, b.hand, LEN.ua, LEN.fa, b.elbow ?? 1);
  const arm2 = limb(sh2, b.hand2 ?? b.hand, LEN.ua, LEN.fa, b.elbow2 ?? b.elbow ?? 1);
  const leg = withToe(limb(b.hip, b.foot, LEN.th, LEN.sh, b.knee ?? -1), b.toe, frontal, front);
  const leg2 = withToe(limb(hip2, b.foot2 ?? b.foot, LEN.th, LEN.sh, b.knee2 ?? b.knee ?? -1), b.toe2 ?? b.toe, frontal, front);
  return {
    spine: { from: hipMid, ctrl, to: shMid },
    girdle: frontal ? [[b.sh, sh2], [b.hip, hip2]] : [],
    head,
    eye: frontal ? undefined : add(head, dirOf(neck + 90 * front), 2.4),
    limbs: [
      { pts: arm2, far: !frontal },
      { pts: leg2, far: !frontal },
      { pts: leg, far: false },
      { pts: arm, far: false },
    ],
  };
}

function shift(b: Body, dx: number, dy = 0): Body {
  return mapBody(b, (q) => [q[0] + dx, q[1] + dy], (a) => a);
}

/** Turns a view from above that was laid out head-up so the head points right, like someone lying on the floor. */
function turn(b: Body): Body {
  return mapBody(b, (q) => [60 - (q[1] - 50), 50 + (q[0] - 60)], (a) => a + 90);
}

function mapBody(b: Body, p: (q: P) => P, ang: (a: number) => number): Body {
  const l = (q: Limb): Limb => (isPoint(q) ? p(q) : 'to' in q ? { to: p(q.to), joint: q.joint && p(q.joint) } : { a: [ang(q.a[0]), ang(q.a[1])] });
  const t = (x: Toe | undefined) => (typeof x === 'number' ? ang(x) : x);
  return {
    ...b,
    sh: p(b.sh),
    hip: p(b.hip),
    sh2: b.sh2 && p(b.sh2),
    hip2: b.hip2 && p(b.hip2),
    head: b.head && p(b.head),
    hand: l(b.hand),
    hand2: b.hand2 && l(b.hand2),
    foot: l(b.foot),
    foot2: b.foot2 && l(b.foot2),
    toe: t(b.toe),
    toe2: t(b.toe2),
  };
}

// ---------- Shared positions ----------

const STAND: Body = { sh: [60, 38], hip: [60, 60], hand: [58, 64], hand2: [62, 64], foot: [58, F], foot2: [62, F] };
const FRONT: Body = {
  sh: [53, 38],
  sh2: [67, 38],
  hip: [56, 60],
  hip2: [64, 60],
  hand: [49, 63],
  hand2: [71, 63],
  foot: [54, F],
  foot2: [66, F],
  elbow: 1,
  elbow2: -1,
};
const HANG: Body = { sh: [60, 40], hip: [60, 62], hand: [60, 14], foot: [59, 96], foot2: [61, 96] };
const PUSH_TOP: Body = { hand: [84, F], sh: [84, 68], hip: [64.5, 78.2], foot: [34.4, F] };
const PUSH_BOTTOM: Body = { hand: [84, F], sh: [89.8, 86], hip: [68, 89.1], foot: [34.4, F] };
const INCLINE: Body = { hand: [90, 72], sh: [90, 46], hip: [78.7, 64.9], foot: [61.2, F] };
const LEAN: Body = { hand: [70, F], sh: [80, 70], hip: [60.1, 79.4], foot: [29.4, F] };
const PLANCHE: Body = { hand: [62, F], sh: [66, 68.3], hip: [44, 68.3], foot: { a: [180, 180] }, toe: 'point' };
const HANDSTAND: Body = { hand: [60, F], sh: [60, 68], hip: [60, 46], foot: [60, 12], toe: 'point', front: -1 };
const WALL_HS: Body = { hand: [60, F], sh: [61, 68], hip: [63, 46], foot: [66, 12], toe: 'point', front: -1 };
const HSPU_TOP: Body = { hand: [60, F], sh: [60, 68], hip: [63, 46], foot: [67, 13], toe: 'point' };
const HSPU_BOTTOM: Body = { hand: [60, F], sh: [54, 80], hip: [58, 58], foot: [66, 24], elbow: -1, toe: 'point' };
const FOREARM_PLANK: Body = { hand: [91, F], sh: [78, 81], hip: [56.6, 86.1], foot: [23.5, F] };
const HOLLOW: Body = { hip: [58, 90], sh: [79.3, 84.7], hand: { a: [-10, -10] }, foot: { a: [192, 192] }, toe: 'point', front: -1, arch: 3 };
const DRAGON: Body = { sh: [72, 90], hip: [56.4, 74.4], foot: { a: [-135, -135] }, hand: [89, 86], elbow: -1, head: [80, 89], front: -1, toe: 'point' };
const L_SIT: Body = { sh: [52, 64], hip: [52, 86], hand: [52, 90], foot: { a: [-4, -4] }, toe: 'point' };
/** Seen from the front: the pole on the left, the body sticking out sideways. */
const FLAG: Body = { sh: [40, 40], sh2: [40, 54], hip: [62, 42], hip2: [62, 52], hand: [25, 19], hand2: [25, 76], foot: { a: [0, 0] }, foot2: { a: [0, 0] } };
const PULL_TOP: Body = { hand: [62, 14], sh: [57, 18], hip: [55, 40], foot: [53, 74] };
const FL: Body = { hand: [80, 14], sh: [88.9, 38.4], hip: [66.9, 38.4], foot: { a: [180, 180] }, front: -1, toe: 'point' };
const BL: Body = { hand: [56, 14], sh: [65.7, 38.1], hip: [43.7, 38.1], foot: { a: [180, 180] }, toe: 'point' };
const SQUAT_BOTTOM: Body = { hip: [51.8, 82.3], sh: [62.8, 63.2], hand: { a: [0, 0] }, foot: [60, F], foot2: [62, F] };
const SPLIT_SQUAT: Body = { hip: [55, 77], sh: [55, 55], hand: { a: [95, 92] }, foot: [72, F], foot2: { a: [120, 180] } };
const PISTOL: Body = { hip: [52.9, 81.6], sh: [62.2, 61.7], hand: { a: [-5, -5] }, foot: [60, F], foot2: { a: [-3, -3] } };
const SHRIMP: Body = { hip: [52, 77], sh: [59.5, 56.3], hand: { a: [-3, -3] }, foot: [66, F], foot2: { a: [105, 200] } };
const BRIDGE_UP: Body = { sh: [78, 88], hip: [58, 76], foot: [40, F], foot2: [42, F], knee: 1, hand: [56, F], head: [85, 89], front: -1 };
const NORDIC: Body = { hip: [52, 79], sh: [67.6, 63.4], foot: { a: [135, 180] }, hand: [74, 80], hand2: [76, 80] };
const DEEP_SQUAT: Body = { hip: [53, 86], sh: [56.8, 64.3], foot: [60, F], foot2: [62, F], hand: [72, 74], hand2: [70, 74] };
const BRIDGE: Body = { hand: [36, F], hand2: [38, F], sh: [40.5, 68.4], hip: [61, 64], foot: [76, F], foot2: [78, F], head: [38, 80], arch: -5 };
const QUAD: Body = { hip: [46, 75], sh: [68, 69], hand: [68, F], hand2: [69, F], foot: { a: [90, 180] } };
const ARM_FORWARD: Body = { ...STAND, hand: { a: [0, 0] }, hand2: [84, 40] };
/** Faces left: the way a handstand lowers into a planche or 90-degree hold with the head on the right. */
const HS_LEFT: Body = { ...HANDSTAND, front: 1 };
const HSPU_FREE_BOTTOM: Body = { hand: [60, F], sh: [66, 81], hip: [61, 59.6], foot: [55, 26], toe: 'point', front: -1 };
const NINETY: Body = { hand: [60, F], sh: [73, 81], hip: [51, 81], foot: { a: [180, 180] }, toe: 'point' };
const LYING_FACE_DOWN: Body = { sh: [73, 90], hip: [51, 90], foot: { a: [180, 180] }, toe: 'point', hand: [58, F], head: [81, 89] };
const PLANCHE_BOTTOM: Body = { hand: [62, F], sh: [72, 82], hip: [50, 82], foot: { a: [180, 180] }, toe: 'point' };
/** A Maltese from the side: the arms reach out sideways to hands beside the hips, so they look short. */
const MALTESE_SIDE: Body = { sh: [74, 86], hip: [52, 86], foot: { a: [180, 180] }, toe: 'point', hand: { to: [54, F] } };
const TUCK_ON_BOX: Body = { hand: [52, 90], sh: [56, 64.3], hip: [35, 68], foot: [40, 76], toe: 'point', arch: 3 };
const LYING_LEGS_UP: Body = { hip: [56, 89], sh: [34, 89], foot: { a: [-90, -90] }, toe: 'point', hand: [60, 91] };
const KNEES_BENT: Pick<Body, 'hip' | 'foot' | 'toe'> = { hip: [50, 89], foot: [76, F], toe: 0 };
const DIP_TOP: Body = { hand: [60, 50], sh: [61, 24], hip: [57, 46], foot: [55, 80] };
const DIP_BOTTOM: Body = { hand: [60, 50], sh: [64, 42], hip: [52, 60.5], foot: [49, 94] };
/** The near one of a pair of parallel bars, seen from the side. */
const DIP_BARS: readonly [P, P] = [
  [36, 50],
  [86, 50],
];
const FL_PULLED: Body = { hand: [80, 14], sh: [86, 19], hip: [64, 19], foot: { a: [180, 180] }, toe: 'point', elbow: -1, front: -1 };
const ONE_ARM_HS: Body = {
  hand: [56, F],
  hand2: { a: [8, 8] },
  sh: [56, 68],
  sh2: [70, 68],
  hip: [52, 46],
  hip2: [60, 46],
  foot: { a: [-120, -120] },
  foot2: { a: [-60, -60] },
};
/** A planche seen from above, laid out head up; pass it through `turn`. */
const PLANCHE_ABOVE: Body = { sh: [53, 30], sh2: [67, 30], hip: [55, 52], hip2: [65, 52], foot: [57, 86], foot2: [63, 86], hand: { to: [55, 44] }, hand2: { to: [65, 44] } };
const ARCHER_PLANCHE: Body = { sh: [48, 30], sh2: [62, 30], hip: [50, 52], hip2: [60, 52], foot: [52, 86], foot2: [58, 86], hand: [44, 46], hand2: { to: [76, 46] } };

/** A straight body from the feet at `foot`, tilted `deg` degrees up from level with the head to the left, like in a row. */
function lean(foot: P, deg: number): Pick<Body, 'foot' | 'hip' | 'sh'> {
  const up = dirOf(180 + deg);
  const hip = add(foot, up, LEN.th + LEN.sh);
  return { foot, hip, sh: add(hip, up, 22) };
}

/** The bar over the chest at the top of an inverted row, arms straight from the bar at the bottom. */
const ROW_BAR: P = [57.3, 64.8];
const ROW_TOP: Body = { ...lean([100, F], 30), hand: ROW_BAR };
const ROW_BOTTOM: Body = { ...lean([100, F], 7), hand: ROW_BAR };
const RAISED: Body = { ...shift(STAND, 0, -5), toe: 70 };

/** A handstand seen from the front with the shoulders at height `y`, moved `dx` sideways. */
function frontHandstand(y: number, hand: Limb, hand2: Limb, dx = 0): Body {
  return {
    hand,
    hand2,
    sh: [53 + dx, y],
    sh2: [67 + dx, y],
    hip: [56 + dx, y - 22],
    hip2: [64 + dx, y - 22],
    foot: [56 + dx, y - 56],
    foot2: [64 + dx, y - 56],
    elbow: 1,
    elbow2: -1,
  };
}

/** Hanging or pulling, seen from the front, with the shoulders at height `y`. */
function frontHang(y: number, hand: Limb, hand2: Limb, dx = 0): Body {
  return {
    hand,
    hand2,
    sh: [53 + dx, y],
    sh2: [67 + dx, y],
    hip: [56 + dx, y + 22],
    hip2: [64 + dx, y + 22],
    foot: [56 + dx, y + 56],
    foot2: [64 + dx, y + 56],
    elbow: 1,
    elbow2: -1,
  };
}

/** Rotates a straight body hanging from a bar at `bar` to `deg` degrees, for swings around the bar. */
function swingAt(bar: P, deg: number): Body {
  return { hand: bar, sh: add(bar, dirOf(deg), 26), hip: add(bar, dirOf(deg), 48), foot: { a: [deg, deg] }, toe: 'point' };
}

/** Seen from the front: hanging straight with the arms out level, the straps pulled in toward their tops. */
const IRON_CROSS: FigureSpec = {
  body: { sh: [53, 40], sh2: [67, 40], hip: [56, 62], hip2: [64, 62], foot: [56, 96], foot2: [64, 96], hand: { a: [180, 180] }, hand2: { a: [0, 0] } },
  rings: [
    [27, 40, 48],
    [93, 40, 72],
  ],
  floor: false,
};
const FL_TOUCH: FigureSpec = { body: { ...FL_PULLED, sh: [96, 19], hip: [74, 19] }, ghosts: [FL], bar: [80, 14], floor: false };
/** Support above the bar with the bar behind the hips, the way a hefesto finishes, pulled from a German hang. */
const HEFESTO: FigureSpec = {
  body: { hand: [56, 42], sh: [62, 17], hip: [63, 39], foot: [63, 73] },
  ghosts: [{ hand: [56, 42], sh: [64, 65], hip: [70, 86], foot: { a: [10, 10] }, toe: 'point' }],
  bar: [56, 42],
  floor: false,
};

export const FIGURES: Record<string, FigureSpec> = {
  // ---------- Push ----------
  'incline-push-up': { body: INCLINE, boxes: [[80, 72, 20]] },
  'push-up': { body: PUSH_TOP, ghosts: [PUSH_BOTTOM] },
  'diamond-push-up': { body: PUSH_TOP, ghosts: [PUSH_BOTTOM] },
  'archer-push-up': {
    body: turn({ sh: [53, 30], sh2: [67, 30], hip: [55, 52], hip2: [65, 52], foot: [54, 86], foot2: [66, 86], hand: [48, 40], hand2: { a: [8, 8] } }),
    floor: false,
  },
  'incline-one-arm-push-up': { body: { ...INCLINE, hand2: [77, 62] }, boxes: [[80, 72, 20]] },
  'one-arm-push-up': { body: { ...PUSH_TOP, hand2: [66, 74] } },
  'planche-lean': { body: LEAN },
  'pseudo-planche-push-up': { body: LEAN, ghosts: [{ hand: [70, F], sh: [84, 86], hip: [62.2, 89.1], foot: [28.6, F] }] },
  'tuck-planche': { body: { hand: [62, F], sh: [66, 68.3], hip: [45, 72], foot: [50, 80], toe: 'point', arch: 3 } },
  'advanced-tuck-planche': { body: { ...PLANCHE, foot: [32, 84] } },
  'straddle-planche': { body: PLANCHE },
  'straight-bar-dip': {
    body: { hand: [60, 44], sh: [61, 18], hip: [56, 40], foot: [52, 72] },
    ghosts: [{ hand: [60, 44], sh: [66, 38], hip: [48, 50], foot: [44, 82] }],
    bar: [60, 44],
    floor: false,
  },
  'knee-push-up': {
    body: { hand: [84, F], sh: [84, 68], hip: [66.4, 81.3], foot: { a: [142.9, 180] }, toe: 'point' },
    ghosts: [{ hand: [84, F], sh: [91.5, 86], hip: [69.7, 89.1], foot: { a: [171.9, 180] }, toe: 'point' }],
  },
  'wide-push-up': {
    body: turn({ ...PLANCHE_ABOVE, foot: [56, 86], foot2: [64, 86], hand: { to: [40, 32] }, hand2: { to: [80, 32] } }),
    ghosts: [turn({ ...PLANCHE_ABOVE, foot: [56, 86], foot2: [64, 86], hand: [40, 32], hand2: [80, 32], elbow: -1, elbow2: 1 })],
    floor: false,
  },
  'sphinx-push-up': {
    body: { hand: [101.9, F], sh: [86.4, 73.2], hip: [65.9, 81.4], foot: [34.4, F] },
    ghosts: [{ hand: [101.9, 93], sh: [88.9, 81], hip: [67.5, 86.1], foot: [34.4, F] }],
  },
  'russian-push-up': { body: { hand: [84, 93], sh: [71, 80.5], hip: [49.7, 85.9], foot: [17.5, F] }, ghosts: [PUSH_BOTTOM] },
  'clap-push-up': { body: { hand: [84, 84], sh: [81.7, 64], hip: [63.1, 75.8], foot: [34.4, F] }, ghosts: [PUSH_BOTTOM] },
  'behind-back-clap-push-up': { body: { hand: [68, 70], sh: [84, 64], hip: [64.5, 74.2], foot: [34.4, 90] }, ghosts: [PUSH_BOTTOM] },
  dip: { body: DIP_TOP, ghosts: [DIP_BOTTOM], line: DIP_BARS, floor: false },
  'support-hold': { body: DIP_TOP, line: DIP_BARS, floor: false },
  'negative-dip': { body: DIP_BOTTOM, ghosts: [DIP_TOP], line: DIP_BARS, floor: false },
  'rings-support-hold': {
    body: frontHang(24, [47, 48], [73, 48]),
    rings: [
      [47, 48, 45],
      [73, 48, 75],
    ],
    floor: false,
  },
  'rings-dip': { body: DIP_TOP, ghosts: [DIP_BOTTOM], rings: [[60, 50]], floor: false },
  'bulgarian-dip': {
    body: frontHang(40, [36, 50], [84, 50]),
    ghosts: [frontHang(40, [50, 66], [70, 66])],
    rings: [
      [36, 50, 50],
      [84, 50, 70],
    ],
    floor: false,
  },
  'korean-dip': {
    body: { hand: [56, 40], sh: [62, 52], hip: [62, 74], foot: { a: [30, 100] }, elbow: -1 },
    ghosts: [{ hand: [56, 40], sh: [62, 15], hip: [62, 37], foot: { a: [30, 100] } }],
    bar: [56, 40],
    floor: false,
  },
  'clap-dip': { body: { hand: [72, 24], sh: [61, 16], hip: [57, 38], foot: [55, 72] }, ghosts: [DIP_TOP], line: DIP_BARS, floor: false },
  'russian-dip': { body: { hand: [66, 50], sh: [55, 37], hip: [52, 59], foot: [50, 93] }, ghosts: [DIP_BOTTOM], line: DIP_BARS, floor: false },
  'impossible-dip': { body: { hand: [66, 50], sh: [55, 37], hip: [55, 59], foot: [55, 93] }, ghosts: [DIP_TOP], line: DIP_BARS, floor: false },
  'one-arm-dip': {
    body: { hand: [48, 50], hand2: { a: [20, 20] }, sh: [50, 24], sh2: [64, 26], hip: [46, 46], hip2: [54, 46], foot: [40, 79], foot2: [48, 79] },
    bar: [48, 50],
    floor: false,
  },
  'l-sit-to-tuck': { body: TUCK_ON_BOX, ghosts: [L_SIT], boxes: [[46, 90, 12]] },
  planche: { body: PLANCHE },
  'planche-push-up': { body: PLANCHE, ghosts: [PLANCHE_BOTTOM] },
  'archer-planche-push-up': { body: turn(ARCHER_PLANCHE), floor: false },
  'planche-around-the-world': {
    body: turn(ARCHER_PLANCHE),
    ghosts: [
      turn({ sh: [58, 30], sh2: [72, 30], hip: [60, 52], hip2: [70, 52], foot: [62, 86], foot2: [68, 86], hand: { to: [44, 46] }, hand2: [76, 46], elbow2: -1 }),
    ],
    floor: false,
  },
  'dead-planche-push-up': { body: PLANCHE, ghosts: [{ ...LYING_FACE_DOWN, sh: [76, 90], hip: [54, 90], hand: [62, F], head: [84, 89] }] },
  'clap-planche-push-up': { body: { sh: [70, 76], hip: [48, 76], foot: { a: [180, 180] }, toe: 'point', hand: [66, 88] }, ghosts: [PLANCHE_BOTTOM] },
  'diamond-planche': { body: turn({ ...PLANCHE_ABOVE, hand: { to: [58.5, 47] }, hand2: { to: [61.5, 47] } }), floor: false },
  'planche-press': { body: PLANCHE, ghosts: [shift(HS_LEFT, 2)] },
  'one-arm-planche': {
    body: turn({ ...PLANCHE_ABOVE, hand: { to: [58, 47] }, hand2: { a: [0, 0] }, foot: { a: [105, 105] }, foot2: { a: [75, 75] } }),
    floor: false,
  },
  'wide-planche': { body: turn({ ...PLANCHE_ABOVE, hand: { to: [44, 44] }, hand2: { to: [76, 44] } }), floor: false },
  maltese: { body: turn({ ...PLANCHE_ABOVE, hand: { to: [38, 51] }, hand2: { to: [82, 51] } }), floor: false },
  'perfect-maltese': { body: { ...MALTESE_SIDE, sh: [74, 82], hip: [52, 82], hand: { to: [54, 86] } }, boxes: [[50, 86, 8]] },
  'azarian-maltese': { body: MALTESE_SIDE },
  'maltese-press': { body: MALTESE_SIDE, ghosts: [{ hand: { to: [54, F] }, sh: [54, 74], hip: [54, 52], foot: [54, 18], toe: 'point' }] },
  'rings-planche': { body: { hand: [62, 74], sh: [66, 48.3], hip: [44, 48.3], foot: { a: [180, 180] }, toe: 'point' }, rings: [[62, 74]] },
  'iron-cross': IRON_CROSS,
  'inverted-cross': {
    body: { sh: [53, 60], sh2: [67, 60], hip: [56, 38], hip2: [64, 38], foot: [56, 4], foot2: [64, 4], hand: { a: [180, 180] }, hand2: { a: [0, 0] } },
    rings: [
      [27, 60, 48],
      [93, 60, 72],
    ],
    floor: false,
  },
  'rings-maltese': {
    body: { sh: [79, 54], hip: [57, 54], foot: { a: [180, 180] }, toe: 'point', hand: { to: [60, 50] } },
    ghosts: [{ hand: [60, 50], sh: [64, 24.3], hip: [42, 24.3], foot: { a: [180, 180] }, toe: 'point' }],
    rings: [[60, 50]],
    floor: false,
  },
  nakayama: IRON_CROSS,
  balandin: {
    body: { sh: [72, 17], hip: [50, 17], foot: { a: [180, 180] }, toe: 'point', hand: { to: [53, 14] } },
    ghosts: [{ hand: [53, 14], sh: [53, 40], hip: [53, 62], foot: [52, 96], foot2: [54, 96] }],
    rings: [[53, 14]],
    floor: false,
  },
  'zanetti-press': {
    body: { hand: [60, 50], sh: [64, 24.3], hip: [42, 24.3], foot: { a: [180, 180] }, toe: 'point' },
    ghosts: [{ hand: [60, 50], sh: [69.7, 74.1], hip: [47.7, 74.1], foot: { a: [180, 180] }, toe: 'point' }],
    rings: [[60, 50]],
    floor: false,
  },

  // ---------- Balance ----------
  'wall-plank': { body: { hand: [74, F], sh: [70, 68.3], hip: [54.4, 52.7], foot: [30.4, 28.7], toe: 180 }, wall: 28 },
  'chest-to-wall-handstand': { body: WALL_HS, wall: 69 },
  'wall-toe-pulls': { body: { ...WALL_HS, hip: [62, 46], foot: [62, 12] }, ghosts: [WALL_HS], wall: 69 },
  'freestanding-handstand': { body: HANDSTAND },
  handstand: { body: HANDSTAND },
  'handstand-walk': {
    body: { hand: [54, F], hand2: [67, F], sh: [61, 70], hip: [57, 48], foot: [52, 14], toe: 'point', front: -1 },
    ghosts: [shift(HANDSTAND, -10)],
  },
  'straddle-press': {
    body: { hand: [66, F], sh: [70, 68.3], hip: [60, 48], foot: { a: [-15, -15] }, toe: 'point', front: -1 },
    ghosts: [shift(HANDSTAND, 6)],
  },
  'pike-push-up': {
    body: { hand: [87.9, F], sh: [67.4, 78.1], hip: [50, 64.6], foot: [33, F] },
    ghosts: [{ hand: [87.9, F], sh: [80, 86], hip: [60, 74], foot: [33, F], elbow: -1 }],
  },
  'elevated-pike-push-up': { body: { hip: [44, 48], sh: [48.6, 69.1], hand: [54, F], foot: [20, 72] }, boxes: [[8, 72, 26]] },
  'wall-hspu-negative': { body: HSPU_TOP, ghosts: [HSPU_BOTTOM], wall: 69 },
  'wall-hspu': { body: HSPU_TOP, ghosts: [HSPU_BOTTOM], wall: 69 },
  'frog-stand': { body: { hand: [70, F], sh: [74, 70], hip: [53, 66], foot: [50, 80], toe: 'point', arch: 3 } },
  'elbow-lever': { body: { hand: [62, F], sh: [74, 79], hip: [52, 80], foot: { a: [180, 180] }, toe: 'point' } },
  'back-to-wall-handstand': { body: HSPU_TOP, wall: 69 },
  'chest-to-wall-hspu': { body: WALL_HS, ghosts: [{ hand: [60, F], sh: [63.5, 81], hip: [65, 59], foot: [66.5, 25], toe: 'point', front: -1 }], wall: 69 },
  'bent-arm-handstand': { body: { hand: [60, F], sh: [65, 77], hip: [61, 55.4], foot: [56, 22], toe: 'point', front: -1 }, ghosts: [HANDSTAND] },
  'handstand-push-up': { body: HANDSTAND, ghosts: [HSPU_FREE_BOTTOM] },
  'wide-hspu': { body: frontHandstand(70.5, [42, F], [78, F]), ghosts: [frontHandstand(81, [42, F], [78, F])] },
  'archer-hspu': { body: frontHandstand(80, [34, F], [80, F], -9) },
  'diamond-hspu': { body: frontHandstand(70, [57, F], [63, F]), ghosts: [frontHandstand(81, [57, F], [63, F])] },
  'rings-hspu': {
    body: { ...frontHandstand(55, [46, 80], [74, 80]), foot: { a: [-107, -107] }, foot2: { a: [-73, -73] } },
    ghosts: [{ ...frontHandstand(80, [46, 80], [74, 80]), foot: { a: [-107, -107] }, foot2: { a: [-73, -73] } }],
    rings: [
      [46, 80],
      [74, 80],
    ],
  },
  'lean-hspu': { body: { hand: [60, F], sh: [68, 80], hip: [52.4, 64.4], foot: [28.4, 40.4], toe: 'point' }, ghosts: [HS_LEFT] },
  'ninety-degree-push-up': { body: NINETY, ghosts: [HS_LEFT] },
  'dead-press': { body: NINETY, ghosts: [LYING_FACE_DOWN, HS_LEFT] },
  pelican: {
    body: { hand: [60, 70], sh: [76, 78], hip: [54, 78], foot: { a: [180, 180] }, toe: 'point' },
    ghosts: [{ hand: [60, 70], sh: [64, 44.3], hip: [42, 44.3], foot: { a: [180, 180] }, toe: 'point' }],
    rings: [[60, 70]],
  },
  'tiger-bend-hspu': {
    body: { hand: [68, 92.5], sh: [55, 80], hip: [53, 58], foot: [50, 24], toe: 'point', front: -1, head: [58, 86] },
    ghosts: [shift(HANDSTAND, 8)],
  },
  'clap-hspu': { body: frontHandstand(64, [59, 86], [61, 86]), ghosts: [frontHandstand(69, [47, F], [73, F])] },
  'chest-tap-hspu': { body: { sh: [60, 64], hip: [60, 42], foot: [60, 8], toe: 'point', front: -1, hand: { a: [20, -150] } }, ghosts: [HSPU_FREE_BOTTOM] },
  'pike-press': { body: { hand: [66, F], sh: [70, 68.3], hip: [60, 48], foot: { a: [40, 40] }, toe: 'point', front: -1 }, ghosts: [shift(HANDSTAND, 6)] },
  'one-arm-handstand': { body: ONE_ARM_HS },
  'one-arm-candlestick': { body: { ...ONE_ARM_HS, foot: [54, 12], foot2: [58, 12] } },
  'one-arm-flag': {
    body: {
      sh: [38.8, 69.8],
      sh2: [35.2, 56.2],
      hip: [59.3, 61.2],
      hip2: [57.3, 53.4],
      hand: [44, F],
      hand2: { a: [-150, -150] },
      foot: { a: [-10, -10] },
      foot2: { a: [-22, -22] },
    },
  },
  'l-sit-to-handstand': {
    body: { hand: [52, 90], sh: [52, 64], hip: [52, 42], foot: [52, 8], toe: 'point' },
    ghosts: [L_SIT, TUCK_ON_BOX],
    boxes: [[46, 90, 12]],
  },
  'assisted-ninety-degree-hold': { body: { hand: [57, F], sh: [70, 81], hip: [48, 81], foot: { a: [180, 180] }, toe: 'point' } },
  'ninety-degree-hold': { body: { hand: [60, F], sh: [73, 78], hip: [51, 78], foot: { a: [180, 180] }, toe: 'point' } },
  'one-arm-elbow-lever': { body: { hand: [62, F], sh: [74, 79], hip: [52, 80], foot: { a: [180, 180] }, toe: 'point', hand2: { a: [-15, -15] } } },
  'baki-pose': {
    body: {
      sh: [72, 66],
      sh2: [72, 78],
      hip: [50, 70],
      hip2: [50, 80],
      hand: { a: [175, 175] },
      hand2: [59.5, F],
      elbow2: 1,
      foot: { a: [180, 180] },
      foot2: { a: [180, 180] },
    },
  },

  // ---------- Core ----------
  plank: { body: FOREARM_PLANK },
  'hollow-hold': { body: HOLLOW },
  'hollow-rock': {
    body: HOLLOW,
    ghosts: [{ hip: [60, 88], sh: [81.7, 84.2], hand: { a: [-2, -2] }, foot: { a: [205, 205] }, toe: 'point', front: -1, arch: 3 }],
  },
  'dragon-flag-negative': {
    body: DRAGON,
    ghosts: [{ ...DRAGON, hip: [50.7, 84.3], foot: { a: [-165, -165] } }],
    boxes: [[88, 74, 6]],
  },
  'dragon-flag': { body: DRAGON, ghosts: [{ ...DRAGON, hip: [50.7, 84.3], foot: { a: [-165, -165] } }], boxes: [[88, 74, 6]] },
  'seated-leg-lift': {
    body: { hip: [46, 90], sh: [42.2, 68.3], hand: [54, 93], foot: { a: [-8, -8] }, toe: 'point' },
    ghosts: [{ hip: [46, 90], sh: [42.2, 68.3], hand: [54, 93], foot: { a: [0, 0] }, toe: 'point' }],
  },
  'foot-supported-l-sit': { body: { ...L_SIT, foot: [86, 93], toe: undefined }, boxes: [[46, 90, 12]] },
  'tuck-l-sit': { body: { ...L_SIT, foot: { a: [-55, 75] } }, boxes: [[46, 90, 12]] },
  'one-leg-l-sit': { body: { ...L_SIT, foot2: { a: [-55, 75] } }, boxes: [[46, 90, 12]] },
  'l-sit': { body: L_SIT, boxes: [[46, 90, 12]] },
  'hanging-knee-raise': { body: { ...HANG, foot: { a: [-40, 95] }, foot2: undefined }, ghosts: [HANG], bar: [60, 14], floor: false },
  'hanging-leg-raise': {
    body: { ...HANG, foot: { a: [0, 0] }, foot2: undefined, toe: 'point' },
    ghosts: [HANG],
    bar: [60, 14],
    floor: false,
  },
  'toes-to-bar': {
    body: { hand: [60, 14], sh: [56, 39], hip: [44, 57], foot: { a: [-75, -75] }, toe: 'point' },
    ghosts: [HANG],
    bar: [60, 14],
    floor: false,
  },
  'windshield-wiper': {
    body: {
      hand: [50, 14],
      hand2: [70, 14],
      sh: [53, 40],
      sh2: [67, 40],
      hip: [56, 62],
      hip2: [64, 62],
      foot: { a: [-30, -30] },
      foot2: { a: [-30, -30] },
      toe: 'point',
    },
    ghosts: [
      {
        hand: [50, 14],
        hand2: [70, 14],
        sh: [53, 40],
        sh2: [67, 40],
        hip: [56, 62],
        hip2: [64, 62],
        foot: { a: [-150, -150] },
        foot2: { a: [-150, -150] },
      },
    ],
    line: [
      [38, 14],
      [82, 14],
    ],
    floor: false,
  },
  'side-plank': { body: { ...FOREARM_PLANK, hand2: { a: [-90, -90] } } },
  'arch-hold': { body: { hip: [58, 90], sh: [79.3, 84.7], hand: { a: [-8, -8] }, foot: { a: [190, 190] }, toe: 'point', arch: -3 } },
  'vertical-flag': {
    body: { sh: [36, 58], sh2: [48, 58], hip: [38, 36], hip2: [46, 36], hand: [26, 40], hand2: [28, 74], foot: { a: [-90, -90] }, foot2: { a: [-90, -90] } },
    wall: 26,
  },
  'tuck-human-flag': { body: { ...FLAG, foot: { a: [-10, 160] }, foot2: { a: [10, 200] } }, wall: 25 },
  'straddle-human-flag': { body: { ...FLAG, foot: { a: [-14, -14] }, foot2: { a: [14, 14] } }, wall: 25 },
  'human-flag': { body: FLAG, wall: 25 },
  'human-flag-pull-up': {
    body: { sh: [33, 37], sh2: [33, 51], hip: [55, 39], hip2: [55, 49], hand: [25, 19], hand2: [25, 76], foot: { a: [0, 0] }, foot2: { a: [0, 0] } },
    ghosts: [FLAG],
    wall: 25,
  },
  'shoulder-flag': {
    body: { sh: [30, 44], sh2: [30, 58], hip: [52, 46], hip2: [52, 56], hand: [27, 18], hand2: [27, 32], foot: { a: [0, 0] }, foot2: { a: [0, 0] } },
    wall: 26,
  },
  'reverse-plank': { body: { sh: [40, 68], hip: [59.9, 77.4], foot: [90.6, 92], hand: [38, F] } },
  'sit-up': {
    body: { ...KNEES_BENT, sh: [60, 69.4], hand: { to: [65, 75] } },
    ghosts: [{ ...KNEES_BENT, sh: [28, 89], hand: { to: [35, 85] } }],
  },
  'oblique-crunch': { body: { ...KNEES_BENT, sh: [31, 78], hand: { a: [-70, 200] } } },
  'boat-hold': { body: { hip: [56, 88], sh: [46.7, 68.1], foot: { a: [-45, -45] }, toe: 'point', hand: { a: [-10, -10] } } },
  'lying-leg-raise': { body: LYING_LEGS_UP, ghosts: [{ ...LYING_LEGS_UP, foot: { a: [-4, -4] } }] },
  candlestick: { body: { sh: [36, 90], hip: [38, 68], foot: [40, 34], toe: 'point', head: [28, 89], hand: [62, 92] }, ghosts: [LYING_LEGS_UP] },
  'dragon-press': { body: { sh: [72, 90], hip: [53, 79], foot: { a: [-150, -150] }, toe: 'point', hand: { to: [46, 92] }, head: [80, 89], front: -1 } },
  'floor-victorian': { body: { sh: [74, 86], hip: [52, 86], foot: { a: [180, 180] }, toe: 'point', hand: { a: [150, 180] }, front: -1 } },
  'v-sit': { body: { hip: [54, 84], sh: [41.4, 66], hand: [52, 90], foot: { a: [-50, -50] }, toe: 'point' }, boxes: [[46, 90, 12]] },
  'i-sit': { body: { hip: [56, 80], sh: [39.1, 65.9], hand: [49, 90], foot: { a: [-90, -90] }, toe: 'point' }, boxes: [[43, 90, 12]] },
  manna: { body: { sh: [44, 66], hip: [66, 66], hand: [50, 90], foot: { a: [-130, -130] }, toe: 'point' }, boxes: [[44, 90, 12]] },
  'reverse-planche': { body: { sh: [72, 75], hip: [50, 75], foot: { a: [180, 180] }, toe: 'point', hand: [56, F], front: -1 } },
  'reverse-maltese': { body: { ...MALTESE_SIDE, front: -1 } },
  'rings-victorian': {
    body: { sh: [72, 54], hip: [50, 54], foot: { a: [180, 180] }, toe: 'point', hand: { to: [53, 50] }, front: -1 },
    rings: [[53, 50]],
    floor: false,
  },
  'victorian-press': {
    body: { sh: [72, 34], hip: [50, 34], foot: { a: [180, 180] }, toe: 'point', hand: { to: [53, 30] }, front: -1 },
    ghosts: [shift(FL, -27, 16)],
    rings: [[53, 30]],
    floor: false,
  },

  // ---------- Pull ----------
  'incline-row': { body: { ...lean([84, F], 66), hand: [65.9, 46.2] }, ghosts: [{ ...lean([84, F], 42), hand: [65.9, 46.2] }], bar: [65.9, 46.2] },
  'inverted-row': { body: ROW_TOP, ghosts: [ROW_BOTTOM], bar: ROW_BAR },
  'feet-elevated-row': {
    body: { ...lean([100, 68], 18), hand: [52.4, 49.4] },
    ghosts: [{ ...lean([100, 68], -6), hand: [52.4, 49.4] }],
    bar: [52.4, 49.4],
    boxes: [[90, 70, 22]],
  },
  'archer-row': {
    body: turn({ sh: [53, 30], sh2: [67, 30], hip: [55, 52], hip2: [65, 52], foot: [54, 86], foot2: [66, 86], hand: [44, 30], hand2: { a: [0, 0] }, elbow: -1 }),
    line: [
      [80, 16],
      [80, 92],
    ],
    floor: false,
  },
  'one-arm-row': { body: { ...ROW_TOP, hand2: { a: [45, 15] } }, ghosts: [{ ...ROW_BOTTOM, hand2: { a: [20, 5] } }], bar: ROW_BAR },
  'tuck-front-lever-row': {
    body: { ...FL, foot: { a: [-40, 165] } },
    ghosts: [{ hand: [80, 14], sh: [88, 25], hip: [66, 25], foot: { a: [-40, 165] }, toe: 'point', elbow: -1, front: -1 }],
    bar: [80, 14],
    floor: false,
  },
  'dead-hang': { body: HANG, bar: [60, 14], floor: false },
  'scap-pull': { body: shift({ ...HANG, hand: [60, 17] }, 0, -3), ghosts: [HANG], bar: [60, 14], floor: false },
  'negative-pull-up': { body: PULL_TOP, ghosts: [shift(HANG, 2)], bar: [62, 14], floor: false },
  'pull-up': { body: PULL_TOP, ghosts: [shift(HANG, 2)], bar: [62, 14], floor: false },
  'archer-pull-up': {
    body: { hand: [48, 14], hand2: [86, 14], sh: [50, 26], sh2: [62, 26], hip: [52, 48], hip2: [60, 48], foot: [52, 82], foot2: [60, 82], elbow: -1 },
    line: [
      [30, 14],
      [92, 14],
    ],
    floor: false,
  },
  'one-arm-pull-up-negative': oneArmPull(),
  'one-arm-pull-up': oneArmPull(),
  'chest-to-bar-pull-up': { body: { hand: [62, 14], sh: [56, 18], hip: [48, 38], foot: [44, 72] }, ghosts: [shift(HANG, 2)], bar: [62, 14], floor: false },
  'explosive-pull-up': { body: { hand: [62, 42], sh: [58, 22], hip: [56, 44], foot: [56, 78] }, bar: [62, 42], floor: false },
  'muscle-up-negative': muscleUp(),
  'muscle-up': muscleUp(),
  'tuck-front-lever': { body: { ...FL, foot: { a: [-40, 165] } }, bar: [80, 14], floor: false },
  'advanced-tuck-front-lever': { body: { ...FL, foot: { a: [-90, 180] } }, bar: [80, 14], floor: false },
  'one-leg-front-lever': { body: { ...FL, foot2: { a: [-90, 180] } }, bar: [80, 14], floor: false },
  'straddle-front-lever': { body: FL, bar: [80, 14], floor: false },
  'front-lever': { body: FL, bar: [80, 14], floor: false },
  'skin-the-cat': {
    body: { hand: [60, 14], sh: [60, 40], hip: [56, 19], foot: { a: [60, -110] } },
    ghosts: [{ hand: [60, 14], sh: [68, 38], hip: [70, 60], foot: [70, 94] }],
    bar: [60, 14],
    floor: false,
  },
  'tuck-back-lever': { body: { ...BL, foot: { a: [40, 170] } }, bar: [56, 14], floor: false },
  'straddle-back-lever': { body: BL, bar: [56, 14], floor: false },
  'back-lever': { body: BL, bar: [56, 14], floor: false },
  'chin-up': { body: PULL_TOP, ghosts: [shift(HANG, 2)], bar: [62, 14], floor: false },
  'one-arm-hang': {
    body: frontHang(39.5, [56, 14], [68, 63], -3),
    line: [
      [36, 14],
      [84, 14],
    ],
    floor: false,
  },
  'wide-pull-up': {
    body: { ...frontHang(20, [38, 14], [82, 14]), elbow: -1, elbow2: 1 },
    ghosts: [frontHang(35.2, [38, 14], [82, 14])],
    line: [
      [30, 14],
      [90, 14],
    ],
    floor: false,
  },
  'close-grip-pull-up': {
    body: frontHang(19, { to: [57, 14], joint: [50, 25] }, { to: [63, 14], joint: [70, 25] }),
    ghosts: [frontHang(39.7, [57, 14], [63, 14])],
    line: [
      [42, 14],
      [78, 14],
    ],
    floor: false,
  },
  'commando-pull-up': {
    body: { ...frontHang(22, [62, 15], [62, 15], -6), elbow2: 1 },
    ghosts: [frontHang(39.5, [62, 15], [62, 15], 2)],
    bar: [62, 14],
    floor: false,
  },
  'typewriter-pull-up': {
    body: { ...frontHang(19, [38, 14], [84, 14], -9), elbow: -1 },
    ghosts: [{ ...frontHang(19, [38, 14], [84, 14], 11), elbow2: 1 }],
    line: [
      [30, 14],
      [92, 14],
    ],
    floor: false,
  },
  'clap-pull-up': {
    body: frontHang(28, [59, 36], [61, 36]),
    ghosts: [frontHang(40, [50, 14], [70, 14])],
    line: [
      [36, 14],
      [84, 14],
    ],
    floor: false,
  },
  'stomach-to-bar-pull-up': { body: { hand: [61, 31], sh: [56, 17], hip: [57, 39], foot: [60, 73] }, bar: [61, 31], floor: false },
  'l-sit-pull-up': {
    body: { ...PULL_TOP, foot: { a: [0, 0] }, toe: 'point' },
    ghosts: [{ hand: [62, 14], sh: [62, 40], hip: [62, 62], foot: { a: [0, 0] }, toe: 'point' }],
    bar: [62, 14],
    floor: false,
  },
  'l-sit-high-pull-up': { body: { hand: [61, 31], sh: [56, 17], hip: [57, 39], foot: { a: [0, 0] }, toe: 'point' }, bar: [61, 31], floor: false },
  'rings-muscle-up': muscleUp({ rings: [[62, 40]] }),
  'close-grip-muscle-up': {
    body: frontHang(21, [57, 46], [63, 46]),
    line: [
      [40, 46],
      [80, 46],
    ],
    floor: false,
  },
  'commando-muscle-up': {
    body: frontHang(21, [64, 45], [64, 45], -1),
    ghosts: [{ ...frontHang(40, [64, 45], [64, 45], -6), elbow2: 1 }],
    bar: [64, 44],
    floor: false,
  },
  'wide-grip-muscle-up': {
    body: frontHang(26, [38, 46], [82, 46]),
    ghosts: [frontHang(42, [38, 46], [82, 46])],
    line: [
      [30, 46],
      [90, 46],
    ],
    floor: false,
  },
  'no-dip-muscle-up': {
    body: { hand: [62, 40], sh: [63, 14], hip: [58, 36], foot: [58, 70] },
    ghosts: [shift(PULL_TOP, 0, 26)],
    bar: [62, 40],
    floor: false,
  },
  'perfect-form-muscle-up': muscleUp(),
  'shrimp-flip': {
    body: { sh: [72, 34], hip: [70, 12], foot: { a: [60, -110] }, hand: { a: [135, 135] }, front: -1 },
    ghosts: [{ hand: [56, 44], sh: [56, 70], hip: [52, 49], foot: { a: [60, -110] }, front: -1 }],
    bar: [56, 44],
    floor: false,
  },
  'giant-swing': { body: swingAt([20, 50], 0), ghosts: [swingAt([20, 50], -35), swingAt([20, 50], 35)], bar: [20, 50], floor: false },
  'bar-360': {
    body: frontHang(34, [63, 40], [57, 40]),
    ghosts: [frontHang(40, [50, 14], [70, 14])],
    line: [
      [36, 14],
      [84, 14],
    ],
    floor: false,
  },
  'one-arm-muscle-up': {
    body: frontHang(21, [60, 46], { a: [20, 20] }, 3),
    line: [
      [40, 46],
      [84, 46],
    ],
    floor: false,
  },
  'hanging-l-sit': { body: { ...HANG, foot: { a: [0, 0] }, foot2: undefined, toe: 'point' }, bar: [60, 14], floor: false },
  'ice-cream-maker': { body: FL, ghosts: [{ hand: [80, 14], sh: [85, 18], hip: [87, 40], foot: [89, 74], front: -1 }], bar: [80, 14], floor: false },
  'front-lever-pull-up': { body: FL_PULLED, ghosts: [FL], bar: [80, 14], floor: false },
  'front-lever-raise': {
    body: shift(FL, 0, 26),
    ghosts: [{ hand: [80, 40], sh: [84, 65.7], hip: [84, 43.7], foot: [84, 9.7], toe: 'point', front: -1 }],
    bar: [80, 40],
    floor: false,
  },
  'front-lever-to-muscle-up': {
    body: { hand: [70, 50], sh: [69, 24], hip: [74, 46], foot: [74, 80], front: -1 },
    ghosts: [shift(FL, -10, 36)],
    bar: [70, 50],
    floor: false,
  },
  'front-lever-touch': FL_TOUCH,
  'wide-front-lever-touch': FL_TOUCH,
  'one-arm-front-lever': { body: { ...FL, hand2: { a: [170, 170] } }, bar: [80, 14], floor: false },
  'archer-front-lever-pull-up': {
    body: { ...FL_PULLED, sh: [88, 28], hip: [66, 28], hand2: { to: [80, 14] } },
    ghosts: [FL],
    bar: [80, 14],
    floor: false,
  },
  'straight-arm-front-lever-touch': {
    body: { ...FL_PULLED, sh: [100, 19], hip: [78, 19], hand: { to: [80, 14] } },
    ghosts: [FL],
    bar: [80, 14],
    floor: false,
  },
  'one-arm-front-lever-pull-up': {
    body: { ...FL_PULLED, hand2: { a: [170, 170] } },
    ghosts: [{ ...FL, hand2: { a: [170, 170] } }],
    bar: [80, 14],
    floor: false,
  },
  'german-hang': { body: { hand: [60, 14], sh: [68, 37], hip: [74, 57], foot: [76, 91] }, bar: [60, 14], floor: false },
  'wide-back-lever': { body: BL, bar: [56, 14], floor: false },
  'back-lever-pull-up': { body: { hand: [56, 14], sh: [66, 24], hip: [44, 24], foot: { a: [180, 180] }, toe: 'point' }, ghosts: [BL], bar: [56, 14], floor: false },
  'back-lever-to-muscle-up': {
    body: { hand: [56, 50], sh: [57, 24], hip: [52, 46], foot: [52, 80] },
    ghosts: [shift(BL, 0, 36)],
    bar: [56, 50],
    floor: false,
  },
  hefesto: HEFESTO,
  'wide-hefesto': HEFESTO,
  'one-arm-back-lever': { body: { ...BL, hand2: { a: [170, 170] } }, bar: [56, 14], floor: false },
  swallow: {
    body: { sh: [72, 44], hip: [50, 44], foot: { a: [180, 180] }, toe: 'point', hand: { to: [53, 40] } },
    ghosts: [{ hand: [53, 40], sh: [62.7, 64.1], hip: [40.7, 64.1], foot: { a: [180, 180] }, toe: 'point' }],
    rings: [[53, 40]],
    floor: false,
  },

  // ---------- Legs ----------
  squat: { body: SQUAT_BOTTOM, ghosts: [{ ...STAND, hand: { a: [0, 0] } }] },
  'split-squat': { body: SPLIT_SQUAT },
  'bulgarian-split-squat': { body: { ...SPLIT_SQUAT, foot2: { a: [115, 215] } }, boxes: [[20, 83, 20]] },
  'assisted-pistol-squat': { body: { ...PISTOL, hand: [88, 58], hand2: [88, 60] }, wall: 89 },
  'pistol-squat': { body: PISTOL },
  'cossack-squat': {
    body: {
      sh: [50, 61],
      sh2: [62, 61],
      hip: [48, 82],
      hip2: [58, 82],
      foot: [40, F],
      foot2: [90, F],
      knee: 1,
      hand: [54, 72],
      hand2: [58, 72],
      elbow: 1,
      elbow2: -1,
    },
  },
  'shrimp-squat': { body: SHRIMP },
  'advanced-shrimp-squat': { body: { ...SHRIMP, hand2: [42, 78], foot2: { a: [105, 250] } } },
  'glute-bridge': { body: BRIDGE_UP, ghosts: [{ ...BRIDGE_UP, hip: [57, 90] }] },
  'single-leg-glute-bridge': { body: { ...BRIDGE_UP, foot2: { a: [180, 180] }, toe2: 'point' } },
  'single-leg-rdl': { body: { foot: [60, F], hip: [58, 62], sh: [80, 60], hand: { a: [90, 90] }, foot2: { a: [180, 180] } } },
  'nordic-curl-negative': nordic(),
  'nordic-curl': nordic(),
  'box-pistol-squat': { body: { hip: [50, 76], sh: [59, 55.5], hand: { a: [-5, -5] }, foot: [60, F], foot2: { a: [-3, -3] } }, boxes: [[38, 79, 16]] },
  'dragon-pistol-squat': { body: { ...PISTOL, foot2: { a: [176, 176] }, toe2: 'point' } },
  'wall-sit': { body: { sh: [44, 55], hip: [44, 77], foot: [61, F], hand: { a: [0, 0] } }, wall: 39 },
  'reverse-nordic': {
    body: { hip: [53.1, 79], sh: [39, 62.2], foot: { a: [50, 0] }, toe: 'point', hand: { a: [20, 20] } },
    ghosts: [{ hip: [64, 75], sh: [64, 53], foot: { a: [90, 0] }, toe: 'point', hand: { a: [60, 60] } }],
  },
  'assisted-sissy-squat': {
    body: { hip: [61.5, 67.3], sh: [50.5, 48.2], foot: [58, 90], knee: 1, toe: 'point', hand: [73, 50] },
    ghosts: [{ ...RAISED, hand: [73, 50] }],
    wall: 76,
  },
  'sissy-squat': { body: { hip: [60.1, 73.9], sh: [44.7, 58.3], foot: [56, 89], knee: 1, toe: 'point', hand: { a: [0, 0] } }, ghosts: [RAISED] },
  'short-copenhagen-plank': {
    body: { hand: [93, F], hand2: { a: [-90, -90] }, sh: [77.6, 79.4], hip: [56.4, 73.5], foot: { a: [195.4, 100] }, foot2: { a: [150, 170] }, toe2: 'point' },
    boxes: [[28, 70, 16]],
  },
  'copenhagen-plank': {
    body: { hand: [93, F], hand2: { a: [-90, -90] }, sh: [77, 79.8], hip: [55.4, 75.6], foot: [22, 69], foot2: { a: [145, 160] }, toe2: 'point' },
    boxes: [[10, 70, 16]],
  },
  'calf-raise': { body: { ...RAISED, hand2: [79, 46] }, ghosts: [STAND], wall: 82 },
  'single-leg-calf-raise': { body: { ...RAISED, hand2: [79, 46], foot2: { a: [100, 160] } }, ghosts: [{ ...STAND, foot2: { a: [100, 160] } }], wall: 82 },
  'jump-squat': {
    body: { ...shift(STAND, 0, -10), hand: { a: [-110, -110] }, hand2: { a: [-100, -100] }, toe: 60 },
    ghosts: [SQUAT_BOTTOM],
  },
  'tuck-jump': {
    body: { sh: [60, 26], hip: [60, 48], foot: { a: [-50, 95] }, toe: 'point', hand: [71, 36], hand2: [72, 37] },
    ghosts: [{ ...STAND, hand: { a: [-110, -110] }, hand2: { a: [-100, -100] } }],
  },

  // ---------- Mobility ----------
  'deep-squat-hold': { body: DEEP_SQUAT },
  'frog-stretch': {
    body: turn({
      sh: [54, 40],
      sh2: [66, 40],
      hip: [56, 62],
      hip2: [64, 62],
      hand: [52, 18],
      hand2: [68, 18],
      elbow: -1,
      elbow2: 1,
      foot: { a: [180, 90] },
      foot2: { a: [0, 90] },
    }),
    floor: false,
  },
  pancake: {
    body: {
      sh: [54, 80],
      sh2: [66, 80],
      hip: [54, 90],
      hip2: [66, 90],
      head: [60, 72],
      hand: [50, 93],
      hand2: [70, 93],
      elbow: 1,
      elbow2: -1,
      foot: { a: [180, 180] },
      foot2: { a: [0, 0] },
      toe: -90,
    },
  },
  'toe-touch': { body: { foot: [58, F], foot2: [62, F], hip: [60, 60], sh: [78, 73], hand: [62, 93.5], hand2: [62.5, 93.5], elbow: -1 } },
  'pike-fold': { body: { foot: [58, F], foot2: [62, F], hip: [60, 60], sh: [63.8, 81.7], hand: [61, 91], hand2: [62, 91], elbow: -1 } },
  'seated-pike': { body: { hip: [40, 90], foot: { a: [0, 0] }, sh: [61.3, 84.3], hand: [72, 88], hand2: [73, 88], elbow: -1 } },
  'reverse-tabletop': { body: { sh: [40, 77], hip: [62, 77], foot: { a: [0, 90] }, hand: [20.3, F] } },
  'shoulder-pass-through': {
    body: { ...STAND, hand: { a: [125, 125] }, hand2: { a: [125, 125] } },
    ghosts: [
      { ...STAND, hand: { a: [-90, -90] }, hand2: { a: [-90, -90] } },
      { ...STAND, hand: { a: [55, 55] }, hand2: { a: [55, 55] } },
    ],
  },
  bridge: { body: BRIDGE },
  'wall-walk-bridge': {
    body: { foot: [66, F], foot2: [64, F], hip: [62, 62], sh: [47.9, 45.1], hand: [28, 52], hand2: [28, 56], arch: -4 },
    wall: 26,
  },
  'drop-back': {
    body: { foot: [66, F], foot2: [64, F], hip: [68, 62], sh: [54, 44], hand: { a: [-150, -150] }, arch: -4 },
    ghosts: [shift(BRIDGE, -10)],
  },
  'middle-split-assisted': {
    body: {
      sh: [54, 61],
      sh2: [66, 61],
      hip: [56, 82],
      hip2: [64, 82],
      foot: [24, 93],
      foot2: [96, 93],
      hand: [41, 82],
      hand2: [79, 82],
      elbow: 1,
      elbow2: -1,
      toe: -90,
    },
    boxes: [
      [36, 82, 10],
      [74, 82, 10],
    ],
  },
  'middle-split': {
    body: {
      sh: [54, 69],
      sh2: [66, 69],
      hip: [56, 90],
      hip2: [64, 90],
      foot: { a: [180, 180] },
      foot2: { a: [0, 0] },
      hand: [46, F],
      hand2: [74, F],
      toe: -90,
    },
  },
  'half-split': { body: { hip: [44, 74], sh: [65.3, 79.7], foot: [73.4, 91], foot2: { a: [90, 180] }, hand: [64, F], hand2: [66, F], elbow: -1 } },
  'hip-flexor-stretch': { body: { hip: [48.4, 74.6], sh: [48.4, 52.6], foot: [72, F], foot2: { a: [105, 180] }, hand: [50, 74], hand2: [52, 74] } },
  'couch-stretch': { body: { hip: [35.8, 75], sh: [37, 53], foot: [62, F], foot2: { a: [110, -90] }, hand: [48, 76], hand2: [49, 77] }, wall: 26 },
  'front-split-assisted': { body: { hip: [52, 80], sh: [52, 58], foot: [85, 93], foot2: [19, 93], hand: [52, 82], hand2: [53, 82] }, boxes: [[46, 82, 12]] },
  'front-split': { body: { hip: [52, 90], sh: [52, 68], foot: { a: [0, 0] }, foot2: { a: [180, 180] }, hand: [58, F], hand2: [46, F] } },
  'pigeon-stretch': { body: { hip: [54, 86], sh: [75.7, 82.2], foot: { a: [20, 176] }, foot2: { a: [172, 172] }, hand: [96, F], hand2: [97, F] } },
  'ninety-ninety': {
    body: {
      sh: [54, 57],
      sh2: [66, 57],
      hip: [55, 60],
      hip2: [65, 60],
      head: [60, 58],
      hand: [47, 76],
      hand2: [73, 76],
      elbow: -1,
      elbow2: 1,
      foot: { a: [-90, 180] },
      foot2: { a: [0, 90] },
    },
    floor: false,
  },
  'puppy-stretch': { body: { hip: [50, 74], sh: [69.9, 83.3], hand: { a: [24, 24] }, foot: { a: [90, 180] } } },
  'forearm-stretch': { body: ARM_FORWARD },
  'wrist-stretch': { body: { hip: [45, 76], sh: [66, 71], hand: [72, F], hand2: [70, F], foot: { a: [95, 180] } } },
  'ankle-stretch': { body: { hip: [60, 66], sh: [62, 44], foot: [76, F], foot2: [40, F], hand: [85, 42], hand2: [85, 46] }, wall: 86 },
  'chest-stretch': { body: { hip: [62, 61], sh: [62, 39], foot: [70, F], foot2: [54, F], hand: { a: [180, -90] }, hand2: [60, 64] }, wall: 47 },
  'thread-the-needle': { body: { hip: [48, 75], sh: [66, 89], foot: { a: [90, 180] }, hand: { a: [180, 180] }, hand2: [80, F], elbow2: -1, head: [74, 89] } },
  'crab-reach': {
    body: { sh: [40, 74], hip: [62, 66], foot: [80, F], foot2: [78, F], hand: { a: [-140, -140] }, hand2: [26, F], arch: -3 },
    ghosts: [{ sh: [40, 77], hip: [62, 77], foot: { a: [0, 90] }, hand: [20.3, F] }],
  },
  'side-bend': {
    body: {
      sh: [63.9, 53.5],
      sh2: [76.1, 60.5],
      hip: [55, 76],
      hip2: [63, 76],
      foot: { to: [56, F], joint: [55, 93] },
      foot2: { a: [30, 30] },
      hand: { a: [-60, -10] },
      hand2: [84, 80],
      elbow: 1,
      elbow2: -1,
      toe2: -90,
    },
  },
  'stand-to-stand-bridge': {
    body: { foot: [66, F], foot2: [64, F], hip: [68, 62], sh: [54, 44], hand: { a: [-150, -150] }, arch: -4 },
    ghosts: [shift(BRIDGE, -10), { ...STAND, foot: [66, F], foot2: [64, F], hip: [65, 60], sh: [64, 38] }],
  },

  // ---------- Drills ----------
  jog: { body: { ...FRONT, hand: { a: [-120, -120] }, hand2: { a: [-60, -60] }, foot: [48, F], foot2: [72, F] }, ghosts: [FRONT] },
  'arm-circles': {
    body: { ...FRONT, hand: { a: [180, 180] }, hand2: { a: [0, 0] } },
    ghosts: [{ ...FRONT, hand: { a: [-135, -135] }, hand2: { a: [-45, -45] } }],
  },
  'cat-cow': { body: { ...QUAD, arch: 7, head: [73, 80] }, ghosts: [{ ...QUAD, arch: -6, head: [76, 61] }] },
  'wrist-prep': { body: QUAD, ghosts: [{ ...QUAD, hip: [51, 76], sh: [73, 72] }] },
  'scap-push-up': { body: { ...PUSH_TOP, arch: 2 }, ghosts: [{ ...PUSH_TOP, arch: -2 }] },
  'hang-prep': { body: HANG, bar: [60, 14], floor: false },
  'squat-prep': { body: DEEP_SQUAT },
  'easy-walk': { body: { hip: [61, 62], sh: [62, 40], foot: [50, F], foot2: [72, F], hand: { a: [70, 80] }, hand2: { a: [110, 100] } } },
  ytw: {
    body: turn({ sh: [54, 40], sh2: [66, 40], hip: [56, 62], hip2: [64, 62], foot: [55, 96], foot2: [65, 96], hand: { a: [-120, -120] }, hand2: { a: [-60, -60] } }),
    ghosts: [turn({ sh: [54, 40], sh2: [66, 40], hip: [56, 62], hip2: [64, 62], foot: [55, 96], foot2: [65, 96], hand: { a: [180, 180] }, hand2: { a: [0, 0] } })],
    floor: false,
  },
  'forearm-extensor-stretch': { body: ARM_FORWARD },
  'external-rotation': {
    body: { sh: [82, 80], hip: [60, 82], foot: { a: [180, 180] }, toe: 'point', hand: { a: [178, -90] }, hand2: { a: [20, 160] } },
    ghosts: [{ sh: [82, 80], hip: [60, 82], foot: { a: [180, 180] }, toe: 'point', hand: { a: [178, 90] }, hand2: { a: [20, 160] } }],
  },
  'wall-slide': {
    body: { ...FRONT, hand: { a: [-115, -100] }, hand2: { a: [-65, -80] } },
    ghosts: [{ ...FRONT, hand: { a: [180, -90] }, hand2: { a: [0, -90] } }],
  },
  'prone-swimmer': {
    body: turn({ sh: [54, 40], sh2: [66, 40], hip: [56, 62], hip2: [64, 62], foot: [55, 96], foot2: [65, 96], hand: { a: [-105, -105] }, hand2: { a: [-75, -75] } }),
    ghosts: [turn({ sh: [54, 40], sh2: [66, 40], hip: [56, 62], hip2: [64, 62], foot: [55, 96], foot2: [65, 96], hand: { a: [105, 30] }, hand2: { a: [75, 150] } })],
    floor: false,
  },
  'wrist-push-up': { body: { ...QUAD, hip: [51, 74], sh: [73, 71], hand: [68, F], hand2: [69, F] }, ghosts: [QUAD] },
  'doorway-chest-stretch': { body: { hip: [62, 61], sh: [62, 39], foot: [70, F], foot2: [54, F], hand: { a: [180, -90] }, hand2: [60, 64] }, wall: 47 },
  'childs-pose': { body: { hip: [49.5, 85], sh: [71, 89.6], foot: { a: [22, 180] }, hand: { a: [2, 2] }, head: [78, 89] } },
  butterfly: {
    body: {
      sh: [54, 68],
      sh2: [66, 68],
      hip: [54, 90],
      hip2: [66, 90],
      foot: { a: [200, 15] },
      foot2: { a: [-20, 165] },
      hand: [56, 88],
      hand2: [64, 88],
      elbow: 1,
      elbow2: -1,
    },
  },
  cobra: { body: { hip: [52, 90], sh: [70, 77.4], hand: [72, F], hand2: [73, F], foot: { a: [180, 180] }, arch: -3, toe: 'point' } },
};

function oneArmPull(): FigureSpec {
  return {
    body: {
      hand: [46, 50],
      hand2: [62, 14],
      sh: [52, 26],
      sh2: [64, 26],
      hip: [54, 48],
      hip2: [62, 48],
      foot: [54, 82],
      foot2: [62, 82],
      elbow: 1,
      elbow2: 1,
    },
    ghosts: [
      {
        hand: [48, 66],
        hand2: [62, 14],
        sh: [50, 42],
        sh2: [62, 40],
        hip: [53, 62],
        hip2: [61, 62],
        foot: [53, 96],
        foot2: [61, 96],
        elbow: 1,
        elbow2: 1,
      },
    ],
    line: [
      [48, 14],
      [76, 14],
    ],
    floor: false,
  };
}

function muscleUp(grip: Pick<FigureSpec, 'bar' | 'rings'> = { bar: [62, 40] }): FigureSpec {
  return {
    body: { hand: [62, 40], sh: [66, 34], hip: [48, 46], foot: [46, 80] },
    ghosts: [{ hand: [62, 40], sh: [63, 14], hip: [58, 36], foot: [58, 70] }],
    ...grip,
    floor: false,
  };
}

function nordic(): FigureSpec {
  return {
    body: NORDIC,
    ghosts: [{ hip: [40, 74], sh: [40, 52], foot: { a: [90, 180] }, hand: [40, 76], hand2: [42, 76] }],
    boxes: [[14, 84, 14]],
  };
}

/** Skills that don't have a drawing yet. They show a placeholder; remove an id here when its drawing is added. */
export const AWAITING_DRAWINGS = new Set<string>();

export function figureFor(id: string): FigureSpec | undefined {
  return FIGURES[id];
}
