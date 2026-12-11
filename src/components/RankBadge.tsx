import type { CSSProperties } from 'react';
import { RANKS } from '../lib/ranks';
import Icon from './Icon';

/** `max` marks the highest rank the skill gives, so it can't go any higher: filled, with a crown (and a "Max" tag when there's room). */
export default function RankBadge({ rank, small, max }: { rank: number; small?: boolean; max?: boolean }) {
  const r = RANKS[rank];
  return (
    <span
      className={`rank-badge rank-${r.id}${small ? ' small' : ''}${max ? ' max' : ''}`}
      style={{ '--rank': r.color } as CSSProperties}
      title={max ? 'Highest rank this skill gives' : undefined}
    >
      <Icon name={max ? 'crown' : 'gem'} size={small ? 10 : 12} /> {r.name}
      {max && !small && <span className="rank-max">Max</span>}
    </span>
  );
}
