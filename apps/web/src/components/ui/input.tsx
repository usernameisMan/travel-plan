import * as React from "react"

import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // Journal text field (.j-field in globals.css, as utilities so className can still override)
          "flex h-10 w-full rounded-control px-3.5 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium border-2 border-ink bg-white text-ink caret-peach-deep placeholder:text-[#857b75] transition-[border-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:border-peach-deep focus-visible:ring-4 focus-visible:ring-peach/20 aria-[invalid=true]:border-peach-deep disabled:cursor-not-allowed disabled:bg-paper-warm disabled:text-ink-muted",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
