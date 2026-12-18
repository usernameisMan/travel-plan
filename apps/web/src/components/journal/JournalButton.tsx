import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type JournalButtonVariant = "primary" | "redeem" | "paper" | "ghost" | "danger";
export type JournalButtonSize = "sm" | "md" | "lg";

/**
 * Class string for a journal button, for elements that are not a <button> (Next <Link>, <a>).
 * primary (peach) and redeem (mint) are the only two with the hard key press: keep them for the one
 * action on a view that makes something happen.
 */
export function journalButtonClass(variant: JournalButtonVariant = "paper", size: JournalButtonSize = "md", className?: string) {
  return cn("j-btn", `j-btn-${variant}`, size !== "md" && `j-btn-${size}`, className);
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: JournalButtonVariant;
  size?: JournalButtonSize;
  /** Shows a spinner, disables the button and sets aria-busy */
  loading?: boolean;
};

export const JournalButton = forwardRef<HTMLButtonElement, Props>(function JournalButton(
  { variant = "paper", size = "md", loading = false, disabled, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={journalButtonClass(variant, size, className)}
      {...props}
    >
      {loading && (
        <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {children}
    </button>
  );
});
