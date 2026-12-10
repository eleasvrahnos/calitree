import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type Felt, type Progress, type WorkoutLog, feltHint } from '../lib/progress';
import { beep, unlockAudio } from '../lib/sound';
import { type Settings, setActiveWorkout } from '../lib/storage';
import { type Skill, SKILLS, demoQuery, formatRest, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import { type ActiveExercise, type ActiveWorkout, setsDone, swapExercise, toLog, totalSets } from '../lib/workout';
import { figureFor } from '../lib/figures';
import type { Drill } from '../lib/routine';
import DemoLink from './DemoLink';
import Figure from './Figure';
import Icon from './Icon';

interface WorkoutProps {
  workout: ActiveWorkout;
  progress: Progress;
  settings: Settings;
  onOpenSkill: (id: string) => void;
  onOpenDrill: (drill: Drill) => void;
  onFinish: (log: WorkoutLog) => void;
  onDiscard: () => void;
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const FELT: { value: Felt; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'good', label: 'Good' },
  { value: 'hard', label: 'Hard' },
];

interface DrillListProps {
  title: string;
  section: string;
  drills: Drill[];
  done: string[];
  onToggle: (key: string) => void;
  onOpenDrill: (drill: Drill) => void;
  note?: string;
}

function DrillList({ title, section, drills, done, onToggle, onOpenDrill, note }: DrillListProps) {
  if (!drills.length) return null;
  return (
    <section className="card drill-card">
      <h2>{title}</h2>
      {note && <p className="muted small">{note}</p>}
      <ul className="drill-list">
        {drills.map((d) => {
          const key = `${section}:${d.name}`;
          return (
            <li key={key}>
              <label>
                <input type="checkbox" checked={done.includes(key)} onChange={() => onToggle(key)} />
                <button type="button" className="link-btn drill-name" onClick={() => onOpenDrill(d)}>
                  {d.name}
                </button>
                <span className="muted small">{d.dose}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Full-screen stopwatch for holds: 3-second lead-in, then counts up and beeps at the target. */
function HoldTimer({ skill, target, sound, onStop, onCancel }: { skill: Skill; target: number; sound: boolean; onStop: (s: number) => void; onCancel: () => void }) {
  const [startAt] = useState(() => Date.now() + 3000);
  const now = useNow(100);
  const beeped = useRef(false);
  const elapsed = (now - startAt) / 1000;
  const counting = elapsed >= 0;
  useEffect(() => {
    if (elapsed >= target && !beeped.current) {
      beeped.current = true;
      beep(sound, 2);
    }
  }, [elapsed, target, sound]);
  const pct = counting ? Math.min(1, elapsed / target) : 0;
  return (
    <div className="hold-overlay" role="dialog" aria-label={`${skill.name} timer`}>
      <p className="muted">{skill.name}</p>
      <div className={`hold-ring${pct >= 1 ? ' reached' : ''}`} style={{ '--pct': pct * 100 } as CSSProperties}>
        <span>{counting ? Math.floor(elapsed) : Math.ceil(-elapsed)}</span>
      </div>
      <p className="muted">{counting ? `Target ${target} s${skill.perSide ? ' per side' : ''}` : 'Get in position'}</p>
      <button className="btn btn-primary btn-large hold-stop" onClick={() => onStop(counting ? Math.floor(elapsed) : 0)}>
        Stop
      </button>
      <button className="btn btn-ghost" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

interface CardProps {
  ex: ActiveExercise;
  index: number;
  progress: Progress;
  onChange: (ex: ActiveExercise) => void;
  onSetDone: (index: number, setIndex: number) => void;
  onTime: (setIndex: number) => void;
  onSwap: (skillId: string) => void;
  onOpenSkill: (id: string) => void;
}

function ExerciseCard({ ex, index, progress, onChange, onSetDone, onTime, onSwap, onOpenSkill }: CardProps) {
  const skill = getSkill(ex.skillId);
  const figure = figureFor(skill.id);
  const u = unit(skill);
  const step = skill.measure === 'hold' && skill.step >= 5 ? 5 : 1;
  const swaps = SKILLS.filter((s) => s.branch === skill.branch && s.id !== skill.id && progress.status[s.id] !== 'locked').sort(
    (a, b) => a.tier - b.tier || a.lane - b.lane,
  );
  const setValue = (j: number, value: number) =>
    onChange({ ...ex, sets: ex.sets.map((s, k) => (k === j ? { ...s, value: Math.max(0, Math.min(999, value)) } : s)) });
  const allDone = ex.sets.every((s) => s.done);

  return (
    <section className={`card exercise${allDone ? ' complete' : ''}`} style={{ '--branch': getBranch(skill.branch).color } as CSSProperties}>
      <div className="exercise-head">
        <div className="exercise-title">
          <button className="exercise-name" onClick={() => onOpenSkill(skill.id)}>
            {skill.name}
          </button>
          <span className="muted small">{ex.reason}</span>
        </div>
        <div className="exercise-dose">
          <span className="chip">{formatSets(skill, ex.sets.length, ex.target)}</span>
          <span className="muted small">Rest {formatRest(skill.restSec)}</span>
        </div>
      </div>

      <details className="howto">
        <summary>How to</summary>
        {figure && <Figure spec={figure} color={getBranch(skill.branch).color} label={skill.name} small />}
        <p>{skill.howTo}</p>
        <ul className="cues">
          {skill.cues.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        {skill.equipment && <p className="muted small">You need: {skill.equipment}</p>}
        <DemoLink query={demoQuery(skill)} />
      </details>

      <ol className="set-list">
        {ex.sets.map((s, j) => (
          <li key={j} className={s.done ? 'done' : ''}>
            <span className="set-label">Set {j + 1}</span>
            <div className="stepper">
              <button aria-label="Less" onClick={() => setValue(j, s.value - step)}>
                <Icon name="minus" size={16} />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={s.value}
                aria-label={`Set ${j + 1} ${u}`}
                onChange={(e) => setValue(j, Number(e.target.value) || 0)}
              />
              <button aria-label="More" onClick={() => setValue(j, s.value + step)}>
                <Icon name="plus" size={16} />
              </button>
            </div>
            <span className="muted small set-unit">
              {u}
              {skill.perSide ? '/side' : ''}
            </span>
            {skill.measure === 'hold' && (
              <button className="icon-btn timer-btn" aria-label="Time this set" onClick={() => onTime(j)}>
                <Icon name="timer" />
              </button>
            )}
            <button className={`check-btn${s.done ? ' on' : ''}`} aria-label={s.done ? 'Mark not done' : 'Mark done'} aria-pressed={s.done} onClick={() => onSetDone(index, j)}>
              <Icon name="check" />
            </button>
          </li>
        ))}
      </ol>

      {skill.standardNote && (
        <label className="option toggle reached">
          <span>
            Reached the position
            <span className="muted small block">
              {skill.standardNote.charAt(0).toUpperCase() + skill.standardNote.slice(1)}. Only sets in this position count toward
              mastering it.
            </span>
          </span>
          <input type="checkbox" checked={!!ex.reached} onChange={(e) => onChange({ ...ex, reached: e.target.checked })} />
        </label>
      )}

      <div className="exercise-foot">
        <div className="segmented small-seg" aria-label="How did it feel?">
          {FELT.map((f) => (
            <button key={f.value} className={ex.felt === f.value ? 'active' : ''} onClick={() => onChange({ ...ex, felt: f.value })}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="row">
          <button className="btn btn-ghost btn-small" onClick={() => onChange({ ...ex, sets: [...ex.sets, { value: ex.target, done: false }] })}>
            <Icon name="plus" size={14} /> Set
          </button>
          {swaps.length > 0 && (
            <label className="swap">
              <Icon name="swap" size={14} />
              <select value="" onChange={(e) => e.target.value && onSwap(e.target.value)} aria-label="Swap for another skill">
                <option value="">Swap</option>
                {swaps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {progress.status[s.id] === 'mastered' ? ' (mastered)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      <p className="muted small felt-hint">
        <strong>{FELT.find((f) => f.value === ex.felt)!.label}:</strong> {feltHint(skill, ex.felt)}
      </p>
    </section>
  );
}

export default function Workout({ workout, progress, settings, onOpenSkill, onOpenDrill, onFinish, onDiscard }: WorkoutProps) {
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [timing, setTiming] = useState<{ ex: number; set: number } | null>(null);
  const now = useNow(rest ? 250 : 1000);

  const save = (w: ActiveWorkout) => setActiveWorkout(w);
  const updateExercise = (i: number, ex: ActiveExercise) => save({ ...workout, exercises: workout.exercises.map((e, k) => (k === i ? ex : e)) });

  useEffect(() => {
    if (!rest) return;
    const id = setTimeout(() => {
      setRest(null);
      beep(settings.sound, 2);
    }, rest.endsAt - Date.now());
    return () => clearTimeout(id);
  }, [rest, settings.sound]);

  const markDone = (i: number, j: number, value?: number) => {
    unlockAudio();
    const ex = workout.exercises[i];
    const done = value !== undefined ? true : !ex.sets[j].done;
    updateExercise(i, { ...ex, sets: ex.sets.map((s, k) => (k === j ? { value: value ?? s.value, done } : s)) });
    const setsLeft = totalSets(workout) - setsDone(workout) - (ex.sets[j].done ? 0 : 1);
    if (done && settings.autoRest && setsLeft > 0) {
      const restSec = getSkill(ex.skillId).restSec;
      setRest({ endsAt: Date.now() + restSec * 1000, total: restSec });
    }
  };

  const toggleDrill = (key: string) =>
    save({ ...workout, drillsDone: workout.drillsDone.includes(key) ? workout.drillsDone.filter((d) => d !== key) : [...workout.drillsDone, key] });

  const done = setsDone(workout);
  const total = totalSets(workout);

  const finish = () => {
    if (!done) {
      if (confirm('No sets are ticked off. Discard this workout?')) onDiscard();
      return;
    }
    if (done < total && !confirm(`${total - done} sets aren't ticked off and won't count. Finish anyway?`)) return;
    onFinish(toLog(workout));
  };

  const timingEx = timing ? workout.exercises[timing.ex] : null;

  return (
    <div className="page workout">
      <div className="workout-head">
        <span className="muted small">
          <Icon name="history" size={14} /> {clock((now - workout.startedAt) / 1000)}
        </span>
        <span className="muted small">
          {done}/{total} sets
        </span>
      </div>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>

      <DrillList title="Warm-up" section="warmup" drills={workout.warmup} done={workout.drillsDone} onToggle={toggleDrill} onOpenDrill={onOpenDrill} />
      {workout.exercises.map((ex, i) => (
        <ExerciseCard
          key={`${i}-${ex.skillId}`}
          ex={ex}
          index={i}
          progress={progress}
          onChange={(next) => updateExercise(i, next)}
          onSetDone={(ei, j) => markDone(ei, j)}
          onTime={(j) => {
            unlockAudio();
            setRest(null);
            setTiming({ ex: i, set: j });
          }}
          onSwap={(id) => save(swapExercise(workout, i, id, progress))}
          onOpenSkill={onOpenSkill}
        />
      ))}
      <DrillList
        title="Shoulder care"
        section="finisher"
        drills={workout.finisher}
        done={workout.drillsDone}
        onToggle={toggleDrill}
        onOpenDrill={onOpenDrill}
      />
      <DrillList
        title="Cool-down"
        section="cooldown"
        note="Relaxed stretches. Breathe slowly and sink a little deeper each breath out; never bounce or force it."
        drills={workout.cooldown ?? []}
        done={workout.drillsDone}
        onToggle={toggleDrill}
        onOpenDrill={onOpenDrill}
      />

      <div className="start-bar workout-bar">
        {rest && (
          <div className="rest-timer" role="timer">
            <span className="rest-label">Rest</span>
            <strong>{clock(Math.min(rest.total, Math.ceil((rest.endsAt - now) / 1000)))}</strong>
            <div className="rest-track" aria-hidden="true">
              <div style={{ width: `${Math.max(0, Math.min(1, (rest.endsAt - now) / (rest.total * 1000))) * 100}%` }} />
            </div>
            <button className="btn btn-secondary btn-small" onClick={() => setRest({ endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>
              +15 s
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => setRest(null)}>
              Skip
            </button>
          </div>
        )}
        <div className="workout-actions">
          <button className="btn btn-ghost" onClick={() => confirm('Discard this workout? Nothing will be saved.') && onDiscard()}>
            Discard
          </button>
          <button className="btn btn-primary" onClick={finish}>
            <Icon name="check" size={18} /> Finish
          </button>
        </div>
      </div>

      {timing && timingEx && (
        <HoldTimer
          skill={getSkill(timingEx.skillId)}
          target={timingEx.target}
          sound={settings.sound}
          onCancel={() => setTiming(null)}
          onStop={(seconds) => {
            const t = timing;
            setTiming(null);
            if (seconds > 0) markDone(t.ex, t.set, seconds);
          }}
        />
      )}
    </div>
  );
}
