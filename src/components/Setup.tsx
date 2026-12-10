import { type CSSProperties, useMemo, useState } from 'react';
import { dateKey } from '../lib/dates';
import { computeProgress, markMastered, unmarkMastered } from '../lib/progress';
import { type Settings, type UserData, setGoals, setManual, updateSettings } from '../lib/storage';
import { BRANCHES, SKILLS } from '../lib/skills';
import Icon from './Icon';
import ScheduleEditor from './ScheduleEditor';

interface SetupProps {
  data: UserData;
  settings: Settings;
}

const MINUTES = [20, 30, 45, 60];

export default function Setup({ data, settings }: SetupProps) {
  const [schedule, setSchedule] = useState(settings.schedule);
  const [minutes, setMinutes] = useState(settings.minutes);
  const [manual, setManualDraft] = useState(data.manual);
  const [goals, setGoalsDraft] = useState(data.goals);
  const draft = useMemo(() => computeProgress(data.logs, manual), [data.logs, manual]);

  const toggleSkill = (id: string) => {
    if (manual[id]) setManualDraft(unmarkMastered(manual, id));
    else if (draft.status[id] !== 'mastered') setManualDraft(markMastered(manual, id, dateKey()));
  };
  const toggleGoal = (id: string) => setGoalsDraft(goals.includes(id) ? goals.filter((g) => g !== id) : [...goals, id]);

  const save = async () => {
    updateSettings({ schedule, minutes, setupDone: true });
    await setManual(manual);
    await setGoals(goals);
    location.hash = '#/';
  };

  return (
    <div className="page setup">
      <section className="hero">
        <h1>Your starting point</h1>
        <p className="muted">Your week, what you can already do, and where you want to get. You can change all of it later.</p>
      </section>

      <section className="card">
        <h2>1. Your week</h2>
        <p className="muted small">
          On climbing days you get a short session for after climbing: pushing and mobility. The day before a climbing day skips
          pulling and grip so you climb fresh.
        </p>
        <ScheduleEditor schedule={schedule} onChange={setSchedule} />
        <div className="option">
          <span>Session length</span>
          <div className="segmented">
            {MINUTES.map((m) => (
              <button key={m} className={minutes === m ? 'active' : ''} onClick={() => setMinutes(m)}>
                {m} min
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <h2>2. What you can already do</h2>
        <p className="muted small">
          Tick the hardest things you can do <strong>for the full standard</strong> shown under each one. Everything they build on is
          ticked too. Not sure? Leave it: the app finds your level in a session or two.
        </p>
        {BRANCHES.map((b) => (
          <div key={b.id} className="setup-branch" style={{ '--branch': b.color } as CSSProperties}>
            <h3>
              <span className="dot" /> {b.name}
            </h3>
            <div className="pick-grid">
              {SKILLS.filter((s) => s.branch === b.id)
                .sort((x, y) => x.tier - y.tier || x.lane - y.lane)
                .map((s) => {
                  const on = draft.status[s.id] === 'mastered';
                  const fromLogs = on && !manual[s.id];
                  return (
                    <button
                      key={s.id}
                      className={`pick${on ? ' on' : ''}`}
                      aria-pressed={on}
                      disabled={fromLogs}
                      title={fromLogs ? 'Mastered in your workouts' : undefined}
                      onClick={() => toggleSkill(s.id)}
                    >
                      <span className="pick-name">
                        {on && <Icon name="check" size={13} />} {s.name}
                      </span>
                      <span className="pick-std">
                        {s.standard.sets}×{s.standard.value}
                        {s.measure === 'hold' ? ' s' : ''}
                        {s.perSide ? '/side' : ''}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>3. Goals</h2>
        <p className="muted small">Pick a few skills to work toward. Every step on the way to them gets priority in your workouts.</p>
        <div className="pick-grid">
          {SKILLS.filter((s) => s.milestone).map((s) => {
            const on = goals.includes(s.id);
            const color = BRANCHES.find((b) => b.id === s.branch)!.color;
            return (
              <button key={s.id} className={`pick goal-pick${on ? ' on' : ''}`} aria-pressed={on} style={{ '--branch': color } as CSSProperties} onClick={() => toggleGoal(s.id)}>
                <span className="pick-name">
                  <Icon name="star" size={13} /> {s.name}
                </span>
                <span className="pick-std">{BRANCHES.find((b) => b.id === s.branch)!.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="start-bar">
        <span className="muted small">
          {Object.keys(manual).length} skills ticked · {goals.length} goals
        </span>
        <button className="btn btn-primary btn-large" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}
