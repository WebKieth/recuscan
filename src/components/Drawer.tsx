import { ReactNode, useEffect, useRef } from "react";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Drawer({ open, title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    else if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="drawer" aria-label={title}
      onCancel={onClose} onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="drawer-surface">
        <div className="drawer-heading">
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Закрыть">×</button>
        </div>
        <div className="drawer-content">{children}</div>
      </div>
    </dialog>
  );
}
