import * as React from "react"
import { cn } from "@/lib/utils"

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "link" | "accent"
  size?: "default" | "sm" | "lg" | "icon" | "xs"
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    return (
      <button
        className={cn(
          "inline-flex items-center justify-center font-medium text-xs rounded-md transition-all duration-100 select-none cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]/60 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-xs",
          {
            // Standard Primary Blue macOS Button
            "bg-[#007AFF] hover:bg-[#006EED] text-white border border-[#0062D6]/40 shadow-[0_1px_2px_rgba(0,0,0,0.15)] active:bg-[#005ECB]":
              variant === "default" || variant === "accent",

            // Secondary translucent macOS pill button
            "bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-[var(--text-main)] border border-black/10 dark:border-white/15 active:bg-black/15 dark:active:bg-white/20":
              variant === "secondary",

            // Destructive Red macOS Button
            "bg-[#FF3B30] hover:bg-[#E03126] text-white border border-[#C9251B] shadow-[0_1px_2px_rgba(0,0,0,0.15)]":
              variant === "destructive",

            // Outline macOS Button
            "border border-[var(--border-color)] bg-transparent hover:bg-black/5 dark:hover:bg-white/5 text-[var(--text-main)]":
              variant === "outline",

            // Ghost Button
            "bg-transparent hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-main)] shadow-none":
              variant === "ghost",

            // Link Button
            "bg-transparent text-[#007AFF] hover:underline shadow-none p-0 h-auto":
              variant === "link",
          },
          {
            "h-7 px-3 py-1 text-xs rounded-md": size === "default",
            "h-6 px-2 text-[11px] rounded-md": size === "sm",
            "h-5 px-1.5 text-[10px] rounded": size === "xs",
            "h-9 px-4 text-sm rounded-lg": size === "lg",
            "h-7 w-7 p-0 flex items-center justify-center rounded-md": size === "icon",
          },
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button }
