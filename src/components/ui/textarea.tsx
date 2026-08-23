import * as React from "react"
import { cn } from "@/lib/utils"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[70px] w-full rounded-md macos-input p-2.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-tertiary)] disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-150 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] resize-y",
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
