import { createStore, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import { dateKey, weekday } from './dates';
import { DEFAULT_UNITS, type Peers, type Profile, type Units, peersOf } from './profile';
import type { DayType, ManualMastery, Placement, WorkoutLog } from './progress';
import type { BranchId, Gear } from './skills';
import type { ActiveWorkout } from './workout';

export type Theme = 'system' | 'dark' | 'light';

export interface Settings {
  theme: Theme;
  /** Seven entries, Sunday first. */
  schedule: DayType[];
  /** One-off changes to the usual week, by date. */
  dayChanges: Record<string, DayType>;
  /** Equipment you have every day. */
  gear: Gear[];
  /** Extra equipment at your climbing gym, added on climbing days. */
  gymGear: Gear[];
  /** The exact equipment for single dates. */
  gearChanges: Record<string, Gear[]>;
  climbDaySession: boolean;
  barOnClimbDays: boolean;
  /** The date you picked an Advanced session for. Only today's counts. */
  advancedDate?: string;
  autoRest: boolean;
  sound: boolean;
  /** The workout screen as one list, or one step at a time. */
  workoutView: 'list' | 'focus';
  setupDone: boolean;
  treeBranch: BranchId | 'all';
  /** How far the tree is zoomed, 1 being full size. */
  treeZoom: number;
  /** About you. All optional. */
  profile: Profile;
  units: Units;
  /** Rank the basic skills against your sex and age group instead of adults in general. */
  rankPeers: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  schedule: ['rest', 'train', 'climb', 'train', 'climb', 'train', 'train'],
  dayChanges: {},
  gear: ['bar'],
  gymGear: ['dipBars', 'rings'],
  gearChanges: {},
  climbDaySession: true,
  barOnClimbDays: false,
  autoRest: true,
  sound: true,
  workoutView: 'list',
  setupDone: false,
  treeBranch: 'all',
  treeZoom: 1,
  profile: {},
  units: DEFAULT_UNITS,
  rankPeers: false,
};

/** A tiny external store backed by localStorage, read with useSyncExternalStore. */
function localStore<T>(key: string, fallback: T, parse: (raw: unknown) => T = (raw) => raw as T) {
  const listeners = new Set<() => void>();
  let current: T = fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw) current = parse(JSON.parse(raw));
  } catch {
    /* ignore corrupt data */
  }
  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  };
  return {
    get: () => current,
    set(next: T) {
      current = next;
      if (next === null || next === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
      listeners.forEach((l) => l());
    },
    use: () => useSyncExternalStore(subscribe, () => current),
  };
}

const settingsStore = localStore<Settings>('ct.settings', DEFAULT_SETTINGS, (raw) => ({ ...DEFAULT_SETTINGS, ...(raw as Partial<Settings>) }));

export const getSettings = settingsStore.get;
export const useSettings = settingsStore.use;
export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set({ ...settingsStore.get(), ...patch });
}

/** Changes part of your profile. `undefined` clears a field. */
export function updateProfile(patch: Partial<Profile>) {
  const next = { ...settingsStore.get().profile, ...patch };
  for (const k of Object.keys(next) as (keyof Profile)[]) if (next[k] === undefined) delete next[k];
  updateSettings({ profile: next });
}

/** Who your ranks compare you with: your sex and age group if you turned that on and filled either in, otherwise adults in general (undefined). */
export function peersFor(settings: Settings, today = dateKey()): Peers | undefined {
  return settings.rankPeers ? peersOf(settings.profile, Number(today.slice(0, 4))) : undefined;
}

/** Sets the day type for one date only. Picking the usual type removes the change; changes before `today` are dropped. */
export function changeDay(date: string, type: DayType, today: string) {
  const { schedule, dayChanges } = settingsStore.get();
  const next = Object.fromEntries(Object.entries(dayChanges).filter(([d]) => d >= today && d !== date));
  if (type !== schedule[weekday(date)]) next[date] = type;
  updateSettings({ dayChanges: next });
}

/** Sets the equipment for one date only, or removes the change with `null`. Changes before `today` are dropped. */
export function changeDayGear(date: string, gear: Gear[] | null, today: string) {
  const next = Object.fromEntries(Object.entries(settingsStore.get().gearChanges).filter(([d]) => d >= today && d !== date));
  if (gear) next[date] = gear;
  updateSettings({ gearChanges: next });
}

const activeStore = localStore<ActiveWorkout | null>('ct.active', null);

export const getActiveWorkout = activeStore.get;
export const useActiveWorkout = activeStore.use;
export const setActiveWorkout = (w: ActiveWorkout | null) => activeStore.set(w);

// ---------- Your data: workouts, skills you marked yourself, goals ----------

export interface UserData {
  logs: WorkoutLog[];
  manual: ManualMastery;
  goals: string[];
  /** The date you want to reach each goal by, if you set one. */
  goalDates: Record<string, string>;
  /** Best sets you reported when finding your level. */
  placement: Placement;
}

const EMPTY: UserData = { logs: [], manual: {}, goals: [], goalDates: {}, placement: {} };
const db = createStore('calitree', 'kv');
const DATA_KEY = 'data';
const dataListeners = new Set<() => void>();
let data: UserData | null = null;

function emit() {
  dataListeners.forEach((l) => l());
}

void get<UserData>(DATA_KEY, db)
  .then((saved) => {
    data = { ...EMPTY, ...saved };
  })
  .catch(() => {
    data = EMPTY;
  })
  .finally(emit);

/** Your data, or null while it loads from the device. */
export function useData(): UserData | null {
  return useSyncExternalStore(
    (cb) => {
      dataListeners.add(cb);
      return () => dataListeners.delete(cb);
    },
    () => data,
  );
}

async function save(next: UserData): Promise<void> {
  data = next;
  emit();
  await set(DATA_KEY, next, db);
  void requestPersistentStorage();
}

function current(): UserData {
  return data ?? EMPTY;
}

export const saveWorkout = (log: WorkoutLog) => save({ ...current(), logs: [...current().logs, log] });
export const deleteWorkout = (id: string) => save({ ...current(), logs: current().logs.filter((l) => l.id !== id) });
export const setManual = (manual: ManualMastery) => save({ ...current(), manual });
export const setPlacement = (placement: Placement) => save({ ...current(), placement });
/** Sets your goals. Dates of goals you removed are dropped. */
export const setGoals = (goals: string[]) =>
  save({ ...current(), goals, goalDates: Object.fromEntries(Object.entries(current().goalDates).filter(([g]) => goals.includes(g))) });
/** Sets the date you want to reach a goal by, or removes it with `null`. */
export function setGoalDate(goal: string, date: string | null) {
  const goalDates = { ...current().goalDates };
  if (date) goalDates[goal] = date;
  else delete goalDates[goal];
  return save({ ...current(), goalDates });
}
export const resetData = () => save(EMPTY);

export interface Backup {
  app: 'calitree';
  version: 1;
  exportedAt: string;
  data: UserData;
  settings: Settings;
}

export function makeBackup(): Backup {
  return { app: 'calitree', version: 1, exportedAt: new Date().toISOString(), data: current(), settings: getSettings() };
}

export async function restoreBackup(text: string): Promise<void> {
  const parsed = JSON.parse(text) as Partial<Backup>;
  if (parsed.app !== 'calitree' || !parsed.data || !Array.isArray(parsed.data.logs)) {
    throw new Error("That file isn't a CaliTree backup.");
  }
  await save({ ...EMPTY, ...parsed.data });
  if (parsed.settings) updateSettings(parsed.settings);
}

let persistRequested = false;

/** Asks the browser not to evict your workout history when space is low. Installed apps usually get this anyway. */
async function requestPersistentStorage(): Promise<void> {
  if (persistRequested || !navigator.storage?.persist) return;
  persistRequested = true;
  if (!(await navigator.storage.persisted())) await navigator.storage.persist().catch(() => false);
}
