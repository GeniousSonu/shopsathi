import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from './components/AppShell';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { SignupPage } from './features/auth/SignupPage';
import { OnboardingPage } from './features/auth/OnboardingPage';
import { BillPage } from './features/billing/BillPage';
import { CustomerDetailPage } from './features/customers/CustomerDetailPage';
import { CustomersPage } from './features/customers/CustomersPage';
import { ItemsPage } from './features/items/ItemsPage';
import { ProductFormPage } from './features/items/ProductFormPage';
import { PublicBillPage } from './features/receipt/PublicBillPage';
import { StockPage } from './features/stock/StockPage';
import { SyncStatusPage } from './features/sync/SyncStatusPage';
import { HomePage } from './pages/HomePage';
import { OfflinePage } from './pages/OfflinePage';

function PlaceholderScreen({ textKey }: { textKey: string }) {
  const { t } = useTranslation();
  const { business } = useAuth();
  return (
    <section className="mx-auto max-w-[560px]">
      <div className="rounded-md border border-border bg-surface p-4">
        <p className="text-body text-ink">{t(textKey, { code: business?.code ?? '' })}</p>
      </div>
    </section>
  );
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
    <Routes>
      <Route path="/b/:token" element={<PublicBillPage />} />
      <Route element={<AppShell />}>
        <Route path="/offline" element={<OfflinePage />} />
        <Route path="/login" element={session ? <Navigate to="/bill" replace /> : <LoginPage />} />
        <Route
          path="/signup"
          element={session ? <Navigate to="/onboarding" replace /> : <SignupPage />}
        />
        <Route
          path="/onboarding"
          element={session ? <OnboardingPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/bill" element={session ? <BillPage /> : <Navigate to="/login" replace />} />
        <Route path="/items" element={session ? <ItemsPage /> : <Navigate to="/login" replace />} />
        <Route
          path="/items/new"
          element={session ? <ProductFormPage /> : <Navigate to="/login" replace />}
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
        <Route
          path="/more"
          element={
            session && session.role !== 'cashier' ? (
              <PlaceholderScreen textKey="placeholder.moreReady" />
            ) : (
              <Navigate to={session ? '/bill' : '/login'} replace />
            )
          }
        />
        <Route
          path="/sync"
          element={session ? <SyncStatusPage /> : <Navigate to="/login" replace />}
        />
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Navigate to={session ? '/bill' : '/'} replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
