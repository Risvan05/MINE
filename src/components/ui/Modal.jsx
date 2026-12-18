import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible Modal built on native <dialog> using showModal() per Modern Web Guidance.
 * Provides native Esc dismissal, focus containment, backdrop, and overscroll containment.
 */
export default function Modal({ open, onClose, title, subtitle, maxWidth = 'max-w-2xl', children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      if (open) onClose?.();
    };
    const handleCancel = (e) => {
      e.preventDefault();
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [open, onClose]);

  const titleId = React.useId();

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className={`w-full ${maxWidth}`}>
      {open ? (
        <div className="bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-4">
            <div>
              <h1 id={titleId} className="text-lg font-semibold text-slate-900">
                {title}
              </h1>
              {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 overflow-y-auto">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
