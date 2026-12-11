import { type CSSProperties, useState } from 'react';
import { WEEKDAYS, WEEKDAYS_SHORT, addDays, dateKey, formatLongDay, weekday } from '../lib/dates';
import { type DayType, type Progress, goalProgress } from '../lib/progress';
import { type Drill, type Plan, buildPlan, dayTypeOn, noPullOn, pullDaysPerWeek } from '../lib/routine';
import { type Settings, type UserData, changeDay } from '../lib/storage';
import { ancestorsOf, findSkill, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import type { ActiveWorkout } from '../lib/workout';
import Icon, { type IconName } from './Icon';

interface TodayProps {
  data: UserData;
  progress: Progress;
  settings: Settings;
  active: ActiveWorkout | null;
  onOpenSkill: (id: string) => void;
  onOpenDrill: (drill: Drill) => void;
  onStart: (plan: Plan) => void;
}

const DAY_TYPES: { value: DayType; label: string; icon: IconName }[] = [
  { value: 'train', label: 'Train', icon: 'bolt' },
  { value: 'climb', label: 'Climb', icon: 'mountain' },
  { value: 'rest', label: 'Rest', icon: 'moon' },
];

function DrillDetails(props: { title: string; noun: string; drills: Drill[]; open?: boolean; onOpenDrill: (drill: Drill) => void }) {
  const { title, noun, drills, open, onOpenDrill } = props;
  if (!drills.length) return null;
  return (
    <details className="drills" open={open}>
      <summary>
        {title} · {drills.length} {noun}
      </summary>
      <ul>
        {drills.map((d) => (
          <li key={d.name}>
            <button className="link-btn" onClick={() => onOpenDrill(d)}>
              {d.name}
            </button>{' '}
            <span className="muted">{d.dose}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PlanList({ plan, onOpenSkill }: { plan: Plan; onOpenSkill: (id: string) => void }) {
  return (
    <ol className="plan-list">
      {plan.items.map((item) => {
        const skill = getSkill(item.skillId);
        return (
          <li key={item.skillId} style={{ '--branch': getBranch(skill.branch).color } as CSSProperties}>
            <span className="branch-bar" aria-hidden="true" />
            <button className="plan-item" onClick={() => onOpenSkill(skill.id)}>
              <span className="plan-name">{skill.name}</span>
              <span className="muted small">{item.reason}</span>
            </button>
            <span className="plan-dose">{formatSets(skill, item.sets, item.target)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Today({ data, progress, settings, active, onOpenSkill, onOpenDrill, onStart }: TodayProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const date = dateKey();
  const input = {
    schedule: settings.schedule,
    dayChanges: settings.dayChanges,
    gear: settings.gear,
    climbDaySession: settings.climbDaySession,
    barOnClimbDays: settings.barOnClimbDays,
    goals: data.goals,
    progress,
    logs: data.logs,
  };
  const plan = buildPlan({ ...input, date });
  const tomorrow = buildPlan({ ...input, date: addDays(date, 1) });

  const doneToday = data.logs.filter((l) => l.date === date);
  // Once today's workout is saved, show what you did instead of planning another session.
  const done = doneToday.length > 0 && !active;
  const logged = new Set(data.logs.map((l) => l.date));
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const pullDays = pullDaysPerWeek(settings.schedule);
  const goals = data.goals.filter((g) => progress.status[g] !== undefined);

  return (
    <div className="page today">
      <section className="hero">
        <p className="muted small hero-date">{formatLongDay(date)}</p>
        <h1>{plan.title}</h1>
        {!done &&
          plan.notes.map((n) => (
            <p key={n} className="muted">
              {n}
            </p>
          ))}
      </section>

      {!settings.setupDone && (
        <section className="card login-card welcome">
          <div>
            <h2>Welcome to CaliTree</h2>
            <p className="muted small">
              Tell it which days you climb, what you can already do and what you want to learn. Takes two minutes.
            </p>
          </div>
          <a className="btn btn-primary btn-large" href="#/setup">
            Set your starting point
          </a>
        </section>
      )}

      {done ? (
        <section className="card">
          <div className="section-head">
            <h2>Today's workout</h2>
            <span className="chip chip-good">
              <Icon name="check" size={14} /> Done
            </span>
          </div>
          <ul className="log-list">
            {doneToday
              .flatMap((l) => l.exercises)
              .map((e, i) => {
                const skill = findSkill(e.skillId);
                if (!skill) return null;
                return (
                  <li key={i}>
                    <button className="link-btn" onClick={() => onOpenSkill(skill.id)}>
                      {skill.name}
                    </button>
                    <span className="muted small">
                      {e.values.join(' · ')} {unit(skill)}
                      {skill.perSide ? '/side' : ''}
                    </span>
                  </li>
                );
              })}
          </ul>
          <p className="muted small done-note">
            Nice work. Rest up; tomorrow’s plan is below. <a href="#/history">See history</a>
          </p>
        </section>
      ) : (
        <section className="card">
          <div className="section-head">
            <h2>Today's workout</h2>
            {plan.items.length > 0 && <span className="muted small">about {plan.minutes} min</span>}
          </div>
          <DrillDetails title="Warm-up" noun="drills" drills={plan.warmup} onOpenDrill={onOpenDrill} />
          {plan.items.length ? (
            <PlanList plan={plan} onOpenSkill={onOpenSkill} />
          ) : (
            !plan.cooldown.length && <p className="muted">Nothing planned. Enjoy the day.</p>
          )}
          <DrillDetails title="Shoulder care" noun="drills" drills={plan.finisher} onOpenDrill={onOpenDrill} />
          <DrillDetails title="Cool-down" noun="stretches" drills={plan.cooldown} open={!plan.items.length} onOpenDrill={onOpenDrill} />
          {(plan.items.length > 0 || active) && (
            <div className="card-actions">
              <button className="btn btn-primary btn-large" onClick={() => onStart(plan)}>
                <Icon name="play" size={18} /> {active ? 'Resume workout' : 'Start workout'}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>This week</h2>
          <span className="muted small">Tap a day to change it</span>
        </div>
        <div className="week-strip">
          {week.map((d) => {
            const type = dayTypeOn(input, d);
            const icon = DAY_TYPES.find((t) => t.value === type)!.icon;
            const past = d < date;
            const changed = settings.dayChanges[d] !== undefined;
            const className = `week-day${d === date ? ' today' : ''}${past ? ' past' : ''}${changed ? ' changed' : ''}${editing === d ? ' editing' : ''}`;
            const title = `${WEEKDAYS[weekday(d)]}: ${type}${changed ? ` (usually ${settings.schedule[weekday(d)]})` : ''}`;
            const content = (
              <>
                <span className="small">{WEEKDAYS_SHORT[weekday(d)]}</span>
                <span className={`week-icon type-${type}`}>
                  <Icon name={logged.has(d) ? 'check' : icon} size={16} />
                </span>
                <span className="tiny muted">{type === 'train' && noPullOn(input, d, type) ? 'no bar' : type}</span>
              </>
            );
            return past ? (
              <div key={d} className={className} title={title}>
                {content}
              </div>
            ) : (
              <button key={d} className={className} title={title} aria-expanded={editing === d} onClick={() => setEditing(editing === d ? null : d)}>
                {content}
              </button>
            );
          })}
        </div>
        {editing && editing >= date && (
          <div className="day-change">
            <p className="small">
              <strong>
                {WEEKDAYS[weekday(editing)]}
                {editing === date ? ' (today)' : ''}
              </strong>{' '}
              · this date only. Usually {settings.schedule[weekday(editing)]}.
            </p>
            <div className="segmented" role="group" aria-label={`Change ${WEEKDAYS[weekday(editing)]}`}>
              {DAY_TYPES.map((t) => (
                <button
                  key={t.value}
                  className={dayTypeOn(input, editing) === t.value ? 'active' : ''}
                  onClick={() => {
                    changeDay(editing, t.value, date);
                    setEditing(null);
                  }}
                >
                  <Icon name={t.icon} size={16} /> {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {pullDays === 0 && settings.schedule.includes('climb') && !settings.barOnClimbDays && (
          <p className="muted small">
            Every training day is the day before a climbing day, so bar skills never come up. Climbing covers your pulling, or turn on
            “Bar skills after climbing” in Settings.
          </p>
        )}
      </section>

      {tomorrow.items.length > 0 && (
        <section className="card">
          <div className="section-head">
            <h2>Tomorrow</h2>
            <span className="muted small">{tomorrow.title}</span>
          </div>
          <p className="muted small">
            {tomorrow.items.map((i) => getSkill(i.skillId).name).join(' · ')}
          </p>
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Goals</h2>
          <a className="link-btn small" href="#/tree">
            Pick in the tree <Icon name="next" size={14} />
          </a>
        </div>
        {goals.length === 0 && (
          <p className="muted small">Tap any skill in the tree and choose “Make it a goal”. Today’s workout will lean toward it.</p>
        )}
        <ul className="goal-list">
          {goals.map((g) => {
            const skill = getSkill(g);
            const { done, total } = goalProgress(progress, g);
            const next = [...ancestorsOf(g), g].map(getSkill).filter((s) => progress.status[s.id] === 'unlocked');
            return (
              <li key={g} style={{ '--branch': getBranch(skill.branch).color } as CSSProperties}>
                <button className="goal-row" onClick={() => onOpenSkill(g)}>
                  <span className="goal-name">
                    <Icon name={progress.status[g] === 'mastered' ? 'trophy' : 'star'} size={16} /> {skill.name}
                  </span>
                  <span className="muted small">
                    {done} of {total} steps
                  </span>
                </button>
                <div className="bar">
                  <div className="bar-fill" style={{ width: `${(done / total) * 100}%` }} />
                </div>
                {next.length > 0 && progress.status[g] !== 'mastered' && (
                  <p className="muted small">Working on: {next.map((s) => s.name).join(', ')}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
