import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Teach tailwind-merge the custom tokens from tailwind.config.ts. Unregistered, `text-micro`
// would count as a text colour and be dropped next to `text-gray-500`, and a caller's `rounded-xl` or
// `shadow-sm` would not replace the journal `rounded-control` / `shadow-press` of a base component
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["micro"] }],
      tracking: [{ tracking: ["display", "heading"] }],
      shadow: [{ shadow: ["sheet", "card", "lift", "press", "press-mint", "pressed", "pill"] }],
      rounded: [{ rounded: ["cover", "sheet", "code", "card", "control", "field"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
