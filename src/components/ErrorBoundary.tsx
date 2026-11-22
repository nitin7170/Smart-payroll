import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const rawMsg = error?.message || 'An unexpected error occurred.';
    let friendly = rawMsg;
    let isQuotaError = rawMsg.toLowerCase().includes('quota exceeded');

    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed && typeof parsed.error === 'string') {
        friendly = `${parsed.operationType?.toUpperCase() || 'DB'} error on ${parsed.path || 'database'}: ${parsed.error}`;
        if (parsed.error.toLowerCase().includes('quota exceeded')) {
          isQuotaError = true;
        }
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      errorMessage: friendly,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-slate-900">
                  Application Error Detected
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed break-words">
                  {this.state.errorMessage}
                </p>
                {this.state.isQuotaError && (
                  <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    Firestore daily free-tier quota has been reached. Your offline IndexedDB data
                    remains safe, and cloud synchronization will resume once quota resets tomorrow.
                  </p>
                )}
                <div className="mt-5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B192C] rounded-lg hover:bg-[#132844] transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reload Application
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
