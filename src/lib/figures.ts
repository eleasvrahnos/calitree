import { SECTION_SKILL_IDS } from './skills';

/**
 * Outline drawings of every skill and drill. A body is a few joint positions in a 120 × 100 box (the floor is at
 * y = 94, y grows downward). Elbows and knees are solved from fixed limb lengths, so proportions stay the same.
 */
export type P = readonly [number, number];
/** A limb either reaches toward a point (the elbow or knee is solved) or follows two absolute angles in degrees. */
export type Limb = P | { a: readonly [number, number] };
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
  const l = (q: Limb): Limb => (isPoint(q) ? p(q) : { a: [ang(q.a[0]), ang(q.a[1])] });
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

  // ---------- Balance ----------
  'wall-plank': { body: { hand: [74, F], sh: [70, 68.3], hip: [54.4, 52.7], foot: [30.4, 28.7], toe: 180 }, wall: 28 },
  'chest-to-wall-handstand': { body: WALL_HS, wall: 69 },
  'wall-toe-pulls': { body: { ...WALL_HS, hip: [62, 46], foot: [62, 12] }, ghosts: [WALL_HS], wall: 69 },
  'freestanding-handstand': { body: HANDSTAND },
  handstand: { body: HANDSTAND },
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

  // ---------- Pull ----------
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

function muscleUp(): FigureSpec {
  return {
    body: { hand: [62, 40], sh: [66, 34], hip: [48, 46], foot: [46, 80] },
    ghosts: [{ hand: [62, 40], sh: [63, 14], hip: [58, 36], foot: [58, 70] }],
    bar: [62, 40],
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
export const AWAITING_DRAWINGS = new Set<string>([
  ...SECTION_SKILL_IDS,
  // Push
  'knee-push-up',
  'wide-push-up',
  'sphinx-push-up',
  'russian-push-up',
  'clap-push-up',
  'behind-back-clap-push-up',
  'dip',
  'rings-dip',
  'bulgarian-dip',
  'korean-dip',
  'clap-dip',
  'russian-dip',
  'impossible-dip',
  'one-arm-dip',
]);

export function figureFor(id: string): FigureSpec | undefined {
  return FIGURES[id];
}
