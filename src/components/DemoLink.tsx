import { demoUrl } from '../lib/drills';
import Icon from './Icon';

/** Opens a YouTube search for the exercise in a new tab. */
export default function DemoLink({ query }: { query: string }) {
  return (
    <a className="demo-link" href={demoUrl(query)} target="_blank" rel="noreferrer">
      <Icon name="play" size={14} /> Watch a demo <Icon name="external" size={13} />
    </a>
  );
}
