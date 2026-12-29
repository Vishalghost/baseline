import type { Currency } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { SceneImage, type Scene } from './SceneImage';

interface Props {
  title: string;
  scene: Scene;
  moveInAt: string;
  moveOutAt: string;
  showDamage?: boolean;
  /** A smaller pair for list rows. */
  compact?: boolean;
  /** The tenancy's currency, which sets the date format. */
  market?: Currency;
}

export function EvidencePair({ title, scene, moveInAt, moveOutAt, showDamage = true, compact = false, market }: Props) {
  return (
    <figure className={`evidence${compact ? ' evidence--compact' : ''}`} aria-label={`Evidence: ${title}`}>
      <div className="evidence__pair">
        <figure className="evidence__frame">
          <SceneImage scene={scene} kind="moveIn" alt={`${title}, move-in frame`} />
          <figcaption>
            <span className="evidence__label">Move-in</span>
            <time dateTime={moveInAt}>{formatDateTime(moveInAt, market)}</time>
          </figcaption>
        </figure>
        <figure className="evidence__frame">
          <SceneImage scene={scene} kind="moveOut" damaged={showDamage} alt={`${title}, move-out frame`} />
          <figcaption>
            <span className="evidence__label evidence__label--out">Move-out</span>
            <time dateTime={moveOutAt}>{formatDateTime(moveOutAt, market)}</time>
          </figcaption>
        </figure>
      </div>
    </figure>
  );
}
