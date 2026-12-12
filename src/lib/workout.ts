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
  /** The step focus mode is on, by its key. */
  focusStep?: string;
}

export type DrillSection = 'warmup' | 'finisher' | 'cooldown';

export const DRILL_SECTIONS: Record<DrillSection, { title: string; note?: string }> = {
  warmup: { title: 'Warm-up' },
  finisher: { title: 'Shoulder care' },
  cooldown: { title: 'Cool-down', note: 'Relaxed stretches. Breathe slowly and sink a little deeper each breath out; never bounce or force it.' },
};

/** One thing to do in focus mode: a drill, one set of an exercise, or wrapping up. */
export type WorkoutStep =
  | { kind: 'drill'; key: string; section: DrillSection; drill: Drill; index: number; count: number }
  | { kind: 'set'; key: string; ex: number; set: number }
  | { kind: 'finish'; key: 'finish' };

/** How a ticked drill is stored in `drillsDone`. */
export function drillKey(section: DrillSection, drill: Drill): string {
  return `${section}:${drill.name}`;
}

/** Every step in order: warm-up, each set of each exercise, shoulder care, cool-down, then finishing. */
export function workoutSteps(w: ActiveWorkout): WorkoutStep[] {
  const drills = (section: DrillSection, list: Drill[] = []): WorkoutStep[] =>
    list.map((drill, index) => ({ kind: 'drill', key: drillKey(section, drill), section, drill, index, count: list.length }));
  return [
    ...drills('warmup', w.warmup),
    ...w.exercises.flatMap((ex, i) => ex.sets.map((_, j): WorkoutStep => ({ kind: 'set', key: `set:${i}:${j}`, ex: i, set: j }))),
    ...drills('finisher', w.finisher),
    ...drills('cooldown', w.cooldown),
    { kind: 'finish', key: 'finish' },
  ];
}

export function isStepDone(w: ActiveWorkout, step: WorkoutStep): boolean {
  if (step.kind === 'drill') return w.drillsDone.includes(step.key);
  if (step.kind === 'set') return w.exercises[step.ex].sets[step.set].done;
  return false;
}

/** The step focus mode shows: the one you were last on, or else the first one not done yet. */
export function focusIndex(w: ActiveWorkout, steps = workoutSteps(w)): number {
  const saved = steps.findIndex((s) => s.key === w.focusStep);
  if (saved >= 0) return saved;
  const open = steps.findIndex((s) => s.kind !== 'finish' && !isStepDone(w, s));
  return open >= 0 ? open : steps.length - 1;
}

/** How long to time a drill, from doses like "30 s", "1 min" or "30 s per side". Undefined for reps or mixed doses. */
export function doseTimer(dose: string): { seconds: number; sides: number } | undefined {
  const m = /^(\d+)\s*(s|min)\b(.*)$/.exec(dose.trim());
  if (!m || m[3].includes('+')) return undefined;
  return { seconds: Number(m[1]) * (m[2] === 'min' ? 60 : 1), sides: /\bper (side|arm|leg)\b/.test(m[3]) ? 2 : 1 };
}

/** "1:05" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const FELT: { value: Felt; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'good', label: 'Good' },
  { value: 'hard', label: 'Hard' },
];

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
