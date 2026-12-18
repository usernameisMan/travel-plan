import { useEffect, useRef, type ReactNode } from "react";

export function Pager({ page, pageSize, count, total, onPage }: {
  page: number;
  pageSize: number;
  count: number;
  total?: number;
  onPage: (page: number) => void;
}) {
  const hasNext = total !== undefined ? page * pageSize < total : count === pageSize;
  return (
    <div className="pager">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
      <span>
        第 {page} 页{total !== undefined ? ` · 共 ${total} 条` : ""}
      </span>
      <button type="button" disabled={!hasNext} onClick={() => onPage(page + 1)}>下一页</button>
    </div>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

/** A native <dialog> so focus and Esc are handled by the browser */
export function Modal({ title, open, onClose, children }: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="modal-title">
      <h2 id="modal-title">{title}</h2>
      {open && children}
    </dialog>
  );
}
