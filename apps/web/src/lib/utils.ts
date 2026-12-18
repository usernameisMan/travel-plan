import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Teach tailwind-merge the custom type tokens from tailwind.config.ts. Unregistered, `text-micro`
// would count as a text colour and be dropped next to `text-gray-500`
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["micro"] }],
      tracking: [{ tracking: ["display", "heading"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
