import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatMonth } from '../lib/dates';
import type { Estimates } from '../lib/pace';
import type { Peers } from '../lib/profile';
import type { Progress } from '../lib/progress';
import { branchRanks, rankFor, rankValue, topRank } from '../lib/ranks';
import { getSettings, updateSettings } from '../lib/storage';
import { BRANCHES, type BranchId, type Gear, SKILLS, gearAvailability, getBranch, getSkill, missingGear } from '../lib/skills';
import { type Box, edgePaths } from '../lib/treeEdges';
import Icon from './Icon';
import RankBadge from './RankBadge';
import { usePanZoom } from './usePanZoom';

interface TreeViewProps {
  progress: Progress;
  /** When each skill would likely get mastered at your usual pace. */
  estimates: Estimates;
  goals: string[];
  gear: Gear[];
  gymGear: Gear[];
  branch: BranchId | 'all';
  /** Who ranks compare you with; adults in general if left out. */
  peers?: Peers;
  /** A skill to scroll to and highlight, from "Show in tree". */
  reveal: { id: string } | null;
  onRevealed: () => void;
  onOpenSkill: (id: string) => void;
}

interface Layout {
  w: number;
  h: number;
  rowGap: number;
  columnGap: number;
  boxes: Record<string, Box>;
}

/** Saves the tree's zoom for next time. */
function saveZoom(zoom: number) {
  const rounded = Math.round(zoom * 1000) / 1000;
  if (getSettings().treeZoom !== rounded) updateSettings({ treeZoom: rounded });
}

export default function TreeView({ progress, estimates, goals, gear, gymGear, branch, peers, reveal, onRevealed, onOpenSkill }: TreeViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLElement>());
  const [layout, setLayout] = useState<Layout | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const view = usePanZoom(scrollRef, canvasRef, layout, getSettings().treeZoom);
  const { zoom, wanted, jump } = view;

  const { branches, visible, maxTier, columnStart, columns } = useMemo(() => {
    const shown = branch === 'all' ? BRANCHES : BRANCHES.filter((b) => b.id === branch);
    const skills = SKILLS.filter((s) => shown.some((b) => b.id === s.branch));
    // Each branch gets as many columns as it has lanes, side by side.
    const starts = new Map<BranchId, number>();
    let count = 0;
    for (const b of shown) {
      starts.set(b.id, count + 1);
      count += Math.max(...SKILLS.filter((s) => s.branch === b.id).map((s) => s.lane)) + 1;
    }
    return { branches: shown, visible: skills, maxTier: Math.max(...skills.map((s) => s.tier)), columnStart: starts, columns: count };
  }, [branch]);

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
  }, [branch, progress, estimates]);

  useEffect(() => {
    if (!reveal) return;
    // Wait a frame: the closing dialog hands focus back to whatever opened it, which would scroll there instead.
    const frame = requestAnimationFrame(() => {
      const el = nodeRefs.current.get(reveal.id);
      if (el) {
        // Zoomed out, the skill would be too small to read.
        jump((z) => Math.max(z, 1));
        const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: smooth ? 'smooth' : 'auto' });
        el.focus({ preventScroll: true });
        setFlash(reveal.id);
      }
      onRevealed();
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal, onRevealed, jump]);

  // Remember the zoom once you stop zooming, and when you leave the tree.
  const latestZoom = useRef(wanted);
  useEffect(() => {
    latestZoom.current = wanted;
    const t = setTimeout(saveZoom, 500, wanted);
    return () => clearTimeout(t);
  }, [wanted]);
  useEffect(() => () => saveZoom(latestZoom.current), []);

  // Built once per change to the tree, not on every frame of a pinch.
  const content = useMemo(() => {
    const mastered = (ids: string[]) => ids.filter((id) => progress.status[id] === 'mastered').length;
    const ranks = branchRanks(progress, peers);

    const edges = (() => {
      if (!layout) return [];
      const { boxes, rowGap, columnGap } = layout;
      const rowBottom = new Map<number, number>();
      for (const s of visible) {
        const box = boxes[s.id];
        if (box) rowBottom.set(s.tier, Math.max(rowBottom.get(s.tier) ?? 0, box.y + box.h));
      }
      const taken = new Set(visible.map((s) => `${s.branch}/${s.lane}/${s.tier}`));
      const pairs = visible.flatMap((s) =>
        s.requires
          .map(getSkill)
          .filter((p) => p.branch === s.branch && boxes[p.id] && boxes[s.id])
          .map((p) => ({ parent: p, child: s })),
      );
      const paths = edgePaths(
        pairs.map(({ parent: p, child: s }) => ({
          from: { id: p.id, box: boxes[p.id], lane: p.lane, tier: p.tier },
          to: { id: s.id, box: boxes[s.id], lane: s.lane, tier: s.tier },
          grid: {
            rowBottom: (tier: number) => rowBottom.get(tier) ?? 0,
            rowGap,
            columnGap,
            isFree: (lane: number, tier: number) => !taken.has(`${s.branch}/${lane}/${tier}`),
          },
        })),
        { radius: 10, spacing: 8, hop: 5 },
      );
      return (
        pairs
          .map(({ parent, child }, i) => ({
            key: `${parent.id}>${child.id}`,
            d: paths[i],
            done: progress.status[parent.id] === 'mastered',
            color: getBranch(child.branch).color,
          }))
          // Mastered lines go on top where lines overlap.
          .sort((a, b) => Number(a.done) - Number(b.done))
      );
    })();

    return (
      <>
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
              <span className="branch-head-meta">
                {ranks[b.id].rank >= 0 && <RankBadge rank={ranks[b.id].rank} small />}
                <span className="muted small">
                  {mastered(ids)}/{ids.length}
                </span>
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
          const rank = rankFor(s, rankValue(s, st), peers);
          const eta = estimates[s.id];
          return (
            <button
              key={s.id}
              ref={(el) => {
                if (el) nodeRefs.current.set(s.id, el);
                else nodeRefs.current.delete(s.id);
              }}
              className={`node node-${status}${s.milestone ? ' milestone' : ''}${goal ? ' goal' : ''}${availability === 'never' ? ' no-gear' : ''}${flash === s.id ? ' node-flash' : ''}`}
              style={{ gridColumn: columnStart.get(s.branch)! + s.lane, gridRow: s.tier + 2, '--branch': getBranch(s.branch).color } as CSSProperties}
              onClick={() => onOpenSkill(s.id)}
              onAnimationEnd={flash === s.id ? () => setFlash(null) : undefined}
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
              {eta && status !== 'mastered' && (
                <span className="node-eta" title="When you’d likely master it at your usual pace">
                  <Icon name="today" size={11} /> {formatMonth(eta)}
                </span>
              )}
              {rank >= 0 && (
                <span className="node-rank">
                  <RankBadge rank={rank} small max={rank === topRank(s)} />
                </span>
              )}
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
      </>
    );
  }, [layout, branches, visible, columnStart, progress, estimates, goals, gear, gymGear, peers, flash, onOpenSkill]);

  const percent = Math.round(zoom * 100);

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
          <span className="legend-estimate">
            <Icon name="today" size={12} /> Estimated mastery
          </span>
          <span className="legend-max">
            <Icon name="crown" size={11} /> Max rank
          </span>
        </div>
        <p className="tree-hint small muted">Drag to move around. Hold Ctrl and scroll to zoom.</p>
      </div>

      <div className="tree-viewport">
        {/* Before the tree, so you don't have to tab through every skill to reach it. */}
        <div className="tree-zoom" role="group" aria-label="Zoom">
          <button className="icon-btn" onClick={view.zoomOut} disabled={!view.canZoomOut} aria-label="Zoom out" title="Zoom out">
            <Icon name="minus" size={18} />
          </button>
          <button
            className="tree-zoom-level"
            onClick={() => view.zoomTo(1)}
            disabled={zoom === 1}
            aria-label={`Zoom ${percent}%, back to 100%`}
            title="Back to 100%"
          >
            {percent}%
          </button>
          <button className="icon-btn" onClick={view.zoomIn} disabled={!view.canZoomIn} aria-label="Zoom in" title="Zoom in">
            <Icon name="plus" size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={() => view.zoomTo(view.fitZoom)}
            disabled={view.fits}
            aria-label="Show the whole tree"
            title="Show the whole tree"
          >
            <Icon name="fit" size={18} />
          </button>
        </div>

        <div ref={scrollRef} className="tree-scroll">
          <div ref={canvasRef} className="tree-canvas" style={layout ? { width: layout.w * zoom, height: layout.h * zoom } : undefined}>
            <div
              ref={gridRef}
              className="tree-grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, var(--node-col))`,
                gridTemplateRows: `auto repeat(${maxTier + 1}, auto)`,
                transform: `scale(${zoom})`,
              }}
            >
              {content}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
