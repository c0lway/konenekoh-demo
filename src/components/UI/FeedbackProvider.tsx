import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, HelpCircle } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
}

export interface PromptOptions {
  title?: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  inputType?: 'text' | 'email';
  minLength?: number;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface FeedbackContextValue {
  notify: (message: string, tone?: ToastTone) => void;
  toast: {
    success: (message: string) => void;
    error: (message: string) => void;
    warning: (message: string) => void;
    info: (message: string) => void;
  };
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  prompt: (options: PromptOptions | string, defaultVal?: string) => Promise<string | null>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

let globalFeedbackRef: FeedbackContextValue | null = null;

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (ctx) return ctx;
  // Safe fallback if used outside provider (e.g., isolated unit test)
  return {
    notify: () => {},
    toast: { success: () => {}, error: () => {}, warning: () => {}, info: () => {} },
    confirm: async () => true,
    prompt: async () => null,
  };
}

export const toast = {
  success: (msg: string) => globalFeedbackRef?.toast.success(msg),
  error: (msg: string) => globalFeedbackRef?.toast.error(msg),
  warning: (msg: string) => globalFeedbackRef?.toast.warning(msg),
  info: (msg: string) => globalFeedbackRef?.toast.info(msg),
};

export const confirmAction = (options: ConfirmOptions | string): Promise<boolean> =>
  globalFeedbackRef ? globalFeedbackRef.confirm(options) : Promise.resolve(false);

export const promptAction = (options: PromptOptions | string, defaultVal?: string): Promise<string | null> =>
  globalFeedbackRef ? globalFeedbackRef.prompt(options, defaultVal) : Promise.resolve(null);

const TOAST_STYLES: Record<ToastTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: 'bg-white border-emerald-200 text-slate-800 shadow-lg',
    icon: <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />,
  },
  error: {
    box: 'bg-white border-rose-200 text-slate-800 shadow-lg',
    icon: <AlertTriangle size={18} className="text-rose-600 shrink-0" />,
  },
  warning: {
    box: 'bg-white border-amber-200 text-slate-800 shadow-lg',
    icon: <AlertTriangle size={18} className="text-amber-600 shrink-0" />,
  },
  info: {
    box: 'bg-white border-cyan-200 text-slate-800 shadow-lg',
    icon: <Info size={18} className="text-cyan-600 shrink-0" />,
  },
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);

  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const [promptState, setPromptState] = useState<{
    options: PromptOptions;
    value: string;
    error: string | null;
    resolve: (val: string | null) => void;
  } | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = nextIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => {
        dismissToast(id);
      }, tone === 'error' ? 6000 : 4200);
    },
    [dismissToast]
  );

  const confirm = useCallback((raw: ConfirmOptions | string) => {
    const options: ConfirmOptions = typeof raw === 'string' ? { message: raw } : raw;
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const prompt = useCallback((raw: PromptOptions | string, defaultVal?: string) => {
    const options: PromptOptions =
      typeof raw === 'string' ? { message: raw, defaultValue: defaultVal } : raw;
    return new Promise<string | null>((resolve) => {
      setPromptState({
        options,
        value: options.defaultValue ?? '',
        error: null,
        resolve,
      });
    });
  }, []);

  const value: FeedbackContextValue = {
    notify,
    toast: {
      success: (m) => notify(m, 'success'),
      error: (m) => notify(m, 'error'),
      warning: (m) => notify(m, 'warning'),
      info: (m) => notify(m, 'info'),
    },
    confirm,
    prompt,
  };

  globalFeedbackRef = value;

  useEffect(() => {
    if (!confirmState && !promptState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (promptState) {
          promptState.resolve(null);
          setPromptState(null);
        } else if (confirmState) {
          confirmState.resolve(false);
          setConfirmState(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmState, promptState]);

  const handleConfirmClose = (result: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(result);
    setConfirmState(null);
  };

  const handlePromptCancel = () => {
    if (!promptState) return;
    promptState.resolve(null);
    setPromptState(null);
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptState) return;
    const trimmed = promptState.value.trim();
    const minLen = promptState.options.minLength ?? 1;
    if (trimmed.length < minLen) {
      setPromptState({
        ...promptState,
        error: `Ingresa al menos ${minLen} ${minLen === 1 ? 'carácter' : 'caracteres'}.`,
      });
      return;
    }
    if (promptState.options.inputType === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setPromptState({ ...promptState, error: 'Ingresa un correo electrónico válido.' });
      return;
    }
    promptState.resolve(trimmed);
    setPromptState(null);
  };

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        >
          {toasts.map((item) => {
            const st = TOAST_STYLES[item.tone];
            return (
              <div
                key={item.id}
                role="status"
                className={`pointer-events-auto flex items-start space-x-2.5 px-4 py-3 rounded-2xl border animate-in fade-in slide-in-from-top-2 ${st.box}`}
              >
                <div className="mt-0.5">{st.icon}</div>
                <p className="text-xs font-semibold flex-1 whitespace-pre-line leading-relaxed">
                  {item.message}
                </p>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Cerrar notificación"
                  className="text-slate-400 hover:text-slate-700 p-0.5 rounded-lg"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Dialog */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => handleConfirmClose(false)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start space-x-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  confirmState.options.tone === 'danger'
                    ? 'bg-rose-50 text-rose-600 border border-rose-200'
                    : confirmState.options.tone === 'warning'
                    ? 'bg-amber-50 text-amber-600 border border-amber-200'
                    : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                }`}
              >
                <HelpCircle size={20} />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-black text-slate-900">
                  {confirmState.options.title || 'Confirmar acción'}
                </h3>
                <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                  {confirmState.options.message}
                </p>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
              >
                {confirmState.options.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => handleConfirmClose(true)}
                className={`px-4 py-2 text-white text-xs font-black rounded-xl shadow-xs ${
                  confirmState.options.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : confirmState.options.tone === 'warning'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-cyan-600 hover:bg-cyan-700'
                }`}
              >
                {confirmState.options.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prompt Dialog */}
      {promptState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={handlePromptCancel}
        >
          <form
            onSubmit={handlePromptSubmit}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-black text-slate-900">
                {promptState.options.title || 'Dato requerido'}
              </h3>
              <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                {promptState.options.message}
              </p>
            </div>

            <div>
              <input
                type={promptState.options.inputType || 'text'}
                autoFocus
                value={promptState.value}
                onChange={(e) => setPromptState({ ...promptState, value: e.target.value, error: null })}
                placeholder={promptState.options.placeholder || ''}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
              {promptState.error && (
                <p className="text-[11px] font-bold text-rose-600 mt-1">{promptState.error}</p>
              )}
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handlePromptCancel}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
              >
                {promptState.options.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black rounded-xl shadow-xs"
              >
                {promptState.options.confirmLabel || 'Continuar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};
