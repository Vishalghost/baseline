import { Link, useNavigate } from 'react-router-dom';
import { Camera, Home, ScanSearch, ShieldCheck, UserCheck, Clock, MessageSquareWarning, Sparkles, Wrench } from 'lucide-react';
import { DemoCard } from '../../components/DemoCard';
import { EvidencePair } from '../../components/EvidencePair';
import { IconTile } from '../../components/IconTile';
import { DEMO_REGION_HOME } from '../../domain/actor';
import type { Role } from '../../domain/roles';
import { useRole } from '../../lib/role';

const STEPS = [
  { icon: Camera, title: 'The landlord records', text: 'Walk each room with a phone on day one. Keyframes are chosen on the device; no video leaves it.' },
  { icon: Wrench, title: 'The tenant reports problems', text: 'A leak or a sparking switch? Send a photo from the phone. Auto-triage tells the landlord how urgent it is and who to call.' },
  { icon: ScanSearch, title: 'The landlord compares', text: 'At move-out, slide between before and after for every room. Charges come only from what the baseline shows, and the tenant can dispute any line.' },
] as const;

const TRUST = [
  { icon: ShieldCheck, text: 'No video leaves your phone' },
  { icon: UserCheck, text: 'A person confirms every charge' },
  { icon: Clock, text: 'Photos deleted after 60 days' },
] as const;

export function Landing() {
  const { signInDemo, account } = useRole();
  const navigate = useNavigate();
  const demo = (role: Role) => {
    signInDemo(role, 'IN');
    navigate(DEMO_REGION_HOME.IN[role]);
  };
  return (
    <div className="stack stack--loose">
      <section className="hero" aria-labelledby="pitch">
        <div className="hero__copy">
          <p className="eyebrow">Move-in and move-out evidence for rentals</p>
          <h1 id="pitch">No baseline, no deduction.</h1>
          <p className="lead">
            Baseline is one ledger that landlord and tenant both see. The landlord records the flat on day one
            and compares it at move-out; the tenant reports problems as they happen. The deposit is settled line by line.
          </p>
          <ul className="muted" style={{ margin: 0, paddingLeft: '1.2rem' }} aria-label="Where it works">
            <li>India: rupees, +91 numbers, and a price list in your own amounts.</li>
            <li>United States: dollars, +1 numbers, and your own state on every tenancy.</li>
          </ul>
          {account ? (
            <div className="btn-row">
              <Link className="btn" to="/sign-in">Sign in or create an account</Link>
            </div>
          ) : (
            <>
              <div className="demo-pair">
                <DemoCard role="landlord" onPick={demo} />
                <DemoCard role="tenant" onPick={demo} />
              </div>
              <p className="muted small">
                No signup and no camera needed. Or <Link to="/sign-in">sign in</Link>. A US demo is on the sign-in page.
              </p>
            </>
          )}
        </div>
        <div className="hero__visual" aria-hidden="true">
          <div className="phone">
            <div className="phone__bar"><Home size={14} strokeWidth={1.75} /> Flat 4B · Living room</div>
            <EvidencePair title="North wall" scene="wall" moveInAt="2026-01-04T16:21:10Z" moveOutAt="2026-12-02T18:06:42Z" compact />
            <div className="phone__finding">
              <span className="tile tile--primary tile--md"><Sparkles size={20} strokeWidth={1.75} /></span>
              <div>
                <p className="small muted" style={{ margin: 0 }}>AI suggestion · High confidence</p>
                <p style={{ margin: 0, fontWeight: 600 }}>Scuff, paint missing</p>
              </div>
              <span className="num phone__amount">₹3,500.00</span>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="how-h" className="stack">
        <h2 id="how-h">How it works</h2>
        <div className="grid grid--3">
          {STEPS.map((s, n) => (
            <div className="card" key={s.title}>
              <IconTile icon={s.icon} />
              <h3 className="card__title">{n + 1}. {s.title}</h3>
              <p className="muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="both-h" className="split card">
        <div>
          <h2 id="both-h">Both sides see the same thing</h2>
          <p className="muted">
            Not a landlord tool with a tenant viewer. Same finding, same photos, same number, and the tenant
            has a voice on every line.
          </p>
        </div>
        <div className="split__panes">
          <div className="pane pane--landlord">
            <span className="role-badge role-badge--landlord">Landlord sees</span>
            <p><strong>Wall scuff · ₹3,500.00</strong></p>
            <p className="small">Records the flat, compares before and after, and confirms each charge against the price list.</p>
          </div>
          <div className="pane pane--tenant">
            <span className="role-badge role-badge--tenant">Tenant sees</span>
            <p><strong>Wall scuff · ₹3,500.00</strong></p>
            <p className="small"><MessageSquareWarning size={16} strokeWidth={1.75} aria-hidden="true" /> Reports problems from the phone and can dispute any line with a reason.</p>
          </div>
        </div>
      </section>

      <ul className="trust" aria-label="What we promise">
        {TRUST.map((t) => (
          <li key={t.text}>
            <IconTile icon={t.icon} tone="ok" />
            <span>{t.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
