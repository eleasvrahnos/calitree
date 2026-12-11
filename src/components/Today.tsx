import { type CSSProperties, useState } from 'react';
import { WEEKDAYS, WEEKDAYS_SHORT, addDays, dateKey, formatDate, formatLongDay, weekday } from '../lib/dates';
import { describePace, goalPaces } from '../lib/pace';
import { type DayType, type Progress, goalProgress } from '../lib/progress';
import { branchRanks, formatValue, rankValue } from '../lib/ranks';
import { type Drill, type Plan, type Week, buildPlan, dayTypeOn, gearOn, noPullOn, pullDaysPerWeek } from '../lib/routine';
import { type Settings, type UserData, changeDay, changeDayGear } from '../lib/storage';
import { BRANCHES, GEAR, type Gear, ancestorsOf, findSkill, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import type { ActiveWorkout } from '../lib/workout';
import Icon, { type IconName } from './Icon';
import RankBadge from './RankBadge';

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

/** "Equipment today: pull-up bar, dip bars." */
function gearText(gear: Gear[]): string {
  const names = GEAR.filter((g) => gear.includes(g.id)).map((g) => g.name.toLowerCase());
  return names.length ? `Equipment today: ${names.join(', ')}.` : 'No equipment today.';
}

interface DayEditorProps {
  date: string;
  today: string;
  input: Week;
  usualType: DayType;
  onDone: () => void;
}

/** Changes one date's day type and equipment without touching the usual week. */
function DayEditor({ date, today, input, usualType, onDone }: DayEditorProps) {
  const day = WEEKDAYS[weekday(date)];
  const type = dayTypeOn(input, date);
  const gear = gearOn(input, date);
  const usualGear = gearOn({ ...input, gearChanges: undefined }, date);
  const gearChanged = input.gearChanges?.[date] !== undefined;
  const setGear = (next: Gear[]) => {
    const usual = next.length === usualGear.length && next.every((g) => usualGear.includes(g));
    changeDayGear(date, usual ? null : next, today);
  };

  return (
    <div className="day-change">
      <p className="small">
        <strong>
          {day}
          {date === today ? ' (today)' : ''}
        </strong>{' '}
        · this date only. Usually {usualType}.
      </p>
      <div className="segmented" role="group" aria-label={`${day}: day type`}>
        {DAY_TYPES.map((t) => (
          <button key={t.value} className={type === t.value ? 'active' : ''} onClick={() => changeDay(date, t.value, today)}>
            <Icon name={t.icon} size={16} /> {t.label}
          </button>
        ))}
      </div>
      <div className="gear-picks" role="group" aria-label={`${day}: equipment`}>
        {GEAR.map((g) => {
          const on = gear.includes(g.id);
          return (
            <button key={g.id} className={`chip-btn${on ? ' active' : ''}`} aria-pressed={on} onClick={() => setGear(on ? gear.filter((x) => x !== g.id) : [...gear, g.id])}>
              {g.name}
            </button>
          );
        })}
      </div>
      <p className="muted small">
        {gearChanged ? (
          <>
            Equipment changed for this date.{' '}
            <button className="link-btn" onClick={() => changeDayGear(date, null, today)}>
              Use the usual
            </button>
          </>
        ) : type === 'climb' ? (
          'Climbing day: your everyday equipment plus your gym’s.'
        ) : (
          'Your everyday equipment.'
        )}
      </p>
      <button className="btn btn-secondary btn-small" onClick={onDone}>
        Done
      </button>
    </div>
  );
}

export default function Today({ data, progress, settings, active, onOpenSkill, onOpenDrill, onStart }: TodayProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const date = dateKey();
  const input = {
    schedule: settings.schedule,
    dayChanges: settings.dayChanges,
    gear: settings.gear,
    gymGear: settings.gymGear,
    gearChanges: settings.gearChanges,
    climbDaySession: settings.climbDaySession,
    barOnClimbDays: settings.barOnClimbDays,
    goals: data.goals,
    progress,
    logs: data.logs,
  };
  const paces = goalPaces({ ...input, date }, data.goals, data.goalDates);
  const goalLevels = Object.fromEntries(Object.entries(paces).map(([g, p]) => [g, p.level]));
  const plan = buildPlan({ ...input, goalLevels, date });
  const tomorrow = buildPlan({ ...input, goalLevels, date: addDays(date, 1) });

  const doneToday = data.logs.filter((l) => l.date === date);
  // Once today's workout is saved, show what you did instead of planning another session.
  const done = doneToday.length > 0 && !active;
  const logged = new Set(data.logs.map((l) => l.date));
  const monday = addDays(date, -((weekday(date) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const pullDays = pullDaysPerWeek(settings.schedule);
  const goals = data.goals.filter((g) => progress.status[g] !== undefined);
  const ranks = branchRanks(progress);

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
          {plan.items.length > 0 && <p className="muted small plan-gear">{gearText(plan.gear)}</p>}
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
            const changed = settings.dayChanges[d] !== undefined || settings.gearChanges[d] !== undefined;
            const className = `week-day${d === date ? ' today' : ''}${past ? ' past' : ''}${changed ? ' changed' : ''}${editing === d ? ' editing' : ''}`;
            const title = `${WEEKDAYS[weekday(d)]}: ${type}${settings.dayChanges[d] ? ` (usually ${settings.schedule[weekday(d)]})` : ''}${settings.gearChanges[d] ? ', equipment changed' : ''}`;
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
          <DayEditor
            date={editing}
            today={date}
            input={input}
            usualType={settings.schedule[weekday(editing)]}
            onDone={() => setEditing(null)}
          />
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
          <p className="muted small">
            Tap any skill in the tree and choose “Make it a goal”. Today’s workout will lean toward it. Give it a date and workouts get
            harder if you fall behind.
          </p>
        )}
        <ul className="goal-list">
          {goals.map((g) => {
            const skill = getSkill(g);
            const { done, total } = goalProgress(progress, g);
            const next = [...ancestorsOf(g), g].map(getSkill).filter((s) => progress.status[s.id] === 'unlocked');
            const pace = paces[g];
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
                {pace && pace.status !== 'done' && (
                  <p className={`small goal-pace pace-${pace.status}`}>
                    <strong>By {formatDate(data.goalDates[g])}.</strong> {describePace(pace)}
                  </p>
                )}
                {next.length > 0 && progress.status[g] !== 'mastered' && (
                  <p className="muted small">Working on: {next.map((s) => s.name).join(', ')}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Ranks</h2>
          <span className="muted small">Your best skill in each branch</span>
        </div>
        <ul className="rank-list">
          {BRANCHES.map((b) => {
            const { rank, skill } = ranks[b.id];
            return (
              <li key={b.id} style={{ '--branch': b.color } as CSSProperties}>
                <button className="rank-row" disabled={!skill} onClick={() => skill && onOpenSkill(skill.id)}>
                  <span className="dot" />
                  <span className="rank-branch">{b.name}</span>
                  <span className="muted small rank-from">
                    {skill ? `${skill.name} · ${formatValue(skill, rankValue(skill, progress.states[skill.id]))}` : 'Not ranked yet'}
                  </span>
                  {skill && <RankBadge rank={rank} />}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted small">Rough estimates compared with adults in general. Tap a branch to see its skill’s ranks.</p>
      </section>
    </div>
  );
}
