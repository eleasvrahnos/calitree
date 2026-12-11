import { useRef, useState } from 'react';
import { dateKey } from '../lib/dates';
import { FIND_LEVEL_HREF } from '../lib/placement';
import { SESSION_LENGTHS } from '../lib/routine';
import { GEAR } from '../lib/skills';
import { type Theme, makeBackup, resetData, restoreBackup, updateSettings, useSettings } from '../lib/storage';
import Dialog from './Dialog';
import Icon from './Icon';
import ProfileSettings from './ProfileSettings';
import ScheduleEditor from './ScheduleEditor';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

function Toggle({ label, checked, onChange, help }: { label: string; checked: boolean; onChange: (v: boolean) => void; help?: string }) {
  return (
    <label className="option toggle">
      <span>
        {label}
        {help && <span className="muted small block">{help}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSettings();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const exportData = () => {
    const blob = new Blob([JSON.stringify(makeBackup(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `calitree-backup-${dateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importData = async (file: File) => {
    try {
      await restoreBackup(await file.text());
      setMessage({ ok: true, text: 'Backup restored.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const reset = async () => {
    if (!confirm('Delete all workouts, ticked skills and goals on this device? This can’t be undone.')) return;
    await resetData();
    updateSettings({ setupDone: false });
    setMessage({ ok: true, text: 'Everything was reset.' });
  };

  return (
    <Dialog open={open} title="Settings" onClose={onClose} wide>
      <section className="settings-section">
        <h3>Your week</h3>
        <ScheduleEditor schedule={s.schedule} onChange={(schedule) => updateSettings({ schedule })} />
        <p className="muted small">{SESSION_LENGTHS}</p>
        <p className="muted small">Climbing on a different day just once? Tap that day under This week on the home screen instead.</p>
      </section>

      <section className="settings-section">
        <h3>Equipment</h3>
        <p className="muted small">The tree shows every skill. Each workout only uses the equipment you have that day.</p>
        <h4>Every day</h4>
        {GEAR.map((g) => (
          <Toggle
            key={g.id}
            label={g.name}
            help={g.help}
            checked={s.gear.includes(g.id)}
            onChange={(v) => updateSettings({ gear: v ? [...s.gear, g.id] : s.gear.filter((x) => x !== g.id) })}
          />
        ))}
        <h4>Also on climbing days</h4>
        <p className="muted small">What your climbing gym has, for the session after you climb.</p>
        {GEAR.map((g) => (
          <Toggle
            key={g.id}
            label={g.name}
            checked={s.gymGear.includes(g.id)}
            onChange={(v) => updateSettings({ gymGear: v ? [...s.gymGear, g.id] : s.gymGear.filter((x) => x !== g.id) })}
          />
        ))}
        <p className="muted small">Different equipment on one day? Tap that day under This week on the home screen.</p>
      </section>

      <section className="settings-section">
        <h3>Climbing</h3>
        <Toggle
          label="After-climbing session"
          help="A short workout on climbing days: pushing to balance the pulling, shoulder care and mobility."
          checked={s.climbDaySession}
          onChange={(v) => updateSettings({ climbDaySession: v })}
        />
        <Toggle
          label="Bar skills after climbing"
          help="Adds one bar skill, like the front lever, to that session while you're warm. Useful if your week leaves no other day for bar work."
          checked={s.barOnClimbDays}
          onChange={(v) => updateSettings({ barOnClimbDays: v })}
        />
      </section>

      <section className="settings-section">
        <h3>Workout</h3>
        <Toggle label="Start the rest timer after each set" checked={s.autoRest} onChange={(v) => updateSettings({ autoRest: v })} />
        <Toggle label="Sounds" help="Beeps when rest is over and when a hold reaches its target." checked={s.sound} onChange={(v) => updateSettings({ sound: v })} />
      </section>

      <ProfileSettings />

      <section className="settings-section">
        <h3>Appearance</h3>
        <div className="option">
          <span>Theme</span>
          <div className="segmented">
            {THEMES.map((t) => (
              <button key={t.value} className={s.theme === t.value ? 'active' : ''} onClick={() => updateSettings({ theme: t.value })}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-section">
        <h3>Your data</h3>
        <p className="muted small">
          Everything is stored on this device only. Export a backup to move it to another phone or browser.
        </p>
        <div className="row">
          <a className="btn btn-secondary" href="#/setup" onClick={onClose}>
            Starting point &amp; goals
          </a>
          <a className="btn btn-secondary" href={FIND_LEVEL_HREF} onClick={onClose} title="A few questions to set your starting point again, like after a break">
            Find my level
          </a>
          <button className="btn btn-secondary" onClick={exportData}>
            <Icon name="download" size={16} /> Export backup
          </button>
          <button className="btn btn-secondary" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" size={16} /> Import backup
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void importData(f);
            }}
          />
          <button className="btn btn-ghost error" onClick={reset}>
            <Icon name="trash" size={16} /> Reset everything
          </button>
        </div>
        {message && <p className={`small ${message.ok ? 'good' : 'error'}`}>{message.text}</p>}
      </section>
    </Dialog>
  );
}
