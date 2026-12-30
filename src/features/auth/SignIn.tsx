import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { DemoCard } from '../../components/DemoCard';
import { DEMO_REGION_HOME, type DemoRegion } from '../../domain/actor';
import type { Role } from '../../domain/roles';
import { useRole } from '../../lib/role';
import { isGen3 } from './backendMode';
import { AccountSignIn } from './AccountSignIn';
import { RegionDemoCard } from './RegionDemoCard';

export function SignIn() {
  return isGen3() ? <AccountSignIn /> : <DemoSignIn />;
}

function DemoSignIn() {
  const { signedIn, role, region, signInDemo } = useRole();
  const navigate = useNavigate();
  const location = useLocation();
  const [show, setShow] = useState(false);
  const from = (location.state as { from?: string } | null)?.from;

  if (signedIn) return <Navigate to={from ?? DEMO_REGION_HOME[region][role]} replace />;

  const pick = (r: Role, reg: DemoRegion = 'IN') => {
    signInDemo(r, reg);
    navigate(from ?? DEMO_REGION_HOME[reg][r]);
  };

  return (
    <div className="auth">
      <div className="auth__card card">
        <h1>Sign in</h1>
        <section aria-labelledby="demo-h" className="stack">
          <h2 id="demo-h" className="h-sm">Try a demo account</h2>
          <div className="stack stack--tight">
            <DemoCard role="landlord" onPick={pick} />
            <DemoCard role="tenant" onPick={pick} />
          </div>
          <h3 className="h-sm">United States demo</h3>
          <div className="stack stack--tight">
            <RegionDemoCard role="landlord" region="US" onPick={pick} />
            <RegionDemoCard role="tenant" region="US" onPick={pick} />
          </div>
        </section>
        <div className="divider" role="separator"><span>or sign in</span></div>
        <form className="stack" onSubmit={(e) => e.preventDefault()} aria-describedby="launch-note">
          <div>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" disabled />
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <div className="input-wrap">
              <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" disabled />
              <button
                type="button"
                className="icon-btn input-wrap__btn"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow((v) => !v)}
              >
                {show ? <EyeOff size={20} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={20} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </div>
          </div>
          <button type="submit" className="btn" disabled>Sign in</button>
          <p id="launch-note" className="muted small" style={{ margin: 0 }}>
            Accounts open at launch. Until then, use a demo account above.
          </p>
        </form>
      </div>
    </div>
  );
}
