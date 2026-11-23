"use client";
/**
 * App-wide feedback (fix-ui-plan A2, A3): toasts and a confirm dialog, replacing
 * window.alert / window.confirm. Wrap the page in <FeedbackProvider>.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type ToastKind = "ok" | "error" | "info";
interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
}

interface Feedback {
  toast: (text: string, kind?: ToastKind) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<Feedback>({
  toast: () => {},
  confirm: async () => false,
});

export const useFeedback = () => useContext(FeedbackContext);

const TOAST_MS = 3200;

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const [pending, setPending] = useState<
    (ConfirmOptions & { resolve: (v: boolean) => void }) | null
  >(null);

  const toast = useCallback((text: string, kind: ToastKind = "ok") => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), TOAST_MS);
  }, []);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );

  const close = (answer: boolean) => {
    pending?.resolve(answer);
    setPending(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
      {pending && <ConfirmDialog options={pending} onClose={close} />}
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog({
  options,
  onClose,
}: {
  options: ConfirmOptions;
  onClose: (answer: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose(false);
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> element itself.
        if (e.target === e.currentTarget) onClose(false);
      }}
    >
      <h2 id="confirm-title">{options.title}</h2>
      {options.body && <p className="hint">{options.body}</p>}
      <div className="btnrow" style={{ justifyContent: "flex-end", marginTop: 18 }}>
        <button ref={cancelRef} type="button" className="btn ghost" onClick={() => onClose(false)}>
          {options.cancelLabel}
        </button>
        <button
          type="button"
          className={`btn ${options.danger ? "danger-solid" : "primary"}`}
          onClick={() => onClose(true)}
        >
          {options.confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
