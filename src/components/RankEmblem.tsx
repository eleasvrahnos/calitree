import { type CSSProperties, useId } from 'react';
import { RANKS } from '../lib/ranks';
import Icon from './Icon';

const CX = 48;
const CY = 36;

const hex = (r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    return `${(CX + r * Math.cos(a)).toFixed(1)},${(CY + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

const OUTER = hex(24);
const INNER = hex(17);

/** A burst of light behind the emblem at the highest rank a skill gives: 12 rays, alternating long and short. */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * 30 * Math.PI) / 180;
  const w = (6 * Math.PI) / 180;
  const r = i % 2 ? 31 : 40;
  const p = (t: number) => `${(CX + r * Math.cos(t)).toFixed(1)} ${(CY + r * Math.sin(t)).toFixed(1)}`;
  return `M${CX} ${CY}L${p(a - w)}L${p(a + w)}Z`;
}).join('');

/** Left-wing feathers fanning out from behind the hexagon, top one longest. The right wing mirrors them. */
function feathers(count: number): string[] {
  const top = 18 + (count - 1) * 10;
  return Array.from({ length: count }, (_, i) => {
    const a = ((top - i * 20) * Math.PI) / 180;
    const len = 42 - i * 3;
    const w = 5.5 - i * 0.4;
    const [dx, dy] = [-Math.cos(a), -Math.sin(a)];
    const [px, py] = [CX, CY + 4];
    const [mx, my] = [px + dx * len * 0.55, py + dy * len * 0.55];
    const f = (n: number) => n.toFixed(1);
    return `M${px} ${py} Q${f(mx - dy * w)} ${f(my + dx * w)} ${f(px + dx * len)} ${f(py + dy * len)} Q${f(mx + dy * w)} ${f(my - dx * w)} ${px} ${py}Z`;
  });
}

/**
 * A larger picture of a rank: a hexagon in the rank's color that grows wings as ranks go up, with a gem inside.
 * At the highest rank the skill gives, it has a crown on a filled center and a burst of light behind it.
 * Unranked skills get an empty outline, dashed with a lock when locked.
 */
export default function RankEmblem({ rank, max, locked }: { rank: number; max?: boolean; locked?: boolean }) {
  const id = useId();
  if (rank < 0) {
    return (
      <svg viewBox="0 0 96 72" className={`rank-emblem unranked${locked ? ' locked' : ''}`} aria-hidden="true">
        <polygon points={OUTER} className="emblem-outer" />
        <g className="emblem-glyph" transform={`translate(${CX - 9} ${CY - 9})`}>
          <Icon name={locked ? 'lock' : 'gem'} size={18} />
        </g>
      </svg>
    );
  }
  const r = RANKS[rank];
  const metal = `url("#${id}-metal")`;
  const wing = feathers(Math.floor(rank / 2));
  return (
    <svg
      viewBox="0 0 96 72"
      className={`rank-emblem rank-${r.id}${max ? ' max' : ''}`}
      style={{ '--rank': r.color } as CSSProperties}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" className="emblem-light" />
          <stop offset="0.5" className="emblem-mid" />
          <stop offset="1" className="emblem-dark" />
        </linearGradient>
        {max && (
          <radialGradient id={`${id}-rays`} gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={40}>
            <stop offset="0.35" className="emblem-ray-in" />
            <stop offset="1" className="emblem-ray-out" />
          </radialGradient>
        )}
      </defs>
      {max && <path d={RAYS} fill={`url("#${id}-rays")`} />}
      {wing.map((d) => (
        <g key={d}>
          <path d={d} fill={metal} className="emblem-feather" />
          <path d={d} fill={metal} className="emblem-feather" transform={`translate(${CX * 2} 0) scale(-1 1)`} />
        </g>
      ))}
      <polygon points={OUTER} fill={metal} className="emblem-outer" />
      <polygon points={INNER} className="emblem-inner" />
      <g className="emblem-glyph" transform={`translate(${CX - 9} ${CY - 9})`}>
        <Icon name={max ? 'crown' : 'gem'} size={18} />
      </g>
    </svg>
  );
}
