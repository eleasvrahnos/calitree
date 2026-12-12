import { describe, expect, it } from 'vitest';
import { type ActiveExercise, type ActiveWorkout, doseTimer, focusIndex, workoutSteps } from './workout';

const exercise = (skillId: string, sets: number): ActiveExercise => ({
  skillId,
  target: 8,
  sets: Array.from({ length: sets }, () => ({ value: 8, done: false })),
  role: 'strength',
  reason: '',
  felt: 'good',
});

const workout = (patch: Partial<ActiveWorkout> = {}): ActiveWorkout => ({
  id: 'w1',
  date: '2026-12-12',
  day: 'train',
  title: 'Training',
  startedAt: 0,
  warmup: [{ name: 'Jog', dose: '1 min' }],
  finisher: [{ name: 'YTW', dose: '2 × 8' }],
  cooldown: [{ name: 'Cobra', dose: '30 s' }],
  drillsDone: [],
  exercises: [exercise('push-up', 2), exercise('pull-up', 1)],
  ...patch,
});

describe('focus mode steps', () => {
  it('goes warm-up, each set in order, shoulder care, cool-down, then finishing', () => {
    expect(workoutSteps(workout()).map((s) => s.key)).toEqual([
      'warmup:Jog',
      'set:0:0',
      'set:0:1',
      'set:1:0',
      'finisher:YTW',
      'cooldown:Cobra',
      'finish',
    ]);
  });

  it('handles workouts started before the cool-down existed', () => {
    expect(workoutSteps(workout({ cooldown: undefined })).map((s) => s.key)).toEqual(['warmup:Jog', 'set:0:0', 'set:0:1', 'set:1:0', 'finisher:YTW', 'finish']);
  });

  it('starts at the first step not done yet', () => {
    const w = workout({ drillsDone: ['warmup:Jog'] });
    w.exercises[0].sets[0].done = true;
    expect(workoutSteps(w)[focusIndex(w)].key).toBe('set:0:1');
  });

  it('returns to the step you were on, even if it is done', () => {
    const w = workout({ drillsDone: ['warmup:Jog'], focusStep: 'warmup:Jog' });
    expect(workoutSteps(w)[focusIndex(w)].key).toBe('warmup:Jog');
  });

  it('goes to finishing once everything is done', () => {
    const w = workout({ drillsDone: ['warmup:Jog', 'finisher:YTW', 'cooldown:Cobra'] });
    for (const ex of w.exercises) for (const s of ex.sets) s.done = true;
    expect(workoutSteps(w)[focusIndex(w)].key).toBe('finish');
  });
});

describe('drill timers', () => {
  it('times doses in seconds or minutes, twice when per side', () => {
    expect(doseTimer('30 s')).toEqual({ seconds: 30, sides: 1 });
    expect(doseTimer('2 min')).toEqual({ seconds: 120, sides: 1 });
    expect(doseTimer('30 s per side')).toEqual({ seconds: 30, sides: 2 });
    expect(doseTimer('30 s per arm')).toEqual({ seconds: 30, sides: 2 });
  });

  it('leaves reps and mixed doses untimed', () => {
    expect(doseTimer('10 each way')).toBeUndefined();
    expect(doseTimer('2 × 12')).toBeUndefined();
    expect(doseTimer('20 s + 5 reps')).toBeUndefined();
  });
});
