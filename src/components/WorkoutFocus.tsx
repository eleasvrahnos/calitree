import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { findDrill, findDrillByName } from '../lib/drills';
import { figureFor } from '../lib/figures';
import { feltHint } from '../lib/progress';
import { formatValue, maxTestHint } from '../lib/ranks';
import type { Drill } from '../lib/routine';
import { demoQuery, formatRest, getBranch, getSkill } from '../lib/skills';
import { beep, unlockAudio } from '../lib/sound';
import {
  type ActiveExercise,
  type ActiveWorkout,
  DRILL_SECTIONS,
  FELT,
  type WorkoutStep,
  doseTimer,
  focusIndex,
  formatClock,
  isStepDone,
  setsDone,
  totalSets,
  workoutSteps,
} from '../lib/workout';
import DemoLink from './DemoLink';
import Dialog from './Dialog';
import Figure from './Figure';
import Icon from './Icon';

export interface Rest {
  endsAt: number;
  total: number;
}

interface WorkoutFocusProps {
  workout: ActiveWorkout;
  sound: boolean;
  now: number;
  rest: Rest | null;
  onRest: (rest: Rest | null) => void;
  onSave: (w: ActiveWorkout) => void;
  /** Asks what you did in a set. */
  onLog: (ex: number, set: number) => void;
  /** Opens the hold timer for a set. */
  onTime: (ex: number, set: number) => void;
  onOpenSkill: (id: string) => void;
  onOpenDrill: (drill: Drill) => void;
  onFinish: () => void;
  onDiscard: () => void;
}

/** Keeps the screen on while you train, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const request = () => {
      if (stopped || document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (stopped) l.release().catch(() => {});
          else lock = l;
        },
        () => {},
      );
    };
    request();
    // The browser drops the lock when you leave the app.
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, []);
}

function groupOf(step: WorkoutStep): string {
  if (step.kind === 'drill') return DRILL_SECTIONS[step.section].title;
  return step.kind === 'set' ? 'Exercises' : '';
}

/** A line in the step list: a drill, a whole exercise, or finishing. */
interface StepRow {
  key: string;
  group: string;
  label: string;
  /** The step to go to: an exercise's first set not logged yet. */
  to: number;
  done: number;
  total: number;
  current: boolean;
}

function stepRows(w: ActiveWorkout, steps: WorkoutStep[], current: number): StepRow[] {
  const rows: (StepRow & { open?: number })[] = [];
  steps.forEach((s, k) => {
    const key = s.kind === 'set' ? `ex:${s.ex}` : s.key;
    let row = rows[rows.length - 1];
    if (row?.key !== key) {
      const ex = s.kind === 'set' ? w.exercises[s.ex] : undefined;
      const label = s.kind === 'drill' ? s.drill.name : ex ? `${getSkill(ex.skillId).name}${ex.test ? ' · max set' : ''}` : 'Finish';
      row = { key, group: groupOf(s), label, to: k, done: 0, total: 0, current: false };
      rows.push(row);
    }
    row.total++;
    if (isStepDone(w, s)) row.done++;
    else row.open ??= k;
    if (k === current) row.current = true;
  });
  return rows.map(({ open, ...r }) => ({ ...r, to: open ?? r.to }));
}

function whereLabel(w: ActiveWorkout, step: WorkoutStep): string {
  if (step.kind === 'drill') return `${DRILL_SECTIONS[step.section].title} · ${step.index + 1} of ${step.count}`;
  if (step.kind === 'set') return `Exercise ${step.ex + 1} of ${w.exercises.length}`;
  return 'Wrap up';
}

function upNext(w: ActiveWorkout, next: WorkoutStep | undefined): string | undefined {
  if (!next || next.kind === 'finish') return undefined;
  if (next.kind === 'drill') return `${next.drill.name} · ${next.drill.dose}`;
  const ex = w.exercises[next.ex];
  const skill = getSkill(ex.skillId);
  if (ex.test) return `${skill.name} · max set`;
  return `${skill.name} · set ${next.set + 1} of ${ex.sets.length} · ${formatValue(skill, ex.target)}`;
}

function nextLabel(w: ActiveWorkout, step: WorkoutStep, next: WorkoutStep | undefined): string {
  if (!next || next.kind === 'finish') return 'Wrap up';
  if (next.kind === 'drill') return `Next: ${next.drill.name}`;
  if (step.kind === 'set' && step.ex === next.ex) return 'Next set';
  return `Next: ${getSkill(w.exercises[next.ex].skillId).name}`;
}

function HowTo({ howTo, cues, equipment, demo }: { howTo: string; cues: string[]; equipment?: string; demo: string }) {
  return (
    <details className="howto">
      <summary>How to</summary>
      <p>{howTo}</p>
      <ul className="cues">
        {cues.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {equipment && <p className="muted small">You need: {equipment}</p>}
      <DemoLink query={demo} />
    </details>
  );
}

/** Counts down a timed drill or stretch after a 3-second lead-in, once per side when it's per side. */
function DoseTimer({ seconds, sides, sound }: { seconds: number; sides: number; sound: boolean }) {
  const [run, setRun] = useState<{ side: number; startAt: number } | null>(null);
  const [sidesDone, setSidesDone] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!run) return;
    const tick = setInterval(() => setNow(Date.now()), 200);
    const end = setTimeout(() => {
      beep(sound, 2);
      setSidesDone(run.side);
      setRun(null);
    }, run.startAt + seconds * 1000 - Date.now());
    return () => {
      clearInterval(tick);
      clearTimeout(end);
    };
  }, [run, seconds, sound]);

  const start = () => {
    unlockAudio();
    setNow(Date.now());
    setRun({ side: sidesDone + 1, startAt: Date.now() + 3000 });
  };

  if (run) {
    const elapsed = (now - run.startAt) / 1000;
    const pct = elapsed > 0 ? Math.min(1, elapsed / seconds) : 0;
    return (
      <div className="focus-timer" role="timer">
        <div className="focus-ring" style={{ '--pct': pct * 100 } as CSSProperties}>
          <span>{elapsed < 0 ? Math.ceil(-elapsed) : formatClock(Math.ceil(seconds - elapsed))}</span>
        </div>
        <p className="muted small">{elapsed < 0 ? 'Get in position' : sides > 1 ? `Side ${run.side} of ${sides}` : 'Breathe and hold'}</p>
        <button className="btn btn-ghost btn-small" onClick={() => setRun(null)}>
          Stop timer
        </button>
      </div>
    );
  }
  if (sidesDone >= sides) {
    return (
      <p className="focus-timer-done">
        <Icon name="check" size={16} /> Time's up
      </p>
    );
  }
  return (
    <button className="btn btn-secondary btn-large focus-timer-btn" onClick={start}>
      <Icon name="timer" size={18} /> {sidesDone ? `Start side ${sidesDone + 1}` : sides > 1 ? 'Start side 1' : 'Start timer'}
    </button>
  );
}

function CheckIn({ ex, onChange }: { ex: ActiveExercise; onChange: (ex: ActiveExercise) => void }) {
  const skill = getSkill(ex.skillId);
  return (
    <div className="focus-checkin">
      {!ex.test && (
        <>
          <p className="focus-checkin-ask">How did {skill.name} feel?</p>
          <div className="segmented small-seg" aria-label="How did it feel?">
            {FELT.map((f) => (
              <button key={f.value} className={ex.felt === f.value ? 'active' : ''} onClick={() => onChange({ ...ex, felt: f.value })}>
                {f.label}
              </button>
            ))}
          </div>
          <p className="muted small felt-hint">
            <strong>{FELT.find((f) => f.value === ex.felt)!.label}:</strong> {feltHint(skill, ex.felt)}
            {ex.fast && ex.felt !== 'hard' && ' Catching up on a goal date, so the target moves one step more than usual.'}
          </p>
        </>
      )}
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
    </div>
  );
}

interface SetStepProps {
  workout: ActiveWorkout;
  step: Extract<WorkoutStep, { kind: 'set' }>;
  onChange: (ex: ActiveExercise) => void;
  onLog: () => void;
  onTime: () => void;
  onOpenSkill: (id: string) => void;
}

function SetStep({ workout, step, onChange, onLog, onTime, onOpenSkill }: SetStepProps) {
  const ex = workout.exercises[step.ex];
  const set = ex.sets[step.set];
  const skill = getSkill(ex.skillId);
  const color = getBranch(skill.branch).color;
  const figure = figureFor(skill.id);
  return (
    <section className="card focus-card" style={{ '--branch': color } as CSSProperties}>
      <div className="focus-title">
        <button className="exercise-name" onClick={() => onOpenSkill(skill.id)}>
          {skill.name}
        </button>
        <span className="chip">{ex.test ? 'Max set' : `Set ${step.set + 1} of ${ex.sets.length}`}</span>
      </div>
      <p className="muted small focus-reason">
        {ex.reason}
        {ex.reason ? ' · ' : ''}Rest {formatRest(skill.restSec)}
      </p>
      {figure && <Figure spec={figure} color={color} label={skill.name} small />}
      {set.done ? (
        <div className="focus-dose done">
          <span className="muted small">
            <Icon name="check" size={14} /> Logged
          </span>
          <strong>{formatValue(skill, set.value)}</strong>
          {!ex.test && set.value !== ex.target && <span className="muted small">Target {formatValue(skill, ex.target)}</span>}
          <button className="link-btn small" onClick={onLog}>
            Change
          </button>
        </div>
      ) : (
        <div className="focus-dose">
          <span className="muted small">{ex.test ? 'Best so far' : 'Target'}</span>
          <strong>{formatValue(skill, ex.target)}</strong>
          {ex.rankUpAt !== undefined && <span className="muted small">Next rank at {formatValue(skill, ex.rankUpAt)}</span>}
        </div>
      )}
      {ex.test && !set.done && <p className="muted small center">{maxTestHint(skill)}</p>}
      {skill.measure === 'hold' && !set.done && (
        <button className="btn btn-secondary btn-large focus-timer-btn" onClick={onTime}>
          <Icon name="timer" size={18} /> Start timer
        </button>
      )}
      {set.done && step.set === ex.sets.length - 1 && <CheckIn ex={ex} onChange={onChange} />}
      <HowTo howTo={skill.howTo} cues={skill.cues} equipment={skill.equipment} demo={demoQuery(skill)} />
    </section>
  );
}

interface DrillStepProps {
  step: Extract<WorkoutStep, { kind: 'drill' }>;
  done: boolean;
  sound: boolean;
  onUndo: () => void;
  onOpenDrill: (drill: Drill) => void;
}

function DrillStep({ step, done, sound, onUndo, onOpenDrill }: DrillStepProps) {
  const { drill, section } = step;
  const skill = drill.skillId ? getSkill(drill.skillId) : undefined;
  const info = skill ? undefined : ((drill.drillId && findDrill(drill.drillId)) || findDrillByName(drill.name));
  const color = skill && getBranch(skill.branch).color;
  const figure = figureFor(skill?.id ?? info?.id ?? '');
  const timer = doseTimer(drill.dose);
  const { note } = DRILL_SECTIONS[section];
  return (
    <section className="card focus-card" style={color ? ({ '--branch': color } as CSSProperties) : undefined}>
      <div className="focus-title">
        <button className="exercise-name" onClick={() => onOpenDrill(drill)}>
          {drill.name}
        </button>
      </div>
      {note && <p className="muted small focus-reason">{note}</p>}
      {figure && <Figure spec={figure} color={color} label={drill.name} small />}
      <div className={`focus-dose${done ? ' done' : ''}`}>
        {done && (
          <span className="muted small">
            <Icon name="check" size={14} /> Done
          </span>
        )}
        <strong>{drill.dose}</strong>
        {done && (
          <button className="link-btn small" onClick={onUndo}>
            Mark not done
          </button>
        )}
      </div>
      {timer && !done && <DoseTimer seconds={timer.seconds} sides={timer.sides} sound={sound} />}
      {skill && <HowTo howTo={skill.howTo} cues={skill.cues} equipment={skill.equipment} demo={demoQuery(skill)} />}
      {info && <HowTo howTo={info.howTo} cues={info.cues} demo={info.demo} />}
    </section>
  );
}

function FinishStep({ workout, rows, now, onJump, onDiscard }: { workout: ActiveWorkout; rows: StepRow[]; now: number; onJump: (k: number) => void; onDiscard: () => void }) {
  const open = rows.filter((r) => r.key !== 'finish' && r.done < r.total);
  return (
    <section className="card focus-card focus-finish">
      <h2>That's the workout</h2>
      <p className="focus-finish-stats">
        <span>
          <strong>{formatClock((now - workout.startedAt) / 1000)}</strong> <span className="muted small">time</span>
        </span>
        <span>
          <strong>
            {setsDone(workout)}/{totalSets(workout)}
          </strong>{' '}
          <span className="muted small">sets</span>
        </span>
      </p>
      {open.length ? (
        <>
          <p className="muted small">Not done yet. Unlogged sets won't count; tap one to go back to it.</p>
          <ul className="focus-open">
            {open.map((r) => (
              <li key={r.key}>
                <button className="link-btn" onClick={() => onJump(r.to)}>
                  {r.label}
                </button>
                {r.total > 1 && (
                  <span className="muted small">
                    {' '}
                    · {r.total - r.done} of {r.total} sets left
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">Everything's done. Nice work.</p>
      )}
      <button className="btn btn-ghost" onClick={() => confirm('Discard this workout? Nothing will be saved.') && onDiscard()}>
        Discard workout
      </button>
    </section>
  );
}

/** The workout one step at a time: you say when to move on. */
export default function WorkoutFocus(props: WorkoutFocusProps) {
  const { workout, sound, now, rest, onRest, onSave, onLog, onTime, onOpenSkill, onOpenDrill, onFinish, onDiscard } = props;
  const [stepsOpen, setStepsOpen] = useState(false);
  useWakeLock();

  const steps = workoutSteps(workout);
  const i = focusIndex(workout, steps);
  const step = steps[i];
  const next = steps[i + 1];
  const done = isStepDone(workout, step);
  const go = (k: number, patch: Partial<ActiveWorkout> = {}) => onSave({ ...workout, ...patch, focusStep: steps[k].key });

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step.key]);

  const check = (
    <>
      <Icon name="check" size={18} /> Done
    </>
  );
  let primary: { label: ReactNode; onClick: () => void };
  if (step.kind === 'finish') {
    primary = {
      label: (
        <>
          <Icon name="check" size={18} /> Finish
        </>
      ),
      onClick: onFinish,
    };
  } else if (done) {
    primary = {
      label: (
        <>
          <span className="focus-primary-text">{nextLabel(workout, step, next)}</span> <Icon name="next" size={18} />
        </>
      ),
      onClick: () => go(i + 1),
    };
  } else if (step.kind === 'set') {
    primary = { label: check, onClick: () => onLog(step.ex, step.set) };
  } else {
    primary = { label: check, onClick: () => go(i + 1, { drillsDone: [...workout.drillsDone, step.key] }) };
  }
  const after = upNext(workout, next);
  const rows = stepRows(workout, steps, i);

  return (
    <div className="focus">
      <div className="focus-where">
        <span aria-live="polite">{whereLabel(workout, step)}</span>
        <button className="link-btn small" onClick={() => setStepsOpen(true)}>
          All steps
        </button>
      </div>

      {rest && (
        <div className="card focus-rest" role="timer">
          <div className="focus-rest-time">
            <span className="rest-label">Rest</span>
            <strong>{formatClock(Math.min(rest.total, Math.ceil((rest.endsAt - now) / 1000)))}</strong>
          </div>
          <div className="rest-track" aria-hidden="true">
            <div style={{ width: `${Math.max(0, Math.min(1, (rest.endsAt - now) / (rest.total * 1000))) * 100}%` }} />
          </div>
          <div className="focus-rest-actions">
            <button className="btn btn-secondary btn-small" onClick={() => onRest({ endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>
              +15 s
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => onRest(null)}>
              Skip rest
            </button>
          </div>
        </div>
      )}

      {step.kind === 'set' && (
        <SetStep
          key={step.key}
          workout={workout}
          step={step}
          onChange={(ex) => onSave({ ...workout, exercises: workout.exercises.map((e, k) => (k === step.ex ? ex : e)) })}
          onLog={() => onLog(step.ex, step.set)}
          onTime={() => onTime(step.ex, step.set)}
          onOpenSkill={onOpenSkill}
        />
      )}
      {step.kind === 'drill' && (
        <DrillStep
          key={step.key}
          step={step}
          done={done}
          sound={sound}
          onUndo={() => onSave({ ...workout, drillsDone: workout.drillsDone.filter((d) => d !== step.key) })}
          onOpenDrill={onOpenDrill}
        />
      )}
      {step.kind === 'finish' && <FinishStep workout={workout} rows={rows} now={now} onJump={(k) => go(k)} onDiscard={onDiscard} />}

      {after && <p className="muted small focus-next">Up next: {after}</p>}

      <div className="start-bar focus-bar">
        <button className="btn btn-ghost" disabled={i === 0} onClick={() => go(i - 1)}>
          <Icon name="prev" size={18} /> Back
        </button>
        <button className="btn btn-primary btn-large focus-primary" onClick={primary.onClick}>
          {primary.label}
        </button>
        {step.kind !== 'finish' && !done ? (
          <button className="btn btn-ghost" onClick={() => go(i + 1)}>
            Skip
          </button>
        ) : (
          <span />
        )}
      </div>

      <Dialog open={stepsOpen} title="All steps" onClose={() => setStepsOpen(false)}>
        <ol className="focus-steps">
          {rows.map((r, k) => {
            const ticked = r.done === r.total;
            return (
              <li key={r.key}>
                {r.group && r.group !== rows[k - 1]?.group && <h3>{r.group}</h3>}
                <button
                  className={r.current ? 'current' : ''}
                  aria-current={r.current ? 'step' : undefined}
                  onClick={() => {
                    setStepsOpen(false);
                    go(r.to);
                  }}
                >
                  <span className={`focus-tick${ticked ? ' on' : ''}${r.key === 'finish' ? ' blank' : ''}`}>{ticked && <Icon name="check" size={14} />}</span>
                  <span className="focus-steps-label">{r.label}</span>
                  {r.total > 1 && (
                    <span className="muted small">
                      {r.done}/{r.total}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </Dialog>
    </div>
  );
}
