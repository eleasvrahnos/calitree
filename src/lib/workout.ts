import type { DayType, Felt, WorkoutLog } from './progress';
import type { Drill, Plan, Role } from './routine';
import { getSkill } from './skills';

export interface ActiveSet {
  value: number;
  done: boolean;
}

export interface ActiveExercise {
  skillId: string;
  target: number;
  sets: ActiveSet[];
  role: Role;
  reason: string;
  light?: boolean;
  /** Faster targets to catch up on a goal date. */
  fast?: boolean;
  /** A max test: one all-out set. */
  test?: boolean;
  /** For a max test: the best set that earns the next rank. */
  rankUpAt?: number;
  felt: Felt;
  /** Ticked when you reached the position the skill's standard asks for. */
  reached?: boolean;
}

export interface ActiveWorkout {
  id: string;
  date: string;
  day: DayType;
  title: string;
  startedAt: number;
  warmup: Drill[];
  finisher: Drill[];
  /** Missing in workouts started before the cool-down existed. */
  cooldown?: Drill[];
  /** Ticked warm-up, finisher and cool-down drills, as `section:name`. */
  drillsDone: string[];
  exercises: ActiveExercise[];
}

export function startWorkout(plan: Plan, now = Date.now()): ActiveWorkout {
  return {
    id: `w${now.toString(36)}`,
    date: plan.date,
    day: plan.day,
    title: plan.title,
    startedAt: now,
    warmup: plan.warmup,
    finisher: plan.finisher,
    cooldown: plan.cooldown,
    drillsDone: [],
    exercises: plan.items.map((i) => ({
      skillId: i.skillId,
      target: i.target,
      sets: Array.from({ length: i.sets }, () => ({ value: i.target, done: false })),
      role: i.role,
      reason: i.reason,
      light: i.light,
      fast: i.fast,
      test: i.test,
      rankUpAt: i.rankUpAt,
      felt: 'good',
    })),
  };
}

export function setsDone(w: ActiveWorkout): number {
  return w.exercises.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0);
}

export function totalSets(w: ActiveWorkout): number {
  return w.exercises.reduce((n, ex) => n + ex.sets.length, 0);
}

/** The finished workout as saved in your history. Only ticked sets count. */
export function toLog(w: ActiveWorkout, finishedAt = Date.now()): WorkoutLog {
  return {
    id: w.id,
    date: w.date,
    startedAt: w.startedAt,
    finishedAt,
    day: w.day,
    exercises: w.exercises
      .map((ex) => ({
        skillId: ex.skillId,
        sets: ex.sets.length,
        target: ex.target,
        values: ex.sets.filter((s) => s.done && s.value > 0).map((s) => s.value),
        felt: ex.felt,
        ...(ex.light ? { light: true } : {}),
        ...(ex.fast ? { fast: true } : {}),
        ...(ex.test ? { test: true } : {}),
        ...(getSkill(ex.skillId).standardNote && !ex.reached ? { belowStandard: true } : {}),
      }))
      .filter((ex) => ex.values.length),
  };
}
