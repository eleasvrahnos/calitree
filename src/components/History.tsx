import { addDays, dateKey, formatDay, weekday } from '../lib/dates';
import { type WorkoutLog, isWorkout, sortLogs } from '../lib/progress';
import { deleteWorkout } from '../lib/storage';
import { findSkill, unit } from '../lib/skills';
import Icon from './Icon';

const DAY_TITLES = { train: 'Training', climb: 'After climbing', rest: 'Rest day' } as const;

export default function History({ logs, onOpenSkill }: { logs: WorkoutLog[]; onOpenSkill: (id: string) => void }) {
  const sorted = sortLogs(logs).reverse();
  const today = dateKey();
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const workouts = logs.filter(isWorkout);
  const thisWeek = new Set(workouts.filter((l) => l.date >= monday).map((l) => l.date)).size;
  const sets = logs.reduce((n, l) => n + l.exercises.reduce((m, e) => m + e.values.length, 0), 0);

  const remove = (log: WorkoutLog) => {
    const message = log.testOnly
      ? `Delete the max test from ${formatDay(log.date)}? Your rank is recalculated without it.`
      : `Delete the workout from ${formatDay(log.date)}? Your targets and mastery are recalculated without it.`;
    if (confirm(message)) void deleteWorkout(log.id);
  };

  return (
    <div className="page history">
      <div className="stat-row">
        <div className="card stat">
          <strong>{workouts.length}</strong>
          <span className="muted small">workouts</span>
        </div>
        <div className="card stat">
          <strong>{thisWeek}</strong>
          <span className="muted small">days this week</span>
        </div>
        <div className="card stat">
          <strong>{sets}</strong>
          <span className="muted small">sets logged</span>
        </div>
      </div>

      {!sorted.length && (
        <div className="empty-state">
          <p className="muted">No workouts yet. Finish one from the Today tab and it shows up here.</p>
          <a className="btn btn-primary" href="#/">
            Go to today
          </a>
        </div>
      )}

      {sorted.map((log) => (
        <section key={log.id} className="card log-card">
          <div className="section-head">
            <h2>
              {formatDay(log.date)} <span className="muted small">· {log.testOnly ? 'Max test' : DAY_TITLES[log.day]}</span>
            </h2>
            <div className="row">
              {!log.testOnly && <span className="muted small">{Math.max(1, Math.round((log.finishedAt - log.startedAt) / 60000))} min</span>}
              <button className="icon-btn" aria-label={log.testOnly ? 'Delete max test' : 'Delete workout'} title={log.testOnly ? 'Delete max test' : 'Delete workout'} onClick={() => remove(log)}>
                <Icon name="trash" size={16} />
              </button>
            </div>
          </div>
          <ul className="log-list">
            {log.exercises.map((e, i) => {
              const skill = findSkill(e.skillId);
              if (!skill) return null;
              return (
                <li key={i}>
                  <button className="link-btn" onClick={() => onOpenSkill(skill.id)}>
                    {skill.name}
                  </button>
                  <span className="muted small">
                    {e.values.join(' · ')} {unit(skill)}
                    {skill.perSide ? '/side' : ''} {e.test ? '· max test' : e.felt !== 'good' && `· ${e.felt}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
