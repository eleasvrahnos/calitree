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
  id: string;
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
 * A right-angled line from a parent down to a child. It drops at `xs[0]` from `top` to `ys[0]`, runs sideways to
 * `xs[1]`, drops to `ys[1]` and so on, ending at `bottom` under the last x.
 */
export interface Route {
  xs: number[];
  ys: number[];
  top: number;
  bottom: number;
  /** Who each drop and each sideways run belongs to. Lines may lie on top of each other only where they share an owner. */
  xOwners: string[][];
  yOwners: string[][];
}

/**
 * Right-angled route from the bottom of `from` to the top of `to`. The line runs sideways in the gap just under the
 * parent's row and drops down the child's lane, so lines from one parent share a trunk instead of crossing. If another
 * node sits in the child's lane it drops down the parent's lane instead, and failing that down a free lane or the
 * column gap between them.
 */
export function routeEdge(from: PlacedNode, to: PlacedNode, grid: TreeGrid): Route {
  const a = from.box;
  const b = to.box;
  const laneX = (lane: number) => a.x + a.w / 2 + (lane - from.lane) * (a.w + grid.columnGap);
  const x1 = a.x + a.w / 2;
  const x2 = b.x + b.w / 2;
  const under = grid.rowBottom(from.tier) + grid.rowGap / 2;
  const over = b.y - grid.rowGap / 2;
  const clear = (lane: number) => {
    for (let t = from.tier + 1; t < to.tier; t++) if (!grid.isFree(lane, t)) return false;
    return true;
  };
  // A parent's trunk and sideways run are shared by all its lines; a child's last drop by all lines into it.
  const parent = `from:${from.id}`;
  const child = `to:${to.id}`;
  const route = (xs: number[], ys: number[], xOwners: string[][], yOwners: string[][]): Route => ({
    xs,
    ys,
    top: a.y + a.h,
    bottom: b.y,
    xOwners,
    yOwners,
  });

  if (clear(to.lane)) {
    if (from.lane === to.lane) return route([x1], [], [[parent, child]], []);
    return route([x1, x2], [under], [[parent], [child]], [[parent]]);
  }
  if (clear(from.lane) && from.lane !== to.lane) return route([x1, x2], [over], [[parent], [child]], [[child]]);

  const step = Math.sign(to.lane - from.lane);
  // Column gaps never hold a node; prefer the one next to the child, or a free lane between the two.
  let via = step === 0 ? to.lane + 0.5 : to.lane - step / 2;
  for (let lane = to.lane - step; step !== 0 && lane !== from.lane; lane -= step) {
    if (clear(lane)) {
      via = lane;
      break;
    }
  }
  return route([x1, laneX(via), x2], [under, over], [[parent], [`edge:${from.id}>${to.id}`], [child]], [[parent], [child]]);
}

/** Corner points of a route, top to bottom. */
export function routePoints(r: Route): Point[] {
  const points: Point[] = [[r.xs[0], r.top]];
  r.ys.forEach((y, j) => points.push([r.xs[j], y], [r.xs[j + 1], y]));
  points.push([r.xs[r.xs.length - 1], r.bottom]);
  return points;
}

/** A straight piece of a route: a drop (`axis` x, at a fixed x) or a sideways run (`axis` y). */
interface Run {
  route: number;
  axis: 'x' | 'y';
  index: number;
  at: number;
  lo: number;
  hi: number;
  owners: string[];
  /** Where the line turns off this run, and to which side (-1 up or left, 1 down or right). */
  exits: { pos: number; side: number }[];
}

function runsOf(routes: Route[]): Run[] {
  return routes.flatMap((r, route) => {
    const last = r.ys.length;
    const drops = r.xs.map((x, i): Run => {
      const lo = i === 0 ? r.top : r.ys[i - 1];
      const hi = i === last ? r.bottom : r.ys[i];
      const exits = [];
      if (i > 0) exits.push({ pos: lo, side: Math.sign(r.xs[i - 1] - x) });
      if (i < last) exits.push({ pos: hi, side: Math.sign(r.xs[i + 1] - x) });
      return { route, axis: 'x', index: i, at: x, lo, hi, owners: r.xOwners[i], exits };
    });
    const sideways = r.ys.map((y, j): Run => {
      const [from, to] = [r.xs[j], r.xs[j + 1]];
      const exits = [
        { pos: from, side: -1 },
        { pos: to, side: 1 },
      ];
      return { route, axis: 'y', index: j, at: y, lo: Math.min(from, to), hi: Math.max(from, to), owners: r.yOwners[j], exits };
    });
    return [...drops, ...sideways];
  });
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/**
 * Offsets for runs of different lines that would lie on (or run straight into) each other: each bundle of runs gets its
 * own parallel track, ordered so that as few lines as possible have to cross a neighbouring track.
 */
function trackOffsets(runs: Run[], spacing: number, margin: number): Map<Run, number> {
  const offsets = new Map<Run, number>();
  const groups = new Map<string, Run[]>();
  for (const run of runs) {
    if (run.hi - run.lo < 0.5) continue;
    const key = `${run.axis}${Math.round(run.at)}`;
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  for (const group of groups.values()) {
    let bundles: Run[][] = [];
    for (const run of group) {
      const joined = bundles.filter((b) => b.some((o) => o.owners.some((w) => run.owners.includes(w))));
      bundles = [...bundles.filter((b) => !joined.includes(b)), [run, ...joined.flat()]];
    }
    const clash = (a: Run[], b: Run[]) => a.some((r) => b.some((s) => r.lo < s.hi + margin && s.lo < r.hi + margin));
    const seen = new Set<Run[]>();
    for (const start of bundles) {
      if (seen.has(start)) continue;
      const component = [start];
      seen.add(start);
      for (let i = 0; i < component.length; i++) {
        for (const other of bundles) {
          if (!seen.has(other) && clash(component[i], other)) {
            seen.add(other);
            component.push(other);
          }
        }
      }
      if (component.length < 2) continue;

      const exits = (bundle: Run[], side: number) => [...new Set(bundle.flatMap((r) => r.exits.filter((e) => e.side === side).map((e) => Math.round(e.pos))))];
      const inside = (pos: number, bundle: Run[]) => bundle.some((r) => pos > r.lo + 0.5 && pos < r.hi - 0.5);
      // Lines leaving the near track towards the far side cross the far track, and the other way round.
      const cost = (near: Run[], far: Run[]) =>
        exits(near, 1).filter((p) => inside(p, far)).length + exits(far, -1).filter((p) => inside(p, near)).length;
      const sorted = component.sort((a, b) => Math.min(...a.map((r) => r.lo)) - Math.min(...b.map((r) => r.lo)));
      let best = sorted;
      if (sorted.length <= 6) {
        let bestCost = Infinity;
        for (const order of permutations(sorted)) {
          let c = 0;
          for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) c += cost(order[i], order[j]);
          if (c < bestCost) [best, bestCost] = [order, c];
        }
      }
      best.forEach((bundle, i) => bundle.forEach((run) => offsets.set(run, (i - (best.length - 1) / 2) * spacing)));
    }
  }
  return offsets;
}

export interface EdgeStyle {
  /** Corner radius. */
  radius: number;
  /** Distance between parallel lines that would otherwise overlap. */
  spacing: number;
  /** Radius of the hop where a line crosses another. */
  hop: number;
}

/** Spreads overlapping lines onto parallel tracks. */
export function separateRoutes(routes: Route[], style: Pick<EdgeStyle, 'radius' | 'spacing'>): Route[] {
  const offsets = trackOffsets(runsOf(routes), style.spacing, style.radius * 2);
  const moved = routes.map((r) => ({ ...r, xs: [...r.xs], ys: [...r.ys] }));
  for (const [run, offset] of offsets) {
    if (run.axis === 'x') moved[run.route].xs[run.index] += offset;
    else moved[run.route].ys[run.index] += offset;
  }
  return moved;
}

/** For each route, the x positions where each of its sideways runs crosses another line's drop. */
export function findCrossings(routes: Route[], clearance: number): number[][][] {
  const runs = runsOf(routes);
  const drops = runs.filter((r) => r.axis === 'x');
  const result = routes.map((r) => r.ys.map((): number[] => []));
  for (const run of runs) {
    if (run.axis !== 'y') continue;
    const xs = drops
      .filter(
        (d) =>
          d.route !== run.route &&
          !d.owners.some((w) => run.owners.includes(w)) &&
          run.at > d.lo + 0.5 &&
          run.at < d.hi - 0.5 &&
          d.at > run.lo + clearance &&
          d.at < run.hi - clearance,
      )
      .map((d) => d.at);
    result[run.route][run.index] = [...new Set(xs)].sort((a, b) => a - b);
  }
  return result;
}

/**
 * SVG path through right-angled points, with rounded corners and a small arc hopping over each crossing.
 * `hops[i]` lists crossings along the segment from `points[i]` to `points[i + 1]` (only sideways segments hop).
 */
export function drawRoute(points: Point[], hops: number[][], style: Pick<EdgeStyle, 'radius' | 'hop'>): string {
  const segs: { a: Point; b: Point; hops: number[] }[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    const last = segs[segs.length - 1];
    if (last && (last.a[0] === last.b[0]) === (a[0] === b[0])) {
      last.b = b;
      last.hops.push(...(hops[i] ?? []));
    } else segs.push({ a, b, hops: [...(hops[i] ?? [])] });
  }
  if (segs.length === 0) return '';

  const len = (s: (typeof segs)[number]) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  // Segments between two corners are shared by both, so each corner may only use half.
  const corner = (i: number) =>
    Math.min(style.radius, i === 0 ? len(segs[i]) : len(segs[i]) / 2, i + 1 === segs.length - 1 ? len(segs[i + 1]) : len(segs[i + 1]) / 2);
  const along = (s: (typeof segs)[number], d: number): Point => {
    const l = len(s);
    return [s.a[0] + ((s.b[0] - s.a[0]) / l) * d, s.a[1] + ((s.b[1] - s.a[1]) / l) * d];
  };

  let d = `M${segs[0].a[0]} ${segs[0].a[1]}`;
  segs.forEach((s, i) => {
    const start = i === 0 ? 0 : corner(i - 1);
    const end = len(s) - (i === segs.length - 1 ? 0 : corner(i));
    if (s.a[1] === s.b[1] && s.hops.length) {
      const dir = Math.sign(s.b[0] - s.a[0]);
      // Hops close together merge into one wider arc.
      const spans: [number, number][] = [];
      for (const x of s.hops.map((h) => Math.abs(h - s.a[0])).sort((p, q) => p - q)) {
        const prev = spans[spans.length - 1];
        if (prev && x - style.hop <= prev[1] + 2) prev[1] = x + style.hop;
        else spans.push([x - style.hop, x + style.hop]);
      }
      for (const [from, to] of spans) {
        if (from < start || to > end) continue;
        const [fx, fy] = along(s, from);
        const [tx, ty] = along(s, to);
        d += ` L${fx} ${fy} A${(to - from) / 2} ${style.hop} 0 0 ${dir > 0 ? 1 : 0} ${tx} ${ty}`;
      }
    }
    const [ex, ey] = along(s, end);
    d += ` L${ex} ${ey}`;
    if (i < segs.length - 1) {
      const [nx, ny] = along(segs[i + 1], corner(i));
      d += ` Q${s.b[0]} ${s.b[1]} ${nx} ${ny}`;
    }
  });
  return d;
}

/** SVG paths for a set of lines: routed, pulled apart where they would overlap, and hopping where they cross. */
export function edgePaths(edges: { from: PlacedNode; to: PlacedNode; grid: TreeGrid }[], style: EdgeStyle): string[] {
  const routes = separateRoutes(
    edges.map((e) => routeEdge(e.from, e.to, e.grid)),
    style,
  );
  const crossings = findCrossings(routes, style.radius + style.hop);
  return routes.map((r, i) => {
    const hops: number[][] = [];
    // Sideways run j is the segment between points 2j + 1 and 2j + 2.
    crossings[i].forEach((xs, j) => (hops[2 * j + 1] = xs));
    return drawRoute(routePoints(r), hops, style);
  });
}
