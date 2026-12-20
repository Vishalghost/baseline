// Real photographs for the demo evidence pairs. Drop a file into public/seed/ (see the README
// there) and add its name to this list; until then the illustrated "Sample" scene is shown.
// Filenames are `<scene>-<moveIn|moveOut>.jpg`, for example "wall-moveIn.jpg".
export const SEED_PHOTOS: readonly string[] = [];

export type PhotoKind = 'moveIn' | 'moveOut';

export function seedPhotoFor(scene: string, kind: PhotoKind): string | null {
  const file = `${scene}-${kind}.jpg`;
  return SEED_PHOTOS.includes(file) ? `${import.meta.env.BASE_URL}seed/${file}` : null;
}
