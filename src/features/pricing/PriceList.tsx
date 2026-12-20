import { AsyncView } from '../../components/AsyncView';
import { api } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useRole } from '../../lib/role';
import { useAsync } from '../../lib/useAsync';

export function PriceList() {
  const { actor } = useRole();
  const { state, retry } = useAsync(() => api.listPriceItems(actor), actor.userId);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">Landlord only</p>
          <h1>Price list</h1>
        </div>
      </div>
      <p className="muted">
        Every deduction is one of these items, so the AI never sets a number. The tenant sees the item and its
        amount on the report.
      </p>
      <AsyncView state={state} retry={retry}>
        {(items) => (
          <div className="card card--flush">
            <table className="ledger-table">
              <caption className="sr-only">Deduction price list</caption>
              <thead><tr><th scope="col">Item</th><th scope="col" className="num">Unit amount{items[0] && items.every((p) => p.currency === items[0]!.currency) ? ` (${items[0].currency})` : ''}</th></tr></thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}><td>{p.label}</td><td className="num">{formatMoney(p.unitCents, p.currency)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AsyncView>
    </div>
  );
}
