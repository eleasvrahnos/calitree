import { type CSSProperties, useState } from 'react';
import { dateKey, formatDate, formatDay } from '../lib/dates';
import { CANT_ESTIMATE, type Estimates, type GoalPace, describePace } from '../lib/pace';
import { MASTERY_SESSIONS, type Progress, type WorkoutLog, markMastered, unmarkMastered } from '../lib/progress';
import { type UserData, peersFor, setGoalDate, setGoals, setManual, useSettings } from '../lib/storage';
import { type Peers, describePeers, peerFactor } from '../lib/profile';
import { RANKS, canTest, formatValue, maxTestHint, nextRung, rankFor, rankValue, rungs, topRank } from '../lib/ranks';
import { dayTypeOn } from '../lib/routine';
import { GEAR, type Skill, childrenOf, demoQuery, findSkill, formatRest, formatSets, gearAvailability, getBranch, getSkill, missingGear, unit } from '../lib/skills';
import { figureFor } from '../lib/figures';
import DemoLink from './DemoLink';
import Dialog from './Dialog';
import Figure from './Figure';
import Icon from './Icon';
import RankBadge from './RankBadge';
import { HoldTimer } from './Workout';

interface SkillDialogProps {
  skillId: string | null;
  progress: Progress;
  data: UserData;
  /** When each skill would likely get mastered at your usual pace. */
  estimates: Estimates;
  /** The pace of every goal with a date. */
  paces: Record<string, GoalPace>;
  onClose: () => void;
  onOpenSkill: (id: string) => void;
  /** Left out where leaving the page would interrupt something, like a workout. */
  onShowInTree?: (id: string) => void;
  /** Saves a max test logged on its own. */
  onTest?: (log: WorkoutLog) => void;
}

const STATUS_LABEL = { mastered: 'Mastered', unlocked: 'Unlocked', locked: 'Locked' } as const;

interface MaxTestProps {
  skill: Skill;
  progress: Progress;
  peers?: Peers;
  sound: boolean;
  onSave: (value: number, belowStandard: boolean) => void;
}

/** One all-out set, logged on its own: it can raise your rank but doesn't change your target or mastery. */
function MaxTest({ skill, progress, peers, sound, onSave }: MaxTestProps) {
  const best = rankValue(skill, progress.states[skill.id]);
  const next = nextRung(skill, best, peers)!;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(best);
  const [reached, setReached] = useState(false);
  const [timing, setTiming] = useState(false);
  const step = skill.measure === 'hold' && skill.step >= 5 ? 5 : 1;
  const set = (v: number) => setValue(Math.max(0, Math.min(999, v)));

  if (!open) {
    return (
      <button className="btn btn-secondary btn-small" onClick={() => setOpen(true)}>
        <Icon name="bolt" size={16} /> Test my max
      </button>
    );
  }
  return (
    <div className="max-test">
      <p className="small">
        {maxTestHint(skill)} {RANKS[next.rank].name} is {formatValue(skill, next.value)}. Like any hard set, the muscles it works rest
        tomorrow.
      </p>
      <div className="max-test-row">
        <div className="stepper">
          <button aria-label="Less" onClick={() => set(value - step)}>
            <Icon name="minus" size={16} />
          </button>
          <input type="number" inputMode="numeric" min={0} value={value} aria-label={`Max set, ${unit(skill)}`} onChange={(e) => set(Number(e.target.value) || 0)} />
          <button aria-label="More" onClick={() => set(value + step)}>
            <Icon name="plus" size={16} />
          </button>
        </div>
        <span className="muted small">
          {unit(skill)}
          {skill.perSide ? '/side' : ''}
        </span>
        {skill.measure === 'hold' && (
          <button className="icon-btn timer-btn" aria-label="Time it" onClick={() => setTiming(true)}>
            <Icon name="timer" />
          </button>
        )}
      </div>
      {skill.standardNote && (
        <label className="option toggle reached">
          <span>
            Reached the position
            <span className="muted small block">
              {skill.standardNote.charAt(0).toUpperCase() + skill.standardNote.slice(1)}. Only a set in this position counts toward your
              rank.
            </span>
          </span>
          <input type="checkbox" checked={reached} onChange={(e) => setReached(e.target.checked)} />
        </label>
      )}
      <div className="max-test-actions">
        <button className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="btn btn-primary btn-small" disabled={!value} onClick={() => onSave(value, !!skill.standardNote && !reached)}>
          Save
        </button>
      </div>
      {timing && (
        <HoldTimer
          skill={skill}
          target={next.value}
          label="Next rank at"
          sound={sound}
          onCancel={() => setTiming(false)}
          onStop={(s) => {
            setTiming(false);
            if (s > 0) set(s);
          }}
        />
      )}
    </div>
  );
}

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

export default function SkillDialog({ skillId, progress, data, estimates, paces, onClose, onOpenSkill, onShowInTree, onTest }: SkillDialogProps) {
  const settings = useSettings();
  const skill = skillId ? findSkill(skillId) : undefined;
  if (!skill) return <Dialog open={false} title="" onClose={onClose}>{null}</Dialog>;

  const status = progress.status[skill.id];
  const st = progress.states[skill.id];
  const branch = getBranch(skill.branch);
  const goal = data.goals.includes(skill.id);
  const today = dateKey();
  const goalDate = data.goalDates[skill.id];
  const pace = goal && goalDate ? (paces[skill.id] ?? null) : null;
  // Undefined once mastered, null when it can't be estimated.
  const estimated = estimates[skill.id];
  const history = data.logs
    .flatMap((l) => l.exercises.filter((e) => e.skillId === skill.id).map((e) => ({ date: l.date, values: e.values, at: l.startedAt, test: e.test })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
    .slice(0, 6);
  const children = childrenOf(skill.id);
  const u = unit(skill);
  const figure = figureFor(skill.id);
  const availability = gearAvailability(skill, settings.gear, settings.gymGear);
  const missing = missingGear(skill, settings.gear)
    .map((g) => g.short)
    .join(' and ');
  const peers = peersFor(settings, today);
  // Whether this skill's ranks compare with your peers: only skills with norms by sex and age do.
  const byPeers = peerFactor(skill.id, peers) !== undefined;
  const rankedOn = rankValue(skill, st);
  const rank = rankFor(skill, rankedOn, peers);
  const next = nextRung(skill, rankedOn, peers);
  const maxed = rank === topRank(skill);
  const ladder = rungs(skill, peers);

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
        {rank >= 0 && <RankBadge rank={rank} max={maxed} />}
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
        {onShowInTree && (
          <button className="link-btn small show-in-tree" onClick={() => onShowInTree(skill.id)}>
            <Icon name="tree" size={14} /> Show in tree
          </button>
        )}
      </div>
      <p>{skill.summary}</p>
      {!goal && estimated !== undefined && (
        <p className="muted small">
          {estimated ? (
            <>
              At your usual pace, you’d master it around <strong>{formatDate(estimated)}</strong>. Make it a goal and workouts lean
              toward it, so it comes sooner.
            </>
          ) : (
            CANT_ESTIMATE
          )}
        </p>
      )}
      {goal && status !== 'mastered' && (
        <div className="goal-date">
          <label className="option">
            <span>
              Reach it by
              <span className="muted small block">
                {goalDate
                  ? 'Your date. If you fall behind, its steps get harder.'
                  : estimated
                    ? 'Estimated at your usual pace. Pick an earlier date to push for it.'
                    : 'Optional. If you fall behind, its steps get harder.'}
              </span>
            </span>
            <span className="goal-date-input">
              <input
                type="date"
                className={goalDate ? undefined : 'estimated'}
                value={goalDate ?? estimated ?? ''}
                min={today}
                onChange={(e) => void setGoalDate(skill.id, e.target.value || null)}
              />
              {goalDate && (
                <button className="link-btn small" onClick={() => void setGoalDate(skill.id, null)}>
                  {estimated ? 'Reset' : 'Clear'}
                </button>
              )}
            </span>
          </label>
          {pace && <p className={`small goal-pace pace-${pace.status}`}>{describePace(pace)}</p>}
          {!goalDate && estimated === null && <p className="small goal-pace">{CANT_ESTIMATE}</p>}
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
                {h.test && <span className="muted"> · max test</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3>Rank</h3>
      <p>
        {rank >= 0 ? (
          <>
            <RankBadge rank={rank} max={maxed} /> from {st.rankBest >= rankedOn ? 'your best set' : 'the standard, since it’s mastered'},{' '}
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
      {onTest && canTest(skill, progress, peers) && (
        <MaxTest
          key={skill.id}
          skill={skill}
          progress={progress}
          peers={peers}
          sound={settings.sound}
          onSave={(value, belowStandard) => {
            const now = Date.now();
            onTest({
              id: `t${now.toString(36)}`,
              date: today,
              startedAt: now,
              finishedAt: now,
              day: dayTypeOn(settings, today),
              exercises: [{ skillId: skill.id, sets: 1, target: rankedOn, values: [value], felt: 'good', test: true, ...(belowStandard ? { belowStandard } : {}) }],
              testOnly: true,
            });
          }}
        />
      )}
      <ol className="rank-ladder">
        {ladder.map((r) => (
          <li key={r.rank} className={r.rank === rank ? 'current' : r.rank < rank ? 'reached' : ''}>
            <RankBadge rank={r.rank} small max={maxed && r.rank === rank} />
            <strong>{formatValue(skill, r.value)}</strong>
            <span className="muted small">{byPeers && r.rank === 0 ? 'Most can' : RANKS[r.rank].odds}</span>
          </li>
        ))}
      </ol>
      <p className="muted small">
        Rough estimates compared with {byPeers ? describePeers(peers) : 'adults in general'}, not athletes
        {peers && !byPeers ? ': there’s no data by sex and age for this skill' : ''}. Ranks go by your best single set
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
