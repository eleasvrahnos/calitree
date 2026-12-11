import { describe, expect, it } from 'vitest';
import { type Answers, type Line, type Step, answer, nextStep, placementLines, placementResult, skipRest, startAnswers } from './placement';
import { type Progress, computeProgress, markMastered } from './progress';
import { ancestorsOf } from './skills';

/** Answers every question as someone whose hardest skills are `hardest`, with `best` as every best set. */
function walk(lines: Line[], hardest: string[], best: number, progress: Progress = computeProgress([])) {
  const can = (id: string) => hardest.some((h) => h === id || ancestorsOf(h).has(id));
  let answers: Answers = startAnswers(lines, progress);
  const steps: Step[] = [];
  for (let step = nextStep(lines, answers, progress); step; step = nextStep(lines, answers, progress)) {
    if (steps.length > 100) throw new Error('Never finished');
    steps.push(step);
    answers = step.kind === 'can' ? answer(answers, step.id, can(step.id) ? 'yes' : 'no') : answer(answers, step.id, 'yes', best);
  }
  return { steps, answers, result: placementResult(lines, answers, progress, '2026-03-02', 1) };
}

const pullLine = () => placementLines([]).filter((l) => l.top === 'one-arm-pull-up');
const counted = (steps: Step[]) => steps.filter((s) => s.kind === 'count').map((s) => s.id);

describe('finding your level', () => {
  it('finds the hardest skill on a line in a few questions, then asks for your best set of it', () => {
    const { steps, result } = walk(pullLine(), ['pull-up'], 7);
    expect(steps.filter((s) => s.kind === 'can').length).toBeLessThanOrEqual(4);
    expect(counted(steps)).toEqual(['pull-up']);
    // 7 is short of the 15 that shows 3 × 10, so it starts from 70% of it with everything before it mastered.
    expect(result.placed).toEqual([{ id: 'pull-up', value: 7, mastered: false, target: 5 }]);
    const manual = result.mark.reduce((m, id) => markMastered(m, id, '2026-03-02'), {});
    const p = computeProgress([], manual, result.placement);
    expect(p.status['negative-pull-up']).toBe('mastered');
    expect(p.status['pull-up']).toBe('unlocked');
    expect(p.states['pull-up']).toMatchObject({ target: 5, best: 7, sessions: 0 });

    expect(walk(pullLine(), ['pull-up'], 15).result.mark).toContain('pull-up');
  });

  it('asks about goals first and never about what you already mastered', () => {
    const progress = computeProgress([], markMastered({}, 'push-up', '2026-01-01'));
    const { steps } = walk(placementLines(['muscle-up']), ['pull-up'], 5, progress);
    expect(ancestorsOf('muscle-up').has(steps[0].id)).toBe(true);
    expect(steps.some((s) => progress.status[s.id] === 'mastered')).toBe(false);
  });

  it('waits for later lines before asking for a best set, in case they find a harder skill', () => {
    // The front lever line covers the pull-up, but the pull line after it finds the wide pull-up.
    const { steps } = walk(placementLines(['tuck-front-lever']), ['wide-pull-up', 'hollow-hold'], 5);
    expect(counted(steps)).toContain('wide-pull-up');
    expect(counted(steps)).not.toContain('pull-up');
  });

  it('moves down a step when you can’t do the skill after all, and asks the rest as no when you stop', () => {
    const lines = pullLine();
    const progress = computeProgress([]);
    let answers = startAnswers(lines, progress);
    answers = answer(answers, 'pull-up', 'yes');
    answers = answer(answers, 'wide-pull-up', 'no');
    expect(nextStep(lines, answers, progress)).toEqual({ kind: 'count', id: 'pull-up' });
    answers = answer(answers, 'pull-up', 'no');
    expect(nextStep(lines, answers, progress)).toEqual({ kind: 'count', id: 'negative-pull-up' });

    const stopped = skipRest(lines, answer(startAnswers(lines, progress), 'pull-up', 'yes'));
    expect(nextStep(lines, stopped, progress)).toBeUndefined();
    expect(placementResult(lines, stopped, progress, '2026-03-02', 1).mark).toEqual(['negative-pull-up']);
  });
});
