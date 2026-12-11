import { useState } from 'react';
import { dateKey } from '../lib/dates';
import { CM_PER_INCH, KG_PER_LB, PEER_SKILLS, type Sex, type Units, ageIn, describePeers, peersOf } from '../lib/profile';
import { getSkill } from '../lib/skills';
import { updateProfile, updateSettings, useSettings } from '../lib/storage';

const SEXES: { value?: Sex; label: string }[] = [{ label: 'Not set' }, { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }];

const UNITS: { value: Units; label: string }[] = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
];

const names = PEER_SKILLS.map((id) => getSkill(id).name);
const PEER_SKILL_NAMES = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

interface NumberFieldProps {
  value?: number;
  onChange: (value: number | undefined) => void;
  min: number;
  max: number;
  label: string;
  unit: string;
  decimals?: number;
}

/** Keeps what you type while you edit and only saves numbers in range. Emptying it clears the value. */
function NumberField({ value, onChange, min, max, label, unit, decimals = 0 }: NumberFieldProps) {
  const shown = value === undefined ? '' : String(Number(value.toFixed(decimals)));
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="number-field">
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step="any"
        aria-label={label}
        value={draft ?? shown}
        onFocus={() => setDraft(shown)}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          const n = Number(text);
          if (text === '') onChange(undefined);
          else if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
      />
      {unit && <span className="muted small">{unit}</span>}
    </span>
  );
}

function feetAndInches(cm?: number): { feet?: number; inches?: number } {
  if (cm === undefined) return {};
  const total = Math.round((cm / CM_PER_INCH) * 10) / 10;
  const feet = Math.floor(total / 12);
  return { feet, inches: Math.round((total - feet * 12) * 10) / 10 };
}

function fromFeetAndInches(feet = 0, inches = 0): number | undefined {
  const total = feet * 12 + inches;
  return total > 0 ? total * CM_PER_INCH : undefined;
}

/** Optional details about you, and whether ranks compare you with your sex and age group. */
export default function ProfileSettings() {
  const { profile, units, rankPeers } = useSettings();
  const year = Number(dateKey().slice(0, 4));
  const age = ageIn(profile, year);
  const peers = peersOf(profile, year);
  const { feet, inches } = feetAndInches(profile.heightCm);

  return (
    <section className="settings-section">
      <h3>About you</h3>
      <p className="muted small">
        All optional, and kept on this device only. Height and weight are just for your records; sex and age can change who
        your ranks compare you with.
      </p>
      <div className="option">
        <span>Sex</span>
        <div className="segmented">
          {SEXES.map((o) => (
            <button key={o.label} className={profile.sex === o.value ? 'active' : ''} onClick={() => updateProfile({ sex: o.value })}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div className="option">
        <span>
          Birth year
          {age !== undefined && <span className="muted small block">{age} this year</span>}
        </span>
        <NumberField value={profile.birthYear} onChange={(birthYear) => updateProfile({ birthYear })} min={1900} max={year} label="Birth year" unit="" />
      </div>
      <div className="option">
        <span>Units</span>
        <div className="segmented">
          {UNITS.map((o) => (
            <button key={o.value} className={units === o.value ? 'active' : ''} onClick={() => updateSettings({ units: o.value })}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div className="option">
        <span>Height</span>
        {units === 'metric' ? (
          <NumberField value={profile.heightCm} onChange={(heightCm) => updateProfile({ heightCm })} min={50} max={250} label="Height in centimetres" unit="cm" />
        ) : (
          <span className="number-fields">
            <NumberField value={feet} onChange={(f) => updateProfile({ heightCm: fromFeetAndInches(f, inches) })} min={0} max={8} label="Height, feet" unit="ft" />
            <NumberField
              value={inches}
              onChange={(i) => updateProfile({ heightCm: fromFeetAndInches(feet, i) })}
              min={0}
              max={11.9}
              label="Height, inches"
              unit="in"
              decimals={1}
            />
          </span>
        )}
      </div>
      <div className="option">
        <span>Weight</span>
        {units === 'metric' ? (
          <NumberField value={profile.weightKg} onChange={(weightKg) => updateProfile({ weightKg })} min={20} max={300} label="Weight in kilograms" unit="kg" decimals={1} />
        ) : (
          <NumberField
            value={profile.weightKg === undefined ? undefined : profile.weightKg / KG_PER_LB}
            onChange={(lb) => updateProfile({ weightKg: lb === undefined ? undefined : lb * KG_PER_LB })}
            min={44}
            max={660}
            label="Weight in pounds"
            unit="lb"
            decimals={1}
          />
        )}
      </div>
      <label className={`option toggle${peers ? '' : ' disabled'}`}>
        <span>
          Compare ranks with people like you
          <span className="muted small block">
            {peers
              ? `${PEER_SKILL_NAMES} rank against ${describePeers(peers)} instead of adults in general. Other skills have no data by sex and age.`
              : 'Add your sex or birth year first. Ranks compare you with adults in general until then.'}
          </span>
        </span>
        <input type="checkbox" checked={rankPeers && !!peers} disabled={!peers} onChange={(e) => updateSettings({ rankPeers: e.target.checked })} />
      </label>
    </section>
  );
}
