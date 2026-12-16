import { useEffect } from "react";

/** Name the browser tab after the open trip; the previous title returns on leave. */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = `${title} · PlanPinGo`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
