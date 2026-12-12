import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { dateKey } from '../lib/dates';
import { FIND_LEVEL_HREF, type PlacementResult } from '../lib/placement';
import { computeProgress, markMastered, unmarkMastered } from '../lib/progress';
import { SESSION_LENGTHS } from '../lib/routine';
import { type Settings, type UserData, setGoals, setManual, setPlacement, updateSettings } from '../lib/storage';
import { BRANCHES, SKILLS } from '../lib/skills';
import Icon from './Icon';
import Placement from './Placement';
import ScheduleEditor from './ScheduleEditor';

interface SetupProps {
  data: UserData;
  settings: Settings;
}

export default function Setup({ data, settings }: SetupProps) {
  const [schedule, setSchedule] = useState(settings.schedule);
  const [manual, setManualDraft] = useState(data.manual);
  const [goals, setGoalsDraft] = useState(data.goals);
  const [placement, setPlacementDraft] = useState(data.placement);
  const [finding, setFinding] = useState(() => location.hash === FIND_LEVEL_HREF);
  const [found, setFound] = useState<PlacementResult | null>(null);
  const draft = useMemo(() => computeProgress(data.logs, manual, placement), [data.logs, manual, placement]);

  // Settings can open it while you're already here.
  useEffect(() => {
    const onHash = () => {
      if (location.hash === FIND_LEVEL_HREF) setFinding(true);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const toggleSkill = (id: string) => {
    if (manual[id]) setManualDraft(unmarkMastered(manual, id));
    else if (draft.status[id] !== 'mastered') setManualDraft(markMastered(manual, id, dateKey()));
  };
  const toggleGoal = (id: string) => setGoalsDraft(goals.includes(id) ? goals.filter((g) => g !== id) : [...goals, id]);

  const closeFinding = () => {
    setFinding(false);
    if (location.hash === FIND_LEVEL_HREF) history.replaceState(null, '', '#/setup');
  };
  const applyFound = (result: PlacementResult) => {
    setManualDraft(result.mark.reduce((m, id) => markMastered(m, id, dateKey()), manual));
    setPlacementDraft({ ...placement, ...result.placement });
    setFound(result);
    closeFinding();
  };

  const save = async () => {
    updateSettings({ schedule, setupDone: true });
    await setManual(manual);
    await setPlacement(placement);
    await setGoals(goals);
    location.hash = '#/';
  };

  return (
    <div className="page setup">
      <section className="hero">
        <h1>Your starting point</h1>
        <p className="muted">Your week, where you want to get, and what you can already do. You can change all of it later.</p>
      </section>

      <section className="card">
        <h2>1. Your week</h2>
        <p className="muted small">
          On climbing days you get a short session for after climbing: pushing and mobility. The day before a climbing day has only one
          pulling or grip exercise so you still climb fresh.
        </p>
        <ScheduleEditor schedule={schedule} onChange={setSchedule} />
        <p className="muted small">{SESSION_LENGTHS}</p>
      </section>

      <section className="card">
        <h2>2. Goals</h2>
        <p className="muted small">
          Pick a few skills to work toward. Every step on the way to them gets priority in your workouts. To set a date for one,
          open it in the tree afterward.
        </p>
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

      <section className="card">
        <h2>3. What you can already do</h2>
        <div className="find-level">
          <p className="muted small">
            Answer a few questions about your goals and the main skills of each branch: whether you can do them, then how many you
            can do of the hardest. About two minutes.
          </p>
          <button className="btn btn-primary" onClick={() => setFinding(true)}>
            Find my level
          </button>
        </div>
        {found && (
          <p className="small good">
            Done: {found.placed.length ? `${found.placed.length} starting points set` : 'you start at the beginning of each line'}. The
            ticks below show what counts as mastered.
          </p>
        )}
        <h3>Or tick them yourself</h3>
        <p className="muted small">
          Tick the hardest things you can do <strong>for the full standard</strong> shown under each one. Everything they build on is
          ticked too.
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

      <div className="start-bar">
        <span className="muted small">
          {Object.keys(manual).length} skills ticked · {goals.length} goals
        </span>
        <button className="btn btn-primary btn-large" onClick={save}>
          Save
        </button>
      </div>

      <Placement open={finding} goals={goals} progress={draft} onDone={applyFound} onClose={closeFinding} />
    </div>
  );
}
