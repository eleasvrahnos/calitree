import { describe, expect, it } from 'vitest';
import { SKILLS, ancestorsOf, findSkill, getSkill, matchesSearch } from './skills';

describe('skill tree data', () => {
  it('has unique ids and only known prerequisites', () => {
    expect(new Set(SKILLS.map((s) => s.id)).size).toBe(SKILLS.length);
    for (const s of SKILLS) for (const r of s.requires) expect(findSkill(r), `${s.id} requires ${r}`).toBeDefined();
  });

  it('places every prerequisite on an earlier tier, so the tree has no cycles', () => {
    for (const s of SKILLS) {
      for (const r of s.requires) expect(findSkill(r)!.tier, `${r} → ${s.id}`).toBeLessThan(s.tier);
    }
  });

  it('gives every skill its own spot in the tree view', () => {
    const spots = SKILLS.map((s) => `${s.branch}/${s.lane}/${s.tier}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it('starts every skill at or below its standard', () => {
    for (const s of SKILLS) {
      expect(s.start, s.id).toBeGreaterThanOrEqual(1);
      expect(s.start, s.id).toBeLessThanOrEqual(s.standard.value);
    }
  });

  it('follows prerequisites across branches', () => {
    expect(ancestorsOf('tuck-front-lever')).toEqual(
      new Set(['pull-up', 'negative-pull-up', 'scap-pull', 'dead-hang', 'inverted-row', 'incline-row', 'hollow-hold', 'plank']),
    );
  });

  it('puts the back lever before the front lever', () => {
    expect(ancestorsOf('front-lever').has('back-lever')).toBe(true);
    expect(ancestorsOf('back-lever').has('front-lever')).toBe(false);
  });
});

describe('skill search', () => {
  it('ignores case, spaces and hyphens, and needs every word', () => {
    const pullUp = getSkill('pull-up');
    for (const q of ['Pull-up', 'pull up', 'pullup', ' PULL ', '']) expect(matchesSearch(pullUp, q), q).toBe(true);
    expect(matchesSearch(pullUp, 'pull push')).toBe(false);
    expect(matchesSearch(getSkill('l-sit'), 'lsit')).toBe(true);
  });

  it('also matches the id, for short names like HSPU', () => {
    expect(matchesSearch(getSkill('wide-hspu'), 'hspu')).toBe(true);
  });
});
