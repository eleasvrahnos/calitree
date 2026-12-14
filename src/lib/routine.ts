import { addDays, daysBetween, weekday } from './dates';
import { findDrill } from './drills';
import { type DayType, type Progress, type WorkoutLog, isWorkout } from './progress';
import type { Peers } from './profile';
import { RANKS, type Rung, formatValue, nextRung, rankValue, rungs } from './ranks';
import { BRANCHES, type BranchId, GEAR, type Gear, type Skill, type Stress, SKILLS, ancestorsOf, findSkill, getBranch, getSkill, hasGear } from './skills';

export type Role = 'skill' | 'strength' | 'maintenance' | 'mobility';

export interface PlanItem {
  skillId: string;
  sets: number;
  /** Per-set target. For a max test, your best set so far. */
  target: number;
  role: Role;
  reason: string;
  /** Easy volume that doesn't count toward the rest-day rule. */
  light?: boolean;
  /** Faster targets to catch up on a goal date. */
  fast?: boolean;
  /** A max test: one all-out set that can earn a new rank. */
  test?: boolean;
  /** For a max test: the best set that earns the next rank. */
  rankUpAt?: number;
}

export interface Drill {
  name: string;
  dose: string;
  /** The tree skill this drill is, so it can be opened. */
  skillId?: string;
  /** Or the drill in drills.ts. */
  drillId?: string;
}

export interface Plan {
  date: string;
  day: DayType;
  preClimb: boolean;
  title: string;
  notes: string[];
  warmup: Drill[];
  items: PlanItem[];
  finisher: Drill[];
  /** Relaxed stretches at the very end. */
  cooldown: Drill[];
  /** Equipment the plan assumes you have that day. */
  gear: Gear[];
  /** Estimated length in minutes. */
  minutes: number;
  /** An Advanced session, with a max test and one more exercise or extra sets. */
  advanced?: boolean;
}

/** Your usual week plus one-off changes for single dates. */
export interface Week {
  /** Seven entries, Sunday first. */
  schedule: DayType[];
  /** Dates that differ from the usual week, like climbing on a Wednesday instead of a Tuesday. */
  dayChanges?: Record<string, DayType>;
  /** Equipment you have every day. */
  gear?: Gear[];
  /** Extra equipment at your climbing gym, added on climbing days. */
  gymGear?: Gear[];
  /** The exact equipment for single dates, replacing the two above. */
  gearChanges?: Record<string, Gear[]>;
}

/**
 * How much harder the steps toward a goal get when you're behind on its date (see pace.ts). 1: an extra set, and
 * training days 5 minutes longer to fit it. 2: also faster targets, and 10 minutes longer.
 */
export type PushLevel = 0 | 1 | 2;
const PUSH_MINUTES: Record<PushLevel, number> = { 0: 0, 1: 5, 2: 10 };

/**
 * Advanced sessions, on regular training days only: a max test, then one more exercise that only works muscle groups
 * the session already trains (or an extra set on the main exercises), about this many minutes longer.
 */
export const ADVANCED_MINUTES = 10;
/** Advanced plus catching up on a goal date stops at this many minutes. */
const ADVANCED_CAP = 60;
/** Days before the same skill can come up for a max test again. */
export const RETEST_DAYS = 21;
/** How much each tier of difficulty counts against a skill when picking a max test. */
const TEST_TIER_WEIGHT = 0.1;

export interface RoutineInput extends Week {
  date: string;
  gear: Gear[];
  climbDaySession: boolean;
  barOnClimbDays: boolean;
  goals: string[];
  /** How hard to push each goal, from its date. Goals without one aren't pushed. */
  goalLevels?: Record<string, PushLevel>;
  /** Make it an Advanced session, if the day allows one (see `canGoAdvanced`). */
  advanced?: boolean;
  /** Who ranks compare you with when picking a max test; adults in general if left out. */
  peers?: Peers;
  progress: Progress;
  logs: WorkoutLog[];
}

/** These need a day off after a hard session. */
export const RECOVERING: Stress[] = ['push', 'pull', 'core', 'legs'];
const STRESS_NAMES: Partial<Record<Stress, string>> = { push: 'pushing', pull: 'pulling', core: 'core', legs: 'legs' };

const BRANCH_WEIGHT: Record<BranchId, number> = { push: 1, balance: 0.8, core: 0.8, pull: 1, legs: 0.8, mobility: 0 };
/** Climbers pull a lot, so pushing gets extra priority to keep the shoulders balanced. */
const CLIMBER_PUSH_BONUS = 0.5;

const WARMUP_SECONDS = 300;
const SHORT_WARMUP_SECONDS = 180;
/** Time set aside for the cool-down before exercises are picked. */
const COOLDOWN_RESERVE = 240;
const COOLDOWN_HOLD = 30;
const FINISHER_SECONDS = 240;

/**
 * Session length in minutes: long enough to progress, short enough to recover. Lighter the day before climbing so you
 * climb fresh, short after climbing, and easy on rest days.
 */
export const SESSION_MINUTES = { train: 45, preClimb: 40, climb: 25, rest: 20 };

/** The session lengths in words, for the schedule screens. */
export const SESSION_LENGTHS = `Sessions are about ${SESSION_MINUTES.train} minutes on training days, ${SESSION_MINUTES.preClimb} the day before climbing, ${SESSION_MINUTES.climb} after climbing and ${SESSION_MINUTES.rest} on rest days.`;

export function sessionMinutes(week: Week, date: string): number {
  const day = dayTypeOn(week, date);
  if (day === 'train') return isPreClimb(week, date) ? SESSION_MINUTES.preClimb : SESSION_MINUTES.train;
  return SESSION_MINUTES[day];
}

export function dayTypeOn(week: Week, date: string): DayType {
  return week.dayChanges?.[date] ?? week.schedule[weekday(date)] ?? 'train';
}

/**
 * The day type to show for a date, past ones included: its one-off change, otherwise what its workout was logged as,
 * otherwise the usual week. Workouts keep the day they were done on even if the change behind them is gone.
 */
export function dayTypeShown(week: Week, logs: WorkoutLog[], date: string): DayType {
  return week.dayChanges?.[date] ?? logs.find((l) => l.date === date && isWorkout(l))?.day ?? dayTypeOn(week, date);
}

/**
 * Equipment you have on a date: a one-off change if there is one, otherwise your everyday equipment plus your climbing
 * gym's on climbing days. Skills needing anything else stay in the tree but aren't planned that day.
 */
export function gearOn(week: Week, date: string): Gear[] {
  const change = week.gearChanges?.[date];
  if (change) return GEAR.filter((g) => change.includes(g.id)).map((g) => g.id);
  const have = new Set([...(week.gear ?? []), ...(dayTypeOn(week, date) === 'climb' ? (week.gymGear ?? []) : [])]);
  return GEAR.filter((g) => have.has(g.id)).map((g) => g.id);
}

export function isPreClimb(week: Week, date: string): boolean {
  return dayTypeOn(week, addDays(date, 1)) === 'climb';
}

/**
 * How many pulling or grip exercises the day before climbing can have, so you still climb fresh. Climbing days have none,
 * apart from the bar skill you can choose to add after climbing.
 */
export const PRE_CLIMB_PULLS = 1;

const loadsGrip = (skill: Skill) => skill.stress.includes('pull') || skill.stress.includes('grip');

/** Whether a date can have an Advanced session: regular training days, not the lighter day before climbing. */
export function canGoAdvanced(week: Week, date: string): boolean {
  return dayTypeOn(week, date) === 'train' && !isPreClimb(week, date);
}

/**
 * Stresses loaded by hard work logged on `date`, which rest the next day. Light maintenance sets don't count, and neither
 * does the short session after climbing, so the training days after climbing stay open. A max test logged on its own
 * always counts.
 */
export function stressesOn(logs: WorkoutLog[], date: string): Set<Stress> {
  const out = new Set<Stress>();
  for (const log of logs) {
    if (log.date !== date || (log.day === 'climb' && !log.testOnly)) continue;
    for (const ex of log.exercises) {
      if (ex.values.length && !ex.light) findSkill(ex.skillId)?.stress.forEach((s) => out.add(s));
    }
  }
  return out;
}

/** Rough time for an exercise: work, a little set-up per set, rest between sets and a minute to switch. */
export function estimateSeconds(skill: Skill, sets: number, target: number): number {
  const work = (skill.measure === 'hold' ? target : target * 3) * (skill.perSide ? 2 : 1);
  return sets * (work + 30) + (sets - 1) * skill.restSec + 60;
}

interface Candidate {
  skill: Skill;
  role: Role;
  score: number;
  sets: number;
  target: number;
  light?: boolean;
  note?: string;
  push?: PushLevel;
  /** For a max test: the next rank and the best set it needs. */
  test?: Rung;
  /** What an Advanced session added: this exercise, or an extra set of it. */
  extra?: 'exercise' | 'set';
}

interface Context {
  input: RoutineInput;
  minutes: number;
  /** Extra seconds for an Advanced session, or 0. */
  advanced: number;
  /** Equipment you have today. */
  gear: Gear[];
  blocked: Set<Stress>;
  /** Goal each skill leads to (only for goals not yet mastered). */
  goalFor: Map<string, string>;
  /** How hard to push each unmastered step toward a goal you're behind on. */
  pushFor: Map<string, PushLevel>;
  /** On training days: goals you're behind on with a step you can train today, and the level that sets the extra minutes. */
  catchUp: { goals: string[]; level: PushLevel };
}

function goalMap(goals: string[], progress: Progress): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of goals) {
    if (!findSkill(g) || progress.status[g] === 'mastered') continue;
    for (const id of [g, ...ancestorsOf(g)]) if (!out.has(id)) out.set(id, g);
  }
  return out;
}

/** A step on the way to several goals gets the most any of them asks for. */
function pushMap(goals: string[], levels: Record<string, PushLevel>, progress: Progress): Map<string, PushLevel> {
  const out = new Map<string, PushLevel>();
  for (const g of goals) {
    const level = levels[g] ?? 0;
    if (!level || !findSkill(g)) continue;
    for (const id of [g, ...ancestorsOf(g)]) {
      if (progress.status[id] !== 'mastered' && level > (out.get(id) ?? 0)) out.set(id, level);
    }
  }
  return out;
}

function isBlocked(skill: Skill, blocked: Set<Stress>): boolean {
  return skill.stress.some((s) => blocked.has(s));
}

/** Each branch's skills, in tree order. */
const BRANCH_SKILLS = new Map(BRANCHES.map((b) => [b.id, SKILLS.filter((s) => s.branch === b.id)]));
const branchSkills = (branch: BranchId) => BRANCH_SKILLS.get(branch)!;

function daysSince(last: string | undefined, date: string): number {
  return last ? Math.max(0, daysBetween(last, date)) : 10;
}

/** Ranks unlocked skills: goal path first, then ones you haven't done for a while, close to mastery, and more basic. */
function skillScore(skill: Skill, ctx: Context): number {
  const st = ctx.input.progress.states[skill.id];
  return (
    (ctx.goalFor.has(skill.id) ? 3 : 0) +
    Math.min(daysSince(st.lastDate, ctx.input.date), 10) * 0.2 +
    (st.streak > 0 ? 0.5 : 0) -
    skill.tier * 0.15
  );
}

function roleOf(skill: Skill): Role {
  if (skill.branch === 'mobility') return 'mobility';
  // Handstand balance work is low fatigue and improves with frequent practice.
  if (skill.branch === 'balance' && skill.stress.every((s) => s === 'wrist')) return 'skill';
  return 'strength';
}

function rankBranch(branch: BranchId, ctx: Context, blocked = ctx.blocked): Skill[] {
  const { progress } = ctx.input;
  return branchSkills(branch).filter((s) => progress.status[s.id] === 'unlocked' && hasGear(s, ctx.gear) && !isBlocked(s, blocked)).sort(
    (a, b) => skillScore(b, ctx) - skillScore(a, ctx) || a.tier - b.tier || a.id.localeCompare(b.id),
  );
}

/** The hardest mastered skill in a branch, to keep it trained once everything unlocked is mastered. */
function maintenanceSkill(branch: BranchId, ctx: Context, blocked = ctx.blocked): Skill | undefined {
  const { progress } = ctx.input;
  return branchSkills(branch)
    .filter((s) => progress.status[s.id] === 'mastered' && hasGear(s, ctx.gear) && !isBlocked(s, blocked))
    .reduce<Skill | undefined>((best, s) => (!best || s.tier > best.tier || (s.tier === best.tier && s.id.localeCompare(best.id) < 0) ? s : best), undefined);
}

function candidate(skill: Skill, ctx: Context, extra = 0): Candidate {
  const st = ctx.input.progress.states[skill.id];
  const role = roleOf(skill);
  let branchLast: string | undefined;
  for (const s of branchSkills(skill.branch)) {
    const last = ctx.input.progress.states[s.id].lastDate;
    if (last && (!branchLast || last > branchLast)) branchLast = last;
  }
  const climber = ctx.input.schedule.includes('climb');
  const score =
    BRANCH_WEIGHT[skill.branch] +
    (climber && skill.stress.includes('push') ? CLIMBER_PUSH_BONUS : 0) +
    Math.min(daysSince(branchLast, ctx.input.date), 7) * 0.3 +
    skillScore(skill, ctx) +
    (role === 'skill' ? 1 : 0) +
    extra;
  const push = ctx.pushFor.get(skill.id) ?? 0;
  return { skill, role, score, sets: skill.standard.sets + (push ? 1 : 0), target: st.target, push };
}

function maintenanceCandidate(skill: Skill, note?: string): Candidate {
  return { skill, role: 'maintenance', score: BRANCH_WEIGHT[skill.branch] - 1, sets: 2, target: skill.standard.value, light: true, note };
}

function itemSeconds(c: Candidate): number {
  // A max test is timed up to the next rank.
  return estimateSeconds(c.skill, c.sets, c.test ? Math.max(c.target, c.test.value) : c.target);
}

/** One more set of an exercise: the work, set-up and the rest before it. */
function setSeconds(c: Candidate): number {
  return estimateSeconds(c.skill, 2, c.target) - estimateSeconds(c.skill, 1, c.target);
}

function mobilityCandidates(ctx: Context): Candidate[] {
  const ranked = rankBranch('mobility', ctx).map((s) => candidate(s, ctx));
  if (ranked.length) return ranked;
  const m = maintenanceSkill('mobility', ctx);
  return m ? [maintenanceCandidate(m)] : [];
}

const recovering = (skill: Skill) => skill.stress.filter((s) => RECOVERING.includes(s));

/** What the hard work in a session loads, so tomorrow rests it. */
function loadedBy(chosen: Candidate[]): Set<Stress> {
  return new Set(chosen.filter((c) => !c.light).flatMap((c) => recovering(c.skill)));
}

/**
 * How good a skill is for a max test, lower first: how far up its own rank ladder you are (0 at its first rank, 1 at its
 * last), plus a little per tier. Easier skills come first, unless a harder one is lower down its ladder.
 */
export function testScore(skill: Skill, value: number, peers?: Peers): number {
  const ladder = rungs(skill, peers);
  const reached = ladder.filter((r) => value >= r.value).length;
  const position = ladder.length > 1 ? Math.max(0, reached - 1) / (ladder.length - 1) : 0;
  return position + skill.tier * TEST_TIER_WEIGHT;
}

/**
 * A mastered skill to test your max on: one that can still rank up, wasn't tested lately, and only works muscle
 * groups the session already trains, so tomorrow's plan stays the same. Stretches aren't tested.
 */
function testCandidate(ctx: Context, chosen: Candidate[]): Candidate | undefined {
  const { progress, date, peers } = ctx.input;
  const loaded = loadedBy(chosen);
  const used = new Set(chosen.map((c) => c.skill.id));
  let best: { skill: Skill; score: number; value: number; rung: Rung } | undefined;
  for (const skill of SKILLS) {
    if (skill.branch === 'mobility' || progress.status[skill.id] !== 'mastered' || used.has(skill.id)) continue;
    if (!hasGear(skill, ctx.gear) || isBlocked(skill, ctx.blocked) || !recovering(skill).every((s) => loaded.has(s))) continue;
    const st = progress.states[skill.id];
    if (st.lastTest && daysBetween(st.lastTest, date) < RETEST_DAYS) continue;
    const value = rankValue(skill, st);
    const rung = nextRung(skill, value, peers);
    if (!rung) continue;
    const score = testScore(skill, value, peers);
    if (!best || score < best.score || (score === best.score && skill.id < best.skill.id)) best = { skill, score, value, rung };
  }
  if (!best) return undefined;
  return { skill: best.skill, role: roleOf(best.skill), score: 0, sets: 1, target: best.value, test: best.rung };
}

/**
 * One more exercise for an Advanced session: the best unlocked skill that only works muscle groups the session already
 * trains, from a different line of the tree than what's planned in its branch where possible.
 */
function extraExercise(ctx: Context, chosen: Candidate[], seconds: number): Candidate | undefined {
  const loaded = loadedBy(chosen);
  const used = new Set(chosen.map((c) => c.skill.id));
  const options: Candidate[] = [];
  for (const b of BRANCHES) {
    if (b.id === 'mobility') continue;
    for (const s of rankBranch(b.id, ctx)) {
      if (used.has(s.id) || !recovering(s).every((x) => loaded.has(x))) continue;
      const sameLane = chosen.some((c) => c.skill.branch === s.branch && c.skill.lane === s.lane);
      const c = candidate(s, ctx, sameLane ? -1.5 : 0);
      if (itemSeconds(c) <= seconds) options.push(c);
    }
  }
  return options.sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))[0];
}

/**
 * Fills an Advanced session's extra time: a max test first, then one more exercise, or an extra set on the main
 * exercises when no exercise fits.
 */
function addAdvanced(ctx: Context, chosen: Candidate[], seconds: number): void {
  const test = testCandidate(ctx, chosen);
  if (test && itemSeconds(test) <= seconds) {
    chosen.push(test);
    seconds -= itemSeconds(test);
  }
  const exercise = extraExercise(ctx, chosen, seconds);
  if (exercise) {
    chosen.push({ ...exercise, extra: 'exercise' });
    return;
  }
  // Goal steps you're behind on already have an extra set.
  const main = chosen.filter((c) => (c.role === 'strength' || c.role === 'skill') && !c.light && !c.test && !c.push).sort((a, b) => b.score - a.score);
  for (const c of main.slice(0, 2)) {
    if (setSeconds(c) > seconds) continue;
    seconds -= setSeconds(c);
    c.sets += 1;
    c.extra = 'set';
  }
}

const CATCH_UP: Record<PushLevel, string> = { 0: '', 1: ' · catching up: extra set', 2: ' · catching up: extra set, bigger jumps' };

function reasonFor(c: Candidate, ctx: Context): string {
  if (c.note) return c.note;
  if (c.test) return `Max test: one all-out set. Next rank: ${RANKS[c.test.rank].name} at ${formatValue(c.skill, c.test.value)}`;
  const st = ctx.input.progress.states[c.skill.id];
  const goal = ctx.goalFor.get(c.skill.id);
  if (c.role === 'maintenance') return `Everything unlocked in ${getBranch(c.skill.branch).name} is mastered. Keep it sharp.`;
  if (goal === c.skill.id) return `Your goal${CATCH_UP[c.push ?? 0]}`;
  if (goal) return `On the way to ${getSkill(goal).name}${CATCH_UP[c.push ?? 0]}`;
  if (st.streak > 0) return 'Meet the standard once more to master it';
  if (!st.sessions) return 'Newly unlocked';
  if (c.role === 'skill') return 'Skill practice, best done fresh';
  if (c.role === 'mobility') return 'Stretching';
  return `Next step in ${getBranch(c.skill.branch).name}`;
}

const ORDER: Record<Role, number> = { skill: 0, strength: 1, maintenance: 2, mobility: 4 };
const EXTRA: Record<NonNullable<Candidate['extra']>, string> = { exercise: ' · Advanced: one more exercise', set: ' · Advanced: extra set' };

function orderKey(c: Candidate): number {
  // Max tests go before the strength work, while you're fresh.
  if (c.test) return 0.5;
  if (c.role === 'strength') return c.skill.branch === 'core' ? 3 : c.skill.measure === 'hold' ? 1 : 1.5;
  return ORDER[c.role];
}

function toItems(chosen: Candidate[], ctx: Context): PlanItem[] {
  return [...chosen]
    .sort((a, b) => orderKey(a) - orderKey(b))
    .map((c) => ({
      skillId: c.skill.id,
      sets: c.sets,
      target: c.target,
      role: c.role,
      reason: reasonFor(c, ctx) + (c.extra ? EXTRA[c.extra] : ''),
      ...(c.light ? { light: true } : {}),
      ...(c.push === 2 ? { fast: true } : {}),
      ...(c.test ? { test: true, rankUpAt: c.test.value } : {}),
    }));
}

/** A drill from the catalog in drills.ts, so it can show its explanation. */
function drill(id: string, dose: string): Drill {
  const info = findDrill(id);
  if (!info) throw new Error(`Unknown drill: ${id}`);
  return { name: info.name, dose, drillId: id };
}

function warmupFor(items: PlanItem[]): Drill[] {
  const skills = items.map((i) => getSkill(i.skillId));
  const has = (s: Stress) => skills.some((k) => k.stress.includes(s));
  const drills: Drill[] = [drill('jog', '1 min'), drill('arm-circles', '10 each way'), drill('cat-cow', '8 slow reps')];
  if (has('wrist') || has('push')) drills.push(drill('wrist-prep', '10 each'));
  if (has('push') || has('pull')) drills.push(drill('scap-push-up', '10'));
  if (skills.some((k) => k.gear.includes('bar'))) drills.push(drill('hang-prep', '20 s + 5 reps'));
  if (has('legs')) drills.push(drill('squat-prep', '30 s'));
  return drills;
}

/**
 * Shoulder drills that take turns at the end of sessions, two at a time. There's an odd number of them, so even a
 * schedule that trains every other day goes through them all.
 */
const SHOULDER_CARE: Drill[] = [
  drill('ytw', '2 × 8 of each letter'),
  drill('external-rotation', '2 × 12 per arm'),
  drill('scap-push-up', '2 × 12'),
  drill('wall-slide', '2 × 10'),
  drill('prone-swimmer', '2 × 8'),
];
const FOREARM_CARE = drill('forearm-extensor-stretch', '30 s per arm');
const WRIST_CARE = drill('wrist-push-up', '2 × 10');

/**
 * Shoulder care that balances climbing and pressing: two shoulder drills that change from day to day, then a forearm
 * stretch after climbing or pulling, or wrist strengthening after hand balancing and planche work (taking turns when the
 * session has both). Drills the warm-up already had are skipped for the next ones in turn.
 */
function shoulderCare(chosen: Candidate[], date: string, climbed: boolean, warmup: Drill[] = []): Drill[] {
  const day = Math.abs(daysBetween('2024-01-07', date));
  const warmed = new Set(warmup.map((d) => d.drillId));
  const shoulders = SHOULDER_CARE.map((_, i) => SHOULDER_CARE[(day + i) % SHOULDER_CARE.length]).filter((d) => !warmed.has(d.drillId));
  const has = (s: Stress) => chosen.some((c) => c.skill.stress.includes(s));
  const forearms = climbed || has('pull') || has('grip');
  const hands = climbed || !has('wrist') ? FOREARM_CARE : forearms && day % 2 ? FOREARM_CARE : WRIST_CARE;
  return [...shoulders.slice(0, 2), hands];
}

type Area = 'forearms' | 'wrists' | 'chest' | 'lats' | 'hipFlexors' | 'hamstrings' | 'hips' | 'adductors' | 'calves' | 'abs';

/** Cool-down stretches per body area: tree stretches from hardest to easiest, or a simple stretch outside the tree. */
const COOLDOWN: Record<Area, { skills: string[]; fallback?: Drill }> = {
  forearms: { skills: ['forearm-stretch'] },
  wrists: { skills: ['wrist-stretch', 'forearm-stretch'] },
  chest: { skills: ['chest-stretch'] },
  lats: { skills: ['puppy-stretch'], fallback: drill('childs-pose', '30 s') },
  hipFlexors: { skills: ['couch-stretch', 'hip-flexor-stretch'] },
  hamstrings: { skills: ['seated-pike', 'half-split', 'pike-fold', 'toe-touch'] },
  hips: { skills: ['pigeon-stretch'] },
  adductors: { skills: ['frog-stretch'], fallback: drill('butterfly', '30 s') },
  calves: { skills: ['ankle-stretch'] },
  abs: { skills: [], fallback: drill('cobra', '30 s') },
};

/** Areas to stretch after a session, most important first. */
function cooldownAreas(items: PlanItem[], climbed: boolean, climber: boolean): Area[] {
  const skills = items.map((i) => getSkill(i.skillId));
  const has = (s: Stress) => skills.some((k) => k.stress.includes(s));
  const areas: Area[] = [];
  if (climbed) areas.push('forearms', 'lats', 'chest', 'hips');
  if (has('pull') || has('grip')) areas.push('forearms', 'lats');
  if (has('push')) areas.push('chest');
  if (has('wrist')) areas.push('wrists');
  if (has('legs')) areas.push('hipFlexors', 'hamstrings', 'calves');
  if (has('core')) areas.push('abs', 'hipFlexors');
  if (climber) areas.push('hips');
  areas.push('hipFlexors', 'hamstrings', 'adductors');
  return areas;
}

/**
 * Picks relaxed stretches for the end of a session. Areas on the way to a flexibility goal come first, and each area
 * uses the hardest stretch you've unlocked that isn't already part of the session. Areas the session already stretches
 * are left out, so the cool-down covers the ones it worked instead.
 */
function cooldownFor(ctx: Context, items: PlanItem[], areas: Area[], max: number): { drills: Drill[]; seconds: number } {
  const { progress } = ctx.input;
  const inSession = new Set(items.map((i) => i.skillId));
  const used = new Set(inSession);
  const goalAreas = (Object.keys(COOLDOWN) as Area[]).filter((a) => COOLDOWN[a].skills.some((id) => ctx.goalFor.has(id)));
  const drills: Drill[] = [];
  let seconds = 0;
  for (const area of new Set([...goalAreas, ...areas])) {
    if (drills.length >= max) break;
    const { skills, fallback } = COOLDOWN[area];
    if (skills.some((s) => inSession.has(s))) continue;
    const id = [...skills.filter((s) => ctx.goalFor.has(s)), ...skills].find((s) => progress.status[s] !== 'locked' && !used.has(s));
    if (id) {
      const skill = getSkill(id);
      used.add(id);
      drills.push({ name: skill.name, dose: `${COOLDOWN_HOLD} s${skill.perSide ? ' per side' : ''}`, skillId: id });
      seconds += COOLDOWN_HOLD * (skill.perSide ? 2 : 1) + 10;
    } else if (fallback && !drills.some((d) => d.name === fallback.name)) {
      drills.push(fallback);
      seconds += COOLDOWN_HOLD * (fallback.dose.includes('per side') ? 2 : 1) + 10;
    }
  }
  return { drills, seconds };
}

interface Extras {
  warmup?: Drill[];
  warmupSeconds?: number;
  finisher?: Drill[];
  cooldown?: { climbed: boolean; max: number };
}

function finish(ctx: Context, base: Pick<Plan, 'title' | 'notes'>, chosen: Candidate[], extras: Extras = {}): Plan {
  const { input } = ctx;
  const items = toItems(chosen, ctx);
  const warmup = extras.warmup ?? [];
  const finisher = extras.finisher ?? [];
  const cool = extras.cooldown
    ? cooldownFor(ctx, items, cooldownAreas(items, extras.cooldown.climbed, input.schedule.includes('climb')), extras.cooldown.max)
    : { drills: [], seconds: 0 };
  const seconds =
    chosen.reduce((t, c) => t + itemSeconds(c), 0) +
    (warmup.length ? (extras.warmupSeconds ?? 0) : 0) +
    (finisher.length ? FINISHER_SECONDS : 0) +
    cool.seconds;
  const day = dayTypeOn(input, input.date);
  return {
    date: input.date,
    day,
    preClimb: isPreClimb(input, input.date),
    ...base,
    warmup,
    items,
    finisher,
    cooldown: cool.drills,
    gear: ctx.gear,
    minutes: Math.round(seconds / 60),
  };
}

function climbDayPlan(ctx: Context): Plan {
  const { input } = ctx;
  const cooldown = { climbed: true, max: 4 };
  if (!input.climbDaySession) {
    return finish(ctx, { title: 'Climbing day', notes: ['Enjoy your climb, then do the cool-down stretches below.'] }, [], { cooldown });
  }
  const notes = ['Do this after you climb: pushing to balance the pulling, then stretching. No pulling or grip work.'];
  let remaining = ctx.minutes * 60 - FINISHER_SECONDS - COOLDOWN_RESERVE;
  const chosen: Candidate[] = [];
  const add = (c: Candidate | undefined, force = false) => {
    if (!c || chosen.some((x) => x.skill.id === c.skill.id)) return;
    const t = itemSeconds(c);
    if (!force && t > remaining) return;
    chosen.push(c);
    remaining -= t;
  };

  const push = rankBranch('push', ctx)[0];
  if (push) add(candidate(push, ctx), true);
  else {
    // Your harder push work needs its rest day, but easy pushing still balances the climbing.
    const easy = maintenanceSkill('push', ctx, new Set<Stress>(['pull', 'grip']));
    const note = ctx.blocked.has('push')
      ? 'You trained pushing yesterday, so these are easy sets of a skill you’ve mastered, just to balance the climbing'
      : 'Easy sets of a skill you’ve mastered, just to balance the climbing';
    if (easy) add(maintenanceCandidate(easy, note), true);
  }

  if (input.barOnClimbDays) {
    // Only the rest-day rule applies here; the user chose to do bar work on climbing days.
    const blocked = new Set(RECOVERING.filter((s) => stressesOn(input.logs, addDays(input.date, -1)).has(s)));
    // Rows don't need a bar, so they're left for training days.
    const onBar = rankBranch('pull', ctx, blocked).filter((s) => s.gear.length);
    const bar = onBar.find((s) => s.measure === 'hold') ?? onBar[0];
    if (bar) {
      add(candidate(bar, ctx), true);
      notes[0] = 'Do this after you climb: one bar skill while you’re warm, pushing to balance the pulling, then stretching.';
    }
  }

  const press = rankBranch('balance', ctx).find((s) => s.stress.includes('push'));
  if (press) add(candidate(press, ctx));
  for (const m of mobilityCandidates(ctx).slice(0, 2)) add(m, chosen.every((c) => c.role !== 'mobility'));
  return finish(ctx, { title: 'After climbing', notes }, chosen, { finisher: shoulderCare(chosen, input.date, true), cooldown });
}

function restDayPlan(ctx: Context): Plan {
  let remaining = ctx.minutes * 60 - SHORT_WARMUP_SECONDS;
  const chosen: Candidate[] = [];
  const handstand = rankBranch('balance', ctx).find((s) => roleOf(s) === 'skill');
  if (handstand) {
    const c = candidate(handstand, ctx);
    chosen.push(c);
    remaining -= itemSeconds(c);
  }
  for (const m of mobilityCandidates(ctx)) {
    if (chosen.filter((c) => c.role !== 'skill').length >= 3) break;
    if (itemSeconds(m) <= remaining || chosen.every((c) => c.role !== 'mobility')) {
      chosen.push(m);
      remaining -= itemSeconds(m);
    }
  }
  const warmup: Drill[] = [drill('easy-walk', '2 min'), drill('wrist-prep', '10 each')];
  return finish(ctx, { title: 'Rest day', notes: ['Easy stretching and a little skill practice. Nothing that makes you sore.'] }, chosen, {
    warmup,
    warmupSeconds: SHORT_WARMUP_SECONDS,
  });
}

function trainDayPlan(ctx: Context): Plan {
  const { input } = ctx;
  const notes: string[] = [];
  const preClimb = isPreClimb(input, input.date);
  if (preClimb) {
    const limit = PRE_CLIMB_PULLS === 1 ? 'only one pulling or grip exercise' : `at most ${PRE_CLIMB_PULLS} pulling or grip exercises`;
    notes.push(`You climb tomorrow, so ${limit} today.`);
  }
  const yesterday = RECOVERING.filter((s) => stressesOn(input.logs, addDays(input.date, -1)).has(s));
  if (yesterday.length) {
    const names = yesterday.map((s) => STRESS_NAMES[s]).join(' and ');
    notes.push(`You trained ${names} yesterday, so ${yesterday.length > 1 ? 'they rest' : 'it rests'} today.`);
  }
  const { goals, level } = ctx.catchUp;
  if (level) {
    const names = goals.map((g) => getSkill(g).name).join(' and ');
    const extra = level === 2 ? 'an extra set and bigger jumps' : 'an extra set';
    notes.push(`You’re behind on ${names}, so ${goals.length > 1 ? 'their' : 'its'} steps get ${extra}, and today’s session is ${PUSH_MINUTES[level]} minutes longer.`);
  }

  let remaining = ctx.minutes * 60 - WARMUP_SECONDS - FINISHER_SECONDS - COOLDOWN_RESERVE;

  const chosen: Candidate[] = [];
  const mobility = mobilityCandidates(ctx);
  // Every session includes at least one stretch from the tree.
  const stretch = mobility[0];
  if (stretch) remaining -= itemSeconds(stretch);

  const firsts: Candidate[] = [];
  const seconds: Candidate[] = [];
  for (const b of BRANCHES) {
    if (b.id === 'mobility') continue;
    const ranked = rankBranch(b.id, ctx);
    if (ranked.length) {
      firsts.push(candidate(ranked[0], ctx));
      const other = ranked.find((s) => s.lane !== ranked[0].lane);
      if (other) seconds.push(candidate(other, ctx, -1.5));
    } else {
      const m = maintenanceSkill(b.id, ctx);
      if (m) seconds.push(maintenanceCandidate(m));
    }
  }
  const byScore = (a: Candidate, b: Candidate) => b.score - a.score || a.skill.id.localeCompare(b.skill.id);
  let pulls = 0;
  for (const c of [...firsts.sort(byScore), ...seconds.sort(byScore)]) {
    if (preClimb && loadsGrip(c.skill) && pulls >= PRE_CLIMB_PULLS) continue;
    const t = itemSeconds(c);
    if (t <= remaining || chosen.length < 2) {
      chosen.push(c);
      remaining -= t;
      if (loadsGrip(c.skill)) pulls++;
    }
  }
  if (!chosen.length) notes.push('Everything you can train needs a rest today, so it’s stretching only.');
  else if (ctx.advanced) {
    // Time the Advanced extras don't use isn't passed on, so the session stays about ADVANCED_MINUTES longer.
    addAdvanced(ctx, chosen, ctx.advanced);
    const added = [
      chosen.some((c) => c.test) && 'a max test',
      chosen.some((c) => c.extra === 'exercise') && 'one more exercise',
      chosen.some((c) => c.extra === 'set') && 'an extra set on your main exercises',
    ].filter(Boolean);
    if (added.length) notes.push(`Advanced session: ${added.join(', then ')}.`);
  }

  if (stretch) {
    chosen.push(stretch);
    for (const m of mobility.slice(1)) {
      if (itemSeconds(m) > remaining) break;
      chosen.push(m);
      remaining -= itemSeconds(m);
    }
  }

  const warmup = warmupFor(toItems(chosen, ctx));
  return finish(ctx, { title: 'Training day', notes }, chosen, {
    warmup,
    warmupSeconds: WARMUP_SECONDS,
    finisher: shoulderCare(chosen, input.date, false, warmup),
    cooldown: { climbed: false, max: 4 },
  });
}

export function buildPlan(input: RoutineInput): Plan {
  const day = dayTypeOn(input, input.date);
  const blocked = new Set<Stress>(RECOVERING.filter((s) => stressesOn(input.logs, addDays(input.date, -1)).has(s)));
  if (day === 'climb') {
    blocked.add('pull');
    blocked.add('grip');
  }
  const gear = gearOn(input, input.date);
  const levels = input.goalLevels ?? {};
  const pushFor = pushMap(input.goals, levels, input.progress);
  // Training days get longer only when a step toward a goal you're behind on can be trained today.
  const pushedToday = new Set(
    [...pushFor.keys()].filter((id) => input.progress.status[id] === 'unlocked' && hasGear(getSkill(id), gear) && !isBlocked(getSkill(id), blocked)),
  );
  const behind = day === 'train' ? input.goals.filter((g) => (levels[g] ?? 0) > 0 && [g, ...ancestorsOf(g)].some((id) => pushedToday.has(id))) : [];
  const level = Math.max(0, ...behind.map((g) => levels[g] ?? 0)) as PushLevel;
  const minutes = sessionMinutes(input, input.date) + PUSH_MINUTES[level];
  const advanced = input.advanced && canGoAdvanced(input, input.date) ? Math.max(0, Math.min(ADVANCED_MINUTES, ADVANCED_CAP - minutes)) * 60 : 0;
  const ctx: Context = {
    input,
    minutes,
    advanced,
    gear,
    blocked,
    goalFor: goalMap(input.goals, input.progress),
    pushFor,
    catchUp: { goals: behind, level },
  };
  if (day === 'climb') return climbDayPlan(ctx);
  if (day === 'rest') return restDayPlan(ctx);
  const plan = trainDayPlan(ctx);
  return advanced ? { ...plan, advanced: true } : plan;
}
