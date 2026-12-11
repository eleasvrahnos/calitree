/**
 * About you: optional details kept with your data. Height and weight are only for your records; sex and age can change
 * who your ranks in the basic skills compare you with, if you turn that on.
 */

export type Sex = 'female' | 'male';
export type Units = 'metric' | 'imperial';

export interface Profile {
  sex?: Sex;
  /** Year only, so your age stays current. */
  birthYear?: number;
  heightCm?: number;
  weightKg?: number;
}

/** Feet, inches and pounds in the US, metric elsewhere. */
export const DEFAULT_UNITS: Units = typeof navigator !== 'undefined' && navigator.language === 'en-US' ? 'imperial' : 'metric';

export const CM_PER_INCH = 2.54;
export const KG_PER_LB = 0.45359237;

/** The age you turn in `year`: a year ahead of your real age until your birthday. */
export function ageIn(profile: Profile, year: number): number | undefined {
  return profile.birthYear ? year - profile.birthYear : undefined;
}

export type AgeBand = 'under30' | '30s' | '40s' | '50s' | '60plus';
export const AGE_BANDS: AgeBand[] = ['under30', '30s', '40s', '50s', '60plus'];
const AGE_WORDS: Record<AgeBand, string> = {
  under30: 'under 30',
  '30s': 'aged 30–39',
  '40s': 'aged 40–49',
  '50s': 'aged 50–59',
  '60plus': 'aged 60 and over',
};

export function ageBand(age: number): AgeBand {
  return age < 30 ? 'under30' : age < 40 ? '30s' : age < 50 ? '40s' : age < 60 ? '50s' : '60plus';
}

/** Who ranks in the basic skills compare you with. A part left out compares across it, like women of any age. */
export interface Peers {
  sex?: Sex;
  ages?: AgeBand;
}

const PEERS = new Map<string, Peers>();

/**
 * Your peers from what you filled in, or undefined to compare with adults in general. The same peers give the same
 * object, so it works as a dependency of memos.
 */
export function peersOf(profile: Profile, year: number): Peers | undefined {
  const age = ageIn(profile, year);
  const ages = age === undefined ? undefined : ageBand(age);
  if (!profile.sex && !ages) return undefined;
  const key = `${profile.sex ?? ''}|${ages ?? ''}`;
  let peers = PEERS.get(key);
  if (!peers) PEERS.set(key, (peers = { sex: profile.sex, ages }));
  return peers;
}

/** "women aged 30–39", "men", "adults under 30", or "adults in general". */
export function describePeers(peers?: Peers): string {
  if (!peers) return 'adults in general';
  const who = peers.sex === 'female' ? 'women' : peers.sex === 'male' ? 'men' : 'adults';
  return peers.ages ? `${who} ${AGE_WORDS[peers.ages]}` : who;
}

type Test = 'pushUp' | 'pullUp' | 'hang' | 'plank' | 'sitUp' | 'squat';

/** The basic skills with published norms by sex and age, and the test each is judged by. Other skills compare with adults in general. */
const TESTS: Record<string, Test> = {
  'knee-push-up': 'pushUp',
  'push-up': 'pushUp',
  'pull-up': 'pullUp',
  'chin-up': 'pullUp',
  'dead-hang': 'hang',
  plank: 'plank',
  'side-plank': 'plank',
  'sit-up': 'sitUp',
  squat: 'squat',
};

export const PEER_SKILLS = Object.keys(TESTS);

/**
 * Typical (median) results by sex for ages under 30, 30–39, 40–49, 50–59 and 60 and over, in each test's own units.
 * Only the ratios between groups are used, and they're rough. Push-ups: CSEP-PATH for men, women's full push-ups from
 * the Cooper Institute's women/men ratio. Sit-ups: Cooper Institute and YMCA. Plank: Strand et al. 2014 for under 30,
 * older ages estimated. Squats: Topend Sports' table with a smaller sex gap, as chair-stand norms suggest. Pull-ups and
 * dead hangs have no population norms: estimated from Marine Corps standards and grip strength (iGRIPS).
 */
const NORMS: Record<Test, Record<Sex, number[]>> = {
  pushUp: { female: [13, 10, 8, 5.5, 4], male: [25, 19, 15, 11, 9] },
  pullUp: { female: [1, 0.8, 0.5, 0.3, 0.15], male: [5, 4, 3, 2, 1] },
  hang: { female: [36, 36, 35, 32, 26], male: [60, 60, 57, 48, 39] },
  plank: { female: [72, 68, 61, 54, 43], male: [110, 105, 94, 83, 66] },
  sitUp: { female: [33, 27, 21, 16, 10], male: [38, 34, 30, 25, 19] },
  squat: { female: [24, 21, 19, 16, 14], male: [28, 25, 22, 19, 16] },
};

function typical(test: Test, peers: Peers): number {
  const sexes: Sex[] = peers.sex ? [peers.sex] : ['female', 'male'];
  const bands = peers.ages ? [AGE_BANDS.indexOf(peers.ages)] : AGE_BANDS.map((_, i) => i);
  const values = sexes.flatMap((s) => bands.map((b) => NORMS[test][s][b]));
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * How your peers do in a skill compared with adults in general (2 is twice the reps or seconds), or undefined when it
 * compares with adults in general: no peers, or no norms for the skill. Adults in general weigh every group the same.
 */
export function peerFactor(skillId: string, peers?: Peers): number | undefined {
  const test = TESTS[skillId];
  if (!peers || !test) return undefined;
  return typical(test, peers) / typical(test, {});
}
