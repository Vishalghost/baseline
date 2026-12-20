// Typed errors the Api contract can throw. The real backend maps its error codes onto the same
// classes, so screens only ever branch on these types, never on message strings.

export class ForbiddenError extends Error {
  override name = 'ForbiddenError';
  constructor(message = 'You do not have permission to do that.') {
    super(message);
  }
}

/** Also used for "exists but is not yours", so the API never leaks which ids exist. */
export class NotFoundError extends Error {
  override name = 'NotFoundError';
  constructor(message = 'That item does not exist or you cannot see it.') {
    super(message);
  }
}

/** The request is valid for this caller, but not in the current state (already disputed, sealed...). */
export class ConflictError extends Error {
  override name = 'ConflictError';
  constructor(message = 'That is not possible in the current state.') {
    super(message);
  }
}

export class ValidationError extends Error {
  override name = 'ValidationError';
  constructor(message = 'That input is not valid.') {
    super(message);
  }
}
