import { addDays, daysBetween, formatDate } from './dates';
import { MASTERY_SESSIONS, type Progress, type WorkoutLog, isWorkout } from './progress';
import { type Plan, type PushLevel, type RoutineInput, buildPlan } from './routine';
import { SKILLS, type Skill, ancestorsOf, childrenOf, findSkill, getSkill } from './skills';

/**
 * Everything the daily plans use: your week, equipment, session options, goals, progress and workouts. `date` is today.
 * Estimates and plans ahead assume Normal sessions, so Advanced ones put you ahead of them.
 */
export type PaceInput = Omit<RoutineInput, 'goalLevels' | 'advanced'>;

/** Sessions per step of the target before you've trained a skill's steps: about two of every three sessions go up. */
const SESSIONS_PER_STEP = 1.5;
/** How many sessions of that guess are blended with your own pace, so a few sessions don't swing the estimate. */
const PRIOR_SESSIONS = 6;
/** Faster targets move a step further after good sessions, but bigger jumps get missed more often. */
const FAST_SPEEDUP = 1.5;
/** Further behind than this (estimate over time left) and targets also rise faster. */
const FAR_BEHIND = 1.25;
/** How far ahead estimates look. */
export const HORIZON_YEARS = 20;
/** Days in a row with nothing to train before giving up: your week repeats, so nothing would change. */
const STUCK_DAYS = 14;

/** When each skill you haven't mastered would likely get mastered, or null if it doesn't come up. */
export type Estimates = Record<string, string | null>;

export type PaceStatus = 'done' | 'onTrack' | 'behind' | 'outOfReach' | 'unknown';

export interface GoalPace {
  status: PaceStatus;
  /** How much harder the goal's steps get. */
  level: PushLevel;
  /** When you'd likely get there at the usual pace. */
  usual?: string;
  /** When you'd likely get there with faster targets. */
  pushed?: string;
}

/**
 * Sessions per step on the way to a skill: how fast the targets of the steps you're on have actually gone up, blended
 * with the usual guess.
 */
function sessionsPerStep(path: Iterable<string>, progress: Progress): number {
  let sessions = PRIOR_SESSIONS;
  let steps = PRIOR_SESSIONS / SESSIONS_PER_STEP;
  for (const id of path) {
    const st = progress.states[id];
    if (st.mastered || !st.sessions) continue;
    const skill = getSkill(id);
    sessions += st.sessions - st.streak;
    steps += Math.max(0, (st.target - skill.start) / skill.step);
  }
  return Math.min(4, Math.max(0.5, sessions / steps));
}

/** Sessions still needed for a skill: to step its target up to the standard, then to meet the standard enough times in a row. */
interface Remaining {
  steps: number;
  standard: number;
  perStep: number;
}

/** One day of playing the plans forward: its plan, and the skills doing it would master. */
interface PlayedDay {
  plan: Plan;
  mastered: string[];
}

/**
 * Plays the daily plans forward from today, without end, as if you did every workout as planned. Each session a skill
 * comes up moves its target along at your usual pace (faster with faster targets), and the standard then has to be met
 * in enough sessions in a row. Starts tomorrow once today's workout is saved. `goalLevels` pushes goals like a date
 * you're behind on.
 */
function* playForward(input: PaceInput, goalLevels: Record<string, PushLevel>): Generator<PlayedDay, never> {
  const states = { ...input.progress.states };
  const status = { ...input.progress.status };
  const progress: Progress = { states, status };
  const remaining = new Map<string, Remaining>();
  const remainingFor = (skill: Skill): Remaining => {
    let r = remaining.get(skill.id);
    if (!r) {
      const st = states[skill.id];
      const perStep = sessionsPerStep([skill.id, ...ancestorsOf(skill.id)], input.progress);
      const steps = Math.ceil(Math.max(0, skill.standard.value - st.target) / skill.step);
      r = { steps: steps * perStep, standard: Math.max(0, MASTERY_SESSIONS - st.streak), perStep };
      remaining.set(skill.id, r);
    }
    return r;
  };
  let logs = input.logs;
  // Once today's workout is saved, the next one is tomorrow. A max test logged on its own isn't a workout.
  let date = logs.some((l) => l.date === input.date && isWorkout(l)) ? addDays(input.date, 1) : input.date;
  while (true) {
    const plan = buildPlan({ ...input, date, goalLevels, progress, logs });
    const mastered: string[] = [];
    for (const item of plan.items) {
      // A step mastered earlier in this loop, as part of a skill that builds on it, is done.
      if (item.light || status[item.skillId] === 'mastered') continue;
      const skill = getSkill(item.skillId);
      const r = remainingFor(skill);
      if (r.steps > 0) r.steps = Math.max(0, r.steps - (item.fast ? FAST_SPEEDUP : 1));
      else r.standard--;
      const done = r.steps === 0 && r.standard <= 0;
      const st = states[skill.id];
      states[skill.id] = {
        ...st,
        target: Math.max(st.target, skill.standard.value - Math.ceil(r.steps / r.perStep) * skill.step),
        streak: MASTERY_SESSIONS - Math.max(0, r.standard),
        sessions: st.sessions + 1,
        lastDate: date,
        mastered: done,
        masteredOn: done ? date : undefined,
      };
      if (!done) continue;
      // As in computeProgress, mastering a skill also masters the steps before it that aren't yet, like ones added to
      // the tree after you started it.
      const newly = [skill.id, ...[...ancestorsOf(skill.id)].filter((id) => status[id] !== 'mastered')];
      for (const id of newly) {
        status[id] = 'mastered';
        if (id !== skill.id) states[id] = { ...states[id], mastered: true, masteredOn: date, target: getSkill(id).standard.value };
        mastered.push(id);
      }
      for (const id of newly) {
        for (const c of childrenOf(id)) {
          if (status[c.id] === 'locked' && c.requires.every((r) => status[r] === 'mastered')) status[c.id] = 'unlocked';
        }
      }
    }
    yield { plan, mastered };
    const log: WorkoutLog = {
      id: date,
      date,
      startedAt: 0,
      finishedAt: 0,
      day: plan.day,
      exercises: plan.items.map((i) => ({ skillId: i.skillId, sets: i.sets, target: i.target, values: [i.target], felt: 'good', light: i.light })),
    };
    logs = [log];
    date = addDays(date, 1);
  }
}

/**
 * When each skill gets mastered, playing the daily plans forward (see `playForward`). With `until`, it stops once that
 * skill is mastered.
 */
export function estimate(input: PaceInput, goalLevels: Record<string, PushLevel> = {}, until?: string): Estimates {
  const out: Estimates = Object.fromEntries(SKILLS.filter((s) => input.progress.status[s.id] !== 'mastered').map((s) => [s.id, null]));
  let open = Object.keys(out).length;
  if (!open) return out;
  // One-off changes to single dates can make a stretch of days look idle, so only count idle days after them.
  const lastChange = [...Object.keys(input.dayChanges ?? {}), ...Object.keys(input.gearChanges ?? {})].sort().at(-1) ?? '';
  const end = addDays(input.date, HORIZON_YEARS * 365);
  let idle = 0;
  for (const { plan, mastered } of playForward(input, goalLevels)) {
    for (const id of mastered) out[id] = plan.date;
    open -= mastered.length;
    idle = plan.items.some((i) => !i.light) || plan.date <= lastChange ? 0 : idle + 1;
    if (open <= 0 || idle >= STUCK_DAYS || (until && out[until]) || addDays(plan.date, 1) >= end) break;
  }
  return out;
}

/**
 * The plan for a day from today on, as if you did every workout before it as planned (see `playForward`), so rest days
 * and which skills come up match what you'd get. Days are played forward as they're asked for and kept, so later days
 * only play the days in between. Nothing for days before today, or for today once its workout is saved.
 */
export function planAhead(input: PaceInput, goalLevels: Record<string, PushLevel> = {}): (date: string) => Plan | undefined {
  const days = playForward(input, goalLevels);
  const plans = new Map<string, Plan>();
  let last = '';
  return (date) => {
    while (last < date) {
      const { plan } = days.next().value;
      plans.set(plan.date, plan);
      last = plan.date;
    }
    return plans.get(date);
  };
}

/**
 * Whether you'll reach a goal by a date at the usual pace. A little behind and its steps get an extra set (level 1);
 * further behind, or out of reach even with faster targets, and they also get faster targets (level 2). Pass the usual
 * estimates if you already have them.
 */
export function goalPace(input: PaceInput, goalId: string, by: string, usual?: Estimates): GoalPace {
  if (input.progress.status[goalId] === 'mastered') return { status: 'done', level: 0 };
  const at = (usual ?? estimate(input, {}, goalId))[goalId];
  if (!at) return { status: 'unknown', level: 0 };
  if (at <= by) return { status: 'onTrack', level: 0, usual: at };
  const fast = estimate(input, { [goalId]: 2 }, goalId)[goalId];
  const pushed = fast && fast < at ? fast : at;
  if (pushed > by) return { status: 'outOfReach', level: 2, usual: at, pushed };
  const left = daysBetween(input.date, by);
  return { status: 'behind', level: daysBetween(input.date, at) <= left * FAR_BEHIND ? 1 : 2, usual: at, pushed };
}

/** The pace of every goal with a date. */
export function goalPaces(input: PaceInput, dates: Record<string, string>, usual: Estimates = estimate(input)): Record<string, GoalPace> {
  return Object.fromEntries(input.goals.filter((g) => dates[g] && findSkill(g)).map((g) => [g, goalPace(input, g, dates[g], usual)]));
}

/** One line about a goal's pace, like "On track: about Jun 14, 2027 at this pace." */
export function describePace(pace: GoalPace): string {
  switch (pace.status) {
    case 'done':
      return 'Done!';
    case 'onTrack':
      return `On track: about ${formatDate(pace.usual!)} at this pace.`;
    case 'behind':
      return `Behind: about ${formatDate(pace.usual!)} at the usual pace, so its steps get an extra set${pace.level === 2 ? ' and bigger jumps' : ''}, and training days run a little longer.`;
    case 'outOfReach':
      return `Out of reach: even with extra sets and bigger jumps, about ${formatDate(pace.pushed!)} is more realistic. Workouts push as hard as they can.`;
    case 'unknown':
      return CANT_ESTIMATE;
  }
}

export const CANT_ESTIMATE = `Can’t estimate: a step needs equipment you don’t have or days your week doesn’t give it, or it’s more than ${HORIZON_YEARS} years away.`;
