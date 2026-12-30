// Request bodies, validated with zod before any route logic runs. Messages are written for a person and match
// the ones the in-browser mock Api gives, so screens show the same text on either backend.
import { z } from 'zod';
import { TRADES } from '../src/lib/triage';
import { ALLOWED_CONTENT_TYPES, UPLOAD_RULES, isUuid } from './uploads';

export const MAX_DEPOSIT_MINOR = 10_000_000_000;
export const MAX_ROOMS = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * No NUL or other C0 control characters, except newline and tab. Postgres text cannot hold NUL (it would be a
 * 500), and the rest have no place in a name, an address or a message.
 */
export function hasNoControlChars(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c < 0x20 && c !== 0x0a && c !== 0x09) || c === 0x7f) return false;
  }
  return true;
}
const CLEAN = 'That contains characters that are not allowed.';
const clean = (s: z.ZodString) => s.refine(hasNoControlChars, CLEAN);

const text = (max: number, message: string, min = 1) =>
  clean(z.string({ error: message }).trim().min(min, message).max(max, message));

export const createTenancyBody = z.object({
  address: text(200, 'Enter the property address (up to 200 characters).'),
  unit: clean(z.string().trim().max(60, 'Keep the flat or unit label under 60 characters.')).optional().default(''),
  tenantEmail: clean(z.string({ error: 'Enter a valid tenant email address.' }).trim().max(120, 'Enter a valid tenant email address.').regex(EMAIL, 'Enter a valid tenant email address.')),
  depositCents: z
    .number({ error: 'Enter a deposit greater than zero.' })
    .int('Enter a deposit greater than zero.')
    .min(1, 'Enter a deposit greater than zero.')
    .max(MAX_DEPOSIT_MINOR, 'Deposit is too large.'),
  country: z.enum(['IN', 'US'], { error: 'Choose India or the United States.' }).optional().default('IN'),
  state: clean(z.string().trim().max(40, 'Choose a state.')).nullable().optional(),
  currency: z.enum(['INR', 'USD'], { error: 'Choose INR or USD as the currency.' }).optional(),
});

export const inviteAcceptBody = z.object({
  token: z.string({ error: 'That invite link is not valid.' }).min(20, 'That invite link is not valid.').max(200, 'That invite link is not valid.'),
});

export const createInspectionBody = z.object({ kind: z.enum(['MOVE_IN', 'MOVE_OUT'], { error: 'Choose move-in or move-out.' }) });

const roomName = clean(
  z.string({ error: `Give 1 to ${MAX_ROOMS} different room names.` }).trim().min(1, `Give 1 to ${MAX_ROOMS} different room names.`).max(60, 'Keep room names under 60 characters.'),
);

/** A frame id from the client, lowercased so it compares equal to the stored one. */
const frameId = (message: string) => z.string({ error: message }).refine(isUuid, message).transform((id) => id.toLowerCase());

const BAD_FRAMES = `List 1 to ${UPLOAD_RULES.maxFramesPerInspection} different frames, each with its room.`;
const BAD_RETRY = `List 1 to ${UPLOAD_RULES.maxFramesPerInspection} different frames to upload again.`;
/** One sealed frame and the room it shows. */
const sealFrame = z.object({ id: frameId(BAD_FRAMES), room: roomName }, { error: BAD_FRAMES });

export const sealInspectionBody = z.object({
  rooms: z
    .array(roomName)
    .min(1, `Give 1 to ${MAX_ROOMS} different room names.`)
    .max(MAX_ROOMS, `Give 1 to ${MAX_ROOMS} different room names.`)
    .refine((r) => new Set(r).size === r.length, `Give 1 to ${MAX_ROOMS} different room names.`),
  /** The frames to seal. Without it every uploaded frame is sealed and no room is recorded. */
  frames: z
    .array(sealFrame, { error: BAD_FRAMES })
    .min(1, BAD_FRAMES)
    .max(UPLOAD_RULES.maxFramesPerInspection, BAD_FRAMES)
    .refine((f) => new Set(f.map((x) => x.id)).size === f.length, BAD_FRAMES)
    .optional(),
  /** Only with this set may a seal drop frames that never finished uploading. Otherwise a missing frame is a 409. */
  allowPartial: z.boolean().optional().default(false),
}).refine((b) => (b.frames ?? []).every((f) => b.rooms.includes(f.room)), 'Every frame must be in one of the listed rooms.');

const contentType = z.enum(ALLOWED_CONTENT_TYPES, { error: 'Only JPEG, PNG or WebP images can be uploaded.' }).optional().default('image/jpeg');
const size = z
  .number({ error: 'Say how many bytes the image is (a whole number).' })
  .int('The size must be a whole number of bytes.')
  .min(1, 'The size must be a whole number of bytes.')
  .max(UPLOAD_RULES.maxBytes, `Images can be at most ${UPLOAD_RULES.maxBytes / 1024 / 1024} MB.`);

export const presignBody = z.discriminatedUnion('purpose', [
  z.object({
    purpose: z.literal('FRAME'),
    inspectionId: z.string({ error: 'Choose an inspection.' }),
    /** The exact byte length of each frame: one upload URL per entry, in this order. */
    sizes: z
      .array(size, { error: 'Ask for at least one upload URL.' })
      .min(1, 'Ask for at least one upload URL.')
      .max(UPLOAD_RULES.maxFramesPerInspection, `An inspection holds at most ${UPLOAD_RULES.maxFramesPerInspection} frames.`),
    contentType,
  }),
  z.object({
    purpose: z.literal('FRAME_RETRY'),
    inspectionId: z.string({ error: 'Choose an inspection.' }),
    /** Frames already registered whose upload failed: each is signed again, type and length taken from its row. */
    frameIds: z
      .array(frameId(BAD_RETRY), { error: BAD_RETRY })
      .min(1, BAD_RETRY)
      .max(UPLOAD_RULES.maxFramesPerInspection, BAD_RETRY)
      .refine((v) => new Set(v).size === v.length, BAD_RETRY),
  }),
  z.object({
    purpose: z.literal('ISSUE_PHOTO'),
    tenancyId: z.string({ error: 'Choose a tenancy.' }),
    contentType,
    size,
  }),
]);

export const createIssueBody = z.object({
  room: text(60, 'Choose the room the problem is in.'),
  title: clean(
    z.string({ error: 'Give the problem a short title.' }).trim().min(1, 'Give the problem a short title.').max(120, 'Keep the title under 120 characters.'),
  ),
  description: clean(z.string({ error: 'Describe the problem.' }).trim().max(2000, 'Keep the description under 2000 characters.')).optional().default(''),
  /** The id returned by POST /api/uploads/presign (purpose ISSUE_PHOTO), once the browser has uploaded the image. */
  photoId: z.string({ error: 'That photo could not be used. Try another one.' }).nullable().optional(),
});

export const issueStatusBody = z.object({
  status: z.enum(['NEW', 'ACKNOWLEDGED', 'FIXER_CALLED', 'RESOLVED'], { error: 'That is not a status an issue can have.' }),
  contactId: z.string({ error: 'Choose one of your own contacts.' }).optional(),
  note: clean(z.string({ error: 'The note must be text.' }).trim().max(500, 'Keep the note under 500 characters.')).nullable().optional(),
});

export const issueMessageBody = z.object({
  text: clean(z.string({ error: 'Write a message first.' }).trim().min(1, 'Write a message first.').max(1000, 'Keep the message under 1000 characters.')),
});

export const setPriceItemBody = z.object({ priceItemId: z.string({ error: 'Choose an item from your own price list.' }).nullable() });

export const disputeBody = z.object({
  reason: clean(z.string({ error: 'Say why you dispute this charge.' }).trim().min(1, 'Say why you dispute this charge.').max(1000, 'Keep the reason under 1000 characters.')),
});

export { TRADES };
