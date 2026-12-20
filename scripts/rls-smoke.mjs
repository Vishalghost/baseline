// RLS smoke test for the Gen 3 schema. Signs in as seeded demo users through the Data API (never SQL: SQL
// runs as amplify_admin, which bypasses RLS) and proves what each role can and cannot read or write.
//
// Run it against the LOCAL stack only, after `scripts/local/seed-local.ps1`:
//   $env:AMPLIFY_BACKEND_URL = '<local.endpoint from amplify.local.json>'
//   $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY = 'hpk_v1.local'
//   $env:DEMO_PASSWORD = '<the password the seed script used>'
//   node scripts/rls-smoke.mjs
//
// It reads, and tries writes that RLS must refuse. The one write that is allowed (a support ticket) leaves a
// row behind on the local stack. A refused write that wrongly succeeds is reported as a failure.
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js';

const url = process.env.AMPLIFY_BACKEND_URL ?? '';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url + '/')) {
  console.error('Refusing to run: AMPLIFY_BACKEND_URL must be the local stack (http://localhost:<port>).');
  process.exit(2);
}
const password = process.env.DEMO_PASSWORD;
if (!password) {
  console.error('Set DEMO_PASSWORD to the password the seed script used.');
  process.exit(2);
}

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`);
  if (!ok) failures += 1;
};
const rows = (r) => (Array.isArray(r.data) ? r.data : []);
const denied = (r) => Boolean(r.error);

async function as(email) {
  const client = createClientFromEnv(); // in Node every client is its own session
  const r = await client.auth.signIn.email({ email, password });
  if (r.error) throw new Error(`Cannot sign in as ${email}: ${r.error.message}`);
  return client;
}

const rohan = await as('rohan@demo.baseline.example'); // tenant of t-1
const jordan = await as('jordan@demo.baseline.example'); // tenant, US
const ananya = await as('ananya@demo.baseline.example'); // landlord, India
const vikram = await as('vikram@demo.baseline.example'); // another landlord
const anon = createClientFromEnv();

console.log('\n== Tenant (Rohan) must not read sensitive data ==');
const tIssues = await rohan.from('issues').select('id, triage');
check('tenant reads no issues rows (so no assessment)', rows(tIssues).length === 0, JSON.stringify(tIssues).slice(0, 200));
check('tenant cannot read issues.triage assessment', !JSON.stringify(tIssues).includes('assessment'));
check('tenant reads no issue_events', rows(await rohan.from('issue_events').select('*')).length === 0);
check('tenant reads no findings (unconfirmed or confirmed)', rows(await rohan.from('findings').select('*')).length === 0);
check('tenant reads no contacts (fixer phones)', rows(await rohan.from('contacts').select('*')).length === 0);
check('tenant reads no price_items', rows(await rohan.from('price_items').select('*')).length === 0);
check('tenant reads no frames', rows(await rohan.from('frames').select('*')).length === 0);
check('tenant cannot read invites (no grant)', denied(await rohan.from('invites').select('*')));
check('tenant cannot read bedrock_usage (no grant)', denied(await rohan.from('bedrock_usage').select('*')));

console.log('\n== Tenant sees only their own tenancy and profile ==');
const tTen = await rohan.from('tenancies').select('id, address, landlord_id, tenant_id');
check('tenant sees exactly one tenancy', rows(tTen).length === 1, JSON.stringify(rows(tTen)));
const rohanId = rows(await rohan.from('profiles').select('user_id'))[0]?.user_id;
check('tenant sees only their own profile', rows(await rohan.from('profiles').select('*')).length === 1);
check('that tenancy is theirs', rows(tTen)[0]?.tenant_id === rohanId);
const tIns = await rohan.from('inspections').select('id');
check('tenant sees the inspections of their tenancy only', rows(tIns).length === 2, `${rows(tIns).length}`);

console.log('\n== Tenant cannot write what only the landlord or server may write ==');
const w1 = await rohan.from('price_items').insert({ label: 'Free paint', unit_minor: 1, currency: 'INR' }).select();
check('tenant cannot insert a price item', denied(w1) || rows(w1).length === 0, JSON.stringify(w1.data));
const w2 = await rohan.from('contacts').insert({ name: 'X', trade: 'plumber', country: 'IN', phone: '+919845001234' }).select();
check('tenant cannot insert a contact', denied(w2) || rows(w2).length === 0);
const w3 = await rohan
  .from('tenancies')
  .insert({ tenant_email: 'a@b.co', address: 'x', country: 'IN', currency: 'INR', deposit_minor: 100 })
  .select();
check('tenant cannot create a tenancy', denied(w3) || rows(w3).length === 0);
const w4 = await rohan.from('tenancies').update({ status: 'REPORT_ISSUED' }).eq('id', rows(tTen)[0]?.id).select();
check('tenant cannot update a tenancy (no update grant)', denied(w4) || rows(w4).length === 0);
const w5 = await rohan.from('issues').insert({ tenancy_id: rows(tTen)[0]?.id, room: 'x', title: 'x', triage: {} }).select();
check('tenant cannot insert an issue directly (goes through /api)', denied(w5) || rows(w5).length === 0);
const w6 = await rohan.from('profiles').update({ role: 'landlord' }).eq('user_id', rohanId).select();
check('tenant cannot change their own role', denied(w6) || rows(w6).length === 0, JSON.stringify(w6.data));
const w7 = await rohan.rpc('bedrock_claim_call', { p_user: rohanId, p_cap: 1000 });
check('tenant cannot call the server-only rpc functions', denied(w7), JSON.stringify(w7.data));
const w8 = await rohan.rpc('reserve_frames', { p_inspection: '44444444-0000-4000-8000-000000000012', p_count: 1, p_max: 60 });
check('tenant cannot reserve frames', denied(w8));

console.log('\n== Support tickets: own rows, own role ==');
const tk = await rohan.from('support_tickets').insert({ role: 'tenant', subject: 'Smoke test', message: 'hello' }).select();
check('tenant can file a ticket as themselves', !denied(tk) && rows(tk).length === 1, JSON.stringify(tk.error));
const tkBad = await rohan.from('support_tickets').insert({ role: 'landlord', subject: 'Smoke test', message: 'hello' }).select();
check('tenant cannot file a ticket claiming the landlord role', denied(tkBad) || rows(tkBad).length === 0);
const own = rows(await rohan.from('support_tickets').select('owner_id'));
check('tenant sees only their own tickets', own.length >= 1 && own.every((t) => t.owner_id === rohanId));
check('another user sees none of them', rows(await jordan.from('support_tickets').select('*')).length === 0);

console.log('\n== Landlord (Ananya) reads her own data, including the assessment ==');
const aTen = await ananya.from('tenancies').select('id');
check('landlord sees her 3 tenancies and no one else\'s', rows(aTen).length === 3, `${rows(aTen).length}`);
const aIssues = await ananya.from('issues').select('id, triage');
check('landlord reads the issues on her tenancies (5)', rows(aIssues).length === 5, `${rows(aIssues).length}`);
check('landlord reads triage.assessment', rows(aIssues).every((i) => i.triage && i.triage.assessment));
check('landlord reads her 4 contacts', rows(await ananya.from('contacts').select('*')).length === 4);
check('landlord reads her 6 price items', rows(await ananya.from('price_items').select('*')).length === 6);
check('landlord reads findings of her tenancies (6)', rows(await ananya.from('findings').select('*')).length === 6);
const upd = await ananya.from('issues').update({ status: 'RESOLVED' }).eq('id', '66666666-0000-4000-8000-000000000001').select();
check('landlord update of an issue changes nothing (no update grant)', denied(upd) || rows(upd).length === 0);
const bad = await ananya.from('findings').update({ status: 'CONFIRMED' }).eq('id', '55555555-0000-4000-8000-000000000003').select();
check('landlord cannot confirm a finding directly (goes through /api)', denied(bad) || rows(bad).length === 0);
const roleChange = await ananya.from('profiles').update({ role: 'tenant' }).eq('user_id', rows(await ananya.from('profiles').select('user_id'))[0]?.user_id).select();
check('landlord cannot change their own role', denied(roleChange) || rows(roleChange).length === 0);

console.log('\n== Landlords are isolated from each other ==');
const vTen = await vikram.from('tenancies').select('id');
check('Vikram sees his 2 tenancies', rows(vTen).length === 2, `${rows(vTen).length}`);
const crossRead = await vikram.from('contacts').select('*').eq('owner_id', rows(await ananya.from('contacts').select('owner_id'))[0]?.owner_id);
check('Vikram cannot read Ananya\'s contacts', rows(crossRead).length === 0);
const crossIssue = await vikram.from('issues').select('id').eq('id', '66666666-0000-4000-8000-000000000001');
check('Vikram cannot read Ananya\'s issues', rows(crossIssue).length === 0);
const crossTenancy = await vikram.from('tenancies').select('id').eq('id', '33333333-0000-4000-8000-000000000001');
check('Vikram cannot read Ananya\'s tenancy', rows(crossTenancy).length === 0);
const spoof = await vikram
  .from('price_items')
  .insert({ owner_id: rows(await ananya.from('price_items').select('owner_id'))[0]?.owner_id, label: 'Spoof', unit_minor: 1, currency: 'INR' })
  .select();
check('Vikram cannot insert a price item as Ananya', denied(spoof) || rows(spoof).length === 0);

console.log('\n== US tenant (Jordan) ==');
const jT = await jordan.from('tenancies').select('currency, state, country');
check('Jordan\'s tenancy is USD / TX / US', rows(jT).length === 1 && rows(jT)[0].currency === 'USD' && rows(jT)[0].state === 'TX' && rows(jT)[0].country === 'US', JSON.stringify(rows(jT)));
check('Jordan reads no issues directly', rows(await jordan.from('issues').select('*')).length === 0);

console.log('\n== Constraints hold even for the landlord ==');
const mix = await ananya
  .from('tenancies')
  .insert({ tenant_email: 'a@b.co', address: 'x', country: 'US', state: 'TX', currency: 'INR', deposit_minor: 100 })
  .select();
check('USD/INR mismatch with the country is refused', denied(mix) || rows(mix).length === 0);
const noState = await ananya
  .from('tenancies')
  .insert({ tenant_email: 'a@b.co', address: 'x', country: 'US', currency: 'USD', deposit_minor: 100 })
  .select();
check('a US tenancy without a state is refused', denied(noState) || rows(noState).length === 0);
const inState = await ananya
  .from('tenancies')
  .insert({ tenant_email: 'a@b.co', address: 'x', country: 'IN', state: 'TX', currency: 'INR', deposit_minor: 100 })
  .select();
check('an Indian tenancy with a state is refused', denied(inState) || rows(inState).length === 0);
const badPhone = await ananya.from('contacts').insert({ name: 'X', trade: 'plumber', country: 'US', phone: '+919845001234' }).select();
check('a +91 phone on a US contact is refused', denied(badPhone) || rows(badPhone).length === 0);

console.log('\n== Signed out (anon) ==');
for (const table of ['profiles', 'tenancies', 'issues', 'findings', 'contacts', 'price_items', 'support_tickets']) {
  const r = await anon.from(table).select('*');
  check(`anon cannot read ${table}`, denied(r) || rows(r).length === 0);
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
