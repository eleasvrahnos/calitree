import type { CSSProperties } from 'react';
import { RANKS } from '../lib/ranks';
import Icon from './Icon';

export default function RankBadge({ rank, small }: { rank: number; small?: boolean }) {
  const r = RANKS[rank];
  return (
    <span className={`rank-badge rank-${r.id}${small ? ' small' : ''}`} style={{ '--rank': r.color } as CSSProperties}>
      <Icon name="gem" size={small ? 10 : 12} /> {r.name}
    </span>
  );
}
