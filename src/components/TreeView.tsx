import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import type { Progress } from '../lib/progress';
import { updateSettings } from '../lib/storage';
import { BRANCHES, type BranchId, type Gear, SKILLS, gearAvailability, getBranch, getSkill, missingGear } from '../lib/skills';
import { type Box, roundedPath, routeEdge } from '../lib/treeEdges';
import Icon from './Icon';

interface TreeViewProps {
  progress: Progress;
  goals: string[];
  gear: Gear[];
  gymGear: Gear[];
  branch: BranchId | 'all';
  onOpenSkill: (id: string) => void;
}

interface Layout {
  w: number;
  h: number;
  rowGap: number;
  columnGap: number;
  boxes: Record<string, Box>;
}

export default function TreeView({ progress, goals, gear, gymGear, branch, onOpenSkill }: TreeViewProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLElement>());
  const [layout, setLayout] = useState<Layout | null>(null);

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
      // Use the grid's own size: scrollWidth would include the previous (possibly wider) edge SVG.
      const style = getComputedStyle(grid);
      setLayout({
        w: grid.offsetWidth,
        h: grid.offsetHeight,
        rowGap: parseFloat(style.rowGap) || 0,
        columnGap: parseFloat(style.columnGap) || 0,
        boxes,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, [branch, progress]);

  const mastered = (ids: string[]) => ids.filter((id) => progress.status[id] === 'mastered').length;

  const edges = (() => {
    if (!layout) return [];
    const { boxes, rowGap, columnGap } = layout;
    const rowBottom = new Map<number, number>();
    for (const s of visible) {
      const box = boxes[s.id];
      if (box) rowBottom.set(s.tier, Math.max(rowBottom.get(s.tier) ?? 0, box.y + box.h));
    }
    const taken = new Set(visible.map((s) => `${s.branch}/${s.lane}/${s.tier}`));
    return (
      visible
        .flatMap((s) =>
          s.requires
            .map(getSkill)
            .filter((p) => p.branch === s.branch && boxes[p.id] && boxes[s.id])
            .map((p) => {
              const points = routeEdge({ box: boxes[p.id], lane: p.lane, tier: p.tier }, { box: boxes[s.id], lane: s.lane, tier: s.tier }, {
                rowBottom: (tier) => rowBottom.get(tier) ?? 0,
                rowGap,
                columnGap,
                isFree: (lane, tier) => !taken.has(`${s.branch}/${lane}/${tier}`),
              });
              return { key: `${p.id}>${s.id}`, d: roundedPath(points, 10), done: progress.status[p.id] === 'mastered', color: getBranch(s.branch).color };
            }),
        )
        // Mastered lines go on top where lines overlap.
        .sort((a, b) => Number(a.done) - Number(b.done))
    );
  })();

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
              {edges.map((e) => (
                <path key={e.key} d={e.d} className={`edge${e.done ? ' done' : ''}`} style={{ '--branch': e.color } as CSSProperties} />
              ))}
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
