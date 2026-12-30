import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { RequireRole } from './components/RequireRole';
import { isGen3 } from './features/auth/backendMode';
import { CompleteProfile } from './features/auth/CompleteProfile';
import { SignIn } from './features/auth/SignIn';
import { Capture } from './features/inspection/Capture';
import { Compare } from './features/compare/Compare';
import { Contacts, IssueDetail, IssueList, ReportIssue } from './features/issues/Issues';
import { Landing } from './features/landing/Landing';
import { NotFound } from './features/NotFound';
import { PriceList } from './features/pricing/PriceList';
import { Report } from './features/report/Report';
import { Review } from './features/review/Review';
import { AgreementBuilder } from './features/agreements/AgreementBuilder';
import { Emergency } from './features/emergency/Emergency';
import { Help } from './features/help/Help';
import { Dashboard } from './features/tenancy/Dashboard';
import { TenancyDetail } from './features/tenancy/TenancyDetail';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Landing />} />
        <Route path="sign-in" element={<SignIn />} />
        {isGen3() && <Route path="complete-profile" element={<CompleteProfile />} />}
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="tenancies/:id" element={<TenancyDetail />} />
          <Route
            path="tenancies/:id/capture"
            element={
              <RequireRole role="landlord" title="Record a walkthrough" backTo="/dashboard">
                <Capture />
              </RequireRole>
            }
          />
          <Route
            path="tenancies/:id/compare"
            element={
              <RequireRole role="landlord" title="Before and after" backTo="/dashboard">
                <Compare />
              </RequireRole>
            }
          />
          <Route
            path="tenancies/:id/issues/new"
            element={
              <RequireRole role="tenant" title="Report a problem" backTo="/dashboard">
                <ReportIssue />
              </RequireRole>
            }
          />
          <Route path="issues" element={<IssueList />} />
          <Route path="issues/:issueId" element={<IssueDetail />} />
          <Route
            path="contacts"
            element={
              <RequireRole role="landlord" title="Service contacts">
                <Contacts />
              </RequireRole>
            }
          />
          <Route
            path="tenancies/:id/review"
            element={
              <RequireRole role="landlord" title="Review findings" backTo="/dashboard">
                <Review />
              </RequireRole>
            }
          />
          <Route path="tenancies/:id/report" element={<Report />} />
          <Route
            path="tenancies/:id/agreement"
            element={
              <RequireRole role="landlord" title="Draft rental agreement" backTo="/dashboard">
                <AgreementBuilder />
              </RequireRole>
            }
          />
          <Route
            path="emergency"
            element={
              <RequireRole role="tenant" title="Emergency contacts">
                <Emergency />
              </RequireRole>
            }
          />
          <Route path="help" element={<Help />} />
          <Route
            path="price-list"
            element={
              <RequireRole role="landlord" title="Price list">
                <PriceList />
              </RequireRole>
            }
          />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
