import { type Placement, type Progress, SET_SHARE, placedTarget } from './progress';
import { type BranchId, type Skill, BRANCHES, ancestorsOf, descendantsOf, findSkill, getSkill } from './skills';

/**
 * Finding your level: a few questions on whether you can do a skill at all, until it finds the hardest one you can do on
 * each line, then how many you can do of it.
 */

/** The top of each branch's main line. Finding your level asks about these and everything they build on. */
export const MAIN_LINES: Record<BranchId, string> = {
  push: 'one-arm-push-up',
  balance: 'handstand',
  core: 'l-sit',
  pull: 'one-arm-pull-up',
  legs: 'pistol-squat',
  mobility: 'middle-split',
};

export type Can = 'yes' | 'no';

/** What you've said so far: whether you can do each skill at all, and your best single set where you gave one. */
export interface Answers {
  can: Record<string, Can>;
  /** Best single set, by skill. 0 when you skipped the question. */
  counts: Record<string, number>;
}

/** A goal or a branch's main line: its top skill and everything it builds on, easiest first. */
export interface Line {
  top: string;
  ids: string[];
}

/** Opens finding your level straight away, like from Settings. */
export const FIND_LEVEL_HREF = '#/setup?level';

/** Each goal first, then each branch's main line, leaving out lines that earlier ones already cover. */
export function placementLines(goals: string[]): Line[] {
  const covered = new Set<string>();
  const lines: Line[] = [];
  for (const top of [...goals, ...BRANCHES.map((b) => MAIN_LINES[b.id])]) {
    if (!findSkill(top) || covered.has(top)) continue;
    const ids = [top, ...ancestorsOf(top)].sort((a, b) => getSkill(a).tier - getSkill(b).tier);
    ids.forEach((id) => covered.add(id));
    lines.push({ top, ids });
  }
  return lines;
}

/** Starts from what's already mastered: it never asks about those. */
export function startAnswers(lines: Line[], progress: Progress): Answers {
  const can: Record<string, Can> = {};
  for (const id of lines.flatMap((l) => l.ids)) if (progress.status[id] === 'mastered') can[id] = 'yes';
  return { can, counts: {} };
}

/**
 * Records an answer. Doing a skill means you can do everything it builds on; not doing it means nothing that builds on it
 * either. Those follow only where you haven't said otherwise.
 */
export function answer(prev: Answers, id: string, can: Can, count?: number): Answers {
  const next = { ...prev.can, [id]: can };
  for (const sid of can === 'yes' ? ancestorsOf(id) : descendantsOf(id)) next[sid] ??= can;
  const counts = { ...prev.counts };
  if (count !== undefined) counts[id] = count;
  else if (can === 'no') delete counts[id];
  return { can: next, counts };
}

/**
 * The skill that settles the most either way: a yes settles everything it builds on, a no everything built on it.
 * Ties go to the easier skill.
 */
function bestSplit(open: Set<string>): string {
  const settled = (ids: Set<string>) => 1 + [...ids].filter((id) => open.has(id)).length;
  let best = '';
  let bestScore = -1;
  for (const id of open) {
    const score = Math.min(settled(ancestorsOf(id)), settled(descendantsOf(id)));
    if (score > bestScore) [best, bestScore] = [id, score];
  }
  return best;
}

export interface Step {
  /** Whether you can do the skill at all, or your best single set of it. */
  kind: 'can' | 'count';
  id: string;
}

/**
 * The next question, line by line: whether you can do its skills until it's settled, then your best set of the hardest
 * one you can do. That waits until nothing built on it is still open, in case a later line finds a harder one.
 */
export function nextStep(lines: Line[], answers: Answers, progress: Progress): Step | undefined {
  const scope = new Set(lines.flatMap((l) => l.ids));
  const needsCount = (id: string) =>
    answers.can[id] === 'yes' &&
    progress.status[id] !== 'mastered' &&
    !(id in answers.counts) &&
    [...descendantsOf(id)].every((d) => !scope.has(d) || answers.can[d] === 'no');
  const asked: string[] = [];
  for (const line of lines) {
    const open = new Set(line.ids.filter((id) => !(id in answers.can)));
    if (open.size) return { kind: 'can', id: bestSplit(open) };
    asked.push(...line.ids);
    const id = asked.find(needsCount);
    if (id) return { kind: 'count', id };
  }
  return undefined;
}

/** The hardest skills you said you can do: nothing built on them, among the questions, got a yes. */
export function hardestYes(lines: Line[], answers: Answers): string[] {
  const scope = new Set(lines.flatMap((l) => l.ids));
  return [...scope].filter(
    (id) => answers.can[id] === 'yes' && ![...descendantsOf(id)].some((d) => scope.has(d) && answers.can[d] === 'yes'),
  );
}

/** Questions still open, and best sets still needed, for a rough progress bar. */
export function questionsLeft(lines: Line[], answers: Answers, progress: Progress): number {
  const open = new Set(lines.flatMap((l) => l.ids).filter((id) => !(id in answers.can))).size;
  const counts = hardestYes(lines, answers).filter((id) => progress.status[id] !== 'mastered' && !(id in answers.counts)).length;
  return open + counts;
}

/** Stops asking: open questions count as no, and best sets you haven't given are left out. */
export function skipRest(lines: Line[], answers: Answers): Answers {
  const can = { ...answers.can };
  for (const id of lines.flatMap((l) => l.ids)) can[id] ??= 'no';
  const counts = { ...answers.counts };
  for (const id of hardestYes(lines, { can, counts })) counts[id] ??= 0;
  return { can, counts };
}

/**
 * The best single set that shows you'd meet the standard on every set, since sets in a row come out lower than a max.
 * Stretches only ask for the position, so holding the standard once is enough.
 */
export function masteredAt(skill: Skill): number {
  const stretch = skill.branch === 'mobility' && skill.measure === 'hold';
  return stretch ? skill.standard.value : Math.ceil(skill.standard.value / SET_SHARE);
}

export interface Placed {
  id: string;
  value: number;
  mastered: boolean;
  /** Per-set target to start from, when not mastered. */
  target: number;
}

export interface PlacementResult {
  /** Skills to mark as mastered, with everything they build on. */
  mark: string[];
  /** Best sets you gave. */
  placement: Placement;
  /** What each of your hardest skills came out as. */
  placed: Placed[];
}

/**
 * What your answers mean: everything below your hardest skills is mastered, and each hardest skill is mastered too when
 * your best set is high enough. Otherwise its target starts from your best set.
 */
export function placementResult(lines: Line[], answers: Answers, progress: Progress, date: string, at: number): PlacementResult {
  const mark: string[] = [];
  const placement: Placement = {};
  const placed: Placed[] = [];
  for (const [id, value] of Object.entries(answers.counts)) {
    if (value > 0 && answers.can[id] === 'yes') placement[id] = { value, date, at };
  }
  for (const id of hardestYes(lines, answers)) {
    if (progress.status[id] === 'mastered') continue;
    const skill = getSkill(id);
    const value = answers.counts[id] ?? 0;
    const mastered = value >= masteredAt(skill);
    if (mastered) mark.push(id);
    else mark.push(...skill.requires);
    if (value > 0) placed.push({ id, value, mastered, target: mastered ? skill.standard.value : placedTarget(skill, value) });
  }
  return { mark: [...new Set(mark)], placement, placed };
}
