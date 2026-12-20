import { useId } from 'react';
import type { Scene } from '../lib/api';
import { seedPhotoFor, type PhotoKind } from '../lib/seedPhotos';

export type { Scene } from '../lib/api';

interface Props {
  scene: Scene;
  /** Which side of the pair this frame is; used to find a real photo. */
  kind?: PhotoKind;
  damaged?: boolean;
  alt: string;
  /** Always show the "Sample" tag, even over a real seed photo (the frame is demo data). */
  sample?: boolean;
}

/**
 * A captured frame. Shows the real seed photo when one is listed in `seedPhotos.ts`; otherwise an
 * illustrated room scene, clearly tagged as a sample.
 */
export function SceneImage({ scene, kind = 'moveIn', damaged = false, alt, sample = false }: Props) {
  const photo = seedPhotoFor(scene, kind);
  if (photo) {
    return (
      <div className="scene">
        <img className="evidence__img" src={photo} alt={alt} loading="lazy" />
        {sample && <span className="scene__tag">Sample</span>}
      </div>
    );
  }
  return (
    <div className="scene">
      <Illustration scene={scene} damaged={damaged} alt={alt} />
      <span className="scene__tag">Sample</span>
    </div>
  );
}

function Illustration({ scene, damaged, alt }: { scene: Scene; damaged: boolean; alt: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = (n: string) => `${uid}-${n}`;
  const ref = (n: string) => `url(#${uid}-${n})`;
  return (
    <svg className="evidence__img" viewBox="0 0 400 300" role="img" aria-label={alt}>
      <defs>
        <linearGradient id={g('wall')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3e9d6" />
          <stop offset="1" stopColor="#dccfb4" />
        </linearGradient>
        <linearGradient id={g('floor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9ab82" />
          <stop offset="1" stopColor="#a98760" />
        </linearGradient>
        <linearGradient id={g('light')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff8e3" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff8e3" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={g('stone')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a4f57" />
          <stop offset="1" stopColor="#2f3339" />
        </linearGradient>
        <linearGradient id={g('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bcdcf2" />
          <stop offset="1" stopColor="#eaf4fa" />
        </linearGradient>
        <radialGradient id={g('stain')}>
          <stop offset="0" stopColor="#3b2c22" stopOpacity="0.85" />
          <stop offset="0.7" stopColor="#5a4636" stopOpacity="0.55" />
          <stop offset="1" stopColor="#5a4636" stopOpacity="0" />
        </radialGradient>
      </defs>

      {scene === 'wall' && (
        <>
          <rect width="400" height="300" fill={ref('wall')} />
          <rect width="400" height="300" fill={ref('light')} />
          <rect y="238" width="400" height="62" fill={ref('floor')} />
          <rect y="226" width="400" height="14" fill="#f7f1e4" />
          <rect y="238" width="400" height="3" fill="#00000026" />
          <rect x="300" y="168" width="32" height="46" rx="4" fill="#fbf8f1" stroke="#d6cdb8" />
          <rect x="308" y="177" width="16" height="10" rx="2" fill="#e8e1cf" />
          <rect x="308" y="192" width="16" height="10" rx="2" fill="#e8e1cf" />
          <ellipse cx="90" cy="150" rx="120" ry="90" fill="#ffffff" opacity="0.18" />
          {damaged && (
            <g>
              <path d="M138 102c20-16 52-18 74-4 14 14 8 38-8 52-22 14-54 10-68-8-8-14-8-28 2-40z" fill="#b9a98a" opacity="0.7" />
              <path d="M150 112c14-8 38-8 52 2M148 130c16 8 38 8 54-2" stroke="#8f7d5f" strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <path d="M170 98l-6 12 10-4" stroke="#fffaf0" strokeWidth="3" fill="none" />
            </g>
          )}
        </>
      )}

      {scene === 'floor' && (
        <>
          <rect width="400" height="300" fill={ref('floor')} />
          {/* Vitrified tiles in perspective, with grout lines. */}
          <g stroke="#8d6f4d" strokeWidth="2" opacity="0.7">
            <path d="M0 80h400M0 140h400M0 220h400M0 300h400" />
            <path d="M200 0L40 300M200 0L360 300M200 0L-90 300M200 0L490 300M200 0V300" />
          </g>
          <rect width="400" height="300" fill={ref('light')} />
          <rect width="400" height="44" fill="#efe6d2" />
          <rect y="40" width="400" height="6" fill="#00000022" />
          {damaged && (
            <g>
              <ellipse cx="236" cy="188" rx="76" ry="38" fill={ref('stain')} />
              <ellipse cx="262" cy="206" rx="22" ry="10" fill="#4b3a2d" opacity="0.5" />
            </g>
          )}
        </>
      )}

      {scene === 'counter' && (
        <>
          <rect width="400" height="300" fill="#e9e3d3" />
          <g stroke="#cfc7b2" strokeWidth="1.5">
            <path d="M0 40h400M0 80h400M0 120h400" />
            <path d="M60 0v130M140 0v130M220 0v130M300 0v130M380 0v130" />
          </g>
          <rect y="130" width="400" height="26" fill={ref('stone')} />
          <rect y="156" width="400" height="144" fill="#d8cdb6" />
          <rect y="156" width="400" height="6" fill="#00000030" />
          <g fill="#2a2e34" opacity="0.5">
            <circle cx="40" cy="142" r="1.5" /><circle cx="120" cy="146" r="1.5" /><circle cx="210" cy="140" r="1.5" />
            <circle cx="300" cy="147" r="1.5" /><circle cx="360" cy="141" r="1.5" />
          </g>
          <rect x="60" y="176" width="110" height="100" rx="4" fill="#cdc1a6" stroke="#b3a688" />
          <rect x="230" y="176" width="110" height="100" rx="4" fill="#cdc1a6" stroke="#b3a688" />
          <circle cx="160" cy="188" r="4" fill="#8a8470" /><circle cx="240" cy="188" r="4" fill="#8a8470" />
          <rect width="400" height="300" fill={ref('light')} opacity="0.5" />
          {damaged && (
            <g stroke="#c9ccd1" strokeWidth="2" strokeLinecap="round" opacity="0.85">
              <path d="M54 143l62 3M90 138l40 6M236 140l52 4M262 146l60-2" />
              <path d="M180 132a20 12 0 0 1 44 0" stroke="#7d6a56" strokeWidth="5" opacity="0.6" />
            </g>
          )}
        </>
      )}

      {scene === 'window' && (
        <>
          <rect width="400" height="300" fill={ref('wall')} />
          <rect x="84" y="28" width="232" height="176" rx="4" fill="#f8f5ee" stroke="#d7cfbc" strokeWidth="4" />
          <rect x="98" y="42" width="204" height="148" fill={ref('sky')} />
          <path d="M98 160c40-34 72-10 100-22 36-16 70 6 104-10v62H98z" fill="#9cc4a0" opacity="0.8" />
          <path d="M200 42v148M98 116h204" stroke="#f8f5ee" strokeWidth="8" />
          <path d="M60 20c10 60 8 140-6 210h40c14-70 16-150 6-210z" fill="#e4a89c" opacity="0.9" />
          <rect x="70" y="204" width="260" height="22" rx="3" fill="#f3eee2" stroke="#d7cfbc" strokeWidth="2" />
          <rect x="70" y="226" width="260" height="6" fill="#00000026" />
          <rect y="232" width="400" height="68" fill="#e4d9c3" />
          <rect width="400" height="300" fill={ref('light')} opacity="0.4" />
          {damaged && (
            <g>
              <path d="M300 204l24 0 0 14-14 8-10-6z" fill="#8f8570" />
              <path d="M300 204l12 8 12-8" stroke="#6a6150" strokeWidth="2" fill="none" />
              <path d="M310 214l-4 12M318 218l6 8" stroke="#6a6150" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
