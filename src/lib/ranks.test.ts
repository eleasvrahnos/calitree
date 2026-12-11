import { describe, expect, it } from 'vitest';
import { AGE_BANDS, PEER_SKILLS, type Peers, type Sex, peersOf } from './profile';
import { type LoggedExercise, type WorkoutLog, computeProgress, markMastered, summarize } from './progress';
import { RANKS, UNRANKED, branchRanks, nextRung, rankFor, rungs, skillRank, topRank } from './ranks';
import { SKILLS, getBranch, getSkill } from './skills';

const pullUp = getSkill('pull-up');
const toeTouch = getSkill('toe-touch');

let n = 0;
const log = (date: string, ex: Partial<LoggedExercise> & Pick<LoggedExercise, 'skillId' | 'values'>): WorkoutLog => ({
  id: `w${++n}`,
  date,
  startedAt: n,
  finishedAt: n,
  day: 'train',
  exercises: [{ sets: 3, target: ex.values[0], felt: 'good', ...ex }],
});

describe('rank ladders', () => {
  it('fit the rank scale and need a better set for each rank up', () => {
    for (const s of SKILLS) {
      const ladder = rungs(s);
      expect(ladder.length, s.id).toBeGreaterThan(0);
      expect(ladder[0].rank, s.id).toBeGreaterThanOrEqual(0);
      expect(ladder.at(-1)!.rank, s.id).toBeLessThan(RANKS.length);
      ladder.forEach((r, i) => expect(r.value, s.id).toBeGreaterThan(i ? ladder[i - 1].value : 0));
    }
  });

  it('never rank meeting a standard below meeting the standard of what it needs', () => {
    for (const s of SKILLS) {
      for (const p of s.requires.map(getSkill)) {
        expect(rankFor(s, s.standard.value), `${p.id} → ${s.id}`).toBeGreaterThanOrEqual(rankFor(p, p.standard.value));
      }
    }
  });
});

describe('rankFor', () => {
  it('gives the highest rank your best set reaches, up to the last rank the skill gives', () => {
    const [first, second] = rungs(pullUp);
    const last = rungs(pullUp).at(-1)!;
    expect(rankFor(pullUp, 0)).toBe(UNRANKED);
    expect(rankFor(pullUp, first.value)).toBe(first.rank);
    expect(rankFor(pullUp, second.value - 1)).toBe(first.rank);
    expect(rankFor(pullUp, second.value)).toBe(second.rank);
    expect(rankFor(pullUp, last.value * 10)).toBe(last.rank);
    expect(topRank(pullUp)).toBe(last.rank);
    expect(topRank(toeTouch)).toBe(rankFor(toeTouch, 1000));
    expect(nextRung(pullUp, second.value - 1)).toEqual(second);
    expect(nextRung(pullUp, last.value)).toBeUndefined();
  });
});

describe('ranks from your history', () => {
  it('only counts sets where you reached the position', () => {
    const touch = (belowStandard: boolean) => log('2026-02-01', { skillId: 'toe-touch', values: [30, 30, 30], belowStandard });
    expect(skillRank(toeTouch, computeProgress([touch(true)]))).toBe(UNRANKED);
    expect(skillRank(toeTouch, computeProgress([touch(false)]))).toBe(rankFor(toeTouch, 30));
  });

  it('ranks a mastered skill at least at its standard, also when you ticked it', () => {
    const p = computeProgress([], markMastered({}, 'pull-up', '2026-01-01'));
    expect(skillRank(pullUp, p)).toBe(rankFor(pullUp, pullUp.standard.value));
    expect(skillRank(getSkill('chest-to-bar-pull-up'), p)).toBe(UNRANKED);
  });

  it('ranks a branch by your best skill in it', () => {
    const p = computeProgress([log('2026-01-02', { skillId: 'pull-up', values: [20, 16, 14] })], markMastered({}, 'pull-up', '2026-01-01'));
    const ranks = branchRanks(p);
    expect(ranks.pull).toEqual({ rank: rankFor(pullUp, 20), skill: pullUp });
    expect(ranks.push.rank).toBe(UNRANKED);
  });

  it('lists new skill and branch ranks after a workout', () => {
    const manual = markMastered({}, 'negative-pull-up', '2026-01-01');
    const before = computeProgress([], manual);
    const best = rungs(pullUp).at(-1)!;
    const workout = log('2026-01-02', { skillId: 'pull-up', values: [best.value, 10, 10] });
    const after = computeProgress([workout], manual);
    expect(summarize(before, after, workout).rankUps).toEqual({
      skills: [{ skill: pullUp, rank: best.rank }],
      branches: [{ branch: getBranch('pull'), rank: best.rank }],
    });
  });
});

describe('ranks compared with your peers', () => {
  const youngMen = peersOf({ sex: 'male', birthYear: 2000 }, 2026)!;
  const olderWomen = peersOf({ sex: 'female', birthYear: 1950 }, 2026)!;
  const pushUp = getSkill('push-up');

  it('picks your group from what you filled in', () => {
    expect(peersOf({}, 2026)).toBeUndefined();
    expect(peersOf({ heightCm: 180 }, 2026)).toBeUndefined();
    expect(youngMen).toEqual({ sex: 'male', ages: 'under30' });
    expect(peersOf({ birthYear: 1986 }, 2026)).toEqual({ sex: undefined, ages: '40s' });
    expect(peersOf({ sex: 'male', birthYear: 2000 }, 2026)).toBe(youngMen);
  });

  it('keep every ladder valid and its top rank, for every group', () => {
    const groups: Peers[] = (['female', 'male', undefined] as (Sex | undefined)[]).flatMap((sex) => [{ sex }, ...AGE_BANDS.map((ages) => ({ sex, ages }))]);
    for (const id of PEER_SKILLS) {
      const s = getSkill(id);
      for (const g of groups) {
        const ladder = rungs(s, g);
        ladder.forEach((r, i) => expect(r.value, `${id} ${JSON.stringify(g)}`).toBeGreaterThan(i ? ladder[i - 1].value : 0));
        expect(ladder.at(-1)!.rank, id).toBe(topRank(s));
      }
    }
  });

  it('ask more of stronger groups and less of weaker ones', () => {
    const silver = (peers?: Peers) => rungs(pushUp, peers).find((r) => r.rank === 1)!.value;
    expect(silver(youngMen)).toBeGreaterThan(silver());
    expect(silver(olderWomen)).toBeLessThan(silver());
    expect(rankFor(pullUp, 1, olderWomen)).toBeGreaterThan(rankFor(pullUp, 1));
    expect(rankFor(pullUp, 1, youngMen)).toBe(UNRANKED);
  });

  it('leave skills without norms by sex and age as they are', () => {
    const chestToBar = getSkill('chest-to-bar-pull-up');
    expect(rungs(chestToBar, olderWomen)).toEqual(rungs(chestToBar));
  });

  it('count toward branch ranks and rank-ups', () => {
    const manual = markMastered({}, 'negative-pull-up', '2026-01-01');
    const before = computeProgress([], manual);
    const workout = log('2026-01-02', { skillId: 'pull-up', values: [1, 1, 1] });
    const after = computeProgress([workout], manual);
    const rank = rankFor(pullUp, 1, olderWomen);
    expect(branchRanks(after, olderWomen).pull).toEqual({ rank, skill: pullUp });
    expect(summarize(before, after, workout, olderWomen).rankUps.skills).toEqual([{ skill: pullUp, rank }]);
  });
});
