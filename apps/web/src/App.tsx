import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { HomePage } from './pages/HomePage';
import { OfflinePage } from './pages/OfflinePage';

export function App() {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-canvas text-ink flex flex-col">
        <header className="sticky top-0 z-10 h-14 border-b border-border bg-surface px-4 flex items-center">
          <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-heading text-ink">{t('app.name')}</span>
              <span
                className={`inline-flex h-6 items-center gap-1.5 rounded-sm px-2 text-caption font-medium ${
                  isOnline ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'
                }`}
                role="status"
                aria-live="polite"
              >
                <span
                  className={`h-2 w-2 rounded-full ${isOnline ? 'bg-success' : 'bg-warning'}`}
                  aria-hidden="true"
                />
                <span>{isOnline ? t('status.online') : t('status.offline')}</span>
              </span>
            </div>

            <LanguageSwitcher />
          </div>
        </header>

        {!isOnline && (
          <div
            role="alert"
            className="border-b border-border bg-warning-soft px-4 py-2 text-center text-caption font-medium text-warning"
          >
            {t('status.offlineBanner')}
          </div>
        )}

        <main className="flex-1 p-4">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/offline" element={<OfflinePage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
