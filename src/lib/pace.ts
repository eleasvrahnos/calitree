import { addDays, daysBetween, formatMonth } from './dates';
import { MASTERY_SESSIONS, type Progress, type SkillState } from './progress';
import { type PushLevel, RECOVERING, type Week, dayTypeOn, gearOn, isPreClimb } from './routine';
import { type Skill, ancestorsOf, findSkill, getSkill, hasGear } from './skills';

/** Everything needed to estimate when you'll reach a goal: your usual week, your session options and your progress. */
export interface PaceInput extends Week {
  /** Today. */
  date: string;
  climbDaySession: boolean;
  barOnClimbDays: boolean;
  progress: Progress;
}

/** Sessions per step of the target before you've trained the goal's steps: about two of every three sessions go up. */
const SESSIONS_PER_STEP = 1.5;
/** How many sessions of that guess are blended with your own pace, so a few sessions don't swing the estimate. */
const PRIOR_SESSIONS = 6;
/** Faster targets move a step further after good sessions, but bigger jumps get missed more often. */
const FAST_SPEEDUP = 1.5;
/** Further behind than this (estimate over time left) and targets also rise faster. */
const FAR_BEHIND = 1.25;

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

/** Whether the plans can give a skill on a date of your usual week. Mirrors the day plans in routine.ts. */
function canTrainOn(skill: Skill, input: PaceInput, week: Week, date: string): boolean {
  if (!hasGear(skill, gearOn(week, date))) return false;
  const pulls = skill.stress.some((s) => s === 'pull' || s === 'grip');
  const day = dayTypeOn(week, date);
  if (day === 'train') return !(pulls && isPreClimb(week, date));
  if (day === 'rest') return skill.branch === 'mobility' || (skill.branch === 'balance' && skill.stress.every((s) => s === 'wrist'));
  if (!input.climbDaySession) return false;
  if (skill.branch === 'pull') return input.barOnClimbDays;
  return !pulls && (skill.branch === 'push' || skill.branch === 'mobility' || (skill.branch === 'balance' && skill.stress.includes('push')));
}

/**
 * How many sessions a week your usual week gives a skill: every day it's allowed, except the day after a hard session
 * where it needs one. One-off changes to single dates are left out.
 */
export function sessionsPerWeek(skill: Skill, input: PaceInput): number {
  const week: Week = { schedule: input.schedule, gear: input.gear, gymGear: input.gymGear };
  const sunday = '2024-01-07';
  const allowed = Array.from({ length: 7 }, (_, i) => canTrainOn(skill, input, week, addDays(sunday, i)));
  const rests = skill.stress.some((s) => RECOVERING.includes(s));
  // Run it for five weeks and count the last four, so a session late in the week can block one early in the next.
  let count = 0;
  let yesterday = false;
  for (let i = 0; i < 35; i++) {
    const today: boolean = allowed[i % 7] && !(rests && yesterday);
    if (today && i >= 7) count++;
    yesterday = today;
  }
  return count / 4;
}

/**
 * Sessions per step on the way to a goal: how fast the targets of the steps you're on have actually gone up, blended
 * with the usual guess.
 */
function sessionsPerStep(path: string[], progress: Progress): number {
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

/** Sessions until a skill is mastered: steps up to the standard, then the standard in enough sessions in a row. */
function sessionsLeft(skill: Skill, st: SkillState, perStep: number): number {
  const steps = Math.ceil(Math.max(0, skill.standard.value - st.target) / skill.step);
  return steps * perStep + Math.max(0, MASTERY_SESSIONS - st.streak);
}

/**
 * Weeks until a goal is mastered: the slowest chain of steps leading to it. Steps in different chains (like pull-ups
 * and the hollow hold before the tuck front lever) are trained side by side. Infinity if a step never comes up.
 */
function weeksTo(goalId: string, input: PaceInput, perStep: number): number {
  const memo = new Map<string, number>();
  const visit = (id: string): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const skill = getSkill(id);
    const st = input.progress.states[id];
    let weeks = 0;
    if (!st.mastered) {
      const perWeek = sessionsPerWeek(skill, input);
      weeks = Math.max(0, ...skill.requires.map(visit)) + (perWeek > 0 ? sessionsLeft(skill, st, perStep) / perWeek : Infinity);
    }
    memo.set(id, weeks);
    return weeks;
  };
  return visit(goalId);
}

const weeksFrom = (date: string, weeks: number) => addDays(date, Math.ceil(weeks * 7));

/**
 * Whether you'll reach a goal by a date at your pace. A little behind and its steps get an extra set (level 1); further
 * behind, or out of reach even with faster targets, and they also get faster targets (level 2).
 */
export function goalPace(input: PaceInput, goalId: string, by: string): GoalPace {
  if (input.progress.status[goalId] === 'mastered') return { status: 'done', level: 0 };
  const perStep = sessionsPerStep([goalId, ...ancestorsOf(goalId)], input.progress);
  const usualWeeks = weeksTo(goalId, input, perStep);
  if (!Number.isFinite(usualWeeks)) return { status: 'unknown', level: 0 };
  const left = daysBetween(input.date, by) / 7;
  const usual = weeksFrom(input.date, usualWeeks);
  if (usualWeeks <= left) return { status: 'onTrack', level: 0, usual };
  const pushedWeeks = weeksTo(goalId, input, perStep / FAST_SPEEDUP);
  const pushed = weeksFrom(input.date, pushedWeeks);
  if (pushedWeeks > left) return { status: 'outOfReach', level: 2, usual, pushed };
  return { status: 'behind', level: usualWeeks <= left * FAR_BEHIND ? 1 : 2, usual, pushed };
}

/** The pace of every goal with a date. */
export function goalPaces(input: PaceInput, goals: string[], dates: Record<string, string>): Record<string, GoalPace> {
  return Object.fromEntries(goals.filter((g) => dates[g] && findSkill(g)).map((g) => [g, goalPace(input, g, dates[g])]));
}

/** One line about a goal's pace, like "On track: about Jun 2027." */
export function describePace(pace: GoalPace): string {
  switch (pace.status) {
    case 'done':
      return 'Done!';
    case 'onTrack':
      return `On track: about ${formatMonth(pace.usual!)} at this pace.`;
    case 'behind':
      return `Behind: about ${formatMonth(pace.usual!)} at the usual pace, so its steps get an extra set${pace.level === 2 ? ' and bigger jumps' : ''}, and training days run a little longer.`;
    case 'outOfReach':
      return `Out of reach: even with extra sets and bigger jumps, about ${formatMonth(pace.pushed!)} is more realistic. Workouts push as hard as they can.`;
    case 'unknown':
      return 'Can’t estimate: a step needs equipment you don’t have or days your week doesn’t give it.';
  }
}
