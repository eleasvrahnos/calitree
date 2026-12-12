import type { Peers } from './profile';
import { type RankUps, rankUps } from './ranks';
import { type Skill, SKILLS, ancestorsOf, descendantsOf, findSkill } from './skills';

export type Felt = 'easy' | 'good' | 'hard';
export type DayType = 'train' | 'climb' | 'rest';

/** Sessions in a row that must meet a skill's standard before it counts as mastered. */
export const MASTERY_SESSIONS = 2;

export interface LoggedExercise {
  skillId: string;
  /** Sets and per-set target that were planned. */
  sets: number;
  target: number;
  /** Completed sets, in reps or seconds. */
  values: number[];
  felt: Felt;
  /** Easy volume (2 sets of something mastered) that doesn't need a rest day after it. */
  light?: boolean;
  /** You didn't reach the position the standard asks for (like fingertips on your toes), so it can't count toward mastery. */
  belowStandard?: boolean;
  /** Planned with faster targets to catch up on a goal date: a successful session moves the target one step further. */
  fast?: boolean;
  /** A max test: one all-out set that only counts toward your best set and rank, not your target or mastery. */
  test?: boolean;
}

export interface WorkoutLog {
  id: string;
  date: string;
  startedAt: number;
  finishedAt: number;
  day: DayType;
  exercises: LoggedExercise[];
  /** A max test logged from a skill's page on its own, not a workout. */
  testOnly?: boolean;
}

/** Workouts, leaving out max tests logged on their own. */
export const isWorkout = (log: WorkoutLog) => !log.testOnly;

export interface SkillState {
  /** Per-set target for the next session. */
  target: number;
  /** Sessions in a row that met the standard. */
  streak: number;
  /** Best single set ever logged. */
  best: number;
  /** Best single set where you reached the position the standard asks for. Your rank in the skill is based on it. */
  rankBest: number;
  sessions: number;
  lastDate?: string;
  /** Date of your last max test. */
  lastTest?: string;
  mastered: boolean;
  /** Date it was mastered, or undefined when you marked it yourself. */
  masteredOn?: string;
  manual: boolean;
}

export type Status = 'locked' | 'unlocked' | 'mastered';

export interface Progress {
  states: Record<string, SkillState>;
  status: Record<string, Status>;
}

/** Skills you marked as "I can already do this", with the date you marked them. */
export type ManualMastery = Record<string, string>;

/**
 * Best single sets you reported when finding your level, by skill, with when you reported them. They aren't workouts: they
 * set your best set and your target without counting as training.
 */
export type Placement = Record<string, { value: number; date: string; at: number }>;

/** Three sets in a row come out at about this share of your best single set. */
export const SET_SHARE = 0.7;

/** The per-set target to start from after a best single set of `value`. */
export function placedTarget(skill: Skill, value: number): number {
  return Math.min(skill.standard.value, Math.max(1, Math.round(value * SET_SHARE)));
}

export function meetsStandard(skill: Skill, ex: Pick<LoggedExercise, 'values' | 'belowStandard'>): boolean {
  return !ex.belowStandard && ex.values.filter((v) => v >= skill.standard.value).length >= skill.standard.sets;
}

const FELT_HINTS: Record<'reps' | 'hold' | 'stretch', Record<Felt, string>> = {
  reps: {
    easy: 'You stopped at the target with 3 or more clean reps to spare. Bigger jump next time. (If you did extra reps, just log them.)',
    good: '1–2 clean reps to spare on the last set. Normal step up next time.',
    hard: 'Nothing left on the last set, your form broke down, or you needed extra rest. Same target next time.',
  },
  hold: {
    easy: 'You stopped at the target with 10 or more seconds to spare. Bigger jump next time. (If you held longer, just log it.)',
    good: 'A few seconds to spare on the last set. Normal step up next time.',
    hard: 'Shaking at the end, your form broke, or you needed extra rest. Same target next time.',
  },
  stretch: {
    easy: 'Relaxed the whole time; you could have gone deeper. Bigger jump next time.',
    good: 'A clear stretch you could breathe through. Normal step up next time.',
    hard: 'You had to fight it or back off. Same target next time.',
  },
};

/** What Easy, Good and Hard mean for this skill, judged on the last set. */
export function feltHint(skill: Skill, felt: Felt): string {
  const kind = skill.branch === 'mobility' && skill.measure === 'hold' ? 'stretch' : skill.measure;
  return FELT_HINTS[kind][felt];
}

/**
 * Double progression: hit the target on every planned set and the target grows by one step
 * (two if it felt easy, none if it felt hard, one more with faster targets). If your weakest set beat the target, the new
 * target starts there. Clearly missing the target (average more than one step short) lowers it by a step.
 * The target never goes past the mastery standard. An extra set beyond the standard's is extra practice: only your best
 * sets, as many as the standard asks for, count.
 */
export function nextTarget(skill: Skill, ex: Pick<LoggedExercise, 'sets' | 'target' | 'values' | 'felt' | 'fast'>): number {
  const { target, felt } = ex;
  if (!ex.values.length) return target;
  const counted = Math.min(ex.sets, skill.standard.sets);
  const values = [...ex.values].sort((a, b) => b - a).slice(0, counted);
  const low = Math.min(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  let next = target;
  if (values.length >= counted && low >= target) {
    const steps = felt === 'easy' ? 2 : felt === 'hard' ? 0 : 1;
    next = Math.max(target + (steps && ex.fast ? steps + 1 : steps) * skill.step, low);
  } else if (target - avg > skill.step) {
    next = target - skill.step;
  }
  return Math.min(skill.standard.value, Math.max(1, next));
}

export function initialState(skill: Skill): SkillState {
  return { target: skill.start, streak: 0, best: 0, rankBest: 0, sessions: 0, mastered: false, manual: false };
}

export function applyResult(skill: Skill, state: SkillState, ex: LoggedExercise, date: string): SkillState {
  if (!ex.values.length) return state;
  if (ex.test) {
    return {
      ...state,
      best: Math.max(state.best, ...ex.values),
      rankBest: ex.belowStandard ? state.rankBest : Math.max(state.rankBest, ...ex.values),
      lastTest: date,
    };
  }
  const met = meetsStandard(skill, ex);
  const streak = met ? state.streak + 1 : 0;
  const newlyMastered = !state.mastered && streak >= MASTERY_SESSIONS;
  return {
    ...state,
    target: nextTarget(skill, { ...ex, target: state.target }),
    streak,
    best: Math.max(state.best, ...ex.values),
    rankBest: ex.belowStandard ? state.rankBest : Math.max(state.rankBest, ...ex.values),
    sessions: state.sessions + 1,
    lastDate: date,
    mastered: state.mastered || newlyMastered,
    masteredOn: newlyMastered ? date : state.masteredOn,
  };
}

export function sortLogs(logs: WorkoutLog[]): WorkoutLog[] {
  return [...logs].sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt);
}

/**
 * Replays every logged workout, and the best sets you reported in between, to work out targets, streaks, mastery and
 * what's unlocked.
 */
export function computeProgress(logs: WorkoutLog[], manual: ManualMastery = {}, placement: Placement = {}): Progress {
  const states: Record<string, SkillState> = {};
  for (const s of SKILLS) {
    states[s.id] = initialState(s);
    if (manual[s.id]) states[s.id] = { ...states[s.id], mastered: true, manual: true, target: s.standard.value };
  }
  const placed = Object.entries(placement).sort(([, a], [, b]) => a.date.localeCompare(b.date) || a.at - b.at);
  let nextPlaced = 0;
  /** Applies reported best sets from before `date` and `at`, or all that are left. */
  const placeBefore = (date?: string, at = 0) => {
    for (; nextPlaced < placed.length; nextPlaced++) {
      const [id, p] = placed[nextPlaced];
      if (date !== undefined && (p.date > date || (p.date === date && p.at >= at))) return;
      const skill = findSkill(id);
      if (!skill) continue;
      const st = states[id];
      states[id] = {
        ...st,
        best: Math.max(st.best, p.value),
        rankBest: Math.max(st.rankBest, p.value),
        target: st.mastered ? st.target : placedTarget(skill, p.value),
      };
    }
  };
  for (const log of sortLogs(logs)) {
    placeBefore(log.date, log.startedAt);
    for (const ex of log.exercises) {
      const skill = findSkill(ex.skillId);
      if (skill) states[skill.id] = applyResult(skill, states[skill.id], ex, log.date);
    }
  }
  placeBefore();
  // Mastering a skill means you can do what it builds on, including steps added to the tree after you mastered it.
  for (const s of SKILLS) {
    if (!states[s.id].mastered) continue;
    for (const id of ancestorsOf(s.id)) {
      if (states[id].mastered) continue;
      states[id] = { ...states[id], mastered: true, masteredOn: states[s.id].masteredOn, target: findSkill(id)!.standard.value };
    }
  }
  const status: Record<string, Status> = {};
  for (const s of SKILLS) {
    const st = states[s.id];
    // A skill you've already done (in a workout, a max test or Find my level) stays open when new steps are added before it.
    const open = st.sessions > 0 || st.best > 0 || s.requires.every((r) => states[r].mastered);
    status[s.id] = st.mastered ? 'mastered' : open ? 'unlocked' : 'locked';
  }
  return { states, status };
}

/** Marks a skill and everything it builds on as mastered. */
export function markMastered(manual: ManualMastery, id: string, date: string): ManualMastery {
  const next = { ...manual };
  for (const sid of [id, ...ancestorsOf(id)]) next[sid] ??= date;
  return next;
}

/** Removes your own mark from a skill and from everything that builds on it. */
export function unmarkMastered(manual: ManualMastery, id: string): ManualMastery {
  const drop = new Set([id, ...descendantsOf(id)]);
  return Object.fromEntries(Object.entries(manual).filter(([sid]) => !drop.has(sid)));
}

export interface ExerciseResult {
  skill: Skill;
  values: number[];
  oldTarget: number;
  newTarget: number;
  metStandard: boolean;
  streak: number;
  test?: boolean;
}

export interface WorkoutSummary {
  exercises: ExerciseResult[];
  mastered: Skill[];
  unlocked: Skill[];
  rankUps: RankUps;
}

/** What changed because of one finished workout. Rank-ups compare with your peers, if you compare with them. */
export function summarize(before: Progress, after: Progress, log: WorkoutLog, peers?: Peers): WorkoutSummary {
  const exercises: ExerciseResult[] = [];
  for (const ex of log.exercises) {
    const skill = findSkill(ex.skillId);
    if (!skill || !ex.values.length) continue;
    exercises.push({
      skill,
      values: ex.values,
      oldTarget: before.states[skill.id].target,
      newTarget: after.states[skill.id].target,
      metStandard: !ex.test && meetsStandard(skill, ex),
      streak: after.states[skill.id].streak,
      ...(ex.test ? { test: true } : {}),
    });
  }
  return {
    exercises,
    mastered: SKILLS.filter((s) => before.status[s.id] !== 'mastered' && after.status[s.id] === 'mastered'),
    unlocked: SKILLS.filter((s) => before.status[s.id] === 'locked' && after.status[s.id] === 'unlocked'),
    rankUps: rankUps(before, after, peers),
  };
}

/** How far along the path to a goal you are: mastered skills out of the goal and everything it needs. */
export function goalProgress(progress: Progress, goalId: string): { done: number; total: number } {
  const path = [goalId, ...ancestorsOf(goalId)];
  return { done: path.filter((id) => progress.status[id] === 'mastered').length, total: path.length };
}
