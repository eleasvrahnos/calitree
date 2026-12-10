import type { CSSProperties } from 'react';
import { WEEKDAYS, WEEKDAYS_SHORT, addDays, formatLongDay, weekday } from '../lib/dates';
import { type DayType, type Progress, goalProgress } from '../lib/progress';
import { type Drill, type Plan, buildPlan, noPullOn, pullDaysPerWeek } from '../lib/routine';
import { type Settings, type UserData, updateTodayChoice, useTodayChoice } from '../lib/storage';
import { ancestorsOf, formatSets, getBranch, getSkill } from '../lib/skills';
import type { ActiveWorkout } from '../lib/workout';
import Icon, { type IconName } from './Icon';

interface TodayProps {
  data: UserData;
  progress: Progress;
  settings: Settings;
  active: ActiveWorkout | null;
  onOpenSkill: (id: string) => void;
  onStart: (plan: Plan) => void;
}

const DAY_TYPES: { value: DayType; label: string; icon: IconName }[] = [
  { value: 'train', label: 'Train', icon: 'bolt' },
  { value: 'climb', label: 'Climb', icon: 'mountain' },
  { value: 'rest', label: 'Rest', icon: 'moon' },
];

const MINUTES = [20, 30, 45, 60];

function DrillDetails(props: { title: string; noun: string; drills: Drill[]; open?: boolean; onOpenSkill: (id: string) => void }) {
  const { title, noun, drills, open, onOpenSkill } = props;
  if (!drills.length) return null;
  return (
    <details className="drills" open={open}>
      <summary>
        {title} · {drills.length} {noun}
      </summary>
      <ul>
        {drills.map((d) => (
          <li key={d.name}>
            {d.skillId ? (
              <button className="link-btn" onClick={() => onOpenSkill(d.skillId!)}>
                {d.name}
              </button>
            ) : (
              d.name
            )}{' '}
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

export default function Today({ data, progress, settings, active, onOpenSkill, onStart }: TodayProps) {
  const choice = useTodayChoice();
  const date = choice.date;
  const minutes = choice.minutes ?? settings.minutes;

  const input = {
    schedule: settings.schedule,
    minutes,
    energy: choice.energy,
    climbDaySession: settings.climbDaySession,
    barOnClimbDays: settings.barOnClimbDays,
    goals: data.goals,
    progress,
    logs: data.logs,
  };
  const plan = buildPlan({ ...input, date, day: choice.day });
  const tomorrow = buildPlan({ ...input, date: addDays(date, 1), energy: 'normal', minutes: settings.minutes });

  const doneToday = data.logs.filter((l) => l.date === date);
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
        {plan.notes.map((n) => (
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

      <section className="card today-options">
        <div className="option">
          <span>Today</span>
          <div className="segmented">
            {DAY_TYPES.map((d) => (
              <button
                key={d.value}
                className={plan.day === d.value ? 'active' : ''}
                onClick={() => updateTodayChoice({ day: d.value === settings.schedule[weekday(date)] ? undefined : d.value })}
              >
                <Icon name={d.icon} size={15} /> {d.label}
              </button>
            ))}
          </div>
        </div>
        <div className="option">
          <span>Time</span>
          <div className="segmented">
            {MINUTES.map((m) => (
              <button key={m} className={minutes === m ? 'active' : ''} onClick={() => updateTodayChoice({ minutes: m === settings.minutes ? undefined : m })}>
                {m}′
              </button>
            ))}
          </div>
        </div>
        <div className="option">
          <span>Energy</span>
          <div className="segmented">
            <button className={choice.energy === 'normal' ? 'active' : ''} onClick={() => updateTodayChoice({ energy: 'normal' })}>
              Normal
            </button>
            <button className={choice.energy === 'low' ? 'active' : ''} onClick={() => updateTodayChoice({ energy: 'low' })}>
              Tired
            </button>
          </div>
        </div>
      </section>

      {doneToday.length > 0 && (
        <section className="card done-card">
          <Icon name="check" />
          <span>
            Done for today: {doneToday.reduce((n, l) => n + l.exercises.length, 0)} exercises logged.{' '}
            <a href="#/history">See history</a>
          </span>
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Today's workout</h2>
          {plan.items.length > 0 && <span className="muted small">about {plan.minutes} min</span>}
        </div>
        <DrillDetails title="Warm-up" noun="drills" drills={plan.warmup} onOpenSkill={onOpenSkill} />
        {plan.items.length ? (
          <PlanList plan={plan} onOpenSkill={onOpenSkill} />
        ) : (
          !plan.cooldown.length && <p className="muted">Nothing planned. Enjoy the day.</p>
        )}
        <DrillDetails title="Shoulder care" noun="drills" drills={plan.finisher} onOpenSkill={onOpenSkill} />
        <DrillDetails title="Cool-down" noun="stretches" drills={plan.cooldown} open={!plan.items.length} onOpenSkill={onOpenSkill} />
        {(plan.items.length > 0 || active) && (
          <div className="card-actions">
            <button className="btn btn-primary btn-large" onClick={() => onStart(plan)}>
              <Icon name="play" size={18} /> {active ? 'Resume workout' : doneToday.length ? 'Start another session' : 'Start workout'}
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2>This week</h2>
        <div className="week-strip">
          {week.map((d) => {
            const type = d === date ? plan.day : settings.schedule[weekday(d)];
            const icon = DAY_TYPES.find((t) => t.value === type)!.icon;
            const past = d < date;
            return (
              <div key={d} className={`week-day${d === date ? ' today' : ''}${past ? ' past' : ''}`} title={`${WEEKDAYS[weekday(d)]}: ${type}`}>
                <span className="small">{WEEKDAYS_SHORT[weekday(d)]}</span>
                <span className={`week-icon type-${type}`}>
                  <Icon name={logged.has(d) ? 'check' : icon} size={16} />
                </span>
                <span className="tiny muted">{type === 'train' && noPullOn(settings.schedule, d, type) ? 'no bar' : type}</span>
              </div>
            );
          })}
        </div>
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
