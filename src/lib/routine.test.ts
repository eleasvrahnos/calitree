import { describe, expect, it } from 'vitest';
import { addDays, daysBetween } from './dates';
import type { DayType, WorkoutLog } from './progress';
import { computeProgress, markMastered } from './progress';
import { type PaceInput, estimate, goalPace } from './pace';
import { ADVANCED_MINUTES, PRE_CLIMB_PULLS, RECOVERING, RETEST_DAYS, type RoutineInput, buildPlan, canGoAdvanced, dayTypeShown, gearOn, sessionMinutes } from './routine';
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
  it('keeps the day before climbing to one pulling or grip exercise', () => {
    const p = plan(MON, { goals: ['front-lever'] });
    expect(p.day).toBe('train');
    expect(skills(p).filter((s) => s.stress.includes('pull') || s.stress.includes('grip'))).toHaveLength(PRE_CLIMB_PULLS);
    expect(p.notes.join(' ')).toMatch(/climb tomorrow, so only one pulling or grip exercise/);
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
    expect(easy?.reason).toMatch(/^You trained pushing yesterday, so these are easy sets of a skill you’ve mastered/);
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

    // The first dip-bar step on the way to a rings-dip goal comes up after climbing only when the gym has dip bars.
    const goals = ['rings-dip'];
    const ids = (p: ReturnType<typeof plan>) => p.items.map((i) => i.skillId);
    expect(ids(plan(TUE, { goals, gymGear: ['dipBars', 'rings'] }))).toContain('support-hold');
    expect(ids(plan(TUE, { goals }))).not.toContain('support-hold');
    expect(ids(plan(FRI, { goals }))).not.toContain('support-hold');
    expect(ids(plan(FRI, { goals, gearChanges: { [FRI]: ['bar', 'dipBars'] } }))).toContain('support-hold');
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

  it('doesn’t rest the day after the short session after climbing, but does after a max test that day', () => {
    const wed = addDays(TUE, 1);
    const pushUps = (testOnly: boolean): WorkoutLog => ({
      id: 'tue',
      date: TUE,
      startedAt: 1,
      finishedAt: 2,
      day: 'climb',
      ...(testOnly ? { testOnly } : {}),
      exercises: [{ skillId: 'push-up', sets: 3, target: 15, values: [15, 15, 15], felt: 'good', ...(testOnly ? { test: true } : {}) }],
    });
    expect(plan(wed, { logs: [pushUps(false)] }).notes.join(' ')).not.toMatch(/yesterday/);
    expect(plan(wed, { logs: [pushUps(true)] }).notes.join(' ')).toMatch(/trained pushing yesterday/);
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

  it('shows past days as their change, then as their logged workout, then as the usual week', () => {
    const week = { schedule: SCHEDULE };
    const log = (day: DayType, testOnly?: boolean): WorkoutLog => ({ id: day, date: SUN, startedAt: 0, finishedAt: 0, day, exercises: [], ...(testOnly ? { testOnly } : {}) });
    // Sunday is usually a rest day; climbing was logged after the change behind it was dropped.
    expect(dayTypeShown(week, [log('climb')], SUN)).toBe('climb');
    expect(dayTypeShown({ ...week, dayChanges: { [SUN]: 'train' } }, [log('climb')], SUN)).toBe('train');
    expect(dayTypeShown(week, [log('climb', true)], SUN)).toBe('rest');
    expect(dayTypeShown(week, [], SUN)).toBe('rest');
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

  it('leaves areas the session already stretches out of the cool-down, for areas it worked instead', () => {
    // With the kneeling hip flexor stretch mastered, the session works on the couch stretch for the front split.
    const progress = computeProgress([], markMastered(manual, 'hip-flexor-stretch', '2026-01-01'));
    for (const d of [MON, TUE]) {
      const p = plan(d, { goals: ['front-split'], progress });
      expect(p.items.map((i) => i.skillId), d).toContain('couch-stretch');
      expect(p.cooldown.map((c) => c.skillId), d).not.toContain('hip-flexor-stretch');
      expect(p.cooldown, d).toHaveLength(4);
    }
  });

  it('explains every warm-up, shoulder-care and cool-down drill it plans', () => {
    const plans = [MON, TUE, FRI, SAT, SUN].flatMap((d) => [plan(d), plan(d, { climbDaySession: false })]);
    const drills = plans.flatMap((p) => [...p.warmup, ...p.finisher, ...p.cooldown]);
    expect(drills.length).toBeGreaterThan(0);
    for (const d of drills) expect(d.skillId ? findSkill(d.skillId) : findDrill(d.drillId ?? ''), d.name).toBeDefined();
  });

  it('changes shoulder care from day to day, and fits the forearm or wrist drill to the session', () => {
    const care = (p: ReturnType<typeof plan>) => p.finisher.map((d) => d.drillId);
    expect(care(plan(FRI)).slice(0, 2)).not.toEqual(care(plan(SAT)).slice(0, 2));
    // Even a session on the same weekday every week goes through all the shoulder drills, counting ones in the warm-up.
    const shoulder = ['ytw', 'external-rotation', 'scap-push-up', 'wall-slide', 'prone-swimmer'];
    const fridays = Array.from({ length: 5 }, (_, i) => plan(addDays(FRI, 7 * i)));
    const weekly = new Set(fridays.flatMap((p) => [...p.warmup.map((d) => d.drillId), ...care(p).slice(0, 2)]));
    expect(shoulder.filter((id) => !weekly.has(id))).toEqual([]);
    expect(care(plan(TUE)).at(-1)).toBe('forearm-extensor-stretch'); // after climbing
    expect(care(plan(MON)).at(-1)).toBe('wrist-push-up'); // hand balancing, and no pulling in this session
  });

  it('doesn’t repeat a warm-up drill in shoulder care', () => {
    for (let i = 0; i < 14; i++) {
      const p = plan(addDays(MON, i));
      const warmup = new Set(p.warmup.map((d) => d.drillId));
      expect(p.finisher.filter((d) => warmup.has(d.drillId)).map((d) => d.drillId), p.date).toEqual([]);
      if (p.finisher.length) expect(p.finisher, p.date).toHaveLength(3);
    }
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

    // No bar that day, so no step toward the goal can come up and the session isn't longer.
    expect(plan(FRI, { goals, goalLevels: { 'front-lever': 2 }, gearChanges: { [FRI]: [] } }).notes.join(' ')).not.toMatch(/behind/);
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

describe('Advanced sessions', () => {
  /** What a plan's hard work loads, so tomorrow rests it. */
  const rested = (p: ReturnType<typeof plan>) =>
    [...new Set(p.items.filter((i) => !i.light).flatMap((i) => getSkill(i.skillId).stress.filter((s) => RECOVERING.includes(s))))].sort();
  const maxTest = (date: string, skillId: string, value: number): WorkoutLog => ({
    id: `t${date}`,
    date,
    startedAt: 0,
    finishedAt: 0,
    day: 'train',
    testOnly: true,
    exercises: [{ skillId, sets: 1, target: value, values: [value], felt: 'good', test: true }],
  });

  it('adds a max test before the strength work and one more exercise, without changing what rests tomorrow', () => {
    const normal = plan(FRI);
    const advanced = plan(FRI, { advanced: true });
    expect(advanced.advanced).toBe(true);
    expect(advanced.minutes).toBeGreaterThan(normal.minutes);
    expect(advanced.minutes - normal.minutes).toBeLessThanOrEqual(ADVANCED_MINUTES);

    // The squat is lower down its rank ladder than the push-up or anything else the session trains, so it gets tested.
    const test = advanced.items.find((i) => i.test)!;
    expect(test).toMatchObject({ skillId: 'squat', sets: 1, target: 25, rankUpAt: 35 });
    const firstStrength = advanced.items.findIndex((i) => i.role === 'strength' && !i.test);
    expect(advanced.items.indexOf(test)).toBeLessThan(firstStrength);

    const added = advanced.items.filter((i) => !i.test && !normal.items.some((n) => n.skillId === i.skillId));
    expect(added).toHaveLength(1);
    expect(added[0].reason).toMatch(/Advanced: one more exercise/);
    expect(rested(advanced)).toEqual(rested(normal));
  });

  it('only changes regular training days', () => {
    for (const d of [MON, TUE, SUN]) {
      expect(canGoAdvanced({ schedule: SCHEDULE }, d), d).toBe(false);
      expect(plan(d, { advanced: true }), d).toEqual(plan(d));
    }
    expect(canGoAdvanced({ schedule: SCHEDULE }, FRI)).toBe(true);
  });

  it('tests a different skill when one was tested in the last three weeks', () => {
    const testedOn = (date: string) => plan(FRI, { advanced: true, logs: [maxTest(date, 'squat', 25)] }).items.find((i) => i.test)!.skillId;
    expect(testedOn(addDays(FRI, -7))).not.toBe('squat');
    expect(testedOn(addDays(FRI, -RETEST_DAYS))).toBe('squat');
  });

  it('adds an extra set instead when no exercise fits, but not to goal steps that already have one, and stops at an hour', () => {
    const goals = ['front-lever'];
    const goalLevels = { 'front-lever': 2 as const };
    const behind = plan(FRI, { goals, goalLevels });
    const both = plan(FRI, { goals, goalLevels, advanced: true });
    expect(both.minutes - behind.minutes).toBeLessThanOrEqual(60 - sessionMinutes({ schedule: SCHEDULE }, FRI) - 10);
    expect(both.items.some((i) => i.reason.includes('Advanced: one more exercise'))).toBe(false);
    const extra = both.items.filter((i) => i.reason.includes('Advanced: extra set'));
    expect(extra.length).toBeGreaterThan(0);
    for (const i of extra) expect(i.sets).toBe(behind.items.find((n) => n.skillId === i.skillId)!.sets + 1);
    const tuck = both.items.find((i) => i.skillId === 'tuck-front-lever')!;
    expect(tuck.sets).toBe(getSkill('tuck-front-lever').standard.sets + 1);
  });

  it('saves the max test with the workout so it only counts toward your rank', () => {
    const active = startWorkout(plan(FRI, { advanced: true }), 1);
    const workout = {
      ...active,
      exercises: active.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ value: e.test ? 20 : s.value, done: true })) })),
    };
    const before = computeProgress([], manual).states.squat;
    const after = computeProgress([toLog(workout, 2)], manual).states.squat;
    expect(after).toEqual({ ...before, best: 20, rankBest: 20, lastTest: FRI });
  });
});

describe('estimate', () => {
  const input: PaceInput = { schedule: SCHEDULE, gear: ['bar'], climbDaySession: true, barOnClimbDays: false, goals: [], progress: computeProgress([], manual), logs: [], date: MON };

  it('dates every skill from the daily plans, sooner as a goal or with bar skills after climbing', () => {
    const usual = estimate(input);
    const tuck = usual['tuck-front-lever']!;
    expect(usual['push-up']).toBeUndefined();
    expect(tuck > MON).toBe(true);
    expect(usual['front-lever']! > tuck).toBe(true);
    expect(estimate({ ...input, goals: ['tuck-front-lever'] })['tuck-front-lever']! < tuck).toBe(true);
    expect(estimate({ ...input, barOnClimbDays: true })['tuck-front-lever']! < tuck).toBe(true);
    // Rings aren't in your equipment, so ring skills never come up.
    expect(usual['rings-dip']).toBeNull();
  });

  it('counts the steps before a skill as mastered once the plans master it, even steps added after you started it', () => {
    const dips = ['2026-02-24', '2026-02-26'].map(
      (date, i): WorkoutLog => ({
        id: `d${i}`,
        date,
        startedAt: i,
        finishedAt: i,
        day: 'train',
        exercises: [{ skillId: 'dip', sets: 3, target: 10, values: [10, 10, 10], felt: 'good' }],
      }),
    );
    const dates = estimate({ ...input, gear: ['bar', 'dipBars'], progress: computeProgress(dips, manual), logs: dips });
    expect(dates['support-hold']! <= dates.dip!).toBe(true);
    expect(dates['negative-dip']! <= dates.dip!).toBe(true);
  });

  it('starts tomorrow once today’s workout is saved, and follows one-off changes to single days', () => {
    // Saturday is a pulling day, so saving today's workout pushes the goal back.
    const goal = { ...input, goals: ['tuck-front-lever'], date: SAT };
    const next = estimate(goal)['tuck-front-lever']!;
    const today: WorkoutLog = { id: 'x', date: SAT, startedAt: 0, finishedAt: 0, day: 'train', exercises: [] };
    expect(estimate({ ...goal, logs: [today] })['tuck-front-lever']! > next).toBe(true);
    // A max test logged on its own isn't today's workout.
    expect(estimate({ ...goal, logs: [{ ...today, testOnly: true }] })['tuck-front-lever']).toBe(next);
    const restDays = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [addDays(SAT, i), 'rest' as DayType]));
    expect(daysBetween(next, estimate({ ...goal, dayChanges: restDays })['tuck-front-lever']!)).toBeGreaterThan(7);
  });
});

describe('goalPace', () => {
  const input: PaceInput = { schedule: SCHEDULE, gear: ['bar'], climbDaySession: true, barOnClimbDays: false, goals: ['front-lever'], progress: computeProgress([], manual), logs: [], date: MON };
  const pace = (by: string, extra: Partial<PaceInput> = {}) => goalPace({ ...input, ...extra }, 'front-lever', by);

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
    // Bar work after climbing changes which days pulling comes up, so the date follows it.
    expect(pace('2035-01-01', { barOnClimbDays: true }).usual).not.toBe(fresh);
    expect(pace('2035-01-01', { gear: [] })).toEqual({ status: 'unknown', level: 0 });
  });
});
