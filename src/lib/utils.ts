import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/// tailwind-merge 3 рахує Tailwind 4, де «outline» — товщина, і викидає його поруч з «outline-2». У Tailwind 3 це стиль лінії: без нього рамки немає.
const mergeClasses = extendTailwindMerge({
  override: {
    classGroups: {
      "outline-style": [{ outline: ["", "none", "hidden", "dashed", "dotted", "double"] }],
      "outline-w": [{ outline: ["0", "1", "2", "4", "8"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return mergeClasses(clsx(inputs))
}
