import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, FileText, MessageSquareWarning } from 'lucide-react';
import { AsyncView } from '../../components/AsyncView';
import { EmptyState } from '../../components/EmptyState';
import { EvidencePair } from '../../components/EvidencePair';
import { api, type Currency, type ReportData, type ReportItem } from '../../lib/api';
import { formatDate, formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useLive } from '../../lib/useLive';

const VERDICT = {
  DAMAGE: 'damage',
  NORMAL_WEAR: 'normal wear',
  NOT_COMPARABLE: 'not comparable',
} as const;

function ReportCard({ item, currency, canDispute, onChange }: { item: ReportItem; currency: Currency; canDispute: boolean; onChange: (i: ReportItem) => void }) {
  const { actor } = useRole();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = `${item.room} ${item.feature}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChange(await api.disputeFinding(actor, item.id, reason));
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="card">
      <div className="finding__head">
        <h2>{item.room}: {item.feature}</h2>
        {item.disputed && <span className="badge badge--warn">Disputed</span>}
      </div>
      <EvidencePair title={name} scene={item.scene} moveInAt={item.moveInAt} moveOutAt={item.moveOutAt} market={currency} />
      <p className="charge-line">
        {item.priceLabel} · Charge: <span className="amount num">{formatMoney(item.amountCents, currency)}</span>
      </p>
      {item.disputed && (
        <>
          {item.disputeReason && (
            <div className="bubble bubble--tenant">
              <span className="role-badge role-badge--tenant">Tenant</span>
              <p>Dispute reason: {item.disputeReason}</p>
            </div>
          )}
          {item.aiOriginal && (
            <details>
              <summary>
                Show AI&apos;s original suggestion{' '}
                <span className="sr-only">for {name}</span>
              </summary>
              <p>
                <strong>AI: {VERDICT[item.aiOriginal.verdict]}</strong>{' '}
                <span className="muted">({Math.round(item.aiOriginal.confidence * 100)}% confidence)</span>
                <br />{item.aiOriginal.reason}
              </p>
              <p className="muted small">A suggestion only. The landlord confirmed this charge.</p>
            </details>
          )}
        </>
      )}
      {canDispute && (
        <>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={item.disputed || open}
            onClick={() => setOpen(true)}
          >
            <MessageSquareWarning size={16} strokeWidth={1.75} aria-hidden="true" />
            Dispute{' '}
            <span className="sr-only">{name}</span>
          </button>
          {open && (
            <form className="stack dispute-form" onSubmit={(e) => void submit(e)}>
              <div>
                <label htmlFor={`reason-${item.id}`}>Why do you dispute this charge?</label>
                <textarea
                  id={`reason-${item.id}`}
                  required
                  maxLength={1000}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <div className="btn-row">
                <button type="submit" className="btn" disabled={busy}>
                  Submit dispute{' '}
                  <span className="sr-only">for {name}</span>
                </button>
                <button type="button" className="btn btn--secondary" onClick={() => setOpen(false)}>Cancel</button>
              </div>
              {error && <p role="alert" className="form-error">{error}</p>}
            </form>
          )}
        </>
      )}
    </li>
  );
}

export function Report() {
  const { id = '' } = useParams();
  // Keyed so local state (updated items) starts fresh when :id changes.
  return <ReportView key={id} id={id} />;
}

function ReportView({ id }: { id: string }) {
  const { actor } = useRole();
  const { state, retry } = useLive(() => api.getReport(actor, id), `${id}:${actor.userId}`);
  return (
    <div className="stack">
      <AsyncView state={state} retry={retry}>
        {(report) => {
          if (!report) {
            return <EmptyState title="No report yet" description="The landlord has not issued a report for this tenancy." />;
          }
          return <ReportBody report={report} id={id} />;
        }}
      </AsyncView>
    </div>
  );
}

/** Local dispute overrides live here and are dropped whenever freshly loaded report data arrives. */
export function ReportBody({ report, id }: { report: ReportData; id: string }) {
  const { actor } = useRole();
  const [src, setSrc] = useState(report);
  const [updated, setUpdated] = useState<Record<string, ReportItem>>({});
  if (src !== report) {
    setSrc(report);
    setUpdated({});
  }
  const items = report.items.map((i) => updated[i.id] ?? i);
  const { currency } = report;
  // A dispute does not cancel a deduction: the landlord still withholds it until it is
  // resolved, so the total is what is actually withheld and disputed sums are called out.
  const held = items.filter((i) => i.disputed).reduce((s, i) => s + i.amountCents, 0);
  const total = items.reduce((s, i) => s + i.amountCents, 0);
  const refund = Math.max(0, report.depositCents - total);
  const shortfall = Math.max(0, total - report.depositCents);
  const money = (n: number) => formatMoney(n, currency);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Issued {formatDate(report.issuedAt, currency)}</p>
          <h1>Move-out report</h1>
        </div>
        <Link className="back-link" to={`/tenancies/${id}`}><ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" /> Back to tenancy</Link>
      </div>
      <section className="card figures-card" aria-labelledby="fig-h">
        <h2 id="fig-h" className="sr-only">Deposit summary</h2>
        <div className="figures">
          <div className="figure">
            <span className="figure__label">Deposit held</span>
            <span className="figure__value num">{money(report.depositCents)}</span>
          </div>
          <span className="figure__op" aria-hidden="true">−</span>
          <div className="figure figure--danger">
            <span className="figure__label">Deductions</span>
            <span className="figure__value num">{money(total)}</span>
          </div>
          <span className="figure__op" aria-hidden="true">=</span>
          <div className="figure figure--ok">
            <span className="figure__label">Refund due</span>
            <span className="figure__value num">{money(refund)}</span>
          </div>
        </div>
        {shortfall > 0 && (
          <p className="muted small" style={{ margin: 0 }}>Deductions exceed the deposit by {money(shortfall)}</p>
        )}
        {held > 0 && (
          <p className="muted small" style={{ margin: 0 }}>
            {money(held)} of the deductions is disputed and still withheld until it is resolved.
          </p>
        )}
      </section>
      {items.length === 0 ? (
        <EmptyState icon={FileText} title="No deductions" description="The landlord confirmed no charges, so the full deposit is due back." />
      ) : (
        <ul className="list">
          {items.map((i) => (
            <ReportCard
              key={i.id}
              item={i}
              currency={currency}
              canDispute={actor.role === 'tenant'}
              onChange={(n) => setUpdated((u) => ({ ...u, [n.id]: n }))}
            />
          ))}
        </ul>
      )}
      <section className="card card--flush" aria-labelledby="sum">
        <h2 id="sum" className="card__pad">Itemised total</h2>
        <table className="ledger-table">
          <caption className="sr-only">Deductions</caption>
          <thead><tr><th scope="col">Item</th><th scope="col" className="num">Amount</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.room}: {i.feature}{i.disputed && <span className="badge badge--warn">Disputed</span>}</td>
                <td className="num">{money(i.amountCents)}</td>
              </tr>
            ))}
            <tr className="total-row"><td>Total deductions</td><td className="num">{money(total)}</td></tr>
            {held > 0 && (
              <tr><td>Of which disputed by tenant</td><td className="num">{money(held)}</td></tr>
            )}
            <tr><td>Deposit</td><td className="num">{money(report.depositCents)}</td></tr>
            <tr className="balance-row"><td>Balance to tenant</td><td className="num">{money(refund)}</td></tr>
            {shortfall > 0 && (
              <tr><td colSpan={2}>Deductions exceed the deposit by {money(shortfall)}</td></tr>
            )}
          </tbody>
        </table>
        {held > 0 && (
          <p className="muted small card__pad">
            Disputed charges are still withheld until resolved. If they are dropped, the balance rises by up to {money(held)}.
          </p>
        )}
      </section>
    </>
  );
}
