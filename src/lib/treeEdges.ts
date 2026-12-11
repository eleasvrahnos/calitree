/** Routing for the lines between skills in the tree view. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Point = [number, number];

/** A node's measured box and its cell in the branch grid. */
export interface PlacedNode {
  box: Box;
  lane: number;
  tier: number;
}

export interface TreeGrid {
  /** Bottom edge of the tallest node in a tier. */
  rowBottom: (tier: number) => number;
  rowGap: number;
  columnGap: number;
  /** Whether a cell in the edge's branch is empty. */
  isFree: (lane: number, tier: number) => boolean;
}

/**
 * Right-angled route from the bottom of `from` to the top of `to`. The line runs sideways in the gap just under the
 * parent's row and drops down the child's lane, so lines from one parent share a trunk instead of crossing. If another
 * node sits in the child's lane it drops down the parent's lane instead, and failing that down a free lane or the
 * column gap between them.
 */
export function routeEdge(from: PlacedNode, to: PlacedNode, grid: TreeGrid): Point[] {
  const a = from.box;
  const b = to.box;
  const laneX = (lane: number) => a.x + a.w / 2 + (lane - from.lane) * (a.w + grid.columnGap);
  const x1 = a.x + a.w / 2;
  const y1 = a.y + a.h;
  const x2 = b.x + b.w / 2;
  const y2 = b.y;
  const under = grid.rowBottom(from.tier) + grid.rowGap / 2;
  const over = y2 - grid.rowGap / 2;
  const clear = (lane: number) => {
    for (let t = from.tier + 1; t < to.tier; t++) if (!grid.isFree(lane, t)) return false;
    return true;
  };

  if (clear(to.lane)) return [[x1, y1], [x1, under], [x2, under], [x2, y2]];
  if (clear(from.lane)) return [[x1, y1], [x1, over], [x2, over], [x2, y2]];

  const step = Math.sign(to.lane - from.lane);
  // Column gaps never hold a node; prefer the one next to the child, or a free lane between the two.
  let via = step === 0 ? to.lane + 0.5 : to.lane - step / 2;
  for (let lane = to.lane - step; step !== 0 && lane !== from.lane; lane -= step) {
    if (clear(lane)) {
      via = lane;
      break;
    }
  }
  const x = laneX(via);
  return [[x1, y1], [x1, under], [x, under], [x, over], [x2, over], [x2, y2]];
}

/** SVG path through right-angled points, with the corners rounded off. */
export function roundedPath(points: Point[], radius: number): string {
  const pts = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  const turns = pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const [prev, next] = [pts[i - 1], pts[i + 1]];
    return !((prev[0] === p[0] && p[0] === next[0]) || (prev[1] === p[1] && p[1] === next[1]));
  });
  let d = `M${turns[0][0]} ${turns[0][1]}`;
  for (let i = 1; i < turns.length - 1; i++) {
    const [px, py] = turns[i - 1];
    const [x, y] = turns[i];
    const [nx, ny] = turns[i + 1];
    const lenIn = Math.hypot(x - px, y - py);
    const lenOut = Math.hypot(nx - x, ny - y);
    // Segments between two corners are shared by both, so each corner may only use half.
    const r = Math.min(radius, i === 1 ? lenIn : lenIn / 2, i === turns.length - 2 ? lenOut : lenOut / 2);
    d += ` L${x - ((x - px) / lenIn) * r} ${y - ((y - py) / lenIn) * r}`;
    d += ` Q${x} ${y} ${x + ((nx - x) / lenOut) * r} ${y + ((ny - y) / lenOut) * r}`;
  }
  const [lx, ly] = turns[turns.length - 1];
  return `${d} L${lx} ${ly}`;
}
