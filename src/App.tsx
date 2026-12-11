import { useEffect, useMemo, useState } from 'react';
import DrillDialog from './components/DrillDialog';
import History from './components/History';
import Icon from './components/Icon';
import ResultsDialog from './components/ResultsDialog';
import SettingsDialog from './components/SettingsDialog';
import Setup from './components/Setup';
import SkillDialog from './components/SkillDialog';
import Today from './components/Today';
import TreeView from './components/TreeView';
import Workout from './components/Workout';
import { findDrillByName } from './lib/drills';
import { type WorkoutLog, type WorkoutSummary, computeProgress, summarize } from './lib/progress';
import type { Drill, Plan } from './lib/routine';
import { saveWorkout, setActiveWorkout, useActiveWorkout, useData, useSettings } from './lib/storage';
import { startWorkout } from './lib/workout';

type Route = 'today' | 'tree' | 'history' | 'workout' | 'setup';
const ROUTES: Route[] = ['tree', 'history', 'workout', 'setup'];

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
  history: 'History',
  workout: 'Workout',
  setup: 'Starting point',
};

const TABS: { route: Route; href: string; label: string; icon: 'today' | 'tree' | 'history' }[] = [
  { route: 'today', href: '#/', label: 'Today', icon: 'today' },
  { route: 'tree', href: '#/tree', label: 'Tree', icon: 'tree' },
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
  const progress = useMemo(() => (data ? computeProgress(data.logs, data.manual) : null), [data]);

  const openDrill = (d: Drill) => {
    if (d.skillId) setSkillId(d.skillId);
    else setDrillId(d.drillId ?? findDrillByName(d.name)?.id ?? null);
  };

  const missingWorkout = route === 'workout' && !active;
  useEffect(() => {
    if (missingWorkout) location.replace('#/');
  }, [missingWorkout]);

  const start = (plan: Plan) => {
    if (!active) setActiveWorkout(startWorkout(plan));
    location.hash = '#/workout';
  };

  const finish = async (log: WorkoutLog) => {
    if (!data || !progress) return;
    const after = computeProgress([...data.logs, log], data.manual);
    setResult({ summary: summarize(progress, after, log), log });
    await saveWorkout(log);
    setActiveWorkout(null);
    location.hash = '#/';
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
                active={active}
                onOpenSkill={setSkillId}
                onOpenDrill={openDrill}
                onStart={start}
              />
            )}
            {route === 'tree' && (
              <TreeView
                progress={progress}
                goals={data.goals}
                gear={settings.gear}
                gymGear={settings.gymGear}
                branch={settings.treeBranch}
                onOpenSkill={setSkillId}
              />
            )}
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
        <SkillDialog skillId={skillId} progress={progress} data={data} onClose={() => setSkillId(null)} onOpenSkill={setSkillId} />
      )}
      <ResultsDialog result={result} onClose={() => setResult(null)} onOpenSkill={setSkillId} />
      <DrillDialog drillId={drillId} onClose={() => setDrillId(null)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
