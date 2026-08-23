import * as React from "react"
import { cn } from "@/lib/utils"

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "success" | "warning"
}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] select-none",
        {
          "bg-[#007AFF]/15 text-[#007AFF] dark:bg-[#0A84FF]/25 dark:text-[#64D2FF] border border-[#007AFF]/30":
            variant === "default",
          "bg-black/10 text-[var(--text-secondary)] dark:bg-white/10 dark:text-[var(--text-main)] border border-black/5 dark:border-white/10":
            variant === "secondary",
          "bg-[#FF3B30]/15 text-[#FF3B30] dark:bg-[#FF453A]/25 dark:text-[#FF6961] border border-[#FF3B30]/30":
            variant === "destructive",
          "bg-[#34C759]/15 text-[#34C759] dark:bg-[#30D158]/25 dark:text-[#30D158] border border-[#34C759]/30":
            variant === "success",
          "bg-[#FF9500]/15 text-[#FF9500] dark:bg-[#FF9F0A]/25 dark:text-[#FFD60A] border border-[#FF9500]/30":
            variant === "warning",
          "border border-[var(--border-color)] text-[var(--text-main)] bg-transparent":
            variant === "outline",
        },
        className
      )}
      {...props}
    />
  )
}

export { Badge }
