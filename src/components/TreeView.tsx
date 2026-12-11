import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import type { Progress } from '../lib/progress';
import { updateSettings } from '../lib/storage';
import { BRANCHES, type BranchId, type Gear, SKILLS, gearAvailability, getBranch, getSkill, missingGear } from '../lib/skills';
import Icon from './Icon';

interface TreeViewProps {
  progress: Progress;
  goals: string[];
  gear: Gear[];
  gymGear: Gear[];
  branch: BranchId | 'all';
  onOpenSkill: (id: string) => void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export default function TreeView({ progress, goals, gear, gymGear, branch, onOpenSkill }: TreeViewProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLElement>());
  const [layout, setLayout] = useState<{ w: number; h: number; boxes: Record<string, Box> } | null>(null);

  const branches = branch === 'all' ? BRANCHES : BRANCHES.filter((b) => b.id === branch);
  const visible = SKILLS.filter((s) => branches.some((b) => b.id === s.branch));
  const maxTier = Math.max(...visible.map((s) => s.tier));

  // Each branch gets as many columns as it has lanes, side by side.
  const columnStart = new Map<BranchId, number>();
  let columns = 0;
  for (const b of branches) {
    columnStart.set(b.id, columns + 1);
    columns += Math.max(...SKILLS.filter((s) => s.branch === b.id).map((s) => s.lane)) + 1;
  }

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const boxes: Record<string, Box> = {};
      nodeRefs.current.forEach((el, id) => {
        boxes[id] = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      });
      setLayout({ w: grid.scrollWidth, h: grid.scrollHeight, boxes });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, [branch, progress]);

  const mastered = (ids: string[]) => ids.filter((id) => progress.status[id] === 'mastered').length;

  return (
    <div className="tree-page">
      <div className="page tree-head">
        <div className="chips-scroll" role="tablist" aria-label="Branch">
          <button className={`chip-btn${branch === 'all' ? ' active' : ''}`} onClick={() => updateSettings({ treeBranch: 'all' })}>
            All
          </button>
          {BRANCHES.map((b) => (
            <button
              key={b.id}
              className={`chip-btn${branch === b.id ? ' active' : ''}`}
              style={{ '--branch': b.color } as CSSProperties}
              onClick={() => updateSettings({ treeBranch: b.id })}
            >
              <span className="dot" /> {b.name}
            </button>
          ))}
        </div>
        {branch !== 'all' && <p className="muted small">{getBranch(branch).blurb}</p>}
        <div className="legend small muted">
          <span>
            <span className="legend-swatch mastered" /> Mastered
          </span>
          <span>
            <span className="legend-swatch unlocked" /> Unlocked
          </span>
          <span>
            <span className="legend-swatch locked" /> Locked
          </span>
          <span>
            <Icon name="star" size={12} /> Goal
          </span>
        </div>
      </div>

      <div className="tree-scroll">
        <div
          ref={gridRef}
          className="tree-grid"
          style={{ gridTemplateColumns: `repeat(${columns}, var(--node-col))`, gridTemplateRows: `auto repeat(${maxTier + 1}, auto)` }}
        >
          {layout && (
            <svg className="tree-edges" width={layout.w} height={layout.h} aria-hidden="true">
              {visible.flatMap((s) =>
                s.requires
                  .filter((r) => getSkill(r).branch === s.branch && layout.boxes[r] && layout.boxes[s.id])
                  .map((r) => {
                    const a = layout.boxes[r];
                    const b = layout.boxes[s.id];
                    const x1 = a.x + a.w / 2;
                    const y1 = a.y + a.h;
                    const x2 = b.x + b.w / 2;
                    const y2 = b.y;
                    const dy = Math.max(16, (y2 - y1) / 2);
                    const done = progress.status[r] === 'mastered';
                    return (
                      <path
                        key={`${r}>${s.id}`}
                        d={`M${x1} ${y1} C${x1} ${y1 + dy} ${x2} ${y2 - dy} ${x2} ${y2}`}
                        className={`edge${done ? ' done' : ''}`}
                        style={{ '--branch': getBranch(s.branch).color } as CSSProperties}
                      />
                    );
                  }),
              )}
            </svg>
          )}

          {branches.map((b) => {
            const ids = SKILLS.filter((s) => s.branch === b.id).map((s) => s.id);
            const lanes = Math.max(...SKILLS.filter((s) => s.branch === b.id).map((s) => s.lane)) + 1;
            return (
              <div
                key={b.id}
                className="branch-head"
                style={{ gridColumn: `${columnStart.get(b.id)} / span ${lanes}`, '--branch': b.color } as CSSProperties}
              >
                <strong>{b.name}</strong>
                <span className="muted small">
                  {mastered(ids)}/{ids.length}
                </span>
              </div>
            );
          })}

          {visible.map((s) => {
            const status = progress.status[s.id];
            const st = progress.states[s.id];
            // Prerequisites from other branches are listed on the node instead of drawn as long lines.
            const others = s.requires.filter((r) => getSkill(r).branch !== s.branch);
            const goal = goals.includes(s.id);
            const availability = gearAvailability(s, gear, gymGear);
            const missing = missingGear(s, [...gear, ...gymGear]);
            const fill = status === 'mastered' ? 1 : status === 'unlocked' ? Math.min(1, st.target / s.standard.value) : 0;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  if (el) nodeRefs.current.set(s.id, el);
                  else nodeRefs.current.delete(s.id);
                }}
                className={`node node-${status}${s.milestone ? ' milestone' : ''}${goal ? ' goal' : ''}${availability === 'never' ? ' no-gear' : ''}`}
                style={{ gridColumn: columnStart.get(s.branch)! + s.lane, gridRow: s.tier + 2, '--branch': getBranch(s.branch).color } as CSSProperties}
                onClick={() => onOpenSkill(s.id)}
              >
                {goal && (
                  <span className="node-goal" aria-label="Goal">
                    <Icon name="star" size={12} />
                  </span>
                )}
                <span className="node-name">{s.name}</span>
                <span className="node-meta">
                  {status === 'mastered' && (
                    <>
                      <Icon name="check" size={12} /> Mastered
                    </>
                  )}
                  {status === 'unlocked' && (
                    <>
                      Next {s.standard.sets}×{st.target}
                      {s.measure === 'hold' ? 's' : ''} / {s.standard.value}
                      {s.measure === 'hold' ? 's' : ''}
                    </>
                  )}
                  {status === 'locked' && (
                    <>
                      <Icon name="lock" size={12} /> Locked
                    </>
                  )}
                </span>
                {others.length > 0 && (
                  <span className="node-needs">
                    {others.map((r) => (
                      <span key={r} className={progress.status[r] === 'mastered' ? 'met' : ''}>
                        + {getSkill(r).name}
                      </span>
                    ))}
                  </span>
                )}
                {availability === 'never' && <span className="node-needs">Needs {missing.map((g) => g.short).join(' and ')}</span>}
                {availability === 'climbDays' && <span className="node-needs">Climbing days</span>}
                {status === 'unlocked' && (
                  <span className="node-bar" aria-hidden="true">
                    <span style={{ width: `${fill * 100}%` }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
