import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type WorkoutLog, feltHint } from '../lib/progress';
import { beep, unlockAudio } from '../lib/sound';
import { type Settings, setActiveWorkout, updateSettings } from '../lib/storage';
import { type Skill, demoQuery, formatRest, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import { formatValue, maxTestHint } from '../lib/ranks';
import { type ActiveExercise, type ActiveWorkout, DRILL_SECTIONS, FELT, formatClock, setsDone, toLog, totalSets } from '../lib/workout';
import { figureFor } from '../lib/figures';
import type { Drill } from '../lib/routine';
import DemoLink from './DemoLink';
import Dialog from './Dialog';
import Figure from './Figure';
import Icon from './Icon';
import WorkoutFocus from './WorkoutFocus';

interface WorkoutProps {
  workout: ActiveWorkout;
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

const LEAD_IN_MS = 3000;
const SWITCH_SIDES_MS = 5000;

interface HoldTimerProps {
  skill: Skill;
  target: number;
  label?: string;
  sound: boolean;
  /** `seconds` is the weaker side for per-side holds; `sides` has each side's time, leaving out sides you skipped. */
  onStop: (seconds: number, sides: number[]) => void;
  onCancel: () => void;
}

/** Full-screen stopwatch for holds: 3-second lead-in, then counts up and beeps at the target. Per-side holds time each side in turn. */
export function HoldTimer({ skill, target, label, sound, onStop, onCancel }: HoldTimerProps) {
  const sideCount = skill.perSide ? 2 : 1;
  const [startAt, setStartAt] = useState(() => Date.now() + LEAD_IN_MS);
  // Seconds held on each finished side; null when you moved on during the lead-in.
  const [held, setHeld] = useState<(number | null)[]>([]);
  const now = useNow(100);
  const beeped = useRef(false);
  const elapsed = (now - startAt) / 1000;
  const counting = elapsed >= 0;
  const side = held.length;
  const last = side === sideCount - 1;
  useEffect(() => {
    if (elapsed >= target && !beeped.current) {
      beeped.current = true;
      beep(sound, 2);
    }
  }, [elapsed, target, sound]);

  const stop = () => {
    const all = [...held, counting ? Math.floor(elapsed) : null];
    if (!last) {
      beeped.current = false;
      setHeld(all);
      setStartAt(Date.now() + SWITCH_SIDES_MS);
      return;
    }
    const sides = all.filter((s): s is number => s !== null);
    onStop(sides.length ? Math.min(...sides) : 0, sides);
  };

  const pct = counting ? Math.min(1, elapsed / target) : 0;
  return (
    <div className="hold-overlay" role="dialog" aria-label={`${skill.name} timer`}>
      <p className="muted">{skill.name}</p>
      {sideCount > 1 && (
        <ol className="hold-sides">
          {Array.from({ length: sideCount }, (_, k) => {
            const time = k < side ? held[k] : k === side && counting ? Math.floor(elapsed) : null;
            return (
              <li key={k} className={k < side ? 'done' : k === side ? 'current' : ''} aria-current={k === side ? 'step' : undefined}>
                <span>Side {k + 1}</span>
                <strong>{time === null ? '–' : `${time} s`}</strong>
              </li>
            );
          })}
        </ol>
      )}
      <div className={`hold-ring${pct >= 1 ? ' reached' : ''}`} style={{ '--pct': pct * 100 } as CSSProperties}>
        <span>{counting ? Math.floor(elapsed) : Math.ceil(-elapsed)}</span>
      </div>
      <p className="muted">
        {counting ? `${label ?? 'Target'} ${target} s${skill.perSide ? ' per side' : ''}` : side ? 'Switch sides' : 'Get in position'}
      </p>
      <button className="btn btn-primary btn-large hold-stop" onClick={stop}>
        {last ? 'Stop' : 'Next side'}
      </button>
      <button className="btn btn-ghost" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

interface LogSetProps {
  ex: ActiveExercise | null;
  setIndex: number;
  value: number;
  /** Seconds on the hold timer when you stopped it, one per side timed, shown for reference. */
  timed?: number[];
  onValue: (value: number) => void;
  onSave: () => void;
  onUndo: () => void;
  onClose: () => void;
}

/** Asks what you actually did in a set, starting at the target. */
function LogSetDialog({ ex, setIndex, value, timed, onValue, onSave, onUndo, onClose }: LogSetProps) {
  if (!ex) return <Dialog open={false} title="" onClose={onClose}>{null}</Dialog>;
  const skill = getSkill(ex.skillId);
  const step = skill.measure === 'hold' && skill.step >= 5 ? 5 : 1;
  const set = (v: number) => onValue(Math.max(0, Math.min(999, v)));
  const done = ex.sets[setIndex].done;
  const ask = skill.measure === 'hold' ? 'How long did you hold it' : 'How many reps did you do';
  return (
    <Dialog
      open
      title={skill.name}
      onClose={onClose}
      footer={
        <>
          {done && (
            <button className="btn btn-ghost log-set-undo" onClick={onUndo}>
              Not done
            </button>
          )}
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={onSave}>
            <Icon name="check" size={18} /> Save
          </button>
        </>
      }
    >
      <div className="log-set">
        <span className="muted small">{ex.test ? 'Max set' : `Set ${setIndex + 1} of ${ex.sets.length}`}</span>
        <span className="log-set-target">
          {ex.test ? 'Best so far' : 'Target'} <strong>{formatValue(skill, ex.target)}</strong>
        </span>
        {ex.rankUpAt !== undefined && <span className="muted small">Next rank at {formatValue(skill, ex.rankUpAt)}</span>}
        {timed?.length === 1 && <span className="muted small">Timer stopped at {formatRest(timed[0])}</span>}
        {timed && timed.length > 1 && (
          <span className="muted small">Timer stopped at {timed.map(formatRest).join(' and ')}; log your weaker side</span>
        )}
        <p className="log-set-ask">
          {ask}
          {skill.perSide ? ' per side' : ''}?
        </p>
        <div className="log-set-entry">
          <div className="stepper">
            <button aria-label="Less" onClick={() => set(value - step)}>
              <Icon name="minus" size={18} />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={value}
              aria-label={`${ex.test ? 'Max set' : `Set ${setIndex + 1}`}, ${unit(skill)}`}
              onFocus={(e) => e.target.select()}
              onChange={(e) => set(Number(e.target.value) || 0)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSave();
              }}
            />
            <button aria-label="More" onClick={() => set(value + step)}>
              <Icon name="plus" size={18} />
            </button>
          </div>
          <span className="muted">
            {unit(skill, value)}
            {skill.perSide ? '/side' : ''}
          </span>
        </div>
      </div>
    </Dialog>
  );
}

interface CardProps {
  ex: ActiveExercise;
  onChange: (ex: ActiveExercise) => void;
  onLog: (setIndex: number) => void;
  onTime: (setIndex: number) => void;
  onOpenSkill: (id: string) => void;
}

function ExerciseCard({ ex, onChange, onLog, onTime, onOpenSkill }: CardProps) {
  const skill = getSkill(ex.skillId);
  const figure = figureFor(skill.id);
  const side = skill.perSide ? '/side' : '';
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
          <span className="chip">{ex.test ? 'Max set' : formatSets(skill, ex.sets.length, ex.target)}</span>
          <span className="muted small">Rest {formatRest(skill.restSec)}</span>
        </div>
      </div>

      <details className="howto">
        <summary>How to</summary>
        <Figure spec={figure} color={getBranch(skill.branch).color} label={skill.name} small />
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
            <span className="set-label">{ex.test ? 'Max' : `Set ${j + 1}`}</span>
            <span className="set-value">
              {s.done ? (
                <>
                  <strong>{s.value}</strong>
                  {!ex.test && s.value !== ex.target && <span className="muted"> / {ex.target}</span>} {unit(skill, s.value)}
                  {side}
                </>
              ) : (
                <>
                  <span className="muted small">{ex.test ? 'Best' : 'Target'}</span> <strong>{ex.target}</strong> {unit(skill, ex.target)}
                  {side}
                </>
              )}
            </span>
            {skill.measure === 'hold' && (
              <button className="icon-btn timer-btn" aria-label="Time this set" onClick={() => onTime(j)}>
                <Icon name="timer" />
              </button>
            )}
            <button className={`check-btn${s.done ? ' on' : ''}`} aria-label={s.done ? 'Edit this set' : 'Log this set'} aria-pressed={s.done} onClick={() => onLog(j)}>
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
              {skill.standardNote.charAt(0).toUpperCase() + skill.standardNote.slice(1)}.{' '}
              {ex.test ? 'Only a set in this position counts toward your rank.' : 'Only sets in this position count toward mastering it.'}
            </span>
          </span>
          <input type="checkbox" checked={!!ex.reached} onChange={(e) => onChange({ ...ex, reached: e.target.checked })} />
        </label>
      )}

      {ex.test ? (
        <p className="muted small felt-hint">
          {maxTestHint(skill)} It starts at your best so far, {formatValue(skill, ex.target)}
          {ex.rankUpAt ? `; ${formatValue(skill, ex.rankUpAt)} earns the next rank` : ''}.
        </p>
      ) : (
        <>
          <div className="exercise-foot">
            <div className="segmented small-seg" aria-label="How did it feel?">
              {FELT.map((f) => (
                <button key={f.value} className={ex.felt === f.value ? 'active' : ''} onClick={() => onChange({ ...ex, felt: f.value })}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <p className="muted small felt-hint">
            <strong>{FELT.find((f) => f.value === ex.felt)!.label}:</strong> {feltHint(skill, ex.felt)}
            {ex.fast && ex.felt !== 'hard' && ' Catching up on a goal date, so the target moves one step more than usual.'}
          </p>
        </>
      )}
    </section>
  );
}

export default function Workout({ workout, settings, onOpenSkill, onOpenDrill, onFinish, onDiscard }: WorkoutProps) {
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [timing, setTiming] = useState<{ ex: number; set: number } | null>(null);
  const [logging, setLogging] = useState<{ ex: number; set: number; value: number; timed?: number[] } | null>(null);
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

  /** Asks what you did in a set: a new set starts at the target, a logged one at what you logged. */
  const openLog = (i: number, j: number, timed?: number[]) => {
    unlockAudio();
    const ex = workout.exercises[i];
    const s = ex.sets[j];
    setLogging({ ex: i, set: j, value: s.done ? s.value : ex.target, timed });
  };

  const saveLog = () => {
    if (!logging) return;
    const { ex: i, set: j, value } = logging;
    const ex = workout.exercises[i];
    const wasDone = ex.sets[j].done;
    setLogging(null);
    updateExercise(i, { ...ex, sets: ex.sets.map((s, k) => (k === j ? { value, done: true } : s)) });
    const setsLeft = totalSets(workout) - setsDone(workout) - (wasDone ? 0 : 1);
    if (!wasDone && settings.autoRest && setsLeft > 0) {
      const restSec = getSkill(ex.skillId).restSec;
      setRest({ endsAt: Date.now() + restSec * 1000, total: restSec });
    }
  };

  const undoLog = () => {
    if (!logging) return;
    const ex = workout.exercises[logging.ex];
    setLogging(null);
    updateExercise(logging.ex, { ...ex, sets: ex.sets.map((s, k) => (k === logging.set ? { ...s, done: false } : s)) });
  };

  const toggleDrill = (key: string) =>
    save({ ...workout, drillsDone: workout.drillsDone.includes(key) ? workout.drillsDone.filter((d) => d !== key) : [...workout.drillsDone, key] });

  const startTimer = (i: number, j: number) => {
    unlockAudio();
    setRest(null);
    setTiming({ ex: i, set: j });
  };

  const focus = settings.workoutView === 'focus';
  const setView = (view: Settings['workoutView']) => {
    if (view === settings.workoutView) return;
    // Focus mode picks up at the first step not done yet, after anything you ticked in the list.
    if (view === 'focus' && workout.focusStep) save({ ...workout, focusStep: undefined });
    updateSettings({ workoutView: view });
  };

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
          <Icon name="history" size={14} /> {formatClock((now - workout.startedAt) / 1000)}
        </span>
        <div className="segmented small-seg" role="group" aria-label="Show the workout">
          <button className={focus ? '' : 'active'} aria-pressed={!focus} onClick={() => setView('list')}>
            List
          </button>
          <button className={focus ? 'active' : ''} aria-pressed={focus} onClick={() => setView('focus')}>
            Focus
          </button>
        </div>
        <span className="muted small">
          {done}/{total} sets
        </span>
      </div>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>

      {focus ? (
        <WorkoutFocus
          workout={workout}
          sound={settings.sound}
          now={now}
          rest={rest}
          onRest={setRest}
          onSave={save}
          onLog={(i, j) => openLog(i, j)}
          onTime={startTimer}
          onOpenSkill={onOpenSkill}
          onOpenDrill={onOpenDrill}
          onFinish={finish}
          onDiscard={onDiscard}
        />
      ) : (
        <>
          <DrillList
            title={DRILL_SECTIONS.warmup.title}
            section="warmup"
            drills={workout.warmup}
            done={workout.drillsDone}
            onToggle={toggleDrill}
            onOpenDrill={onOpenDrill}
          />
          {workout.exercises.map((ex, i) => (
            <ExerciseCard
              key={`${i}-${ex.skillId}`}
              ex={ex}
              onChange={(next) => updateExercise(i, next)}
              onLog={(j) => openLog(i, j)}
              onTime={(j) => startTimer(i, j)}
              onOpenSkill={onOpenSkill}
            />
          ))}
          <DrillList
            title={DRILL_SECTIONS.finisher.title}
            section="finisher"
            drills={workout.finisher}
            done={workout.drillsDone}
            onToggle={toggleDrill}
            onOpenDrill={onOpenDrill}
          />
          <DrillList
            title={DRILL_SECTIONS.cooldown.title}
            section="cooldown"
            note={DRILL_SECTIONS.cooldown.note}
            drills={workout.cooldown ?? []}
            done={workout.drillsDone}
            onToggle={toggleDrill}
            onOpenDrill={onOpenDrill}
          />

          <div className="start-bar workout-bar">
            {rest && (
              <div className="rest-timer" role="timer">
                <span className="rest-label">Rest</span>
                <strong>{formatClock(Math.min(rest.total, Math.ceil((rest.endsAt - now) / 1000)))}</strong>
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
        </>
      )}

      {timing && timingEx && (
        <HoldTimer
          skill={getSkill(timingEx.skillId)}
          target={timingEx.rankUpAt ?? timingEx.target}
          label={timingEx.rankUpAt ? 'Next rank at' : undefined}
          sound={settings.sound}
          onCancel={() => setTiming(null)}
          onStop={(seconds, sides) => {
            const t = timing;
            setTiming(null);
            if (seconds > 0) openLog(t.ex, t.set, sides);
          }}
        />
      )}

      <LogSetDialog
        ex={logging ? workout.exercises[logging.ex] : null}
        setIndex={logging?.set ?? 0}
        value={logging?.value ?? 0}
        timed={logging?.timed}
        onValue={(value) => setLogging((l) => l && { ...l, value })}
        onSave={saveLog}
        onUndo={undoLog}
        onClose={() => setLogging(null)}
      />
    </div>
  );
}
