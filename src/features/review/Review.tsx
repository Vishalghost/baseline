import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, ChevronLeft, Sparkles } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EvidencePair } from '../../components/EvidencePair';
import { api, type Currency, type Finding, type PriceItem, type Tenancy } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';

const VERDICT: Record<Finding['verdict'], { label: string; tone: string }> = {
  DAMAGE: { label: 'AI: damage', tone: 'danger' },
  NORMAL_WEAR: { label: 'AI: normal wear', tone: 'warn' },
  NOT_COMPARABLE: { label: 'AI: not comparable', tone: 'warn' },
};

function confidenceLevel(c: number): { steps: 1 | 2 | 3; word: string } {
  if (c >= 0.8) return { steps: 3, word: 'High' };
  if (c >= 0.6) return { steps: 2, word: 'Medium' };
  return { steps: 1, word: 'Low' };
}

function ConfidenceMeter({ value }: { value: number }) {
  const { steps, word } = confidenceLevel(value);
  return (
    <span className="meter">
      <span className="meter__bars" aria-hidden="true">
        {[1, 2, 3].map((n) => <span key={n} className={n <= steps ? 'on' : ''} />)}
      </span>
      {word} confidence ({Math.round(value * 100)}%)
    </span>
  );
}

interface CardProps {
  f: Finding;
  prices: PriceItem[];
  currency: Currency;
  locked: boolean;
  onChange: (f: Finding) => void;
}

function FindingCard({ f, prices, currency, locked, onChange }: CardProps) {
  const { actor } = useRole();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Every decision goes through the api; the card only displays what the api returns.
  const run = async (action: () => Promise<Finding>) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await action());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const hasPrice = f.priceItemId !== null;
  const v = VERDICT[f.verdict];
  return (
    <li className={`card finding finding--${f.status.toLowerCase()}`}>
      <div className="finding__head">
        <h2>{f.room}: {f.feature}</h2>
        <div className="chip-row">
          <span className={`badge ${f.status === 'CONFIRMED' ? 'badge--ok' : f.status === 'REJECTED' ? 'badge--neutral' : 'badge--warn'}`}>
            {f.status === 'CONFIRMED' && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
            {f.status === 'PENDING' ? 'Needs review' : f.status === 'CONFIRMED' ? 'Confirmed' : 'Rejected'}
          </span>
          {f.disputed && <span className="badge badge--warn">Disputed by tenant</span>}
        </div>
      </div>
      <EvidencePair title={`${f.room} ${f.feature}`} scene={f.scene} moveInAt={f.moveInAt} moveOutAt={f.moveOutAt} showDamage={f.verdict === 'DAMAGE'} market={currency} />
      <div className="ai-note">
        <p className="ai-note__meta">
          <span className="ai-tag"><Sparkles size={14} strokeWidth={1.75} aria-hidden="true" /> AI suggestion</span>
          <span className={`badge badge--${v.tone}`}>{v.label}</span>
          <ConfidenceMeter value={f.confidence} />
        </p>
        <p>{f.reason}</p>
      </div>
      <div className="finding__price">
        <div>
          <label htmlFor={`price-${f.id}`}>Price-list item</label>
          <select
            id={`price-${f.id}`}
            value={f.priceItemId ?? ''}
            disabled={busy || f.disputed || locked}
            onChange={(e) => void run(() => api.setFindingPriceItem(actor, f.id, e.target.value || null))}
          >
            <option value="">None (no deduction)</option>
            {prices.map((p) => (
              <option key={p.id} value={p.id}>{p.label} ({formatMoney(p.unitCents, p.currency)})</option>
            ))}
          </select>
        </div>
        <p className="finding__amount">Amount<span className="amount num">{formatMoney(f.amountCents, currency)}</span></p>
      </div>
      {!locked && !hasPrice && f.status !== 'REJECTED' && (
        <p className="muted small" id={`hint-${f.id}`}>Choose a price-list item to enable Confirm.</p>
      )}
      {!locked && (
        <div className="btn-row">
          <button
            type="button"
            className="btn"
            disabled={busy || !hasPrice || f.status === 'CONFIRMED'}
            aria-describedby={!hasPrice ? `hint-${f.id}` : undefined}
            onClick={() => void run(() => api.confirmFinding(actor, f.id))}
          >
            Confirm
          </button>
          <button
            type="button"
            className="btn btn--quiet"
            disabled={busy || f.disputed || f.status === 'REJECTED'}
            onClick={() => void run(() => api.rejectFinding(actor, f.id))}
          >
            Reject
          </button>
        </div>
      )}
      {error && <p role="alert" className="form-error">{error}</p>}
    </li>
  );
}

interface BodyData {
  findings: Finding[];
  prices: PriceItem[];
  tenancy: Tenancy;
}

/** Holds the working copy of the findings. Freshly loaded data always replaces local edits. */
export function ReviewBody({ data }: { data: BodyData }) {
  const { actor } = useRole();
  const [src, setSrc] = useState(data);
  const [findings, setFindings] = useState(data.findings);
  const [status, setStatus] = useState(data.tenancy.status);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (src !== data) {
    setSrc(data);
    setFindings(data.findings);
    setStatus(data.tenancy.status);
    setError(null);
  }

  const { currency } = data.tenancy;
  // Prices are never converted, so only items in this tenancy's currency can be charged.
  const prices = data.prices.filter((p) => p.currency === currency);
  const locked = status === 'REPORT_ISSUED';
  const pending = findings.filter((f) => f.status === 'PENDING').length;
  const reviewed = findings.length - pending;
  const total = findings.filter((f) => f.status === 'CONFIRMED').reduce((s, f) => s + f.amountCents, 0);
  const pct = findings.length === 0 ? 100 : Math.round((reviewed / findings.length) * 100);

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      const t = await api.issueReport(actor, data.tenancy.id);
      setStatus(t.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const onChange = (n: Finding) => setFindings((all) => all.map((x) => (x.id === n.id ? n : x)));
  const comparable = findings.filter((f) => f.verdict !== 'NOT_COMPARABLE');
  const noBaseline = findings.filter((f) => f.verdict === 'NOT_COMPARABLE');
  const renderCards = (list: Finding[]) =>
    list.map((f) => (
      <FindingCard key={f.id} f={f} prices={prices} currency={currency} locked={locked} onChange={onChange} />
    ));

  return (
    <>
      <div className="sticky-bar">
        <div className="sticky-bar__row">
          <div className="sticky-bar__progress">
            <p className="sticky-bar__label">{reviewed} of {findings.length} reviewed</p>
            <div className="progress" role="progressbar" aria-label="Findings reviewed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
          <p className="sticky-bar__total">
            <span className="small muted">Running total</span>
            <span className="num">{formatMoney(total, currency)}</span>
          </p>
          {locked ? (
            <p role="status" className="sticky-bar__locked">Report issued — changes are locked</p>
          ) : (
            <button type="button" className="btn" disabled={busy || pending > 0} aria-describedby="issue-hint" onClick={() => void issue()}>
              Issue report
            </button>
          )}
        </div>
        {!locked && (
          <p className="muted small" id="issue-hint">
            {pending > 0
              ? `Confirm or reject the ${pending} remaining ${pending === 1 ? 'item' : 'items'} to issue the report.`
              : 'Issuing sends the confirmed items to the tenant and locks the review.'}
          </p>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      <ul className="list">{renderCards(comparable)}</ul>
      {noBaseline.length > 0 && (
        <section aria-labelledby="nobase" className="stack">
          <h2 id="nobase" className="h-sm">No baseline: nothing can be charged here</h2>
          <p className="muted small">Without move-in evidence for this spot, Baseline cannot support a deduction.</p>
          <ul className="list">{renderCards(noBaseline)}</ul>
        </section>
      )}
    </>
  );
}

export function Review() {
  const { id = '' } = useParams();
  const { actor } = useRole();
  const { state, retry } = useLive(async () => {
    const [findings, prices, tenancy] = await Promise.all([
      api.listFindings(actor, id),
      api.listPriceItems(actor),
      api.getTenancy(actor, id),
    ]);
    return { findings, prices, tenancy };
  }, `${id}:${actor.userId}`);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">Landlord only</p>
          <h1>Review findings</h1>
        </div>
        <Link className="back-link" to={`/tenancies/${id}`}><ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" /> Back to tenancy</Link>
      </div>
      <p className="muted">AI suggests, you decide. Nothing reaches the tenant until you confirm it and issue the report.</p>
      <AsyncView state={state} retry={retry}>
        {(data) => <ReviewBody data={data} />}
      </AsyncView>
    </div>
  );
}
