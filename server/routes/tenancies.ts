// Tenancies, invites, inspections and the deposit report.
import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { conflict, invalid, notFound } from '../errors';
import { inspectionDto, reportItemDto, tenancyDto } from '../dto';
import { appOrigin, parseBody, requireRole, tenancyFor, type AppEnv } from '../http';
import { createInspectionBody, createTenancyBody, inviteAcceptBody } from '../schemas';
import type { Deps, TenancyRow } from '../types';

const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '),
);
const CURRENCY_FOR_COUNTRY = { IN: 'INR', US: 'USD' } as const;

/** National emergency numbers. Only numbers that are certain; the fuller cited list is a TODO in src/lib/region.ts. */
const EMERGENCY_NUMBERS = {
  IN: [{ label: 'National emergency number', number: '112' }],
  US: [{ label: 'Emergency (police, fire, ambulance)', number: '911' }],
} as const;

const INVITE_DAYS = 7;

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

export function requireOpen(t: TenancyRow): void {
  if (t.status === 'REPORT_ISSUED') throw conflict('The report has been issued, so findings can no longer change.');
}

export function tenancyRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const { store } = deps;

  // Landlord: create a tenancy with its open move-in and move-out inspections. The tenant joins by invite.
  app.post('/tenancies', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const input = await parseBody(c, createTenancyBody);
    const country = input.country;
    const currency = CURRENCY_FOR_COUNTRY[country];
    if (input.currency !== undefined && input.currency !== currency) {
      throw invalid(`${country === 'US' ? 'US' : 'Indian'} tenancies use ${currency}, not ${input.currency}.`);
    }
    let state: string | null = null;
    if (country === 'US') {
      const code = (input.state ?? '').trim().toUpperCase();
      if (!US_STATES.has(code)) throw invalid('Choose a US state (two-letter code, or DC).');
      state = code;
    } else if (input.state !== undefined && input.state !== null && input.state !== '') {
      throw invalid('A state applies to US tenancies only.');
    }
    const { tenancy, inspections } = await store.createTenancy({
      landlord_id: caller.userId,
      tenant_email: input.tenantEmail,
      address: input.address,
      unit: input.unit,
      country,
      state,
      currency,
      deposit_minor: input.depositCents,
    });
    return c.json(tenancyDto(tenancy, inspections), 201);
  });

  // Either role: the landlord's own name and phone (never the fixers) and the national emergency numbers.
  app.get('/tenancies/:id/home-contacts', async (c) => {
    const t = await tenancyFor(deps, c.get('caller'), c.req.param('id'));
    const landlord = await store.getProfile(t.landlord_id);
    return c.json({
      landlord: { name: landlord?.display_name ?? 'Landlord', phone: landlord?.phone ?? null },
      country: t.country,
      emergency: EMERGENCY_NUMBERS[t.country].map((e) => ({ ...e })),
    });
  });

  // Landlord: a single-use invite link. Only the SHA-256 of the token is stored.
  app.post('/tenancies/:id/invites', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const t = await tenancyFor(deps, caller, c.req.param('id'));
    if (t.tenant_id) throw conflict('A tenant has already joined this tenancy.');
    const token = deps.randomToken();
    const expiresAt = new Date(deps.now().getTime() + INVITE_DAYS * 24 * 3600 * 1000).toISOString();
    await store.createInvite({ tenancyId: t.id, tokenHash: sha256Hex(token), createdBy: caller.userId, expiresAt });
    return c.json({ url: `${appOrigin(c, deps)}/invite/${token}`, expiresAt }, 201);
  });

  // Tenant: join a tenancy with the invite token. Checked here, never in the browser.
  app.post('/invites/accept', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'tenant');
    const { token } = await parseBody(c, inviteAcceptBody);
    const invite = await store.claimInvite(sha256Hex(token), caller.userId, deps.now().toISOString());
    // Unknown, expired and already-used tokens all look the same.
    if (!invite) throw notFound('That invite is not valid or has expired.');
    const t = await store.getTenancy(invite.tenancy_id);
    if (!t || t.landlord_id === caller.userId) {
      await store.releaseInvite(invite.id);
      throw notFound('That invite is not valid or has expired.');
    }
    if (!(await store.bindTenant(t.id, caller.userId, caller.name))) {
      await store.releaseInvite(invite.id);
      throw conflict('Someone has already joined this tenancy.');
    }
    const joined = (await store.getTenancy(t.id)) ?? t;
    return c.json(tenancyDto(joined, await store.listInspections(t.id)));
  });

  // Landlord: the open inspection of a kind (made if missing). Refused once the report is issued or it is sealed.
  app.post('/tenancies/:id/inspections', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const t = await tenancyFor(deps, caller, c.req.param('id'));
    requireOpen(t);
    const { kind } = await parseBody(c, createInspectionBody);
    const existing = (await store.listInspections(t.id)).find((i) => i.kind === kind);
    if (existing) {
      if (existing.captured_at) throw conflict('That inspection is already sealed.');
      return c.json(inspectionDto(existing));
    }
    return c.json(inspectionDto(await store.createInspection(t.id, kind, caller.userId)), 201);
  });

  // Either role: null until the report is issued, then confirmed items only.
  app.get('/tenancies/:id/report', async (c) => {
    const t = await tenancyFor(deps, c.get('caller'), c.req.param('id'));
    if (t.status !== 'REPORT_ISSUED' || !t.issued_at) return c.json(null);
    const confirmed = (await store.listFindings(t.id)).filter((f) => f.status === 'CONFIRMED');
    return c.json({
      tenancyId: t.id,
      issuedAt: t.issued_at,
      depositCents: t.deposit_minor,
      currency: t.currency,
      items: confirmed.map(reportItemDto),
    });
  });

  // Landlord: DRAFT to ISSUED. Needs a sealed move-out and no pending finding.
  app.post('/tenancies/:id/report/issue', async (c) => {
    const caller = c.get('caller');
    requireRole(caller, 'landlord');
    const t = await tenancyFor(deps, caller, c.req.param('id'));
    requireOpen(t);
    const inspections = await store.listInspections(t.id);
    if (!inspections.some((i) => i.kind === 'MOVE_OUT' && i.captured_at)) {
      throw invalid('Record and seal the move-out walkthrough first.');
    }
    if ((await store.listFindings(t.id)).some((f) => f.status === 'PENDING')) {
      throw invalid('Confirm or reject every finding before issuing the report.');
    }
    if (!(await store.markReportIssued(t.id, deps.now().toISOString()))) {
      throw conflict('The report has been issued, so findings can no longer change.');
    }
    const fresh = (await store.getTenancy(t.id)) ?? t;
    return c.json(tenancyDto(fresh, inspections));
  });

  return app;
}
