import { useState } from 'react';
import { Download, Printer, TriangleAlert } from 'lucide-react';
import { agreementFileName, type AgreementDraft } from '../../lib/agreement';
import { CHECKED_ON, DRAFT_BANNER, FEDERAL_LEAD_NOTE, STATE_NOTES_RULE } from '../../lib/agreementClauses';
import { downloadText } from './download';

/** The finished draft: printable on paper, downloadable as .txt. The page chrome around it is hidden when printing. */
export function AgreementDocument({ draft }: { draft: AgreementDraft }) {
  const [error, setError] = useState<string | null>(null);
  const download = () => {
    setError(null);
    try {
      downloadText(agreementFileName(draft), draft.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the file.');
    }
  };
  const { stampSource } = draft;
  return (
    <section aria-labelledby="draft-title" className="stack">
      <div className="btn-row no-print">
        <button type="button" className="btn" onClick={() => window.print()}>
          <Printer size={16} strokeWidth={1.75} aria-hidden="true" /> Print
        </button>
        <button type="button" className="btn btn--secondary" onClick={download}>
          <Download size={16} strokeWidth={1.75} aria-hidden="true" /> Download .txt
        </button>
      </div>
      {error && <p role="alert" className="form-error no-print">{error}</p>}
      <article className="card agreement-doc">
        <p className="agreement-doc__header" data-testid="draft-header">{draft.header}</p>
        <h2 id="draft-title" className="agreement-doc__title">{draft.title}</h2>
        <p className="muted small no-print">{DRAFT_BANNER}</p>
        <ol className="agreement-doc__clauses">
          {draft.clauses.map((c) => (
            <li key={c.id} className="agreement-clause" data-clause={c.id}>
              <h3>{c.heading}</h3>
              <p>{c.text}</p>
              {c.mtaTag && <p className="tag tag--mta">{c.mtaTag}</p>}
              <p className="agreement-clause__source small muted">Source: {c.source}</p>
            </li>
          ))}
        </ol>
        {draft.fixturesAnnex && (
          <div className="agreement-clause">
            <h3>{draft.fixturesAnnex.title}</h3>
            <p>{draft.fixturesAnnex.text}</p>
          </div>
        )}
        <div className="agreement-clause" data-testid="move-in-annex">
          <h3>{draft.moveInAnnex.title}</h3>
          <p>{draft.moveInAnnex.text}</p>
        </div>
      </article>

      {/* Printed too, so paper carries the same content as the .txt. */}
      <div className="stack agreement-extras">
        {draft.warnings.length > 0 && (
          <div className="card stack stack--tight" role="note">
            <h3 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" /> Before you sign</h3>
            <ul>{draft.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}
        <section aria-labelledby="after-signing" className="card stack stack--tight">
          <h2 id="after-signing">After signing: checklist</h2>
          <p className="muted small">General information with its sources. Last checked {CHECKED_ON}. Confirm each step with the official source before you rely on it.</p>
          <ol className="checklist">
            {draft.checklist.map((s) => (
              <li key={s.id}>
                <p style={{ margin: 0 }}>{s.step}</p>
                <p className="small muted" style={{ margin: 0 }}>
                  {s.id} · Source: {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.source}</a> : s.source}
                </p>
              </li>
            ))}
          </ol>
          {draft.country === 'IN' && (
            <p className="small" data-testid="fees-note">
              <strong>{draft.feesNote}</strong>
              {stampSource && <> Source: <a href={stampSource.url} target="_blank" rel="noopener noreferrer">{stampSource.label}</a>.</>}
            </p>
          )}
        </section>
        {draft.stateNote && (
          <section aria-labelledby="state-notes" className="card stack stack--tight">
            <h2 id="state-notes">State notes: {draft.stateNote.name}</h2>
            <p>{draft.stateNote.notes}</p>
            <p><strong>Attach or copy from the official source:</strong> {draft.stateNote.attach}</p>
            <p><strong>Check locally:</strong> {draft.stateNote.check}</p>
            <p className="small muted">{FEDERAL_LEAD_NOTE} {STATE_NOTES_RULE}</p>
          </section>
        )}
      </div>

      <div className="card agreement-doc__after">
        <p className="small">{draft.signingNote}</p>
        <p className="small muted">{draft.legend}</p>
        <p className="small muted">Facts last checked {CHECKED_ON}.</p>
        <p className="small">{draft.disclaimer}</p>
        <p className="agreement-doc__header agreement-doc__header--end">{draft.header}</p>
      </div>
    </section>
  );
}
