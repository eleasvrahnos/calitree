import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ActiveExercise, ActiveWorkout } from '../lib/workout';
import WorkoutFocus from './WorkoutFocus';

function renderExercise(ex: ActiveExercise, set = 0) {
  const workout: ActiveWorkout = {
    id: 'w1',
    date: '2026-12-12',
    day: 'train',
    title: 'Training',
    startedAt: 0,
    warmup: [],
    finisher: [],
    drillsDone: [],
    exercises: [ex],
    focusStep: `set:0:${set}`,
  };
  return renderToStaticMarkup(
    <WorkoutFocus
      workout={workout}
      sound={false}
      now={0}
      rest={null}
      onRest={() => {}}
      onSave={() => {}}
      onLog={() => {}}
      onTime={() => {}}
      onOpenSkill={() => {}}
      onOpenDrill={() => {}}
      onFinish={() => {}}
      onDiscard={() => {}}
    />,
  );
}

const exercise: ActiveExercise = {
  skillId: 'ninety-degree-hold',
  target: 8,
  sets: [{ value: 8, done: false }, { value: 8, done: false }],
  role: 'strength',
  reason: '',
  felt: 'good',
};

describe('focus mode position toggle', () => {
  it('shows the toggle on each set before it is logged and preserves its checked state', () => {
    expect(renderExercise(exercise)).toContain('Reached the position');
    const laterSet = renderExercise({ ...exercise, reached: true }, 1);
    expect(laterSet).toContain('Reached the position');
    expect(laterSet).toMatch(/type="checkbox" checked=""/);
  });

  it('shows the toggle for max tests but not for skills without a position standard', () => {
    expect(renderExercise({ ...exercise, test: true })).toContain('Only a set in this position counts toward your rank.');
    expect(renderExercise({ ...exercise, skillId: 'push-up' })).not.toContain('Reached the position');
  });
});
