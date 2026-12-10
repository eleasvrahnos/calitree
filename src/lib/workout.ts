import type { DayType, Felt, Progress, WorkoutLog } from './progress';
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
      felt: 'good',
    })),
  };
}

/** Puts another skill in an exercise's place, at that skill's own target. */
export function swapExercise(w: ActiveWorkout, index: number, skillId: string, progress: Progress): ActiveWorkout {
  const skill = getSkill(skillId);
  const mastered = progress.status[skillId] === 'mastered';
  const target = progress.states[skillId].target;
  const sets = mastered ? 2 : skill.standard.sets;
  const exercises = w.exercises.map((ex, i) =>
    i === index
      ? {
          skillId,
          target,
          sets: Array.from({ length: sets }, () => ({ value: target, done: false })),
          role: skill.branch === 'mobility' ? ('mobility' as const) : mastered ? ('maintenance' as const) : ('strength' as const),
          reason: `Swapped in for ${getSkill(ex.skillId).name}`,
          light: mastered || undefined,
          felt: 'good' as const,
        }
      : ex,
  );
  return { ...w, exercises };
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
        ...(getSkill(ex.skillId).standardNote && !ex.reached ? { belowStandard: true } : {}),
      }))
      .filter((ex) => ex.values.length),
  };
}
