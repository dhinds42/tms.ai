import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type ReactElement } from 'react';
export interface FocusManagedDialogProps { title: string; onClose: () => void; children: ReactElement }
/** Retains each legacy modal's visual overlay, adding Radix focus trap/restore and Escape. */
export default function FocusManagedDialog({ title, onClose, children }: FocusManagedDialogProps): ReactElement {
  const priorFocus = useRef<HTMLElement | null>(typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  return <Dialog.Root open modal onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal><Dialog.Content asChild onCloseAutoFocus={event => { event.preventDefault(); if (priorFocus.current?.isConnected) priorFocus.current.focus(); }} aria-label={title} aria-describedby={undefined}>{children}</Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
