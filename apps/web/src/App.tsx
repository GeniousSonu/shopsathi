import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from './components/AppShell';
import { initAppUpdates } from './lib/appUpdate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { SignupPage } from './features/auth/SignupPage';
import { OnboardingPage } from './features/auth/OnboardingPage';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { VerifyEmailPage } from './features/auth/VerifyEmailPage';
import { AccountPage } from './features/account/AccountPage';
import { accountRepo } from './data/repos/accountRepo';
import type { LocalSession } from './lib/db';
import { BillPage } from './features/billing/BillPage';
import { BusinessesPage } from './features/businesses/BusinessesPage';
import { CustomerDetailPage } from './features/customers/CustomerDetailPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { ItemsPage } from './features/items/ItemsPage';
import { CategoriesPage } from './features/items/CategoriesPage';
import { ProductDetailPage } from './features/items/ProductDetailPage';
import { ProductFormPage } from './features/items/ProductFormPage';
import { LabelsPage } from './features/labels/LabelsPage';
import { MorePage } from './features/more/MorePage';
import { PublicBillPage } from './features/receipt/PublicBillPage';
import { PlatformAdminPage } from './features/admin/PlatformAdminPage';
import { ReturnsPage } from './features/returns/ReturnsPage';
import { BillsPage } from './features/bills/BillsPage';
import { BillDetailPage } from './features/bills/BillDetailPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { StaffPage } from './features/staff/StaffPage';
import { StockPage } from './features/stock/StockPage';
import { DiagnosticsPage } from './features/sync/DiagnosticsPage';
import { SyncStatusPage } from './features/sync/SyncStatusPage';
import { HomePage } from './pages/HomePage';
import { OfflinePage } from './pages/OfflinePage';

const ReportsPage = lazy(() =>
  import('./features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);

/** Where a signed-in user lands from /login or /signup. */
function homeFor(session: LocalSession): string {
  if (accountRepo.getPendingEmail()) return '/verify-email';
  return session.onboardingCompleted ? '/bill' : '/onboarding';
}

function AppRoutes() {
  const { session, loading } = useAuth();
  const { t } = useTranslation();

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-body text-ink-2">
        {t('app.loading')}
      </div>
    );
  }

  return (
    // Keyed by shop: switching shops starts every screen fresh (an open cart must never
    // carry over to another shop), while other session refreshes keep the page mounted.
    <Routes key={session?.activeBusinessId ?? 'signed-out'}>
      <Route path="/b/:token" element={<PublicBillPage />} />
      <Route path="/platform" element={<PlatformAdminPage />} />
      <Route element={<AppShell />}>
        <Route path="/offline" element={<OfflinePage />} />
        <Route
          path="/login"
          element={session ? <Navigate to={homeFor(session)} replace /> : <LoginPage />}
        />
        <Route
          path="/signup"
          element={session ? <Navigate to={homeFor(session)} replace /> : <SignupPage />}
        />
        <Route
          path="/onboarding"
          element={
            !session ? (
              <Navigate to="/login" replace />
            ) : session.onboardingCompleted ? (
              <Navigate to="/bill" replace />
            ) : (
              <OnboardingPage />
            )
          }
        />
        <Route
          path="/verify-email"
          element={session ? <VerifyEmailPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/forgot-password"
          element={session ? <Navigate to="/bill" replace /> : <ForgotPasswordPage />}
        />
        <Route
          path="/account/*"
          element={session ? <AccountPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/bill" element={session ? <BillPage /> : <Navigate to="/login" replace />} />
        <Route path="/items" element={session ? <ItemsPage /> : <Navigate to="/login" replace />} />
        <Route
          path="/categories"
          element={session ? <CategoriesPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/items/new"
          element={session ? <ProductFormPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/items/:productId"
          element={session ? <ProductDetailPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/stock" element={session ? <StockPage /> : <Navigate to="/login" replace />} />
        <Route
          path="/customers"
          element={session ? <CustomersPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/customers/:id"
          element={session ? <CustomerDetailPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/more" element={session ? <MorePage /> : <Navigate to="/login" replace />} />
        <Route
          path="/returns"
          element={session ? <ReturnsPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/bills" element={session ? <BillsPage /> : <Navigate to="/login" replace />} />
        <Route
          path="/bills/:billId"
          element={session ? <BillDetailPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/labels"
          element={session ? <LabelsPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/staff"
          element={
            session && session.role === 'owner' ? (
              <StaffPage />
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route
          path="/businesses"
          element={
            session && session.role === 'owner' ? (
              <BusinessesPage />
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route
          path="/reports"
          element={
            session && session.role !== 'cashier' ? (
              <Suspense
                fallback={<div className="p-4 text-body text-ink-2">{t('app.loading')}</div>}
              >
                <ReportsPage />
              </Suspense>
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route
          path="/settings"
          element={
            session && session.role === 'owner' ? (
              <SettingsPage />
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route
          path="/sync"
          element={session ? <SyncStatusPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/diagnostics"
          element={
            session && session.role === 'owner' ? (
              <DiagnosticsPage />
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Navigate to={session ? '/bill' : '/'} replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  useEffect(() => {
    // Starts the update watcher: checks on launch, on focus, when the network returns, and
    // on a timer, so an installed app that stays open for days still picks up new versions.
    initAppUpdates();
  }, []);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
