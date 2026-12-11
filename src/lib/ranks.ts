import { type Peers, peerFactor } from './profile';
import type { Progress, SkillState } from './progress';
import { BRANCHES, type Branch, type BranchId, SKILLS, type Skill, formatRest, unit } from './skills';

export type RankId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'elite' | 'master' | 'grandmaster' | 'transcendent';

/** Best single set needed for each rank, starting at the named one: ['gold', 1, 6] is Gold at 1 rep and Platinum at 6. */
export type RankLadder = [RankId, ...number[]];

export interface Rank {
  id: RankId;
  name: string;
  color: string;
  /** Roughly how many adults (or your peers) get there. */
  odds: string;
}

/**
 * Lowest first. Ranks compare you with adults in general, not athletes, and are rough estimates. You can compare the
 * basic skills with your sex and age group instead (see profile.ts).
 */
export const RANKS: Rank[] = [
  { id: 'bronze', name: 'Bronze', color: '#c47a45', odds: 'Most adults can' },
  { id: 'silver', name: 'Silver', color: '#a3afbd', odds: 'Top 50%' },
  { id: 'gold', name: 'Gold', color: '#e2ad2b', odds: 'Top 25%' },
  { id: 'platinum', name: 'Platinum', color: '#35bdb6', odds: 'Top 10%' },
  { id: 'diamond', name: 'Diamond', color: '#4f94f0', odds: 'Top 3%' },
  { id: 'elite', name: 'Elite', color: '#3cb86e', odds: 'Top 1%' },
  { id: 'master', name: 'Master', color: '#a26df0', odds: 'Top 1 in 1,000' },
  { id: 'grandmaster', name: 'Grandmaster', color: '#e5534b', odds: 'Top 1 in 10,000' },
  { id: 'transcendent', name: 'Transcendent', color: '#f07acb', odds: 'Top 1 in 100,000' },
];

/** Not ranked yet: below a skill's first rank. Ranks are otherwise indexes into RANKS. */
export const UNRANKED = -1;

const INDEX = new Map(RANKS.map((r, i) => [r.id, i]));

export interface Rung {
  rank: number;
  value: number;
}

/**
 * How much each rank's best set scales for peers, as a power of how they do next to adults in general. Groups differ
 * most around the middle. The very best adults mostly come from the strongest groups, so a stronger group's top ranks
 * are close to everyone's; a weaker group's best are closer to everyone's best than its typical results are.
 */
const PEER_TAPER = {
  stronger: [1, 1, 1, 0.75, 0.55, 0.4, 0.25, 0.15, 0.1],
  weaker: [1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45],
};

/** A rank's best set scaled for your peers, rounded like the ladders: whole reps and seconds, 5 s steps from 20 s. */
function peerValue(skill: Skill, rung: Rung, factor: number): number {
  const v = rung.value * factor ** PEER_TAPER[factor >= 1 ? 'stronger' : 'weaker'][rung.rank];
  return skill.measure === 'hold' && v >= 20 ? Math.round(v / 5) * 5 : Math.max(1, Math.round(v));
}

const PEER_LADDERS = new Map<string, Rung[]>();

/**
 * Each rank a skill can give and the best set it needs, lowest first. Compared with peers, each best set scales with
 * how they do next to adults in general; when two ranks round to the same set, the higher one counts.
 */
export function rungs(skill: Skill, peers?: Peers): Rung[] {
  const [first, ...values] = skill.ranks;
  const start = INDEX.get(first)!;
  const ladder = values.map((value, i) => ({ rank: start + i, value }));
  const factor = peerFactor(skill.id, peers);
  if (factor === undefined) return ladder;
  const key = `${skill.id}|${peers!.sex ?? ''}|${peers!.ages ?? ''}`;
  let out = PEER_LADDERS.get(key);
  if (!out) {
    const all = ladder.map((r) => ({ rank: r.rank, value: peerValue(skill, r, factor) }));
    out = all.filter((r, i) => all.slice(i + 1).every((h) => h.value > r.value));
    PEER_LADDERS.set(key, out);
  }
  return out;
}

/** The rank a best set of `value` earns in a skill. */
export function rankFor(skill: Skill, value: number, peers?: Peers): number {
  let rank = UNRANKED;
  for (const r of rungs(skill, peers)) if (value >= r.value) rank = r.rank;
  return rank;
}

/** The highest rank a skill gives, also compared with peers. */
export function topRank(skill: Skill): number {
  return rungs(skill).at(-1)!.rank;
}

/** The next rank up in a skill, or undefined at the last rank it gives. */
export function nextRung(skill: Skill, value: number, peers?: Peers): Rung | undefined {
  return rungs(skill, peers).find((r) => value < r.value);
}

/** What your rank in a skill is based on: your best set in position, or its standard once it's mastered (also when you ticked it). */
export function rankValue(skill: Skill, state: SkillState): number {
  return Math.max(state.rankBest, state.mastered ? skill.standard.value : 0);
}

export function skillRank(skill: Skill, progress: Progress, peers?: Peers): number {
  return rankFor(skill, rankValue(skill, progress.states[skill.id]), peers);
}

export interface BranchRank {
  rank: number;
  /** The skill that earns it: your highest-ranked skill in the branch, the hardest one on a tie. */
  skill?: Skill;
}

/** Your rank in each branch: the best rank you have in any of its skills. */
export function branchRanks(progress: Progress, peers?: Peers): Record<BranchId, BranchRank> {
  const out = Object.fromEntries(BRANCHES.map((b) => [b.id, { rank: UNRANKED }])) as Record<BranchId, BranchRank>;
  for (const s of SKILLS) {
    const rank = skillRank(s, progress, peers);
    const best = out[s.branch];
    if (rank === UNRANKED || rank < best.rank) continue;
    if (rank > best.rank || s.tier > best.skill!.tier) out[s.branch] = { rank, skill: s };
  }
  return out;
}

export interface RankUps {
  skills: { skill: Skill; rank: number }[];
  branches: { branch: Branch; rank: number }[];
}

/** Skills and branches whose rank went up, highest new rank first. */
export function rankUps(before: Progress, after: Progress, peers?: Peers): RankUps {
  const skills = SKILLS.map((skill) => ({ skill, rank: skillRank(skill, after, peers) }))
    .filter(({ skill, rank }) => rank > skillRank(skill, before, peers))
    .sort((a, b) => b.rank - a.rank);
  const was = branchRanks(before, peers);
  const now = branchRanks(after, peers);
  const branches = BRANCHES.filter((b) => now[b.id].rank > was[b.id].rank)
    .map((branch) => ({ branch, rank: now[branch.id].rank }))
    .sort((a, b) => b.rank - a.rank);
  return { skills, branches };
}

/** "6 reps", "45 s", "5 min", "8 reps per side". */
export function formatValue(skill: Skill, value: number): string {
  const amount = skill.measure === 'hold' ? formatRest(value) : `${value} ${unit(skill, value)}`;
  return `${amount}${skill.perSide ? ' per side' : ''}`;
}

/** Whether you can test your max in a skill: it's unlocked, has a rank left to earn, and isn't a stretch. */
export function canTest(skill: Skill, progress: Progress, peers?: Peers): boolean {
  return skill.branch !== 'mobility' && progress.status[skill.id] !== 'locked' && !!nextRung(skill, rankValue(skill, progress.states[skill.id]), peers);
}

/** How to do a max test. */
export function maxTestHint(skill: Skill): string {
  const what = skill.measure === 'hold' ? 'Hold as long as you can' : 'Do as many reps as you can';
  return `${what}${skill.perSide ? ' on your weaker side' : ''} in one set, stopping when your form breaks.`;
}
