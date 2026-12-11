import { type CSSProperties, useMemo, useState } from 'react';
import type { Peers } from '../lib/profile';
import type { Progress, Status } from '../lib/progress';
import { RANKS, branchRanks, skillRank, topRank } from '../lib/ranks';
import { BRANCHES, type BranchId, SKILLS, type Skill, getBranch, matchesSearch } from '../lib/skills';
import Icon from './Icon';
import RankBadge from './RankBadge';
import RankEmblem from './RankEmblem';

type Filter = 'all' | Status;
type Sort = 'tree' | 'rank' | 'name';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'unlocked', label: 'Unlocked' },
  { id: 'locked', label: 'Locked' },
];

const STATUS: Record<Status, { label: string; icon: 'check' | 'unlock' | 'lock' }> = {
  mastered: { label: 'Mastered', icon: 'check' },
  unlocked: { label: 'Unlocked', icon: 'unlock' },
  locked: { label: 'Locked', icon: 'lock' },
};

const STATUS_ORDER: Record<Status, number> = { mastered: 0, unlocked: 1, locked: 2 };
const BRANCH_ORDER = new Map(BRANCHES.map((b, i) => [b.id, i]));
const byTree = (a: Skill, b: Skill) => BRANCH_ORDER.get(a.branch)! - BRANCH_ORDER.get(b.branch)! || a.tier - b.tier || a.lane - b.lane;

interface SkillListProps {
  progress: Progress;
  goals: string[];
  /** Who ranks compare you with; adults in general if left out. */
  peers?: Peers;
  onOpenSkill: (id: string) => void;
}

function SkillCard({ skill, status, rank, goal, onOpen }: { skill: Skill; status: Status; rank: number; goal: boolean; onOpen: () => void }) {
  const ranked = rank >= 0;
  const max = ranked && rank === topRank(skill);
  return (
    <li>
      <button
        className={`skill-card status-${status}${ranked ? ` ranked rank-${RANKS[rank].id}` : ''}${max ? ' max' : ''}`}
        style={{ '--branch': getBranch(skill.branch).color, '--rank': ranked ? RANKS[rank].color : undefined } as CSSProperties}
        onClick={onOpen}
      >
        {max && (
          <span className="skill-card-max" title="Highest rank this skill gives">
            Max
          </span>
        )}
        <span className="dot" title={getBranch(skill.branch).name} />
        {goal && (
          <span className="skill-card-goal" aria-label="Goal">
            <Icon name="star" size={12} />
          </span>
        )}
        <RankEmblem rank={rank} max={max} locked={status === 'locked'} />
        <span className="skill-card-name">{skill.name}</span>
        <span className={`skill-card-rank${ranked ? ` rank-${RANKS[rank].id}` : ''}`} title={max ? 'Highest rank this skill gives' : undefined}>
          {max && <Icon name="crown" size={11} />}
          {ranked ? RANKS[rank].name : 'Unranked'}
        </span>
        <span className="skill-card-status">
          <Icon name={STATUS[status].icon} size={11} /> {STATUS[status].label}
        </span>
      </button>
    </li>
  );
}

/** Every skill as a card with its rank, to search, filter by status and branch, and sort. */
export default function SkillList({ progress, goals, peers, onOpenSkill }: SkillListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [branch, setBranch] = useState<BranchId | 'all'>('all');
  const [sort, setSort] = useState<Sort>('tree');

  const ranks = useMemo(() => Object.fromEntries(SKILLS.map((s) => [s.id, skillRank(s, progress, peers)])), [progress, peers]);
  const branchRank = useMemo(() => branchRanks(progress, peers), [progress, peers]);

  const inBranch = branch === 'all' ? SKILLS : SKILLS.filter((s) => s.branch === branch);
  const ranked = inBranch.filter((s) => ranks[s.id] >= 0);
  const perRank = RANKS.map((r, i) => ({ rank: r, count: ranked.filter((s) => ranks[s.id] === i).length }));

  const searched = inBranch.filter((s) => matchesSearch(s, query));
  const count = (f: Filter) => (f === 'all' ? searched.length : searched.filter((s) => progress.status[s.id] === f).length);
  const compare = (a: Skill, b: Skill) =>
    sort === 'name'
      ? a.name.localeCompare(b.name)
      : sort === 'rank'
        ? ranks[b.id] - ranks[a.id] || STATUS_ORDER[progress.status[a.id]] - STATUS_ORDER[progress.status[b.id]] || byTree(a, b)
        : byTree(a, b);
  const shown = searched.filter((s) => filter === 'all' || progress.status[s.id] === filter).sort(compare);
  // In tree order with every branch showing, the cards are grouped under their branch, like columns of the tree.
  const groups =
    sort === 'tree' && branch === 'all'
      ? BRANCHES.map((b) => ({ branch: b, skills: shown.filter((s) => s.branch === b.id) })).filter((g) => g.skills.length)
      : [{ branch: null, skills: shown }];

  const clearAll = () => {
    setQuery('');
    setFilter('all');
    setBranch('all');
  };
  // "unlocked skills in Push", for when nothing matches.
  const what = `${filter === 'all' ? '' : `${STATUS[filter].label.toLowerCase()} `}skills${branch === 'all' ? '' : ` in ${getBranch(branch).name}`}`;

  const card = (s: Skill) => (
    <SkillCard
      key={s.id}
      skill={s}
      status={progress.status[s.id]}
      rank={ranks[s.id]}
      goal={goals.includes(s.id)}
      onOpen={() => onOpenSkill(s.id)}
    />
  );

  return (
    <div className="page skills-page">
      <div className="skill-search-row">
        <label className="skill-search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search skills"
            aria-label="Search skills"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
              // Hides the phone keyboard so the results can be seen.
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          {query && (
            <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery('')}>
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
        <select aria-label="Sort skills" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="tree">Tree order</option>
          <option value="rank">Highest rank</option>
          <option value="name">A–Z</option>
        </select>
      </div>

      <div className="chips-scroll" role="group" aria-label="Branch">
        <button className={`chip-btn${branch === 'all' ? ' active' : ''}`} aria-pressed={branch === 'all'} onClick={() => setBranch('all')}>
          All
        </button>
        {BRANCHES.map((b) => (
          <button
            key={b.id}
            className={`chip-btn${branch === b.id ? ' active' : ''}`}
            aria-pressed={branch === b.id}
            style={{ '--branch': b.color } as CSSProperties}
            onClick={() => setBranch(b.id)}
          >
            <span className="dot" /> {b.name}
          </button>
        ))}
      </div>

      <div className="rank-summary">
        <div className="rank-summary-head">
          <span>
            <strong>{ranked.length}</strong> / {inBranch.length} {branch === 'all' ? '' : `${getBranch(branch).name} `}skills ranked
          </span>
          <span className="muted small">{Math.round((ranked.length / inBranch.length) * 100)}%</span>
        </div>
        <div className="rank-dist" role="img" aria-label={perRank.filter((p) => p.count).map((p) => `${p.count} ${p.rank.name}`).join(', ') || 'None ranked yet'}>
          {perRank.map(
            (p) =>
              p.count > 0 && (
                <span
                  key={p.rank.id}
                  className={`rank-${p.rank.id}`}
                  style={{ width: `${(p.count / inBranch.length) * 100}%`, '--rank': p.rank.color } as CSSProperties}
                  title={`${p.rank.name}: ${p.count}`}
                />
              ),
          )}
        </div>
      </div>

      <div className="segmented skill-filter" role="group" aria-label="Status">
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? 'active' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label} <span className="skill-filter-count">{count(f.id)}</span>
          </button>
        ))}
      </div>

      {!shown.length && (
        <div className="empty-state">
          <p className="muted">
            {query ? `No ${what} match “${query.trim()}”.` : `No ${what}${filter === 'mastered' ? ' yet' : ''}.`}
          </p>
          <button className="btn btn-secondary" onClick={clearAll}>
            Show all skills
          </button>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.branch?.id ?? 'all'} className="skill-group">
          {g.branch && (
            <h2 className="skill-group-head" style={{ '--branch': g.branch.color } as CSSProperties}>
              <span className="dot" /> {g.branch.name}
              {branchRank[g.branch.id].rank >= 0 && <RankBadge rank={branchRank[g.branch.id].rank} small />}
              <span className="muted small">
                {SKILLS.filter((s) => s.branch === g.branch.id && progress.status[s.id] === 'mastered').length}/
                {SKILLS.filter((s) => s.branch === g.branch.id).length} mastered
              </span>
            </h2>
          )}
          <ul className="skill-grid">{g.skills.map(card)}</ul>
        </section>
      ))}
    </div>
  );
}
