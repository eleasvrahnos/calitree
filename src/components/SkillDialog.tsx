import type { CSSProperties } from 'react';
import { dateKey, formatDay } from '../lib/dates';
import { describePace, goalPace } from '../lib/pace';
import { MASTERY_SESSIONS, type Progress, markMastered, unmarkMastered } from '../lib/progress';
import { type UserData, setGoalDate, setGoals, setManual, useSettings } from '../lib/storage';
import { RANKS, formatValue, nextRung, rankFor, rankValue, rungs } from '../lib/ranks';
import { GEAR, childrenOf, demoQuery, findSkill, formatRest, formatSets, gearAvailability, getBranch, getSkill, missingGear, unit } from '../lib/skills';
import { figureFor } from '../lib/figures';
import DemoLink from './DemoLink';
import Dialog from './Dialog';
import Figure from './Figure';
import Icon from './Icon';
import RankBadge from './RankBadge';

interface SkillDialogProps {
  skillId: string | null;
  progress: Progress;
  data: UserData;
  onClose: () => void;
  onOpenSkill: (id: string) => void;
}

const STATUS_LABEL = { mastered: 'Mastered', unlocked: 'Unlocked', locked: 'Locked' } as const;

function SkillLink({ id, progress, onOpenSkill }: { id: string; progress: Progress; onOpenSkill: (id: string) => void }) {
  const s = getSkill(id);
  const status = progress.status[id];
  return (
    <li>
      <button className={`skill-link status-${status}`} onClick={() => onOpenSkill(id)} style={{ '--branch': getBranch(s.branch).color } as CSSProperties}>
        <Icon name={status === 'mastered' ? 'check' : status === 'unlocked' ? 'unlock' : 'lock'} size={14} />
        <span>{s.name}</span>
        <span className="muted small">{getBranch(s.branch).name}</span>
      </button>
    </li>
  );
}

export default function SkillDialog({ skillId, progress, data, onClose, onOpenSkill }: SkillDialogProps) {
  const settings = useSettings();
  const skill = skillId ? findSkill(skillId) : undefined;
  if (!skill) return <Dialog open={false} title="" onClose={onClose}>{null}</Dialog>;

  const status = progress.status[skill.id];
  const st = progress.states[skill.id];
  const branch = getBranch(skill.branch);
  const goal = data.goals.includes(skill.id);
  const today = dateKey();
  const goalDate = data.goalDates[skill.id];
  const pace = goal && goalDate ? goalPace({ ...settings, progress, date: today }, skill.id, goalDate) : null;
  const history = data.logs
    .flatMap((l) => l.exercises.filter((e) => e.skillId === skill.id).map((e) => ({ date: l.date, values: e.values, at: l.startedAt })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
    .slice(0, 6);
  const children = childrenOf(skill.id);
  const u = unit(skill);
  const figure = figureFor(skill.id);
  const availability = gearAvailability(skill, settings.gear, settings.gymGear);
  const missing = missingGear(skill, settings.gear)
    .map((g) => g.short)
    .join(' and ');
  const rankedOn = rankValue(skill, st);
  const rank = rankFor(skill, rankedOn);
  const next = nextRung(skill, rankedOn);
  const ladder = rungs(skill);

  const toggleGoal = () => void setGoals(goal ? data.goals.filter((g) => g !== skill.id) : [...data.goals, skill.id]);
  const markDone = () => void setManual(markMastered(data.manual, skill.id, today));
  const unmark = () => void setManual(unmarkMastered(data.manual, skill.id));

  return (
    <Dialog
      open
      title={skill.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={toggleGoal}>
            <Icon name="star" size={16} /> {goal ? 'Remove goal' : 'Make it a goal'}
          </button>
          {status !== 'mastered' && (
            <button className="btn btn-ghost" onClick={markDone} title="Marks this skill and everything it builds on as mastered">
              <Icon name="check" size={16} /> I can already do this
            </button>
          )}
          {st.manual && (
            <button className="btn btn-ghost" onClick={unmark} title="Removes your mark from this skill and everything after it">
              Unmark
            </button>
          )}
        </>
      }
    >
      <div className="skill-tags" style={{ '--branch': branch.color } as CSSProperties}>
        <span className="chip branch-chip">
          <span className="dot" /> {branch.name}
        </span>
        <span className={`chip status-chip status-${status}`}>{STATUS_LABEL[status]}</span>
        {rank >= 0 && <RankBadge rank={rank} />}
        {skill.milestone && (
          <span className="chip">
            <Icon name="trophy" size={12} /> Milestone
          </span>
        )}
        {GEAR.filter((g) => skill.gear.includes(g.id)).map((g) => (
          <span key={g.id} className="chip">
            {g.name}
          </span>
        ))}
      </div>
      <p>{skill.summary}</p>
      {goal && status !== 'mastered' && (
        <div className="goal-date">
          <label className="option">
            <span>
              Reach it by
              <span className="muted small block">Optional. If you fall behind, its steps get harder.</span>
            </span>
            <span className="goal-date-input">
              <input type="date" value={goalDate ?? ''} min={today} onChange={(e) => void setGoalDate(skill.id, e.target.value || null)} />
              {goalDate && (
                <button className="link-btn small" onClick={() => void setGoalDate(skill.id, null)}>
                  Clear
                </button>
              )}
            </span>
          </label>
          {pace && <p className={`small goal-pace pace-${pace.status}`}>{describePace(pace)}</p>}
        </div>
      )}
      {availability === 'climbDays' && (
        <p className="muted small">
          Needs {missing}, so it comes up on climbing days, when you have your gym’s equipment. To use it on another day, tap that day
          under This week on the home screen.
        </p>
      )}
      {availability === 'never' && (
        <p className="muted small">
          Needs {missing}, which you haven’t ticked under Settings → Equipment, so it won’t come up in your workouts. To use it on one
          day, tap that day under This week on the home screen.
        </p>
      )}
      <Figure spec={figure} color={branch.color} label={skill.name} />

      <h3>How to</h3>
      <p>{skill.howTo}</p>
      <ul className="cues">
        {skill.cues.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {skill.equipment && <p className="muted small">You need: {skill.equipment}</p>}
      <DemoLink query={demoQuery(skill)} />

      <h3>To master it</h3>
      <p>
        {formatSets(skill, skill.standard.sets, skill.standard.value)}
        {skill.standardNote ? `, ${skill.standardNote}` : ''}, in {MASTERY_SESSIONS} sessions in a row.
      </p>
      <p className="muted small">Rest about {formatRest(skill.restSec)} between sets.</p>

      <h3>Your progress</h3>
      {status === 'locked' ? (
        <p className="muted">Master what it needs first. It starts at {formatSets(skill, skill.standard.sets, skill.start)}.</p>
      ) : (
        <div className="stat-grid">
          <div>
            <span className="stat-label">{status === 'mastered' ? 'Standard' : 'Next target'}</span>
            <strong>
              {skill.standard.sets} × {st.target} {u}
            </strong>
          </div>
          <div>
            <span className="stat-label">Best set</span>
            <strong>{st.best ? `${st.best} ${u}` : '–'}</strong>
          </div>
          <div>
            <span className="stat-label">Sessions</span>
            <strong>{st.sessions}</strong>
          </div>
          <div>
            <span className="stat-label">{status === 'mastered' ? 'Mastered' : 'At standard'}</span>
            <strong>
              {status === 'mastered' ? (st.masteredOn ? formatDay(st.masteredOn) : 'Marked by you') : `${st.streak} of ${MASTERY_SESSIONS}`}
            </strong>
          </div>
        </div>
      )}
      {history.length > 0 && (
        <ul className="skill-history small">
          {history.map((h) => (
            <li key={`${h.date}-${h.at}`}>
              <span className="muted">{formatDay(h.date)}</span>
              <span>
                {h.values.join(' · ')} {u}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3>Rank</h3>
      <p>
        {rank >= 0 ? (
          <>
            <RankBadge rank={rank} /> from {st.rankBest >= rankedOn ? 'your best set' : 'the standard, since it’s mastered'},{' '}
            {formatValue(skill, rankedOn)}.{' '}
          </>
        ) : (
          'Not ranked yet. '
        )}
        {next ? (
          <>
            Next: {RANKS[next.rank].name} at {formatValue(skill, next.value)}.
          </>
        ) : rank < RANKS.length - 1 ? (
          'That’s the highest rank this skill gives; harder skills in the tree go further.'
        ) : (
          'That’s the highest rank there is.'
        )}
      </p>
      <ol className="rank-ladder">
        {ladder.map((r) => (
          <li key={r.rank} className={r.rank === rank ? 'current' : r.rank < rank ? 'reached' : ''}>
            <RankBadge rank={r.rank} small />
            <strong>{formatValue(skill, r.value)}</strong>
            <span className="muted small">{RANKS[r.rank].odds}</span>
          </li>
        ))}
      </ol>
      <p className="muted small">
        Rough estimates compared with adults in general, not athletes. Ranks go by your best single set
        {skill.perSide ? ' on your weaker side' : ''}
        {skill.standardNote ? ', counting only sets where you reached the position' : ''}.
      </p>

      {skill.requires.length > 0 && (
        <>
          <h3>Needs</h3>
          <ul className="skill-links">
            {skill.requires.map((r) => (
              <SkillLink key={r} id={r} progress={progress} onOpenSkill={onOpenSkill} />
            ))}
          </ul>
        </>
      )}
      {children.length > 0 && (
        <>
          <h3>Unlocks</h3>
          <ul className="skill-links">
            {children.map((c) => (
              <SkillLink key={c.id} id={c.id} progress={progress} onOpenSkill={onOpenSkill} />
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
