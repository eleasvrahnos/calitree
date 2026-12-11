import { describe, expect, it } from 'vitest';
import { addDays, daysBetween } from './dates';
import type { DayType, WorkoutLog } from './progress';
import { computeProgress, markMastered } from './progress';
import { type PaceInput, goalPace, sessionsPerWeek } from './pace';
import { type RoutineInput, buildPlan, gearOn, pullDaysPerWeek, sessionMinutes } from './routine';
import { type Gear, ancestorsOf, findSkill, getSkill } from './skills';
import { findDrill } from './drills';
import { startWorkout, toLog } from './workout';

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

  it('pushes the steps toward a goal you’re behind on, with longer training days only when they come up', () => {
    const goals = ['front-lever'];
    const tuck = (p: ReturnType<typeof plan>) => p.items.find((i) => i.skillId === 'tuck-front-lever')!;
    const sets = getSkill('tuck-front-lever').standard.sets;

    const usual = plan(FRI, { goals });
    expect(tuck(usual).sets).toBe(sets);

    const behind = plan(FRI, { goals, goalLevels: { 'front-lever': 1 } });
    expect(tuck(behind)).toMatchObject({ sets: sets + 1, reason: 'On the way to Front lever · catching up: extra set' });
    expect(tuck(behind).fast).toBeUndefined();
    expect(behind.notes.join(' ')).toMatch(/behind on Front lever.*5 minutes longer/);

    const far = plan(FRI, { goals, goalLevels: { 'front-lever': 2 } });
    expect(tuck(far)).toMatchObject({ sets: sets + 1, fast: true });
    expect(far.notes.join(' ')).toMatch(/10 minutes longer/);

    // No bar the day before climbing, so the session isn't longer.
    expect(plan(MON, { goals, goalLevels: { 'front-lever': 2 } }).notes.join(' ')).not.toMatch(/behind/);
  });

  it('saves faster targets with the workout, so replaying history gives the same targets', () => {
    const p = plan(FRI, { goals: ['front-lever'], goalLevels: { 'front-lever': 2 } });
    const active = startWorkout(p, 1);
    const workout = { ...active, exercises: active.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, done: true })) })) };
    const after = computeProgress([toLog(workout, 2)], manual);
    const tuck = getSkill('tuck-front-lever');
    expect(after.states[tuck.id].target).toBe(tuck.start + 2 * tuck.step);
  });
});

describe('goalPace', () => {
  const input: PaceInput = { schedule: SCHEDULE, gear: ['bar'], climbDaySession: true, barOnClimbDays: false, progress: computeProgress([], manual), date: MON };
  const pace = (by: string, extra: Partial<PaceInput> = {}) => goalPace({ ...input, ...extra }, 'front-lever', by);

  it('trains bar work once a week when the only free days are back to back, and more with bar skills after climbing', () => {
    expect(sessionsPerWeek(getSkill('tuck-front-lever'), input)).toBe(1);
    expect(sessionsPerWeek(getSkill('tuck-front-lever'), { ...input, barOnClimbDays: true })).toBe(3);
    expect(sessionsPerWeek(getSkill('front-split'), input)).toBe(7);
  });

  it('is on track with time to spare, pushes harder as the date gets closer, and warns when it’s out of reach', () => {
    const { status, level, usual } = pace('2035-01-01');
    expect({ status, level }).toEqual({ status: 'onTrack', level: 0 });
    expect(pace(usual!)).toMatchObject({ status: 'onTrack', level: 0 });

    const slightly = pace(addDays(MON, Math.floor(daysBetween(MON, usual!) * 0.9)));
    expect(slightly).toMatchObject({ status: 'behind', level: 1, usual });
    const pushed = slightly.pushed!;
    expect(pushed < usual!).toBe(true);
    expect(pace(pushed)).toMatchObject({ status: 'behind', level: 2 });
    expect(pace(addDays(pushed, -7))).toMatchObject({ status: 'outOfReach', level: 2, pushed });
  });

  it('learns from how fast your targets actually go up, and needs every step to fit your week', () => {
    const stalled: WorkoutLog[] = ['2026-02-06', '2026-02-13', '2026-02-20', '2026-02-27'].map((date, i) => ({
      id: `t${i}`,
      date,
      startedAt: i,
      finishedAt: i,
      day: 'train',
      exercises: [{ skillId: 'tuck-front-lever', sets: 3, target: 8, values: [8, 8, 8], felt: 'hard' }],
    }));
    const fresh = pace('2035-01-01').usual!;
    expect(pace('2035-01-01', { progress: computeProgress(stalled, manual) }).usual! > fresh).toBe(true);
    expect(pace('2035-01-01', { barOnClimbDays: true }).usual! < fresh).toBe(true);
    expect(pace('2035-01-01', { gear: [] })).toEqual({ status: 'unknown', level: 0 });
  });
});

describe('pullDaysPerWeek', () => {
  it('counts training days that are not before a climbing day', () => {
    expect(pullDaysPerWeek(SCHEDULE)).toBe(2); // Friday and Saturday
    expect(pullDaysPerWeek(['train', 'climb', 'train', 'climb', 'train', 'climb', 'rest'])).toBe(0);
  });
});
