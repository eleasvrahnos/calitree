import type { Progress, SkillState } from './progress';
import { BRANCHES, type Branch, type BranchId, SKILLS, type Skill, formatRest, unit } from './skills';

export type RankId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'elite' | 'master' | 'grandmaster' | 'transcendent';

/** Best single set needed for each rank, starting at the named one: ['gold', 1, 6] is Gold at 1 rep and Platinum at 6. */
export type RankLadder = [RankId, ...number[]];

export interface Rank {
  id: RankId;
  name: string;
  color: string;
  /** Roughly how many adults get there. */
  odds: string;
}

/** Lowest first. Ranks compare you with adults in general, not athletes, and are rough estimates. */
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

/** Each rank a skill can give and the best set it needs, lowest first. */
export function rungs(skill: Skill): Rung[] {
  const [first, ...values] = skill.ranks;
  const start = INDEX.get(first)!;
  return values.map((value, i) => ({ rank: start + i, value }));
}

/** The rank a best set of `value` earns in a skill. */
export function rankFor(skill: Skill, value: number): number {
  let rank = UNRANKED;
  for (const r of rungs(skill)) if (value >= r.value) rank = r.rank;
  return rank;
}

/** The next rank up in a skill, or undefined at the last rank it gives. */
export function nextRung(skill: Skill, value: number): Rung | undefined {
  return rungs(skill).find((r) => value < r.value);
}

/** What your rank in a skill is based on: your best set in position, or its standard once it's mastered (also when you ticked it). */
export function rankValue(skill: Skill, state: SkillState): number {
  return Math.max(state.rankBest, state.mastered ? skill.standard.value : 0);
}

export function skillRank(skill: Skill, progress: Progress): number {
  return rankFor(skill, rankValue(skill, progress.states[skill.id]));
}

export interface BranchRank {
  rank: number;
  /** The skill that earns it: your highest-ranked skill in the branch, the hardest one on a tie. */
  skill?: Skill;
}

/** Your rank in each branch: the best rank you have in any of its skills. */
export function branchRanks(progress: Progress): Record<BranchId, BranchRank> {
  const out = Object.fromEntries(BRANCHES.map((b) => [b.id, { rank: UNRANKED }])) as Record<BranchId, BranchRank>;
  for (const s of SKILLS) {
    const rank = skillRank(s, progress);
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
export function rankUps(before: Progress, after: Progress): RankUps {
  const skills = SKILLS.map((skill) => ({ skill, rank: skillRank(skill, after) }))
    .filter(({ skill, rank }) => rank > skillRank(skill, before))
    .sort((a, b) => b.rank - a.rank);
  const was = branchRanks(before);
  const now = branchRanks(after);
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
