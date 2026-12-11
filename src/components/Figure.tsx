import type { CSSProperties } from 'react';
import { type Body, FLOOR, type FigureSpec, type P, solve } from '../lib/figures';

const path = (pts: readonly P[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
const RING = 3.4;

function Person({ body, ghost }: { body: Body; ghost?: boolean }) {
  const s = solve(body);
  const { from, ctrl, to } = s.spine;
  const limbs = (far: boolean) =>
    s.limbs
      .filter((l) => l.far === far)
      .map((l, i) => <path key={i} d={path(l.pts)} className={`fig-limb${far ? ' far' : ''}`} />);
  return (
    <g className={ghost ? 'fig-ghost' : 'fig-body'}>
      {limbs(true)}
      <path d={`M${from[0]} ${from[1]} Q${ctrl[0]} ${ctrl[1]} ${to[0]} ${to[1]}`} className="fig-torso" />
      {s.girdle.map(([a, b], i) => (
        <path key={i} d={path([a, b])} className="fig-torso" />
      ))}
      {limbs(false)}
      <circle cx={s.head[0]} cy={s.head[1]} r={5} className="fig-head" />
      {s.eye && <circle cx={s.eye[0]} cy={s.eye[1]} r={1.1} className="fig-eye" />}
    </g>
  );
}

/** A simple outline drawing of an exercise: the main position, with other key positions drawn faintly. */
export default function Figure({ spec, color, label, small }: { spec?: FigureSpec; color?: string; label: string; small?: boolean }) {
  if (!spec) {
    return (
      <svg viewBox="0 0 120 100" className={`figure figure-placeholder${small ? ' figure-small' : ''}`} role="img" aria-label={`${label}: drawing coming soon`}>
        <rect x={8} y={8} width={104} height={84} rx={6} className="fig-placeholder-frame" />
        <text x={60} y={53} textAnchor="middle" className="fig-placeholder-text">
          Drawing coming soon
        </text>
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 120 100"
      className={`figure${small ? ' figure-small' : ''}`}
      role="img"
      aria-label={label}
      style={color ? ({ '--fig': color } as CSSProperties) : undefined}
    >
      {spec.floor !== false && <line x1={4} y1={FLOOR} x2={116} y2={FLOOR} className="fig-floor" />}
      {spec.wall !== undefined && <line x1={spec.wall} y1={4} x2={spec.wall} y2={FLOOR} className="fig-prop-line" />}
      {spec.boxes?.map(([x, y, w]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={FLOOR - y} rx={1.5} className="fig-box" />
      ))}
      {spec.rings?.map(([x, y, top = x]) => (
        <line key={`${x}-${y}`} x1={top} y1={0} x2={x} y2={y - RING} className="fig-strap" />
      ))}
      {spec.ghosts?.map((g, i) => (
        <Person key={i} body={g} ghost />
      ))}
      <Person body={spec.body} />
      {spec.line && <line x1={spec.line[0][0]} y1={spec.line[0][1]} x2={spec.line[1][0]} y2={spec.line[1][1]} className="fig-prop-line" />}
      {spec.bar && <circle cx={spec.bar[0]} cy={spec.bar[1]} r={2.6} className="fig-bar" />}
      {spec.rings?.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={RING} className="fig-ring" />
      ))}
    </svg>
  );
}
