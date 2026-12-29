// Small helpers every route uses: the request context, body parsing, role and membership checks.
import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { forbidden, invalid, notFound } from './errors';
import { isUuid } from './uploads';
import type { Caller, Deps, Role, TenancyRow } from './types';

export type AppEnv = { Variables: { caller: Caller } };
export type Ctx = Context<AppEnv>;

/**
 * Parses the JSON body with a zod schema. A body that is not JSON, or does not match, is a 400 whose message
 * is the first problem, written for a person (schemas carry their own messages).
 */
export async function parseBody<T>(c: Ctx, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw invalid('Send a JSON body.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues[0]?.message ?? 'That input is not valid.');
  return parsed.data;
}

/** The role gate. Always the FIRST check in a route, before any id is looked up, so a wrong-role caller learns nothing about ids. */
export function requireRole(caller: Caller, role: Role): void {
  if (caller.role !== role) throw forbidden(role === 'landlord' ? 'Only the landlord can do that.' : 'Only the tenant can do that.');
}

export const isMember = (t: TenancyRow, caller: Caller): boolean =>
  caller.role === 'landlord' ? t.landlord_id === caller.userId : t.tenant_id === caller.userId;

/** A tenancy the caller belongs to, or 404. A foreign id and a missing id look the same. */
export async function tenancyFor(deps: Pick<Deps, 'store'>, caller: Caller, id: string): Promise<TenancyRow> {
  if (!isUuid(id)) throw notFound();
  const t = await deps.store.getTenancy(id);
  if (!t || !isMember(t, caller)) throw notFound();
  return t;
}

/** Same rule for any id that arrives in a path or body: not a uuid means not found, not a database error. */
export function uuidOr404(id: string): string {
  if (!isUuid(id)) throw notFound();
  return id;
}

/** The origin used to build links: configured, else the request's own. */
export function appOrigin(c: Ctx, deps: Pick<Deps, 'config'>): string {
  return deps.config.APP_URL ?? deps.config.AMPLIFY_APP_URL ?? c.req.header('origin') ?? new URL(c.req.url).origin;
}
