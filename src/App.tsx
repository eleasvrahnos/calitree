import { useCallback, useEffect, useMemo, useState } from 'react';
import DrillDialog from './components/DrillDialog';
import History from './components/History';
import Icon from './components/Icon';
import ResultsDialog from './components/ResultsDialog';
import SettingsDialog from './components/SettingsDialog';
import Setup from './components/Setup';
import SkillDialog from './components/SkillDialog';
import SkillList from './components/SkillList';
import Today from './components/Today';
import TreeView from './components/TreeView';
import Workout from './components/Workout';
import { dateKey } from './lib/dates';
import { findDrillByName } from './lib/drills';
import { type PaceInput, estimate, goalPaces } from './lib/pace';
import { type WorkoutLog, type WorkoutSummary, computeProgress, summarize } from './lib/progress';
import type { Drill, Plan } from './lib/routine';
import { getSkill } from './lib/skills';
import { peersFor, saveWorkout, setActiveWorkout, updateSettings, useActiveWorkout, useData, useSettings } from './lib/storage';
import { startWorkout } from './lib/workout';

type Route = 'today' | 'tree' | 'skills' | 'history' | 'workout' | 'setup';
const ROUTES: Route[] = ['tree', 'skills', 'history', 'workout', 'setup'];

function parseHash(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return ROUTES.find((r) => r === name) ?? 'today';
}

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

function useTheme() {
  const { theme } = useSettings();
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#161512' : '#f4f1ec');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

const TITLES: Record<Route, string> = {
  today: 'CaliTree',
  tree: 'Skill tree',
  skills: 'Skills',
  history: 'History',
  workout: 'Workout',
  setup: 'Starting point',
};

const TABS: { route: Route; href: string; label: string; icon: 'today' | 'tree' | 'skills' | 'history' }[] = [
  { route: 'today', href: '#/', label: 'Today', icon: 'today' },
  { route: 'tree', href: '#/tree', label: 'Tree', icon: 'tree' },
  { route: 'skills', href: '#/skills', label: 'Skills', icon: 'skills' },
  { route: 'history', href: '#/history', label: 'History', icon: 'history' },
];

export default function App() {
  useTheme();
  const route = useRoute();
  const data = useData();
  const settings = useSettings();
  const active = useActiveWorkout();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [drillId, setDrillId] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: WorkoutSummary; log: WorkoutLog } | null>(null);
  // A new object per request, so asking for the same skill twice still scrolls to it.
  const [treeReveal, setTreeReveal] = useState<{ id: string } | null>(null);
  const clearTreeReveal = useCallback(() => setTreeReveal(null), []);
  const { logs, manual, goals, goalDates, placement } = data ?? {};
  const progress = useMemo(() => (logs && manual ? computeProgress(logs, manual, placement) : null), [logs, manual, placement]);

  // Estimates play your workouts forward day by day, so they only rerun when something they use changes.
  const today = dateKey();
  const { schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays } = settings;
  const paceInput = useMemo<PaceInput | null>(
    () =>
      logs && goals && progress
        ? { date: today, schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays, goals, progress, logs }
        : null,
    [today, schedule, dayChanges, gear, gymGear, gearChanges, climbDaySession, barOnClimbDays, goals, progress, logs],
  );
  const estimates = useMemo(() => (paceInput ? estimate(paceInput) : {}), [paceInput]);
  const paces = useMemo(() => (paceInput && goalDates ? goalPaces(paceInput, goalDates, estimates) : {}), [paceInput, goalDates, estimates]);
  const peers = peersFor(settings, today);

  const openDrill = (d: Drill) => {
    if (d.skillId) setSkillId(d.skillId);
    else setDrillId(d.drillId ?? findDrillByName(d.name)?.id ?? null);
  };

  const showInTree = (id: string) => {
    const { branch } = getSkill(id);
    if (settings.treeBranch !== branch) updateSettings({ treeBranch: branch });
    setSkillId(null);
    setResult(null);
    setTreeReveal({ id });
    location.hash = '#/tree';
  };

  const missingWorkout = route === 'workout' && !active;
  useEffect(() => {
    if (missingWorkout) location.replace('#/');
  }, [missingWorkout]);

  const start = (plan: Plan) => {
    if (!active) setActiveWorkout(startWorkout(plan));
    location.hash = '#/workout';
  };

  const record = async (log: WorkoutLog) => {
    if (!data || !progress) return;
    const after = computeProgress([...data.logs, log], data.manual, data.placement);
    setResult({ summary: summarize(progress, after, log, peers), log });
    await saveWorkout(log);
  };

  const finish = async (log: WorkoutLog) => {
    if (!data || !progress) return;
    await record(log);
    setActiveWorkout(null);
    location.hash = '#/';
  };

  /** A max test from a skill's page: saved on its own, without leaving the page you're on. */
  const logTest = async (log: WorkoutLog) => {
    setSkillId(null);
    await record(log);
  };

  const discard = () => {
    setActiveWorkout(null);
    location.hash = '#/';
  };

  const inner = route === 'workout' || route === 'setup';

  return (
    <div className={`app route-${route}`}>
      <header className="topbar">
        {inner ? (
          <a className="icon-btn" href="#/" aria-label="Back">
            <Icon name="back" />
          </a>
        ) : (
          <span className="logo" aria-hidden="true">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={30} height={30} />
          </span>
        )}
        <div className="topbar-center">
          <a className="topbar-title" href="#/">
            {route === 'workout' && active ? active.title : TITLES[route]}
          </a>
        </div>
        <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings">
          <Icon name="settings" />
        </button>
      </header>

      <main>
        {!data || !progress ? (
          <p className="page muted center">Loading…</p>
        ) : (
          <>
            {route === 'today' && (
              <Today
                data={data}
                progress={progress}
                settings={settings}
                estimates={estimates}
                paces={paces}
                active={active}
                onOpenSkill={setSkillId}
                onOpenDrill={openDrill}
                onStart={start}
              />
            )}
            {route === 'tree' && (
              <TreeView
                progress={progress}
                estimates={estimates}
                goals={data.goals}
                gear={settings.gear}
                gymGear={settings.gymGear}
                branch={settings.treeBranch}
                peers={peers}
                reveal={treeReveal}
                onRevealed={clearTreeReveal}
                onOpenSkill={setSkillId}
              />
            )}
            {route === 'skills' && <SkillList progress={progress} goals={data.goals} peers={peers} onOpenSkill={setSkillId} />}
            {route === 'history' && <History logs={data.logs} onOpenSkill={setSkillId} />}
            {route === 'workout' && active && (
              <Workout
                workout={active}
                settings={settings}
                onOpenSkill={setSkillId}
                onOpenDrill={openDrill}
                onFinish={finish}
                onDiscard={discard}
              />
            )}
            {route === 'setup' && <Setup data={data} settings={settings} />}
          </>
        )}
      </main>

      {!inner && (
        <nav className="tabbar" aria-label="Sections">
          {TABS.map((t) => (
            <a key={t.route} href={t.href} className={route === t.route ? 'active' : ''} aria-current={route === t.route ? 'page' : undefined}>
              <Icon name={t.icon} size={22} />
              <span>{t.label}</span>
            </a>
          ))}
        </nav>
      )}

      {data && progress && (
        <SkillDialog
          skillId={skillId}
          progress={progress}
          data={data}
          estimates={estimates}
          paces={paces}
          onClose={() => setSkillId(null)}
          onOpenSkill={setSkillId}
          // Leaving a workout midway would drop its rest timer.
          onShowInTree={route === 'workout' ? undefined : showInTree}
          onTest={logTest}
        />
      )}
      <ResultsDialog result={result} onClose={() => setResult(null)} onOpenSkill={setSkillId} />
      <DrillDialog drillId={drillId} onClose={() => setDrillId(null)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
