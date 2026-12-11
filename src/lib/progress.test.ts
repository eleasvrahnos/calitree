import { describe, expect, it } from 'vitest';
import { type LoggedExercise, type WorkoutLog, computeProgress, markMastered, nextTarget, summarize, unmarkMastered } from './progress';
import { getSkill } from './skills';

const pushUp = getSkill('push-up'); // standard 3 × 15, step 1
const plank = getSkill('plank'); // standard 3 × 60 s, step 5

const ex = (skillId: string, values: number[], target: number, felt: LoggedExercise['felt'] = 'good'): LoggedExercise => ({
  skillId,
  sets: 3,
  target,
  values,
  felt,
});

let n = 0;
const log = (date: string, ...exercises: LoggedExercise[]): WorkoutLog => ({
  id: `w${++n}`,
  date,
  startedAt: n,
  finishedAt: n,
  day: 'train',
  exercises,
});

describe('nextTarget', () => {
  it('adds a step when every set hits the target, two when it felt easy, none when hard', () => {
    expect(nextTarget(pushUp, ex('push-up', [8, 8, 8], 8))).toBe(9);
    expect(nextTarget(pushUp, ex('push-up', [8, 8, 8], 8, 'easy'))).toBe(10);
    expect(nextTarget(pushUp, ex('push-up', [8, 8, 8], 8, 'hard'))).toBe(8);
  });

  it('jumps to your weakest set when you beat the target', () => {
    expect(nextTarget(pushUp, ex('push-up', [13, 12, 12], 8))).toBe(12);
  });

  it('keeps the target after a near miss and lowers it after a clear miss', () => {
    expect(nextTarget(pushUp, ex('push-up', [8, 8, 7], 8))).toBe(8);
    expect(nextTarget(pushUp, ex('push-up', [8, 6, 5], 8))).toBe(7);
    expect(nextTarget(plank, ex('plank', [45, 40, 38], 45))).toBe(45);
    expect(nextTarget(plank, ex('plank', [40, 30, 25], 45))).toBe(40);
  });

  it("doesn't raise the target when sets were skipped, and stops at the standard", () => {
    expect(nextTarget(pushUp, ex('push-up', [10, 10], 8))).toBe(8);
    expect(nextTarget(pushUp, ex('push-up', [20, 20, 20], 14))).toBe(15);
  });

  it('moves one step further with faster targets, except when it felt hard', () => {
    const fast = (values: number[], felt: LoggedExercise['felt']) => ({ ...ex('push-up', values, 8, felt), fast: true });
    expect(nextTarget(pushUp, fast([8, 8, 8], 'good'))).toBe(10);
    expect(nextTarget(pushUp, fast([8, 8, 8], 'easy'))).toBe(11);
    expect(nextTarget(pushUp, fast([8, 8, 8], 'hard'))).toBe(8);
  });

  it('counts only your best sets when an extra set was planned', () => {
    const extra = (values: number[]) => ({ ...ex('push-up', values, 8), sets: 4 });
    expect(nextTarget(pushUp, extra([8, 8, 8, 6]))).toBe(9);
    expect(nextTarget(pushUp, extra([8, 8, 8]))).toBe(9);
    expect(nextTarget(pushUp, extra([8, 8, 6, 5]))).toBe(8);
  });
});

describe('computeProgress', () => {
  it('masters a skill after two sessions in a row at the standard, then unlocks what it leads to', () => {
    const manual = markMastered(markMastered({}, 'incline-push-up', '2026-01-01'), 'knee-push-up', '2026-01-01');
    const first = log('2026-01-02', ex('push-up', [15, 15, 15], 15));
    const miss = log('2026-01-04', ex('push-up', [15, 14, 12], 15));
    const again = log('2026-01-06', ex('push-up', [16, 15, 15], 15));
    const last = log('2026-01-08', ex('push-up', [15, 15, 15], 15));

    const notYet = computeProgress([first, miss, again], manual);
    expect(notYet.status['push-up']).toBe('unlocked');
    expect(notYet.states['push-up'].streak).toBe(1);
    expect(notYet.status['diamond-push-up']).toBe('locked');

    const done = computeProgress([last, first, miss, again], manual);
    expect(done.status['push-up']).toBe('mastered');
    expect(done.states['push-up'].masteredOn).toBe('2026-01-08');
    expect(done.status['diamond-push-up']).toBe('unlocked');
    expect(done.status['pike-push-up']).toBe('unlocked');

    const summary = summarize(notYet, done, last);
    expect(summary.mastered.map((s) => s.id)).toEqual(['push-up']);
    expect(summary.unlocked.map((s) => s.id)).toEqual(expect.arrayContaining(['diamond-push-up', 'planche-lean', 'pike-push-up']));
  });
});

describe('manual mastery', () => {
  it('marks everything a skill builds on, and unmarking removes what builds on it', () => {
    const manual = markMastered({}, 'pull-up', '2026-01-01');
    expect(Object.keys(manual).sort()).toEqual(['dead-hang', 'negative-pull-up', 'pull-up', 'scap-pull']);
    const p = computeProgress([], manual);
    expect(p.status['chest-to-bar-pull-up']).toBe('unlocked');
    expect(p.status['tuck-front-lever']).toBe('locked'); // also needs the hollow hold

    expect(Object.keys(unmarkMastered(manual, 'scap-pull'))).toEqual(['dead-hang']);
  });

  it('counts the steps before a mastered skill as mastered, even ones added to the tree later', () => {
    // Saved before toe touch existed: only the pike fold was marked.
    const p = computeProgress([], { 'pike-fold': '2026-01-01' });
    expect(p.status['toe-touch']).toBe('mastered');
    expect(p.status['half-split']).toBe('unlocked');
  });
});

describe('position standards', () => {
  it('only counts sets toward mastery when you reached the position', () => {
    const touch = (date: string, belowStandard?: boolean) => log(date, { ...ex('toe-touch', [30, 30, 30], 30), belowStandard });
    const notReached = computeProgress([touch('2026-02-01', true), touch('2026-02-03', true)]);
    expect(notReached.status['toe-touch']).toBe('unlocked');
    expect(notReached.states['toe-touch'].target).toBe(30);

    const reached = computeProgress([touch('2026-02-01'), touch('2026-02-03')]);
    expect(reached.status['toe-touch']).toBe('mastered');
    expect(reached.status['pike-fold']).toBe('unlocked');
  });
});
