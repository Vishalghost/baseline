// HTTP errors the routes throw. The Hono error handler turns them into
//   { "error": { "code": "...", "message": "..." } }
// and the browser adapter (src/lib/gen3Api.ts) maps the code onto the Api's typed errors
// (NotFoundError, ForbiddenError, ConflictError, ValidationError).

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'NO_PROFILE'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'INTERNAL';

type Status = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

const STATUS: Record<ErrorCode, Status> = {
  UNAUTHORIZED: 401,
  NO_PROFILE: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 400,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class HttpError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
  }
  get status(): Status {
    return STATUS[this.code];
  }
}

export const unauthorized = (m = 'Sign in to continue.') => new HttpError('UNAUTHORIZED', m);
export const forbidden = (m = 'You do not have permission to do that.') => new HttpError('FORBIDDEN', m);
/** Also used for "exists but is not yours", so the API never leaks which ids exist. */
export const notFound = (m = 'That item does not exist or you cannot see it.') => new HttpError('NOT_FOUND', m);
export const conflict = (m = 'That is not possible in the current state.') => new HttpError('CONFLICT', m);
export const invalid = (m = 'That input is not valid.') => new HttpError('VALIDATION', m);
