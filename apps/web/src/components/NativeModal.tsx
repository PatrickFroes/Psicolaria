'use client';

import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface NativeModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

/**
 * Modal nativo utilizando <dialog> + showModal() (Modern Web Guidance)
 * estilizado no design system editorial do protótipo.
 */
export function NativeModal({ open, onClose, title, children }: NativeModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleBackdropClick(e: React.MouseEvent<HTMLDialogElement>) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (clickedOutside) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleBackdropClick}
    >
      <div className="max-h-[90vh] overflow-y-auto rounded-[16px] border border-[#e4e0da] bg-white p-7 shadow-[0_8px_32px_rgba(26,36,32,0.12)]">
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-[#eeebe6] pb-4">
          <h1 id={titleId} className="font-editorial text-2xl font-semibold text-[#1a2420]">
            {title}
          </h1>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-[10px] p-2 text-[#6b7b75] transition hover:bg-[#f5f3ef] hover:text-[#1a2420]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
