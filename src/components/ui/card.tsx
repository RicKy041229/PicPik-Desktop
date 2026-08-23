import * as React from "react"
import { cn } from "@/lib/utils"

interface WindowHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string
  showTrafficLights?: boolean
  onClose?: () => void
  onMinimize?: () => void
  onMaximize?: () => void
}

const CardWindowHeader = React.forwardRef<HTMLDivElement, WindowHeaderProps>(
  ({ className, title, showTrafficLights = true, onClose, onMinimize, onMaximize, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "h-9 px-3 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--header-bg)] rounded-t-xl select-none",
        className
      )}
      {...props}
    >
      {showTrafficLights ? (
        <div className="flex items-center gap-1.5 w-16">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close window"
            className="w-3 h-3 rounded-full bg-[#FF5F56] hover:bg-[#E0443E] border border-[#E0443E]/50 flex items-center justify-center group cursor-default"
          >
            <span className="opacity-0 group-hover:opacity-100 text-[8px] font-bold text-[#4C0000] line-height-none">×</span>
          </button>
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize window"
            className="w-3 h-3 rounded-full bg-[#FFBD2E] hover:bg-[#DEA123] border border-[#DEA123]/50 flex items-center justify-center group cursor-default"
          >
            <span className="opacity-0 group-hover:opacity-100 text-[8px] font-bold text-[#5C4300] line-height-none">−</span>
          </button>
          <button
            type="button"
            onClick={onMaximize}
            aria-label="Maximize window"
            className="w-3 h-3 rounded-full bg-[#27C93F] hover:bg-[#1AAB29] border border-[#1AAB29]/50 flex items-center justify-center group cursor-default"
          >
            <span className="opacity-0 group-hover:opacity-100 text-[7px] font-bold text-[#0D4D14] line-height-none">+</span>
          </button>
        </div>
      ) : (
        <div className="w-16" />
      )}

      {title && (
        <div className="text-xs font-medium text-[var(--text-secondary)] truncate text-center flex-1">
          {title}
        </div>
      )}

      <div className="flex items-center justify-end w-16">{children}</div>
    </div>
  )
)
CardWindowHeader.displayName = "CardWindowHeader"

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-xl macos-card text-[var(--text-main)] shadow-md overflow-hidden transition-all duration-150",
        className
      )}
      {...props}
    />
  )
)
Card.displayName = "Card"

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex flex-col space-y-1.5 p-4", className)} {...props} />
  )
)
CardHeader.displayName = "CardHeader"

const CardTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3
      ref={ref}
      className={cn("text-sm font-semibold tracking-tight text-[var(--text-main)]", className)}
      {...props}
    />
  )
)
CardTitle.displayName = "CardTitle"

const CardDescription = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p
      ref={ref}
      className={cn("text-xs text-[var(--text-secondary)]", className)}
      {...props}
    />
  )
)
CardDescription.displayName = "CardDescription"

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("p-4 pt-0", className)} {...props} />
  )
)
CardContent.displayName = "CardContent"

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("flex items-center p-4 pt-0 border-t border-[var(--border-subtle)] mt-2 pt-3", className)}
      {...props}
    />
  )
)
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent, CardWindowHeader }
