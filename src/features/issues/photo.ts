// Turns a camera or gallery file into a small JPEG data URL, so a stored issue stays light.

export const MAX_EDGE = 1280;
const QUALITY = 0.8;
/** Without a canvas the original is kept as is, so only accept it when it is already small. */
const MAX_RAW_BYTES = 2_500_000;

/** The size that fits inside `max` on its longest edge, never enlarging. */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('That photo could not be read.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file is not an image the browser can open.'));
    img.src = src;
  });
}

/** Reads an image file and returns a JPEG data URL no larger than 1280px on its longest edge. */
export async function downscaleImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo (an image file).');
  const original = await readAsDataUrl(file);
  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    // Some environments throw instead of returning null; treat both as "no canvas".
  }
  if (!ctx) {
    if (file.size > MAX_RAW_BYTES) throw new Error('That photo is too large to use here.');
    return original;
  }
  const img = await loadImage(original);
  const { width, height } = fitWithin(img.naturalWidth || img.width, img.naturalHeight || img.height);
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(img, 0, 0, width, height);
  const out = canvas.toDataURL('image/jpeg', QUALITY);
  // Some browsers return PNG when JPEG is unsupported; keep the original instead of an oversized PNG.
  return out.startsWith('data:image/jpeg') ? out : original;
}
