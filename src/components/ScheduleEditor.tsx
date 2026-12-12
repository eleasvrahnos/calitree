import { WEEKDAYS } from '../lib/dates';
import type { DayType } from '../lib/progress';
import { PRE_CLIMB_PULLS } from '../lib/routine';
import Icon, { type IconName } from './Icon';

const TYPES: { value: DayType; label: string; icon: IconName }[] = [
  { value: 'train', label: 'Train', icon: 'bolt' },
  { value: 'climb', label: 'Climb', icon: 'mountain' },
  { value: 'rest', label: 'Rest', icon: 'moon' },
];

/** Monday first, the way most people think about their week. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function ScheduleEditor({ schedule, onChange }: { schedule: DayType[]; onChange: (s: DayType[]) => void }) {
  return (
    <ul className="schedule">
      {ORDER.map((d) => {
        const preClimb = schedule[d] === 'train' && schedule[(d + 1) % 7] === 'climb';
        return (
          <li key={d}>
            <span className="schedule-day">
              {WEEKDAYS[d]}
              {preClimb && (
                <span className="muted tiny block">
                  {PRE_CLIMB_PULLS} pulling exercise{PRE_CLIMB_PULLS === 1 ? '' : 's'}, climbing next
                </span>
              )}
            </span>
            <div className="segmented">
              {TYPES.map((t) => (
                <button
                  key={t.value}
                  className={schedule[d] === t.value ? 'active' : ''}
                  aria-label={`${WEEKDAYS[d]}: ${t.label}`}
                  onClick={() => onChange(schedule.map((v, i) => (i === d ? t.value : v)))}
                >
                  <Icon name={t.icon} size={14} />
                  <span className="seg-label">{t.label}</span>
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
