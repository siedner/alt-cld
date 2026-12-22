import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="fixed inset-0 flex items-center justify-center p-6">
          <div role="alert" className="max-w-md w-full rounded-2xl border border-line bg-background p-8 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-danger/10 border border-danger/25 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-danger" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-foreground">Something went wrong</h1>
              <p className="text-sm text-muted-foreground break-words">
                {this.state.error.message || 'The application encountered an unexpected error.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-brand-fill text-on-brand transition-colors hover:bg-brand-fill-hover inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              Reload app
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
