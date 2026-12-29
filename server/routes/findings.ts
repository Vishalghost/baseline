// Findings: the landlord reviews, the tenant disputes a confirmed item. Findings are never readable by a
// tenant directly; the report route returns confirmed items only.
import { Hono } from 'hono';
import { conflict, invalid, notFound } from '../errors';
import { findingDto, reportItemDto } from '../dto';
import { parseBody, requireRole, tenancyFor, uuidOr404, type AppEnv } from '../http';
import { disputeBody, setPriceItemBody } from '../schemas';
import type { Caller, Deps, FindingRow, TenancyRow } from '../types';
import { requireOpen } from './tenancies';

/** The guarded update matched nothing: the report was issued between the check and the write. */
const raceLost = (): never => {
  throw conflict('The report has been issued, so this item can no longer change.');
};

export function findingRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const { store } = deps;

  async function findingFor(caller: Caller, id: string): Promise<{ f: FindingRow; t: TenancyRow }> {
    const f = await store.getFinding(uuidOr404(id));
    if (!f) throw notFound();
    return { f, t: await tenancyFor(deps, caller, f.tenancy_id) };
  }

  // Landlord: the findings of one tenancy (also readable straight from the Data API under RLS).
  app.get('/tenancies/:id/findings', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const t = await tenancyFor(deps, caller, c.req.param('id'));
    return c.json((await store.listFindings(t.id)).map(findingDto));
  });

  // Landlord: pick the price item. The amount is copied from it; nothing else can set an amount.
  app.post('/findings/:id/price-item', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const { f, t } = await findingFor(caller, c.req.param('id'));
    requireOpen(t);
    if (f.dispute_reason !== null) throw conflict('This item is disputed, so its charge cannot change.');
    const { priceItemId } = await parseBody(c, setPriceItemBody);
    if (priceItemId === null) {
      if (f.status === 'CONFIRMED') throw invalid('A confirmed item needs a price item. Reject it instead.');
      const cleared = await store.updateFinding(f.id, { price_item_id: null, price_label: null, amount_minor: 0 });
      return c.json(findingDto(cleared ?? raceLost()));
    }
    const p = await store.getPriceItem(uuidOr404Validation(priceItemId));
    if (!p || p.owner_id !== caller.userId) throw invalid('Choose an item from your own price list.');
    // Prices are per market and never converted.
    if (p.currency !== t.currency) throw invalid('That price item is in a different currency than this tenancy.');
    const updated = await store.updateFinding(f.id, { price_item_id: p.id, price_label: p.label, amount_minor: p.unit_minor });
    return c.json(findingDto(updated ?? raceLost()));
  });

  app.post('/findings/:id/confirm', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const { f, t } = await findingFor(caller, c.req.param('id'));
    requireOpen(t);
    if (!f.price_item_id || !f.price_label) throw invalid('Choose a price-list item before confirming.');
    const updated = await store.updateFinding(f.id, { status: 'CONFIRMED' });
    return c.json(findingDto(updated ?? raceLost()));
  });

  app.post('/findings/:id/reject', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const { f, t } = await findingFor(caller, c.req.param('id'));
    requireOpen(t);
    if (f.dispute_reason !== null) throw conflict('This item is disputed and cannot be rejected here.');
    const updated = await store.updateFinding(f.id, { status: 'REJECTED' });
    return c.json(findingDto(updated ?? raceLost()));
  });

  // Tenant: dispute a confirmed item of an issued report, once.
  app.post('/findings/:id/dispute', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'tenant');
    const { f, t } = await findingFor(caller, c.req.param('id'));
    // Unconfirmed items are invisible to the tenant, so they look like they do not exist.
    if (f.status !== 'CONFIRMED') throw notFound();
    if (t.status !== 'REPORT_ISSUED') throw conflict('The report has not been issued.');
    if (f.dispute_reason !== null) throw conflict('This item has already been disputed.');
    const { reason } = await parseBody(c, disputeBody);
    const updated = await store.disputeFinding(f.id, reason, deps.now().toISOString());
    if (!updated) throw conflict('This item has already been disputed.');
    return c.json(reportItemDto(updated));
  });

  return app;
}

/** A body id that is not a uuid is a validation problem (not a 404): the caller typed it. */
function uuidOr404Validation(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw invalid('Choose an item from your own price list.');
  }
  return id;
}
