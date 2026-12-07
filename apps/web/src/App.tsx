import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, WifiOff } from 'lucide-react';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { HomePage } from './pages/HomePage';
import { OfflinePage } from './pages/OfflinePage';

export function App() {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-bg text-text flex flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-surface px-4 py-2">
          <div className="mx-auto flex max-w-md items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-primary">{t('app.name')}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                  isOnline ? 'bg-surface-muted text-success' : 'bg-warning text-warning-foreground'
                }`}
                role="status"
                aria-live="polite"
              >
                {isOnline ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('status.online')}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('status.offline')}</span>
                  </>
                )}
              </span>
            </div>

            <LanguageSwitcher />
          </div>
        </header>

        {!isOnline && (
          <div
            role="alert"
            className="border-b border-border bg-warning px-4 py-2 text-center text-xs font-medium text-warning-foreground"
          >
            {t('status.offlineBanner')}
          </div>
        )}

        <main className="flex-1 px-4 py-4">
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
