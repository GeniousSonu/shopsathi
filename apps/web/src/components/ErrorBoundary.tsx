import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TillivoLogo } from './TillivoLogo';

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
            <h1 className="text-title text-ink">Something went wrong</h1>
            <p className="text-label text-ink-2 break-words">{this.state.message}</p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex w-full items-center justify-center rounded-md bg-accent min-h-touch px-4 text-body font-semibold text-on-accent"
              >
                Reload app
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.assign('/');
                }}
                className="inline-flex w-full items-center justify-center rounded-md border border-border bg-surface min-h-touch px-4 text-label text-ink"
              >
                Go to home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
