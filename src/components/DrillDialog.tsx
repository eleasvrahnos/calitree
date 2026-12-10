import { findDrill } from '../lib/drills';
import { figureFor } from '../lib/figures';
import DemoLink from './DemoLink';
import Dialog from './Dialog';
import Figure from './Figure';

/** Explanation of a warm-up, shoulder-care or cool-down drill. */
export default function DrillDialog({ drillId, onClose }: { drillId: string | null; onClose: () => void }) {
  const drill = drillId ? findDrill(drillId) : undefined;
  if (!drill) {
    return (
      <Dialog open={false} title="" onClose={onClose}>
        {null}
      </Dialog>
    );
  }
  const figure = figureFor(drill.id);
  return (
    <Dialog open title={drill.name} onClose={onClose}>
      {figure && <Figure spec={figure} label={drill.name} />}
      <p>{drill.howTo}</p>
      <ul className="cues">
        {drill.cues.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <DemoLink query={drill.demo} />
    </Dialog>
  );
}
