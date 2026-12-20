import { useMemo } from 'react';
import { X } from 'lucide-react';
import type { Keyframe } from '../../capture';
import { useObjectUrls } from './useObjectUrls';

interface Props {
  room: string;
  frames: readonly Keyframe[];
  /** When set, each thumbnail gets a remove button. */
  onRemove?: (id: string) => void;
}

/** Thumbnails of the frames kept for one room. */
export function FrameStrip({ room, frames, onRemove }: Props) {
  const blobs = useMemo(() => frames.map((f) => f.blob), [frames]);
  const urls = useObjectUrls(blobs);
  if (frames.length === 0) return null;
  return (
    <ul className="thumbs" aria-label={`Frames kept for ${room}`}>
      {frames.map((f, i) => (
        <li key={f.meta.id} className="thumbs__item">
          {urls[i] ? (
            <img src={urls[i]} alt={`${room}, frame ${i + 1}`} className="thumbs__img" />
          ) : (
            <span className="thumbs__img thumbs__img--blank" role="img" aria-label={`${room}, frame ${i + 1}`} />
          )}
          {onRemove && (
            <button type="button" className="thumbs__remove" aria-label={`Remove ${room} frame ${i + 1}`} onClick={() => onRemove(f.meta.id)}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
