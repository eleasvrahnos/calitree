import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { type PaceInput, planAhead } from './pace';
import { type DayType, type WorkoutLog, computeProgress, markMastered } from './progress';
import { RECOVERING, buildPlan } from './routine';
import { getSkill } from './skills';

// 2026-03-06 is a Friday. Climbing on Tuesday and Thursday, so Friday and Saturday are both full training days.
const SCHEDULE: DayType[] = ['rest', 'train', 'climb', 'train', 'climb', 'train', 'train'];
const FRI = '2026-03-06';
const SAT = '2026-03-07';

const manual = ['push-up', 'pull-up', 'hollow-hold', 'squat', 'glute-bridge', 'pike-fold'].reduce((m, id) => markMastered(m, id, '2026-01-01'), {});
const input: PaceInput = { schedule: SCHEDULE, gear: ['bar'], climbDaySession: true, barOnClimbDays: false, goals: [], progress: computeProgress([], manual), logs: [], date: FRI };

/** Muscle groups a plan's hard work loads. */
const loaded = (items: { skillId: string; light?: boolean }[]) =>
  new Set(items.filter((i) => !i.light).flatMap((i) => getSkill(i.skillId).stress.filter((s) => RECOVERING.includes(s))));

describe('planAhead', () => {
  it('counts on today’s planned workout, so tomorrow rests what it trains', () => {
    const today = buildPlan(input);
    const tomorrow = planAhead(input)(SAT)!;
    expect(tomorrow.date).toBe(SAT);
    const rested = loaded(today.items);
    expect(rested.size).toBeGreaterThan(0);
    expect([...loaded(tomorrow.items)].some((s) => rested.has(s))).toBe(false);
    expect(tomorrow.notes.join(' ')).toMatch(/yesterday/);
  });

  it('starts from your saved workout once today’s is done, and has nothing before then', () => {
    const exercises = buildPlan(input).items.map((i) => ({ skillId: i.skillId, sets: i.sets, target: i.target, values: [i.target], felt: 'good' as const }));
    const log: WorkoutLog = { id: 'x', date: FRI, startedAt: 0, finishedAt: 0, day: 'train', exercises };
    const saved = { ...input, progress: computeProgress([log], manual), logs: [log] };
    const planOn = planAhead(saved);
    expect(planOn(SAT)).toEqual(buildPlan({ ...saved, date: SAT }));
    expect(planOn(FRI)).toBeUndefined();
    expect(planOn(addDays(FRI, -1))).toBeUndefined();
  });

  it('plans any day up to a year ahead, in any order', () => {
    const planOn = planAhead(input);
    const far = addDays(FRI, 365);
    expect(planOn(far)!.date).toBe(far);
    expect(planOn(SAT)).toEqual(planAhead(input)(SAT));
  });
});
