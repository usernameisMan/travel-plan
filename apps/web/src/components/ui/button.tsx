import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/*
 * Journal-world buttons (DESIGN.md: Buttons, The Press Not Float Rule), written as Tailwind utilities so a
 * caller's className still wins through tailwind-merge. Variant names are shadcn's and must not change:
 * - default: the peach primary with the key press under it. shadcn's default is the view's main action,
 *   so it is the one button that sinks when pressed; secondary actions use outline or ghost.
 * - outline / secondary: paper buttons with an ink line, lifted on a soft shadow (no press).
 * - ghost: no line, soft ink, butter wash on hover.
 * - destructive: written in deep peach on paper, never a filled red slab.
 * - link: deep mint text link.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-control text-sm font-semibold text-ink transition duration-150 ease-out-expo focus-visible:outline-none focus-visible:ring-[2.5px] focus-visible:ring-sky-deep focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none",
  {
    variants: {
      variant: {
        default:
          "border-2 border-ink bg-peach shadow-press hover:bg-[#f49079] hover:-translate-y-px active:translate-y-[3px] active:shadow-pressed motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0",
        destructive:
          "border-2 border-peach-deep bg-paper text-peach-deep hover:bg-peach/10",
        outline:
          "border-[1.5px] border-ink bg-paper font-medium hover:-translate-y-px hover:shadow-pill motion-reduce:hover:translate-y-0",
        secondary:
          "border-[1.5px] border-ink/40 bg-paper-warm font-medium hover:border-ink hover:bg-butter/20",
        ghost: "font-medium text-ink-soft hover:bg-butter/20 hover:text-ink",
        link: "font-medium text-mint-deep underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-card px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
