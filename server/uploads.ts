// Rules for what may be uploaded and where. Pure functions, so they are easy to test and to read.
//
// Every object key starts with t/<tenancy id>/ so the bucket can never hold a key that is not tied to a
// tenancy, and a key can be traced to its tenancy without a lookup. The browser never chooses a key: the
// server builds it from ids it has already checked.

export const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

export const UPLOAD_RULES = {
  /** Largest object accepted. Camera frames and issue photos are downscaled JPEGs, well under this. */
  maxBytes: 5 * 1024 * 1024,
  /** Presigned URLs live for five minutes. */
  expirySeconds: 300,
  /**
   * A sealed inspection's prefix is swept for late uploads this long after the last frame URL has expired: S3
   * checks expiry when a PUT starts, so an upload that began just in time can still finish afterwards.
   */
  orphanSweepMarginSeconds: 300,
  /** A photo URL handed to a client lives as long. */
  readExpirySeconds: 300,
  /** A sealed inspection holds at most this many frames. */
  maxFramesPerInspection: 60,
  /** An unattached issue photo stops counting toward the cap this long after its URL was issued (URL lifetime + margin). */
  unattachedCountSeconds: 300 + 60,
  /** Upload URLs handed out per inspection, retries included. Larger than the sealed maximum so a lost upload can be re-requested. */
  maxPresignedFramesPerInspection: 300,
  /** Issue photos a tenant may have presigned but not yet attached to a report, per tenancy. */
  maxUnattachedIssuePhotos: 6,
  /** Issue-photo URLs one person may be given per day. */
  maxIssuePhotosPerUserPerDay: 30,
} as const;

const EXTENSION: Record<AllowedContentType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

export function isAllowedContentType(v: unknown): v is AllowedContentType {
  return typeof v === 'string' && (ALLOWED_CONTENT_TYPES as readonly string[]).includes(v);
}

function ext(contentType: AllowedContentType): string {
  return EXTENSION[contentType];
}

/** t/<tenancy>/frames/<inspection>/ : every frame object of one inspection and nothing else (note the final slash). */
export function framePrefix(tenancyId: string, inspectionId: string): string {
  assertUuids(tenancyId, inspectionId);
  return `t/${tenancyId}/frames/${inspectionId}/`;
}

/** t/<tenancy>/frames/<inspection>/<frame id>.<ext> */
export function frameKey(tenancyId: string, inspectionId: string, frameId: string, contentType: AllowedContentType): string {
  assertUuids(frameId);
  return `${framePrefix(tenancyId, inspectionId)}${frameId}.${ext(contentType)}`;
}

/** t/<tenancy>/issues/<photo id>.<ext> */
export function issuePhotoKey(tenancyId: string, photoId: string, contentType: AllowedContentType): string {
  assertUuids(tenancyId, photoId);
  return `t/${tenancyId}/issues/${photoId}.${ext(contentType)}`;
}

/** True only for a key this server could have built for that tenancy. */
export function keyBelongsToTenancy(key: string, tenancyId: string): boolean {
  if (!isUuid(tenancyId)) return false;
  const re = new RegExp(
    `^t/${tenancyId}/(frames/[0-9a-f-]{36}/[0-9a-f-]{36}|issues/[0-9a-f-]{36})\\.(jpg|png|webp)$`,
    'i',
  );
  return re.test(key) && !key.includes('..');
}

/** The declared size must be a whole number of bytes within the limit. */
export function isAcceptableSize(size: unknown): size is number {
  return typeof size === 'number' && Number.isInteger(size) && size >= 1 && size <= UPLOAD_RULES.maxBytes;
}

function assertUuids(...ids: string[]): void {
  for (const id of ids) {
    if (!isUuid(id)) throw new Error('Refusing to build an object key from a value that is not a uuid.');
  }
}
