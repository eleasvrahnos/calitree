import { describe, expect, it } from 'vitest';
import type { DayType, WorkoutLog } from './progress';
import { computeProgress, markMastered } from './progress';
import { type RoutineInput, buildPlan, gearOn, pullDaysPerWeek, sessionMinutes } from './routine';
import { type Gear, ancestorsOf, findSkill, getSkill } from './skills';
import { findDrill } from './drills';

// 2026-03-02 is a Monday. Climbing on Tuesday and Thursday.
const SCHEDULE: DayType[] = ['rest', 'train', 'climb', 'train', 'climb', 'train', 'train'];
const MON = '2026-03-02';
const TUE = '2026-03-03';
const FRI = '2026-03-06';
const SAT = '2026-03-07';
const SUN = '2026-03-08';

/** An intermediate climber: push-ups, pull-ups, planks, squats and the basics mastered. */
const manual = ['push-up', 'pull-up', 'hollow-hold', 'squat', 'glute-bridge', 'pike-fold', 'deep-squat-hold', 'arch-hold'].reduce(
  (m, id) => markMastered(m, id, '2026-01-01'),
  {},
);

function plan(date: string, extra: Partial<RoutineInput> = {}) {
  const logs = extra.logs ?? [];
  return buildPlan({
    date,
    schedule: SCHEDULE,
    gear: ['bar'],
    climbDaySession: true,
    barOnClimbDays: false,
    goals: [],
    progress: computeProgress(logs, manual),
    logs,
    ...extra,
  });
}

const skills = (p: ReturnType<typeof plan>) => p.items.map((i) => getSkill(i.skillId));
const loads = (p: ReturnType<typeof plan>, stress: string) => skills(p).some((s) => s.stress.includes(stress as never));

describe('buildPlan', () => {
  it('skips pulling and grip the day before climbing', () => {
    const p = plan(MON);
    expect(p.day).toBe('train');
    expect(loads(p, 'pull') || loads(p, 'grip')).toBe(false);
    expect(p.notes.join(' ')).toMatch(/climb tomorrow/);
  });

  it('gives climbing days a short pushing and mobility session without pulling', () => {
    const p = plan(TUE);
    expect(p.title).toBe('After climbing');
    expect(loads(p, 'push')).toBe(true);
    expect(loads(p, 'pull') || loads(p, 'grip')).toBe(false);
    expect(skills(p).some((s) => s.branch === 'mobility')).toBe(true);
    expect(plan(TUE, { climbDaySession: false }).items).toEqual([]);
  });

  it('falls back to easy pushing after climbing when pushing was trained the day before', () => {
    const mon = plan(MON);
    const log: WorkoutLog = {
      id: 'mon',
      date: MON,
      startedAt: 1,
      finishedAt: 2,
      day: 'train',
      exercises: mon.items.map((i) => ({ skillId: i.skillId, sets: i.sets, target: i.target, values: Array(i.sets).fill(i.target), felt: 'good' })),
    };
    expect(loads(mon, 'push')).toBe(true);
    const tue = plan(TUE, { logs: [log] });
    const easy = tue.items.find((i) => i.light);
    expect(easy?.skillId).toBe('push-up');
    expect(tue.items.filter((i) => !i.light).every((i) => !getSkill(i.skillId).stress.includes('push'))).toBe(true);
  });

  it('allows one bar skill after climbing when turned on, with enough sets to count toward mastery', () => {
    const p = plan(TUE, { barOnClimbDays: true });
    expect(skills(p).filter((s) => s.stress.includes('pull'))).toHaveLength(1);
    const bar = p.items.find((i) => getSkill(i.skillId).stress.includes('pull'))!;
    expect(bar.sets).toBe(getSkill(bar.skillId).standard.sets);
  });

  it('works toward a goal when pulling is allowed', () => {
    const p = plan(FRI, { goals: ['front-lever'] });
    expect(p.items.map((i) => i.skillId)).toContain('tuck-front-lever');
    expect(p.items.find((i) => i.skillId === 'tuck-front-lever')!.reason).toBe('On the way to Front lever');
  });

  it('only plans skills you have the equipment for', () => {
    expect(skills(plan(FRI, { goals: ['front-lever'] })).some((s) => s.gear.includes('bar'))).toBe(true);
    for (const d of [MON, TUE, FRI, SAT, SUN]) {
      expect(skills(plan(d, { goals: ['front-lever'], gear: [] })).filter((s) => s.gear.length > 0), d).toEqual([]);
    }
  });

  it('adds your gym’s equipment on climbing days and follows one-day equipment changes', () => {
    const week = { schedule: SCHEDULE, gear: ['bar'] as Gear[], gymGear: ['rings', 'dipBars'] as Gear[] };
    expect(gearOn(week, MON)).toEqual(['bar']);
    expect(gearOn(week, TUE)).toEqual(['bar', 'dipBars', 'rings']);
    expect(gearOn({ ...week, dayChanges: { [MON]: 'climb' } }, MON)).toEqual(['bar', 'dipBars', 'rings']);
    expect(gearOn({ ...week, gearChanges: { [TUE]: ['rings'] } }, TUE)).toEqual(['rings']);
    expect(gearOn({ ...week, gearChanges: { [TUE]: [] } }, TUE)).toEqual([]);

    // Dips on the way to a rings-dip goal come up after climbing only when the gym has dip bars.
    const goals = ['rings-dip'];
    const ids = (p: ReturnType<typeof plan>) => p.items.map((i) => i.skillId);
    expect(ids(plan(TUE, { goals, gymGear: ['dipBars', 'rings'] }))).toContain('dip');
    expect(ids(plan(TUE, { goals }))).not.toContain('dip');
    expect(ids(plan(FRI, { goals }))).not.toContain('dip');
    expect(ids(plan(FRI, { goals, gearChanges: { [FRI]: ['bar', 'dipBars'] } }))).toContain('dip');
  });

  it('rests whatever was trained yesterday', () => {
    const fri = plan(FRI);
    const log: WorkoutLog = {
      id: 'fri',
      date: FRI,
      startedAt: 1,
      finishedAt: 2,
      day: 'train',
      exercises: fri.items.map((i) => ({ skillId: i.skillId, sets: i.sets, target: i.target, values: Array(i.sets).fill(i.target), felt: 'good' })),
    };
    const trained = new Set(skills(fri).flatMap((s) => s.stress.filter((x) => ['push', 'pull', 'core', 'legs'].includes(x))));
    const sat = plan(SAT, { logs: [log] });
    for (const s of skills(sat)) expect(s.stress.filter((x) => trained.has(x)), s.id).toEqual([]);
  });

  it('keeps each day close to its session length, lighter before climbing', () => {
    const week = [MON, TUE, '2026-03-04', '2026-03-05', FRI, SAT, SUN];
    for (const d of week) expect(plan(d).minutes, d).toBeLessThanOrEqual(sessionMinutes({ schedule: SCHEDULE }, d) + 5);
    expect(sessionMinutes({ schedule: SCHEDULE }, MON)).toBeLessThan(sessionMinutes({ schedule: SCHEDULE }, FRI));
  });

  it('follows a one-off change, like climbing Wednesday instead of Tuesday', () => {
    const WED = '2026-03-04';
    const dayChanges = { [TUE]: 'train', [WED]: 'climb' } as const;
    const mon = plan(MON, { dayChanges });
    expect(mon.preClimb).toBe(false);
    expect(mon.notes.join(' ')).not.toMatch(/climb tomorrow/);
    expect(sessionMinutes({ schedule: SCHEDULE, dayChanges }, MON)).toBe(sessionMinutes({ schedule: SCHEDULE }, FRI));

    const tue = plan(TUE, { dayChanges });
    expect(tue.day).toBe('train');
    expect(loads(tue, 'pull') || loads(tue, 'grip')).toBe(false);
    expect(tue.notes.join(' ')).toMatch(/climb tomorrow/);

    expect(plan(WED, { dayChanges }).title).toBe('After climbing');
    expect(plan('2026-03-11', { dayChanges }).day).toBe('train'); // the next Wednesday is back to normal
  });

  it('keeps rest days to mobility and handstand practice', () => {
    const p = plan(SUN);
    expect(p.title).toBe('Rest day');
    for (const s of skills(p)) expect(s.stress.every((x) => x === 'wrist'), s.id).toBe(true);
  });

  it('stretches in every training session and ends with a cool-down it does not repeat', () => {
    for (const d of [MON, FRI, SAT]) {
      const p = plan(d);
      expect(skills(p).some((s) => s.branch === 'mobility'), d).toBe(true);
      expect(p.cooldown.length, d).toBeGreaterThan(0);
      const used = new Set(p.items.map((i) => i.skillId));
      for (const c of p.cooldown) if (c.skillId) expect(used.has(c.skillId), c.skillId).toBe(false);
    }
  });

  it('gives a cool-down after climbing even without the after-climbing session', () => {
    const p = plan(TUE, { climbDaySession: false });
    expect(p.items).toEqual([]);
    expect(p.cooldown.map((d) => d.skillId)).toContain('forearm-stretch');
  });

  it('explains every warm-up, shoulder-care and cool-down drill it plans', () => {
    const plans = [MON, TUE, FRI, SAT, SUN].flatMap((d) => [plan(d), plan(d, { climbDaySession: false })]);
    const drills = plans.flatMap((p) => [...p.warmup, ...p.finisher, ...p.cooldown]);
    expect(drills.length).toBeGreaterThan(0);
    for (const d of drills) expect(d.skillId ? findSkill(d.skillId) : findDrill(d.drillId ?? ''), d.name).toBeDefined();
  });

  it('works toward a flexibility goal in the session and the cool-down', () => {
    const p = plan(MON, { goals: ['front-split'] });
    const path = ancestorsOf('front-split');
    const stretch = p.items.find((i) => getSkill(i.skillId).branch === 'mobility')!;
    expect(path.has(stretch.skillId)).toBe(true);
    expect(stretch.reason).toBe('On the way to Front split');
    expect(path.has(p.cooldown[0].skillId!)).toBe(true);
  });
});

describe('pullDaysPerWeek', () => {
  it('counts training days that are not before a climbing day', () => {
    expect(pullDaysPerWeek(SCHEDULE)).toBe(2); // Friday and Saturday
    expect(pullDaysPerWeek(['train', 'climb', 'train', 'climb', 'train', 'climb', 'rest'])).toBe(0);
  });
});
