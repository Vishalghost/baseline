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
  | 'INTERNAL';

const STATUS: Record<ErrorCode, 401 | 403 | 404 | 409 | 400 | 413 | 500> = {
  UNAUTHORIZED: 401,
  NO_PROFILE: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 400,
  PAYLOAD_TOO_LARGE: 413,
  INTERNAL: 500,
};

export class HttpError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
  }
  get status(): 401 | 403 | 404 | 409 | 400 | 413 | 500 {
    return STATUS[this.code];
  }
}

export const unauthorized = (m = 'Sign in to continue.') => new HttpError('UNAUTHORIZED', m);
export const forbidden = (m = 'You do not have permission to do that.') => new HttpError('FORBIDDEN', m);
/** Also used for "exists but is not yours", so the API never leaks which ids exist. */
export const notFound = (m = 'That item does not exist or you cannot see it.') => new HttpError('NOT_FOUND', m);
export const conflict = (m = 'That is not possible in the current state.') => new HttpError('CONFLICT', m);
export const invalid = (m = 'That input is not valid.') => new HttpError('VALIDATION', m);
