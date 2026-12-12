import { type CSSProperties, useMemo, useState } from 'react';
import { WEEKDAYS, WEEKDAYS_SHORT, addDays, dateKey, daysBetween, formatDate, formatLongDay, formatMonthDay, weekday } from '../lib/dates';
import { CANT_ESTIMATE, type Estimates, type GoalPace, describePace, planAhead } from '../lib/pace';
import { type DayType, type Progress, type WorkoutLog, goalProgress, isWorkout, sortLogs } from '../lib/progress';
import { branchRanks, formatValue, rankValue } from '../lib/ranks';
import { ADVANCED_MINUTES, type Drill, type Plan, type Week, buildPlan, canGoAdvanced, dayTypeOn, gearOn, noPullOn, pullDaysPerWeek } from '../lib/routine';
import { type Settings, type UserData, changeDay, changeDayGear, peersFor, updateSettings } from '../lib/storage';
import { BRANCHES, GEAR, type Gear, ancestorsOf, findSkill, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import type { ActiveWorkout } from '../lib/workout';
import Icon, { type IconName } from './Icon';
import RankBadge from './RankBadge';

interface TodayProps {
  data: UserData;
  progress: Progress;
  settings: Settings;
  /** When each skill would likely get mastered at your usual pace. */
  estimates: Estimates;
  /** The pace of every goal with a date. */
  paces: Record<string, GoalPace>;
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

/** How many days ahead you can see plans. */
const DAYS_AHEAD = 365;

const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

/** "This week", "Next week", or the dates, like "Jan 4 – Jan 10, 2028" in another year. */
function weekTitle(monday: string, today: string): string {
  const weeks = daysBetween(mondayOf(today), monday) / 7;
  if (weeks === 0) return 'This week';
  if (weeks === 1) return 'Next week';
  if (weeks === -1) return 'Last week';
  const sunday = addDays(monday, 6);
  return `${formatMonthDay(monday)} – ${sunday.slice(0, 4) === today.slice(0, 4) ? formatMonthDay(sunday) : formatDate(sunday)}`;
}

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
            <span className="plan-dose">{item.test ? 'Max set' : formatSets(skill, item.sets, item.target)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Equipment today: pull-up bar, dip bars.", or "Equipment: …" for another day. */
function gearText(gear: Gear[], today: boolean): string {
  const names = GEAR.filter((g) => gear.includes(g.id)).map((g) => g.name.toLowerCase());
  const when = today ? ' today' : '';
  return names.length ? `Equipment${when}: ${names.join(', ')}.` : `No equipment${when}.`;
}

interface PlanBodyProps {
  plan: Plan;
  today: boolean;
  onOpenSkill: (id: string) => void;
  onOpenDrill: (drill: Drill) => void;
}

/** A plan's equipment, warm-up, exercises, shoulder care and cool-down. */
function PlanBody({ plan, today, onOpenSkill, onOpenDrill }: PlanBodyProps) {
  return (
    <>
      {plan.items.length > 0 && <p className="muted small plan-gear">{gearText(plan.gear, today)}</p>}
      <DrillDetails title="Warm-up" noun="drills" drills={plan.warmup} onOpenDrill={onOpenDrill} />
      {plan.items.length ? (
        <PlanList plan={plan} onOpenSkill={onOpenSkill} />
      ) : (
        !plan.cooldown.length && <p className="muted">Nothing planned. Enjoy the day.</p>
      )}
      <DrillDetails title="Shoulder care" noun="drills" drills={plan.finisher} onOpenDrill={onOpenDrill} />
      <DrillDetails title="Cool-down" noun="stretches" drills={plan.cooldown} open={!plan.items.length} onOpenDrill={onOpenDrill} />
    </>
  );
}

/** Every exercise logged in some workouts, with the sets you did. */
function LoggedList({ logs, onOpenSkill }: { logs: WorkoutLog[]; onOpenSkill: (id: string) => void }) {
  return (
    <ul className="log-list">
      {logs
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
                {e.test ? ' · max test' : ''}
              </span>
            </li>
          );
        })}
    </ul>
  );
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
      <p className="small">This date only. Usually {usualType}.</p>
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

interface DayPanelProps {
  date: string;
  today: string;
  input: Week;
  usualType: DayType;
  /** The plan, for days after today. */
  plan?: Plan;
  /** Whether the plan counts on workouts before it that aren't saved yet. */
  assumed: boolean;
  /** What you logged, for days before today. */
  logs: WorkoutLog[];
  onOpenSkill: (id: string) => void;
  onOpenDrill: (drill: Drill) => void;
}

/** One day picked in the week: what you logged before today, the full plan after it, and changes to it from today on. */
function DayPanel({ date, today, input, usualType, plan, assumed, logs, onOpenSkill, onOpenDrill }: DayPanelProps) {
  const [editing, setEditing] = useState(false);
  const past = date < today;
  return (
    <div className="day-panel">
      <div className="section-head">
        <h3>{formatLongDay(date)}</h3>
        {!past && !editing && (
          <button className="btn btn-secondary btn-small" onClick={() => setEditing(true)}>
            Change this day
          </button>
        )}
      </div>
      {plan && (
        <p className="muted small day-title">
          {plan.title}
          {plan.items.length > 0 && ` · about ${plan.minutes} min`}
        </p>
      )}
      {editing && <DayEditor date={date} today={today} input={input} usualType={usualType} onDone={() => setEditing(false)} />}
      {past ? (
        logs.length ? (
          <LoggedList logs={logs} onOpenSkill={onOpenSkill} />
        ) : (
          <p className="muted small">Nothing logged.</p>
        )
      ) : date === today ? (
        <p className="muted small">Today’s workout is at the top of the page.</p>
      ) : (
        plan && (
          <>
            {plan.notes.map((n) => (
              <p key={n} className="muted small">
                {n}
              </p>
            ))}
            <PlanBody plan={plan} today={false} onOpenSkill={onOpenSkill} onOpenDrill={onOpenDrill} />
            {assumed && <p className="muted small day-assumed">Assumes you do every workout before it as planned, so it can change as you log them.</p>}
          </>
        )
      )}
    </div>
  );
}

export default function Today({ data, progress, settings, estimates, paces, active, onOpenSkill, onOpenDrill, onStart }: TodayProps) {
  const date = dateKey();
  const [picked, setPicked] = useState(() => addDays(date, 1));
  const input = {
    schedule: settings.schedule,
    dayChanges: settings.dayChanges,
    gear: settings.gear,
    gymGear: settings.gymGear,
    gearChanges: settings.gearChanges,
    climbDaySession: settings.climbDaySession,
    barOnClimbDays: settings.barOnClimbDays,
    goals: data.goals,
    peers: peersFor(settings, date),
    progress,
    logs: data.logs,
  };
  const goalLevels = useMemo(() => Object.fromEntries(Object.entries(paces).map(([g, p]) => [g, p.level])), [paces]);
  const normal = buildPlan({ ...input, goalLevels, date });
  const advanced = canGoAdvanced(input, date) ? buildPlan({ ...input, goalLevels, date, advanced: true }) : null;
  const plan = advanced && settings.advancedDate === date ? advanced : normal;
  // Plans for later days are played forward as they're looked at, so they only rerun when something they use changes.
  const { schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays } = settings;
  const { goals: goalIds, logs } = data;
  const planOn = useMemo(
    () => planAhead({ date, schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays, goals: goalIds, progress, logs }, goalLevels),
    [date, schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays, goalIds, progress, logs, goalLevels],
  );

  // A max test logged on its own doesn't count as the day's workout.
  const workouts = data.logs.filter(isWorkout);
  const doneToday = workouts.filter((l) => l.date === date);
  // Once today's workout is saved, show what you did instead of planning another session.
  const done = doneToday.length > 0 && !active;
  const logged = new Set(workouts.map((l) => l.date));
  // Any day from the week of your first workout to a year ahead.
  const firstDay = mondayOf(data.logs.reduce((first, l) => (l.date < first ? l.date : first), date));
  const lastDay = addDays(date, DAYS_AHEAD);
  const clamp = (d: string) => (d < firstDay ? firstDay : d > lastDay ? lastDay : d);
  const selected = clamp(picked);
  const monday = mondayOf(selected);
  const thisMonday = mondayOf(date);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // Plans before this day count only on workouts you've saved.
  const firstPlanned = doneToday.length ? addDays(date, 1) : date;
  const pullDays = pullDaysPerWeek(settings.schedule);
  const goals = data.goals.filter((g) => progress.status[g] !== undefined);
  const ranks = branchRanks(progress, input.peers);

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
          <LoggedList logs={doneToday} onOpenSkill={onOpenSkill} />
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
          {advanced && !active && normal.items.length > 0 && (
            <div className="session-pick">
              <div className="segmented small-seg" role="group" aria-label="Session">
                <button className={plan === normal ? 'active' : ''} aria-pressed={plan === normal} onClick={() => updateSettings({ advancedDate: undefined })}>
                  Normal · {normal.minutes} min
                </button>
                <button className={plan === advanced ? 'active' : ''} aria-pressed={plan === advanced} onClick={() => updateSettings({ advancedDate: date })}>
                  Advanced · {advanced.minutes} min
                </button>
              </div>
              {plan === normal && (
                <p className="muted small">Advanced adds about {ADVANCED_MINUTES} minutes: a max test, then one more exercise or extra sets.</p>
              )}
            </div>
          )}
          <PlanBody plan={plan} today onOpenSkill={onOpenSkill} onOpenDrill={onOpenDrill} />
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
        <div className="section-head week-head">
          <h2>{weekTitle(monday, date)}</h2>
          <div className="week-nav">
            {monday !== thisMonday && (
              // Tomorrow, unless that's next week.
              <button className="link-btn small" onClick={() => setPicked(weekday(date) === 0 ? date : addDays(date, 1))}>
                This week
              </button>
            )}
            <button className="icon-btn" aria-label="Previous week" title="Previous week" disabled={monday <= firstDay} onClick={() => setPicked(clamp(addDays(selected, -7)))}>
              <Icon name="prev" size={18} />
            </button>
            <button className="icon-btn" aria-label="Next week" title="Next week" disabled={addDays(monday, 7) > lastDay} onClick={() => setPicked(clamp(addDays(selected, 7)))}>
              <Icon name="next" size={18} />
            </button>
          </div>
        </div>
        <div className="week-strip">
          {week.map((d) => {
            const type = dayTypeOn(input, d);
            const icon = DAY_TYPES.find((t) => t.value === type)!.icon;
            const past = d < date;
            const changed = settings.dayChanges[d] !== undefined || settings.gearChanges[d] !== undefined;
            const className = `week-day${d === date ? ' today' : ''}${past ? ' past' : ''}${changed ? ' changed' : ''}${d === selected ? ' selected' : ''}`;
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
            return d > lastDay ? (
              <div key={d} className={`${className} out`} title={title}>
                {content}
              </div>
            ) : (
              <button key={d} className={className} title={title} aria-pressed={d === selected} onClick={() => setPicked(d)}>
                {content}
              </button>
            );
          })}
        </div>
        <DayPanel
          key={selected}
          date={selected}
          today={date}
          input={input}
          usualType={settings.schedule[weekday(selected)]}
          plan={selected > date ? planOn(selected) : undefined}
          assumed={selected > firstPlanned}
          logs={selected < date ? sortLogs(data.logs.filter((l) => l.date === selected)) : []}
          onOpenSkill={onOpenSkill}
          onOpenDrill={onOpenDrill}
        />
        {pullDays === 0 && settings.schedule.includes('climb') && !settings.barOnClimbDays && (
          <p className="muted small">
            Every training day is the day before a climbing day, so bar skills never come up. Climbing covers your pulling, or turn on
            “Bar skills after climbing” in Settings.
          </p>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Goals</h2>
          <a className="link-btn small" href="#/tree">
            Pick in the tree <Icon name="next" size={14} />
          </a>
        </div>
        {goals.length === 0 && (
          <p className="muted small">
            Tap any skill in the tree and choose “Make it a goal”. Today’s workout will lean toward it, and it gets an estimated date.
            Pick an earlier date and workouts push harder to get there.
          </p>
        )}
        <ul className="goal-list">
          {goals.map((g) => {
            const skill = getSkill(g);
            const { done, total } = goalProgress(progress, g);
            const next = [...ancestorsOf(g), g].map(getSkill).filter((s) => progress.status[s.id] === 'unlocked');
            const pace = paces[g];
            const estimate = estimates[g];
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
                {!pace && estimate !== undefined && (
                  <p className="small goal-pace">{estimate ? `About ${formatDate(estimate)} at your usual pace.` : CANT_ESTIMATE}</p>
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
