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

  it('keeps a skill you’ve already done open when steps are added before it', () => {
    // Dips logged, or a best set given in Find my level, before the support hold and negative dip were added in front.
    const manual = markMastered({}, 'push-up', '2026-01-01');
    const p = computeProgress([log('2026-01-02', ex('dip', [8, 8, 8], 8))], manual);
    expect(p.status['negative-dip']).toBe('locked');
    expect(p.status.dip).toBe('unlocked');
    expect(computeProgress([], manual, { dip: { value: 8, date: '2026-01-02', at: 0 } }).status.dip).toBe('unlocked');
  });
});

describe('manual mastery', () => {
  it('marks everything a skill builds on, and unmarking removes what builds on it', () => {
    const manual = markMastered({}, 'pull-up', '2026-01-01');
    expect(Object.keys(manual).sort()).toEqual(['dead-hang', 'incline-row', 'inverted-row', 'negative-pull-up', 'pull-up', 'scap-pull']);
    const p = computeProgress([], manual);
    expect(p.status['chest-to-bar-pull-up']).toBe('unlocked');
    expect(p.status['tuck-front-lever']).toBe('locked'); // also needs the hollow hold

    expect(Object.keys(unmarkMastered(manual, 'scap-pull')).sort()).toEqual(['dead-hang', 'incline-row', 'inverted-row']);
  });

  it('counts the steps before a mastered skill as mastered, even ones added to the tree later', () => {
    // Saved before toe touch existed: only the pike fold was marked.
    const p = computeProgress([], { 'pike-fold': '2026-01-01' });
    expect(p.status['toe-touch']).toBe('mastered');
    expect(p.status['half-split']).toBe('unlocked');
  });
});

describe('max tests', () => {
  it('count toward your best set and rank, but not your target, streak or mastery', () => {
    const manual = markMastered(markMastered({}, 'incline-push-up', '2026-01-01'), 'knee-push-up', '2026-01-01');
    const test = (values: number[], belowStandard?: boolean): LoggedExercise => ({ ...ex('push-up', values, 8), sets: 1, test: true, belowStandard });
    const before = computeProgress([], manual).states['push-up'];

    const tested = computeProgress([log('2026-02-01', test([20])), log('2026-02-03', test([20]))], manual);
    expect(tested.states['push-up']).toEqual({ ...before, best: 20, rankBest: 20, lastTest: '2026-02-03' });
    expect(tested.status['push-up']).toBe('unlocked');

    // Out of position, it's still your best set but doesn't count toward your rank.
    expect(computeProgress([log('2026-02-01', test([20], true))], manual).states['push-up']).toMatchObject({ best: 20, rankBest: 0 });
  });
});

describe('reported best sets', () => {
  it('set your target and best set without counting as training, in order with your workouts', () => {
    const manual = markMastered(markMastered({}, 'incline-push-up', '2026-01-01'), 'knee-push-up', '2026-01-01');
    const at = (date: string, value: number, t = 0) => ({ 'push-up': { value, date, at: t } });

    const placed = computeProgress([], manual, at('2026-02-01', 10)).states['push-up'];
    expect(placed).toMatchObject({ target: 7, best: 10, rankBest: 10, sessions: 0, streak: 0 });

    // A workout after it goes on from there; reporting again later, like after a break, resets the target.
    const workout = log('2026-02-02', ex('push-up', [7, 7, 7], 7));
    expect(computeProgress([workout], manual, at('2026-02-01', 10)).states['push-up'].target).toBe(8);
    expect(computeProgress([workout], manual, at('2026-03-01', 4)).states['push-up']).toMatchObject({ target: 3, best: 7 });

    // A mastered skill keeps the standard as its target.
    const mastered = computeProgress([], markMastered(manual, 'push-up', '2026-01-01'), at('2026-02-01', 10)).states['push-up'];
    expect(mastered).toMatchObject({ target: 15, best: 10 });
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
