import { describe, expect, it } from 'vitest';
import { BRANCHES, SKILLS, getSkill } from './skills';
import { type Box, roundedPath, routeEdge } from './treeEdges';

const COL = 150;
const ROW = 60;
const GAP = { columnGap: 10, rowGap: 28 };
const boxAt = (lane: number, tier: number): Box => ({ x: lane * (COL + GAP.columnGap), y: tier * (ROW + GAP.rowGap), w: COL, h: ROW });

describe('routeEdge', () => {
  it('never runs a line through another skill', () => {
    for (const branch of BRANCHES) {
      const skills = SKILLS.filter((s) => s.branch === branch.id);
      const taken = new Set(skills.map((s) => `${s.lane}/${s.tier}`));
      const grid = { ...GAP, rowBottom: (tier: number) => boxAt(0, tier).y + ROW, isFree: (lane: number, tier: number) => !taken.has(`${lane}/${tier}`) };
      for (const child of skills) {
        for (const parent of child.requires.map(getSkill).filter((p) => p.branch === branch.id)) {
          const points = routeEdge({ box: boxAt(parent.lane, parent.tier), ...parent }, { box: boxAt(child.lane, child.tier), ...child }, grid);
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
    const grid = { ...GAP, rowBottom: (tier: number) => boxAt(0, tier).y + ROW, isFree: (_lane: number, tier: number) => tier !== 1 };
    const points = routeEdge({ box: boxAt(0, 0), lane: 0, tier: 0 }, { box: boxAt(1, 2), lane: 1, tier: 2 }, grid);
    expect(points.map(([x]) => x)).toEqual([75, 75, 155, 155, 235, 235]);
  });
});

describe('roundedPath', () => {
  it('rounds corners and leaves straight runs straight', () => {
    expect(roundedPath([[0, 0], [0, 20], [0, 20], [0, 40]], 10)).toBe('M0 0 L0 40');
    expect(roundedPath([[0, 0], [0, 20], [50, 20], [50, 40]], 10)).toBe('M0 0 L0 10 Q0 20 10 20 L40 20 Q50 20 50 30 L50 40');
  });
});
