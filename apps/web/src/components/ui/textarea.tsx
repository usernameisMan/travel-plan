import * as React from "react"

import { cn } from "@/lib/utils"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          // Journal text field (.j-field in globals.css, as utilities so className can still override)
          "flex min-h-[80px] w-full rounded-control px-3.5 py-2.5 text-sm leading-relaxed border-2 border-ink bg-white text-ink caret-peach-deep placeholder:text-[#857b75] transition-[border-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:border-peach-deep focus-visible:ring-4 focus-visible:ring-peach/20 aria-[invalid=true]:border-peach-deep disabled:cursor-not-allowed disabled:bg-paper-warm disabled:text-ink-muted",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Textarea.displayName = "Textarea"

export { Textarea } 