import { type CSSProperties, useMemo, useState } from 'react';
import { dateKey } from '../lib/dates';
import { figureFor } from '../lib/figures';
import {
  type Answers,
  type Line,
  type PlacementResult,
  answer,
  masteredAt,
  nextStep,
  placementLines,
  placementResult,
  questionsLeft,
  skipRest,
  startAnswers,
} from '../lib/placement';
import { SET_SHARE, type Progress } from '../lib/progress';
import { formatValue, maxTestHint } from '../lib/ranks';
import { type Skill, ancestorsOf, formatSets, getBranch, getSkill, unit } from '../lib/skills';
import { useSettings } from '../lib/storage';
import Dialog from './Dialog';
import Figure from './Figure';
import Icon from './Icon';
import { HoldTimer } from './Workout';

interface PlacementProps {
  open: boolean;
  goals: string[];
  /** Where you are now. Mastered skills aren't asked about. */
  progress: Progress;
  onDone: (result: PlacementResult) => void;
  onClose: () => void;
}

/** Finding your level: whether you can do a skill at all, until the hardest one on each line, then your best set of it. */
export default function Placement({ open, goals, progress, onDone, onClose }: PlacementProps) {
  return (
    <Dialog open={open} title="Find your level" onClose={onClose}>
      {open && <Questions goals={goals} progress={progress} onDone={onDone} />}
    </Dialog>
  );
}

const isStretch = (skill: Skill) => skill.branch === 'mobility' && skill.measure === 'hold';
const note = (skill: Skill) => (skill.standardNote ? ` (${skill.standardNote.charAt(0).toLowerCase()}${skill.standardNote.slice(1)})` : '');

function canQuestion(skill: Skill): string {
  if (isStretch(skill)) return `Can you get into this position${note(skill)}?`;
  const side = skill.perSide ? ' on each side' : '';
  if (skill.measure === 'hold') return `Can you hold it for a few seconds${side}${note(skill)}?`;
  return `Can you do at least one clean rep${side}${note(skill)}?`;
}

function countQuestion(skill: Skill): string {
  const side = skill.perSide ? ' on your weaker side' : '';
  return skill.measure === 'hold' ? `How long can you hold it${side}, in one go?` : `How many clean reps can you do${side} in one set?`;
}

function masteredHint(skill: Skill): string {
  const at = formatValue(skill, masteredAt(skill));
  if (isStretch(skill)) return `Holding it ${at} in the position counts as mastered.`;
  return `Sets in a row come out at about ${Math.round(SET_SHARE * 100)}% of your best, so ${at} or more counts as mastered (${formatSets(skill, skill.standard.sets, skill.standard.value)}).`;
}

interface CountInputProps {
  skill: Skill;
  prompt: string;
  hint: string;
  noneLabel: string;
  onSave: (value: number) => void;
  onNone: () => void;
  onSkip?: () => void;
}

function CountInput({ skill, prompt, hint, noneLabel, onSave, onNone, onSkip }: CountInputProps) {
  const { sound } = useSettings();
  const [value, setValue] = useState(0);
  const [timing, setTiming] = useState(false);
  const step = skill.measure === 'hold' && skill.step >= 5 ? 5 : 1;
  const set = (v: number) => setValue(Math.max(0, Math.min(999, v)));
  return (
    <div className="max-test">
      <p className="small">
        <strong>{prompt}</strong> {hint}
      </p>
      <div className="max-test-row">
        <div className="stepper">
          <button aria-label="Less" onClick={() => set(value - step)}>
            <Icon name="minus" size={16} />
          </button>
          <input type="number" inputMode="numeric" min={0} value={value} aria-label={`Best set, ${unit(skill)}`} onChange={(e) => set(Number(e.target.value) || 0)} />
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
      <div className="max-test-actions">
        {onSkip && (
          <button className="btn btn-ghost btn-small" onClick={onSkip}>
            Skip
          </button>
        )}
        <button className="btn btn-ghost btn-small" onClick={onNone}>
          {noneLabel}
        </button>
        <button className="btn btn-primary btn-small" disabled={!value} onClick={() => onSave(value)}>
          Next
        </button>
      </div>
      {timing && (
        <HoldTimer
          skill={skill}
          target={masteredAt(skill)}
          label="Mastered at"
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

function Questions({ goals, progress, onDone }: Omit<PlacementProps, 'open' | 'onClose'>) {
  // Asked about as they were when it opened, so the order doesn't shift under you.
  const [lines] = useState(() => placementLines(goals));
  const [answers, setAnswers] = useState(() => startAnswers(lines, progress));
  const [history, setHistory] = useState<Answers[]>([]);
  const [trying, setTrying] = useState(false);
  const step = nextStep(lines, answers, progress);

  const go = (next: Answers) => {
    setHistory([...history, answers]);
    setAnswers(next);
    setTrying(false);
  };
  const back = () => {
    if (trying) return setTrying(false);
    setAnswers(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };

  if (!step) return <Summary lines={lines} answers={answers} progress={progress} onDone={onDone} onBack={history.length ? back : undefined} />;

  const skill = getSkill(step.id);
  const branch = getBranch(skill.branch);
  const line = lines.find((l) => l.ids.includes(skill.id))!;
  const left = questionsLeft(lines, answers, progress);
  const none = isStretch(skill) ? 'Can’t get into it' : skill.measure === 'hold' ? 'Can’t hold it' : 'Can’t do one';

  return (
    <div className="placement" style={{ '--branch': branch.color } as CSSProperties}>
      <div className="bar" role="progressbar" aria-valuenow={history.length} aria-valuemax={history.length + left} aria-label="Questions answered">
        <div className="bar-fill" style={{ width: `${(100 * history.length) / (history.length + left)}%` }} />
      </div>
      <p className="muted small placement-line">
        <span className="dot" /> {goals.includes(line.top) ? `Your goal: ${getSkill(line.top).name}` : branch.name}
      </p>
      <Figure spec={figureFor(skill.id)} color={branch.color} label={skill.name} />
      <h3 className="placement-name">{skill.name}</h3>
      <p className="muted small">{skill.summary}</p>

      {step.kind === 'can' && !trying && (
        <>
          <p className="placement-question">{canQuestion(skill)}</p>
          <div className="placement-answers">
            <button className="btn btn-primary" onClick={() => go(answer(answers, skill.id, 'yes'))}>
              Yes
            </button>
            <button className="btn btn-secondary" onClick={() => go(answer(answers, skill.id, 'no'))}>
              No
            </button>
            <button className="btn btn-ghost" onClick={() => setTrying(true)}>
              Not sure
            </button>
          </div>
        </>
      )}
      {step.kind === 'can' && trying && (
        <CountInput
          key={`try-${skill.id}`}
          skill={skill}
          prompt="Try it now."
          hint={`Warm up first. ${maxTestHint(skill)}`}
          noneLabel={none}
          onSave={(v) => go(answer(answers, skill.id, 'yes', v))}
          onNone={() => go(answer(answers, skill.id, 'no'))}
        />
      )}
      {step.kind === 'count' && (
        <CountInput
          key={`count-${skill.id}`}
          skill={skill}
          prompt={countQuestion(skill)}
          hint={`${masteredHint(skill)} Not sure? Try it now.`}
          noneLabel={`${none} after all`}
          onSave={(v) => go(answer(answers, skill.id, 'yes', v))}
          onNone={() => go(answer(answers, skill.id, 'no'))}
          onSkip={() => go(answer(answers, skill.id, 'yes', 0))}
        />
      )}

      <div className="placement-nav">
        <button className="btn btn-ghost btn-small" disabled={!history.length && !trying} onClick={back}>
          <Icon name="back" size={16} /> Back
        </button>
        <button className="btn btn-ghost btn-small" onClick={() => go(skipRest(lines, answers))} title="Counts the rest as things you can’t do yet">
          Skip the rest
        </button>
      </div>
    </div>
  );
}

interface SummaryProps {
  lines: Line[];
  answers: Answers;
  progress: Progress;
  onDone: (result: PlacementResult) => void;
  onBack?: () => void;
}

function Summary({ lines, answers, progress, onDone, onBack }: SummaryProps) {
  const [result] = useState(() => placementResult(lines, answers, progress, dateKey(), Date.now()));
  const newlyMastered = useMemo(() => {
    const ids = new Set(result.mark.flatMap((id) => [id, ...ancestorsOf(id)]));
    return [...ids].filter((id) => progress.status[id] !== 'mastered').length;
  }, [result, progress]);

  return (
    <div className="placement">
      {result.placed.length > 0 ? (
        <>
          <p>Your hardest skills:</p>
          <ul className="placement-summary">
            {result.placed.map((p) => {
              const skill = getSkill(p.id);
              return (
                <li key={p.id} style={{ '--branch': getBranch(skill.branch).color } as CSSProperties}>
                  <span className="dot" />
                  <span>
                    <strong>{skill.name}</strong> <span className="muted small">best {formatValue(skill, p.value)}</span>
                  </span>
                  {p.mastered ? (
                    <span className="chip chip-good">
                      <Icon name="check" size={12} /> Mastered
                    </span>
                  ) : (
                    <span className="small">Starts at {formatSets(skill, skill.standard.sets, p.target)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p>Nothing to place yet, so you start at the beginning of each line. The first sessions are short and move up quickly.</p>
      )}
      {newlyMastered > 0 && <p className="muted small">{newlyMastered} skills get marked as mastered. You can change any of them below.</p>}
      <div className="placement-nav">
        <button className="btn btn-ghost btn-small" disabled={!onBack} onClick={onBack}>
          <Icon name="back" size={16} /> Back
        </button>
        <button className="btn btn-primary" onClick={() => onDone(result)}>
          Use this
        </button>
      </div>
    </div>
  );
}
