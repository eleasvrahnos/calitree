import { describe, expect, it } from 'vitest';
import { DRILLS } from './drills';
import { AWAITING_DRAWINGS, type Body, FIGURES, solve } from './figures';
import { SKILLS, findSkill } from './skills';
import * as core from './skills-core';
import * as handstand from './skills-handstand';
import * as legs from './skills-legs';
import * as levers from './skills-levers';
import * as mobility from './skills-mobility';
import * as planche from './skills-planche';
import * as pull from './skills-pull';

const points = (b: Body) => {
  const s = solve(b);
  return [s.head, s.spine.from, s.spine.to, ...s.limbs.flatMap((l) => l.pts)];
};

describe('figures', () => {
  it('has a figure for every skill and drill, drawn inside the frame', () => {
    for (const { id } of [...SKILLS.filter((s) => !AWAITING_DRAWINGS.has(s.id)), ...DRILLS]) {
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

  it('only lists real skills without a drawing as awaiting one', () => {
    for (const id of AWAITING_DRAWINGS) {
      expect(findSkill(id), id).toBeDefined();
      expect(FIGURES[id], id).toBeUndefined();
    }
  });
});

describe('skill section files', () => {
  it('only patches and demos skills that exist', () => {
    for (const section of [handstand, planche, core, pull, levers, legs, mobility]) {
      for (const id of [...Object.keys(section.PATCHES), ...Object.keys(section.DEMO)]) expect(findSkill(id), id).toBeDefined();
    }
  });
});

describe('figure solving', () => {
  it('keeps limb lengths fixed when solving elbows and knees', () => {
    const s = solve({ sh: [60, 38], hip: [60, 60], hand: [70, 50], foot: [65, 90] });
    const len = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const arm = s.limbs[3].pts;
    expect(len(arm[0], arm[1])).toBeCloseTo(13);
    expect(len(arm[1], arm[2])).toBeCloseTo(13);
    expect(arm[2][0]).toBeCloseTo(70);
    expect(arm[2][1]).toBeCloseTo(50);
  });

  it('draws a limb seen end-on straight to its point, or through a given joint', () => {
    const s = solve({ sh: [60, 38], hip: [60, 60], hand: { to: [66, 46] }, hand2: { to: [54, 30], joint: [50, 40] }, foot: [65, 90] });
    expect(s.limbs[3].pts).toEqual([
      [60, 38],
      [63, 42],
      [66, 46],
    ]);
    expect(s.limbs[0].pts).toEqual([
      [60, 38],
      [50, 40],
      [54, 30],
    ]);
  });
});
