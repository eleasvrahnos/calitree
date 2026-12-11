import type { CSSProperties } from 'react';
import { MASTERY_SESSIONS, type WorkoutLog, type WorkoutSummary } from '../lib/progress';
import { topRank } from '../lib/ranks';
import { unit } from '../lib/skills';
import Dialog from './Dialog';
import Icon from './Icon';
import RankBadge from './RankBadge';

interface ResultsDialogProps {
  result: { summary: WorkoutSummary; log: WorkoutLog } | null;
  onClose: () => void;
  onOpenSkill: (id: string) => void;
}

export default function ResultsDialog({ result, onClose, onOpenSkill }: ResultsDialogProps) {
  if (!result) return <Dialog open={false} title="" onClose={onClose}>{null}</Dialog>;
  const { summary, log } = result;
  const sets = log.exercises.reduce((n, e) => n + e.values.length, 0);
  const minutes = Math.max(1, Math.round((log.finishedAt - log.startedAt) / 60000));
  const open = (id: string) => {
    onClose();
    onOpenSkill(id);
  };

  return (
    <Dialog
      open
      title={log.testOnly ? 'Max test saved' : 'Workout saved'}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      {!log.testOnly && (
        <div className="results-hero">
          <div className="results-score" style={{ '--pct': 100 } as CSSProperties}>
            <span>{sets}</span>
          </div>
          <div className="results-stats">
            <strong>
              {summary.exercises.length} exercises · {sets} sets
            </strong>
            <span className="muted">{minutes} min</span>
          </div>
        </div>
      )}
      {log.testOnly && !summary.rankUps.skills.length && <p className="muted">No new rank this time. Try again in a few weeks.</p>}

      {summary.mastered.length > 0 && (
        <div className="celebrate mastered">
          <Icon name="trophy" />
          <span>
            Mastered:{' '}
            {summary.mastered.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ', '}
                <button className="link-btn" onClick={() => open(s.id)}>
                  {s.name}
                </button>
              </span>
            ))}
          </span>
        </div>
      )}
      {summary.rankUps.branches.length > 0 && (
        <div className="celebrate ranked">
          <Icon name="gem" />
          <span>
            New branch rank:{' '}
            {summary.rankUps.branches.map((b, i) => (
              <span key={b.branch.id}>
                {i > 0 && ', '}
                {b.branch.name} <RankBadge rank={b.rank} small />
              </span>
            ))}
          </span>
        </div>
      )}
      {summary.rankUps.skills.length > 0 && (
        <div className="celebrate ranked">
          <Icon name="gem" />
          <span>
            New skill rank:{' '}
            {summary.rankUps.skills.map((r, i) => (
              <span key={r.skill.id}>
                {i > 0 && ', '}
                <button className="link-btn" onClick={() => open(r.skill.id)}>
                  {r.skill.name}
                </button>{' '}
                <RankBadge rank={r.rank} small max={r.rank === topRank(r.skill)} />
              </span>
            ))}
          </span>
        </div>
      )}
      {summary.unlocked.length > 0 && (
        <div className="celebrate unlocked">
          <Icon name="unlock" />
          <span>
            Unlocked:{' '}
            {summary.unlocked.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ', '}
                <button className="link-btn" onClick={() => open(s.id)}>
                  {s.name}
                </button>
              </span>
            ))}
          </span>
        </div>
      )}

      <ul className="result-list">
        {summary.exercises.map((r) => {
          const diff = r.newTarget - r.oldTarget;
          const u = unit(r.skill);
          return (
            <li key={r.skill.id}>
              <div>
                <strong>{r.skill.name}</strong>
                <span className="muted small block">
                  {r.values.join(' · ')} {u}
                </span>
              </div>
              <div className="result-right">
                {r.test ? (
                  <span className="target-change same">Max test</span>
                ) : (
                  <span className={`target-change ${diff > 0 ? 'up' : diff < 0 ? 'down' : 'same'}`}>
                    Next {r.newTarget} {u}
                    {diff > 0 ? ` (+${diff})` : diff < 0 ? ` (${diff})` : ''}
                  </span>
                )}
                {r.metStandard && r.streak < MASTERY_SESSIONS && (
                  <span className="chip chip-good">
                    Standard met {r.streak}/{MASTERY_SESSIONS}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
