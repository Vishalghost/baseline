import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, FilePen } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { api, type Tenancy } from '../../lib/api';
import {
  NC_MESSAGE, NOT_SUPPORTED_YET, FIELD_RULES, buildAgreement, depositAboveSuggestion, initialInput, requiredFields, suggestedDeposit,
  supportStatus, isMtaValue, looksLikeEmail,
  type AgreementDraft, type AgreementInput, type FieldErrors, type IndiaKind, type Pre1978,
} from '../../lib/agreement';
import {
  DISCLAIMER_LONG_IN, DISCLAIMER_LONG_US, DRAFT_BANNER, DRAFT_SHORT, INDIA_CLAUSES, INDIA_STATES, MTA_DEPOSIT_MONTHS, MTA_TAG,
  OPTIONAL_CLAUSE_IDS, STATE_NOTES, SIGNING_NOTE, SUPPORTED_US_STATES, US_CLAUSES, type OptionalClauseId, type PlaceholderKey,
} from '../../lib/agreementClauses';
import { US_STATES } from '../../lib/region';
import { useRole } from '../../lib/role';
import { useAsync } from '../../lib/useAsync';
import { AgreementDocument } from './AgreementDocument';

type FieldKey = keyof typeof FIELD_RULES;

export function AgreementBuilder() {
  const { id = '' } = useParams();
  return <BuilderLoader key={id} id={id} />;
}

function BuilderLoader({ id }: { id: string }) {
  const { actor } = useRole();
  const { state, retry } = useAsync(() => api.getTenancy(actor, id), `${id}:${actor.userId}`);
  return <AsyncView state={state} retry={retry}>{(t) => <Builder tenancy={t} />}</AsyncView>;
}

const GROUPS: readonly { title: string; keys: readonly FieldKey[] }[] = [
  { title: 'Parties and property', keys: ['agreement_date', 'city', 'landlord_name', 'landlord_address', 'tenant_name', 'tenant_address', 'property_address', 'occupant_names', 'owner_name', 'owner_address', 'agent_name', 'agent_address'] },
  { title: 'Term and rent', keys: ['start_date', 'end_date', 'rent_amount', 'rent_due_day', 'payment_mode', 'escalation_percent', 'notice_days'] },
  { title: 'Deposit, charges and upkeep', keys: ['deposit_amount', 'entry_notice_hours', 'other_tenant_charges', 'landlord_charges', 'landlord_repairs', 'tenant_repairs', 'tenant_utilities', 'landlord_utilities', 'pet_policy', 'smoking_policy', 'cost_bearer'] },
  { title: 'Move-in report', keys: ['inspection_date', 'inspection_report_id'] },
];

/** Fields that belong to a switch-on clause; shown under that clause's toggle, not in a group. */
const OPTIONAL_FIELDS: Record<OptionalClauseId, readonly FieldKey[]> = {
  A16: ['lock_in_months'], A18: ['overstay_daily_charge'], B5: ['grace_days', 'late_fee'], B16: ['early_termination_fee'],
};

const HINTS: Partial<Record<FieldKey, string>> = {
  owner_name: 'Leave blank if the owner is the Landlord.',
  owner_address: 'Leave blank if the owner is the Landlord.',
  agent_name: 'Leave blank if the Landlord manages the home.',
  agent_address: 'Leave blank if the Landlord manages the home.',
  inspection_date: 'Leave blank if the walkthrough is not recorded yet.',
  inspection_report_id: 'Leave blank if the walkthrough is not recorded yet.',
  notice_days: 'You choose this. Baseline does not suggest a number.',
  escalation_percent: 'You choose this figure.',
  occupant_names: "For example: Rohan Mehta and one family member, or 'no other occupants'.",
};

function Builder({ tenancy }: { tenancy: Tenancy }) {
  const { profile } = useRole();
  const [input, setInput] = useState<AgreementInput>(() => initialInput(tenancy, profile.name));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [draft, setDraft] = useState<AgreementDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [depositTouched, setDepositTouched] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const india = input.country === 'IN';
  // With no deposit on the tenancy, the India field follows two months' rent until the landlord sets it.
  const followsRent = india && tenancy.depositCents <= 0 && !depositTouched;
  const status = supportStatus(input.country, input.state);
  const need = new Set<FieldKey>(requiredFields(input));

  // After a failed Generate, take the landlord to the first field that needs fixing.
  useEffect(() => {
    if (Object.keys(errors).length > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const setValue = (k: PlaceholderKey, v: string) => {
    if (k === 'deposit_amount') setDepositTouched(true);
    setInput((p) => {
      const values = { ...p.values, [k]: v };
      if (k === 'rent_amount' && followsRent) values.deposit_amount = suggestedDeposit(v) ?? '';
      return { ...p, values };
    });
    setDraft(null);
  };
  const applySuggestedDeposit = (v: string) => {
    setValue('deposit_amount', v);
    setInput((p) => ({ ...p, depositIsOwn: false }));
  };
  const patch = (p: Partial<AgreementInput>) => {
    setInput((prev) => ({ ...prev, ...p }));
    setDraft(null);
  };
  const toggle = (id: OptionalClauseId, on: boolean) => patch({ optional: { ...input.optional, [id]: on } });

  const generate = () => {
    setFormError(null);
    // A US property is always judged by the tenancy's own state, never by anything picked on this page.
    const r = buildAgreement(india ? input : { ...input, state: tenancy.state ?? '' });
    if (r.ok) {
      setErrors({});
      setDraft(r.draft);
      return;
    }
    setDraft(null);
    setErrors(r.errors);
    setFormError(r.message);
  };

  const field = (k: FieldKey) => {
    if (!need.has(k)) return null;
    const rule = FIELD_RULES[k];
    const id = `ag-${k}`;
    const err = errors[k];
    const value = input.values[k] ?? '';
    const onChange = (e: ChangeEvent<HTMLInputElement>) => setValue(k, e.target.value);
    const hint = k === 'tenant_name' && looksLikeEmail(tenancy.tenantName)
      ? 'The tenant has not joined yet. Type their legal name.'
      : HINTS[k];
    const mta = (k === 'deposit_amount' || k === 'entry_notice_hours') && isMtaValue(input, k);
    const dateError = k === 'start_date' || k === 'end_date' ? errors.dates : undefined;
    const describedBy = [err ? `${id}-err` : hint || mta ? `${id}-hint` : null, dateError ? 'ag-dates-err' : null].filter(Boolean).join(' ');
    const suggestion = k === 'deposit_amount' && india ? suggestedDeposit(input.values.rent_amount) : null;
    const above = k === 'deposit_amount' && india && depositAboveSuggestion(input.values.rent_amount, value);
    return (
      <div key={k}>
        <label htmlFor={id}>{rule.label}</label>
        <input
          id={id} value={value} onChange={onChange}
          type={rule.kind === 'date' ? 'date' : 'text'}
          inputMode={rule.kind === 'money' || rule.kind === 'percent' ? 'decimal' : rule.kind === 'int' ? 'numeric' : undefined}
          aria-invalid={err || dateError ? true : undefined} aria-describedby={describedBy || undefined}
        />
        {(hint || mta) && (
          <p id={`${id}-hint`} className="small muted" style={{ margin: '4px 0 0' }}>
            {mta && <span className="tag tag--mta">{MTA_TAG}</span>}
            {mta && hint ? ' ' : ''}{hint}
          </p>
        )}
        {k === 'deposit_amount' && india && (
          <p className="small muted" style={{ margin: '4px 0 0' }}>
            {above && <>This is more than {MTA_DEPOSIT_MONTHS} months' rent. That is a suggestion, not a limit, and it may not apply in your state. </>}
            {suggestion && value !== suggestion && (
              <button type="button" className="link-btn link-btn--plain" onClick={() => applySuggestedDeposit(suggestion)}>
                Use {MTA_DEPOSIT_MONTHS} months' rent
              </button>
            )}
          </p>
        )}
        {err && <p id={`${id}-err`} className="form-error">{err}</p>}
        {k === 'end_date' && errors.dates && <p id="ag-dates-err" className="form-error">{errors.dates}</p>}
      </div>
    );
  };

  const stateOptions = india
    ? INDIA_STATES.map((s) => ({ value: s, label: s }))
    : US_STATES.filter((s) => s.code === tenancy.state).map((s) => ({
        value: s.code,
        label: `${s.name}${(SUPPORTED_US_STATES as readonly string[]).includes(s.code) ? '' : s.code === 'NC' ? ' (not available)' : ' (not supported yet)'}`,
      }));
  const optionalClauses = [...INDIA_CLAUSES, ...US_CLAUSES].filter((c) => c.optional && OPTIONAL_CLAUSE_IDS.includes(c.id as OptionalClauseId) && (india ? c.id.startsWith('A') : c.id.startsWith('B')));
  const ncNote = status === 'blocked' ? STATE_NOTES.NC : null;

  return (
    <div className="stack">
      <Link to={`/tenancies/${tenancy.id}`} className="back-link no-print"><ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" /> {tenancy.address}</Link>
      <div className="page-head no-print">
        <div>
          <p className="eyebrow">Rental agreement</p>
          <h1>Draft rental agreement</h1>
          <p className="muted">A clear written agreement and a move-in record. Built from the details you enter.</p>
        </div>
      </div>
      <div className="card draft-banner no-print" role="note">
        <FilePen size={20} strokeWidth={1.75} aria-hidden="true" />
        <div>
          <p style={{ margin: 0 }}><strong>{DRAFT_BANNER}</strong> Not legal advice.</p>
          <p className="small muted" style={{ margin: 0 }}>{SIGNING_NOTE}</p>
        </div>
      </div>

      <form ref={formRef} className="stack no-print agreement-form" onSubmit={(e) => { e.preventDefault(); generate(); }} noValidate aria-label="Agreement details">
        <section className="card stack" aria-labelledby="ag-place">
          <h2 id="ag-place">Where and what kind</h2>
          <div>
            <label htmlFor="ag-state">{india ? 'State' : 'US state'}</label>
            <select
              id="ag-state" value={input.state} disabled={!india}
              onChange={(e) => patch({ state: e.target.value, indiaKind: e.target.value === 'Maharashtra' ? 'LEAVE_AND_LICENCE' : input.indiaKind })}
              aria-invalid={status !== 'supported' ? true : undefined}
            >
              {(india || stateOptions.length === 0) && <option value="">{india ? 'Choose a state' : 'No state on record'}</option>}
              {stateOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {!india && <p className="small muted">Taken from the property's record.</p>}
            {india && !input.state && <p className="small muted">Choose where the property is. We could not tell from the address.</p>}
            {input.state && status === 'unsupported' && <p role="alert" className="form-error">{NOT_SUPPORTED_YET}</p>}
            {status === 'blocked' && <p role="alert" className="form-error">{NC_MESSAGE}</p>}
            {errors.state && status === 'supported' && <p className="form-error">{errors.state}</p>}
          </div>
          {ncNote && (
            <div className="card stack stack--tight" aria-label="North Carolina notes">
              <h3>State notes: {ncNote.name}</h3>
              <p>{ncNote.notes}</p>
              <p><strong>Check locally:</strong> {ncNote.check}</p>
            </div>
          )}
          {india ? (
            <div>
              <label htmlFor="ag-kind">Type of agreement</label>
              <select id="ag-kind" value={input.indiaKind} onChange={(e) => patch({ indiaKind: e.target.value as IndiaKind })}>
                <option value="RENT_AGREEMENT">Rent agreement</option>
                <option value="LEAVE_AND_LICENCE">Leave and licence</option>
              </select>
              <p className="small muted">Leave and licence uses Licensor and Licensee wording. The name of the document does not decide how a court treats it. Ask your lawyer which fits.</p>
            </div>
          ) : (
            <div>
              <label htmlFor="ag-lead">Was the home built before 1978?</label>
              <select id="ag-lead" value={input.builtBefore1978} onChange={(e) => patch({ builtBefore1978: e.target.value as Pre1978 })}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
                <option value="unknown">I don't know</option>
              </select>
              <p className="small muted">A "don't know" answer is treated as yes, and the lead-based paint clause is included.</p>
            </div>
          )}
        </section>

        {status === 'supported' && (
          <>
            {GROUPS.map((g) => {
              const shown = g.keys.map(field).filter(Boolean);
              return shown.length === 0 ? null : (
                <section key={g.title} className="card stack" aria-label={g.title}>
                  <h2>{g.title}</h2>
                  <div className="form-grid">{shown}</div>
                </section>
              );
            })}
            <section className="card stack" aria-labelledby="ag-optional">
              <h2 id="ag-optional">Optional clauses</h2>
              <p className="muted small">Off unless you switch them on. You choose every one of them yourself.</p>
              {optionalClauses.map((c) => {
                const id = c.id as OptionalClauseId;
                const on = !!input.optional[id];
                return (
                  <div key={c.id} className="stack stack--tight">
                    <label className="check" htmlFor={`ag-opt-${c.id}`}>
                      <input id={`ag-opt-${c.id}`} type="checkbox" checked={on} onChange={(e) => toggle(id, e.target.checked)} />
                      <span>{c.heading.replace(' (optional)', '')}</span>
                    </label>
                    <p className="small muted" style={{ margin: 0 }}>{c.note}</p>
                    {on && <div className="form-grid">{OPTIONAL_FIELDS[id].filter((k) => need.has(k)).map(field)}</div>}
                  </div>
                );
              })}
            </section>
            {formError && <p role="alert" className="form-error">{formError}</p>}
          </>
        )}

        <div className="stack stack--tight">
          <p className="small" style={{ margin: 0 }}><strong>{DRAFT_SHORT}</strong></p>
          <div className="btn-row">
            <button type="submit" className="btn btn--lg" disabled={status !== 'supported'}>Generate draft</button>
          </div>
        </div>
        <p className="small muted">{india ? DISCLAIMER_LONG_IN : DISCLAIMER_LONG_US}</p>
      </form>

      {draft && <AgreementDocument draft={draft} />}
    </div>
  );
}
