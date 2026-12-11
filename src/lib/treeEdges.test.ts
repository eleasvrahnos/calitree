import { describe, expect, it } from 'vitest';
import { BRANCHES, SKILLS, getSkill } from './skills';
import { type Box, drawRoute, edgePaths, routeEdge, routePoints, separateRoutes } from './treeEdges';

const COL = 150;
const ROW = 60;
const GAP = { columnGap: 10, rowGap: 28 };
const STYLE = { radius: 10, spacing: 6, hop: 4 };
const boxAt = (lane: number, tier: number): Box => ({ x: lane * (COL + GAP.columnGap), y: tier * (ROW + GAP.rowGap), w: COL, h: ROW });
const node = (id: string, lane: number, tier: number) => ({ id, box: boxAt(lane, tier), lane, tier });
const openGrid = (isFree = (_lane: number, _tier: number) => true) => ({ ...GAP, rowBottom: (tier: number) => boxAt(0, tier).y + ROW, isFree });

describe('routeEdge', () => {
  it('never runs a line through another skill', () => {
    for (const branch of BRANCHES) {
      const skills = SKILLS.filter((s) => s.branch === branch.id);
      const taken = new Set(skills.map((s) => `${s.lane}/${s.tier}`));
      const grid = openGrid((lane, tier) => !taken.has(`${lane}/${tier}`));
      for (const child of skills) {
        for (const parent of child.requires.map(getSkill).filter((p) => p.branch === branch.id)) {
          const points = routePoints(routeEdge({ box: boxAt(parent.lane, parent.tier), ...parent }, { box: boxAt(child.lane, child.tier), ...child }, grid));
          for (const other of skills.filter((s) => s !== parent && s !== child)) {
            const b = boxAt(other.lane, other.tier);
            for (let i = 1; i < points.length; i++) {
              const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
              const hits = Math.max(x1, x2) > b.x && Math.min(x1, x2) < b.x + b.w && Math.max(y1, y2) > b.y && Math.min(y1, y2) < b.y + b.h;
              expect(hits, `${parent.id} -> ${child.id} crosses ${other.id}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('drops down a column gap when every lane in between is blocked', () => {
    const route = routeEdge(node('a', 0, 0), node('b', 1, 2), openGrid((_lane, tier) => tier !== 1));
    expect(route.xs).toEqual([75, 155, 235]);
  });
});

describe('separateRoutes', () => {
  it('moves overlapping runs of different parents onto their own tracks', () => {
    // Both run sideways in the gap under tier 0 between lanes 0 and 1.
    const routes = [routeEdge(node('a', 0, 0), node('c', 2, 1), openGrid()), routeEdge(node('b', 1, 0), node('d', 0, 1), openGrid())];
    const [a, b] = separateRoutes(routes, STYLE);
    expect(Math.abs(a.ys[0] - b.ys[0])).toBe(STYLE.spacing);
  });

  it('keeps lines from the same parent on one shared trunk', () => {
    const routes = [routeEdge(node('a', 0, 0), node('c', 1, 1), openGrid()), routeEdge(node('a', 0, 0), node('d', 2, 1), openGrid())];
    const [c, d] = separateRoutes(routes, STYLE);
    expect(c.ys[0]).toBe(d.ys[0]);
    expect(c.xs[0]).toBe(d.xs[0]);
  });
});

describe('drawing', () => {
  it('rounds corners and leaves straight runs straight', () => {
    expect(drawRoute([[0, 0], [0, 20], [0, 20], [0, 40]], [], STYLE)).toBe('M0 0 L0 40');
    expect(drawRoute([[0, 0], [0, 20], [50, 20], [50, 40]], [], STYLE)).toBe('M0 0 L0 10 Q0 20 10 20 L40 20 Q50 20 50 30 L50 40');
  });

  it('hops over a line it crosses', () => {
    // a runs sideways from lane 0 to lane 2 under tier 0; b drops straight down lane 1 from tier 0 to tier 2.
    const [a, b] = edgePaths(
      [
        { from: node('a', 0, 0), to: node('c', 2, 1), grid: openGrid() },
        { from: node('b', 1, 0), to: node('d', 1, 2), grid: openGrid() },
      ],
      STYLE,
    );
    expect(a).toContain(' A4 4 0 0 1 ');
    expect(b).not.toContain(' A');
  });
});
