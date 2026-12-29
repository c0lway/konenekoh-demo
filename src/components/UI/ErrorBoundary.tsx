import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  sectionTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error inesperado de renderizado.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[KoneneKoh ErrorBoundary]', error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[320px] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-rose-200 shadow-lg max-w-md w-full p-6 space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-black text-slate-900">
              {this.props.sectionTitle
                ? `Ocurrió un problema en ${this.props.sectionTitle}`
                : 'Ocurrió un problema inesperado'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tus datos están seguros. Puedes reintentar esta vista sin perder tu sesión.
            </p>
          </div>
          {this.state.errorMessage && (
            <details className="text-left bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] text-slate-600">
              <summary className="cursor-pointer font-bold text-slate-700">Detalle técnico</summary>
              <p className="mt-1 font-mono break-words">{this.state.errorMessage}</p>
            </details>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black rounded-xl flex items-center space-x-1.5 shadow-xs"
            >
              <RefreshCw size={14} />
              <span>Reintentar vista</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
            >
              Recargar sistema
            </button>
          </div>
        </div>
      </div>
    );
  }
}
