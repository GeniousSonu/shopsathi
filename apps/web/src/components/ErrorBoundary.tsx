import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TillivoLogo } from './TillivoLogo';
// A class component cannot use the useTranslation hook, and this renders after a crash,
// so the i18n instance is used directly. i18next falls back to the key's English value if
// the language files never loaded, which is the right behaviour on a broken boot.
import i18n from '../i18n';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught error:', error, info.componentStack);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-4">
          <div className="w-full max-w-[440px] rounded-md border border-border bg-surface p-6 space-y-4 text-center">
            <div className="flex justify-center">
              <TillivoLogo size={48} decorative />
            </div>
            <h1 className="text-title text-ink">{i18n.t('errors.boundaryTitle')}</h1>
            <p className="text-label text-ink-2 break-words">{this.state.message}</p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex w-full items-center justify-center rounded-md bg-accent min-h-touch px-4 text-body font-semibold text-on-accent"
              >
                {i18n.t('errors.reloadApp')}
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.assign('/');
                }}
                className="inline-flex w-full items-center justify-center rounded-md border border-border bg-surface min-h-touch px-4 text-label text-ink"
              >
                {i18n.t('errors.goHome')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
