import { describe, expect, it } from 'vitest';
import { DRILLS } from './drills';
import { type Body, FIGURES, solve } from './figures';
import { SKILLS } from './skills';

const points = (b: Body) => {
  const s = solve(b);
  return [s.head, s.spine.from, s.spine.to, ...s.limbs.flatMap((l) => l.pts)];
};

describe('figures', () => {
  it('has a figure for every skill and drill, drawn inside the frame', () => {
    for (const { id } of [...SKILLS, ...DRILLS]) {
      const spec = FIGURES[id];
      expect(spec, id).toBeDefined();
      for (const body of [spec.body, ...(spec.ghosts ?? [])]) {
        for (const [x, y] of points(body)) {
          expect(x, `${id} x`).toBeGreaterThanOrEqual(-1);
          expect(x, `${id} x`).toBeLessThanOrEqual(121);
          expect(y, `${id} y`).toBeGreaterThanOrEqual(-1);
          expect(y, `${id} y`).toBeLessThanOrEqual(101);
        }
      }
    }
  });

  it('keeps limb lengths fixed when solving elbows and knees', () => {
    const s = solve({ sh: [60, 38], hip: [60, 60], hand: [70, 50], foot: [65, 90] });
    const len = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const arm = s.limbs[3].pts;
    expect(len(arm[0], arm[1])).toBeCloseTo(13);
    expect(len(arm[1], arm[2])).toBeCloseTo(13);
    expect(arm[2][0]).toBeCloseTo(70);
    expect(arm[2][1]).toBeCloseTo(50);
  });
});
