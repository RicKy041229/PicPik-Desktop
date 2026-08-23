import * as React from "react"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------- */
/* Traffic Lights Component                                                   */
/* -------------------------------------------------------------------------- */

export interface WindowTrafficLightsProps extends React.HTMLAttributes<HTMLDivElement> {
  onClose?: () => void
  onMinimize?: () => void
  onMaximize?: () => void
  inactive?: boolean
  closable?: boolean
  minimizable?: boolean
  maximizable?: boolean
}

const WindowTrafficLights = React.forwardRef<HTMLDivElement, WindowTrafficLightsProps>(
  (
    {
      className,
      onClose,
      onMinimize,
      onMaximize,
      inactive = false,
      closable = true,
      minimizable = true,
      maximizable = true,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(
          "flex items-center gap-2 group/lights",
          inactive && "opacity-60 grayscale-[40%]",
          className
        )}
        {...props}
      >
        {/* Close Button (Red) */}
        <button
          type="button"
          onClick={closable ? onClose : undefined}
          disabled={!closable}
          aria-label="Close window"
          className={cn(
            "w-3 h-3 rounded-full flex items-center justify-center transition-all cursor-default select-none relative outline-none focus-visible:ring-1 focus-visible:ring-offset-1 focus-visible:ring-red-400",
            inactive
              ? "bg-[#D0D0D0] dark:bg-[#4A4A4D] border border-black/10 dark:border-white/10"
              : closable
              ? "bg-[#FF5F57] border border-[#E0443E]/60 hover:bg-[#E0443E] active:bg-[#C93833]"
              : "bg-[#FF5F57]/40 border border-[#E0443E]/30 cursor-not-allowed"
          )}
        >
          {closable && !inactive && (
            <span className="opacity-0 group-hover/lights:opacity-100 text-[9px] font-bold text-[#4C0000] leading-none transition-opacity">
              ✕
            </span>
          )}
        </button>

        {/* Minimize Button (Yellow) */}
        <button
          type="button"
          onClick={minimizable ? onMinimize : undefined}
          disabled={!minimizable}
          aria-label="Minimize window"
          className={cn(
            "w-3 h-3 rounded-full flex items-center justify-center transition-all cursor-default select-none relative outline-none focus-visible:ring-1 focus-visible:ring-offset-1 focus-visible:ring-amber-400",
            inactive
              ? "bg-[#D0D0D0] dark:bg-[#4A4A4D] border border-black/10 dark:border-white/10"
              : minimizable
              ? "bg-[#FEBC2E] border border-[#DEA123]/60 hover:bg-[#DEA123] active:bg-[#C28B1A]"
              : "bg-[#FEBC2E]/40 border border-[#DEA123]/30 cursor-not-allowed"
          )}
        >
          {minimizable && !inactive && (
            <span className="opacity-0 group-hover/lights:opacity-100 text-[10px] font-bold text-[#5C4300] leading-none transition-opacity">
              −
            </span>
          )}
        </button>

        {/* Maximize Button (Green) */}
        <button
          type="button"
          onClick={maximizable ? onMaximize : undefined}
          disabled={!maximizable}
          aria-label="Maximize window"
          className={cn(
            "w-3 h-3 rounded-full flex items-center justify-center transition-all cursor-default select-none relative outline-none focus-visible:ring-1 focus-visible:ring-offset-1 focus-visible:ring-emerald-400",
            inactive
              ? "bg-[#D0D0D0] dark:bg-[#4A4A4D] border border-black/10 dark:border-white/10"
              : maximizable
              ? "bg-[#28C840] border border-[#1AAB29]/60 hover:bg-[#1AAB29] active:bg-[#148C1F]"
              : "bg-[#28C840]/40 border border-[#1AAB29]/30 cursor-not-allowed"
          )}
        >
          {maximizable && !inactive && (
            <span className="opacity-0 group-hover/lights:opacity-100 text-[8px] font-bold text-[#0D4D14] leading-none transition-opacity">
              +
            </span>
          )}
        </button>
      </div>
    )
  }
)
WindowTrafficLights.displayName = "WindowTrafficLights"

/* -------------------------------------------------------------------------- */
/* Main Window Container Component                                            */
/* -------------------------------------------------------------------------- */

export interface WindowProps extends React.HTMLAttributes<HTMLDivElement> {
  /** If false, the window displays in an inactive/blurred state */
  active?: boolean
  /** Fullscreen mode */
  isMaximized?: boolean
  /** Border radius style variant */
  variant?: "default" | "compact" | "fullscreen"
}

const Window = React.forwardRef<HTMLDivElement, WindowProps>(
  ({ className, active = true, isMaximized = false, variant = "default", children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "flex flex-col overflow-hidden text-[var(--text-main)] transition-all duration-200 ease-out select-none",
          // Glassmorphism background and borders
          "macos-glass border border-[var(--border-color)]",
          // Shadows
          active ? "macos-window-shadow" : "shadow-md opacity-95 border-[var(--border-subtle)]",
          // Radius variants
          isMaximized
            ? "rounded-none border-none w-full h-full"
            : variant === "compact"
            ? "rounded-lg"
            : "rounded-xl md:rounded-2xl",
          className
        )}
        {...props}
      >
        {children}
      </div>
    )
  }
)
Window.displayName = "Window"

/* -------------------------------------------------------------------------- */
/* Window Header / Title Bar                                                 */
/* -------------------------------------------------------------------------- */

export interface WindowHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  showTrafficLights?: boolean
  onClose?: () => void
  onMinimize?: () => void
  onMaximize?: () => void
  inactive?: boolean
  alignTitle?: "center" | "left"
}

const WindowHeader = React.forwardRef<HTMLDivElement, WindowHeaderProps>(
  (
    {
      className,
      title,
      subtitle,
      showTrafficLights = true,
      onClose,
      onMinimize,
      onMaximize,
      inactive = false,
      alignTitle = "center",
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(
          "h-11 px-3.5 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--header-bg)] shrink-0 gap-3 backdrop-blur-md",
          inactive && "bg-[var(--header-bg)]/80 text-[var(--text-secondary)]",
          className
        )}
        {...props}
      >
        {/* Left section (Traffic lights or custom leading element) */}
        <div className="flex items-center gap-3 min-w-[70px]">
          {showTrafficLights && (
            <WindowTrafficLights
              onClose={onClose}
              onMinimize={onMinimize}
              onMaximize={onMaximize}
              inactive={inactive}
            />
          )}
        </div>

        {/* Center / Title section */}
        {(title || subtitle) && alignTitle === "center" ? (
          <div className="flex-1 flex flex-col items-center justify-center min-w-0 px-2 text-center pointer-events-none">
            {title && (
              <span
                className={cn(
                  "text-xs font-semibold truncate leading-tight",
                  inactive ? "text-[var(--text-tertiary)]" : "text-[var(--text-main)]"
                )}
              >
                {title}
              </span>
            )}
            {subtitle && (
              <span className="text-[10px] text-[var(--text-tertiary)] truncate leading-tight font-normal">
                {subtitle}
              </span>
            )}
          </div>
        ) : title && alignTitle === "left" ? (
          <div className="flex-1 flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "text-xs font-semibold truncate",
                inactive ? "text-[var(--text-tertiary)]" : "text-[var(--text-main)]"
              )}
            >
              {title}
            </span>
            {subtitle && (
              <span className="text-[10px] text-[var(--text-tertiary)] truncate">
                {subtitle}
              </span>
            )}
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Right toolbar area */}
        <div className="flex items-center justify-end gap-1.5 min-w-[70px]">
          {children}
        </div>
      </div>
    )
  }
)
WindowHeader.displayName = "WindowHeader"

/* -------------------------------------------------------------------------- */
/* Subcomponents: Title, Subtitle, Toolbar                                    */
/* -------------------------------------------------------------------------- */

const WindowTitle = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("text-xs font-semibold text-[var(--text-main)] truncate", className)}
      {...props}
    >
      {children}
    </div>
  )
)
WindowTitle.displayName = "WindowTitle"

const WindowSubtitle = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("text-[10px] text-[var(--text-tertiary)] truncate", className)}
      {...props}
    >
      {children}
    </div>
  )
)
WindowSubtitle.displayName = "WindowSubtitle"

const WindowToolbar = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn("flex items-center gap-2", className)} {...props}>
      {children}
    </div>
  )
)
WindowToolbar.displayName = "WindowToolbar"

/* -------------------------------------------------------------------------- */
/* Window Body, Sidebar, Content, Footer                                      */
/* -------------------------------------------------------------------------- */

const WindowBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn("flex flex-1 min-h-0 overflow-hidden relative", className)} {...props}>
      {children}
    </div>
  )
)
WindowBody.displayName = "WindowBody"

export interface WindowSidebarProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: string
}

const WindowSidebar = React.forwardRef<HTMLDivElement, WindowSidebarProps>(
  ({ className, width = "w-52", children, ...props }, ref) => (
    <aside
      ref={ref}
      className={cn(
        "macos-sidebar border-r border-[var(--border-subtle)] shrink-0 flex flex-col overflow-y-auto p-2 gap-1 text-xs select-none",
        width,
        className
      )}
      {...props}
    >
      {children}
    </aside>
  )
)
WindowSidebar.displayName = "WindowSidebar"

export interface WindowSidebarItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
  icon?: React.ReactNode
  badge?: React.ReactNode
}

const WindowSidebarItem = React.forwardRef<HTMLButtonElement, WindowSidebarItemProps>(
  ({ className, active = false, icon, badge, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        "w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left font-medium transition-all text-xs cursor-default outline-none",
        active
          ? "bg-[var(--accent-primary)] text-white shadow-xs font-semibold"
          : "text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--text-main)]",
        className
      )}
      {...props}
    >
      {icon && <span className={cn("shrink-0 h-4 w-4 flex items-center justify-center", active ? "text-white" : "text-[var(--text-tertiary)]")}>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {badge && <span className="shrink-0">{badge}</span>}
    </button>
  )
)
WindowSidebarItem.displayName = "WindowSidebarItem"

const WindowContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <main
      ref={ref}
      className={cn("flex-1 overflow-y-auto p-4 bg-white/40 dark:bg-black/20 text-xs", className)}
      {...props}
    >
      {children}
    </main>
  )
)
WindowContent.displayName = "WindowContent"

const WindowFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "h-7 px-3 flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--header-bg)] text-[11px] text-[var(--text-tertiary)] shrink-0 select-none",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
)
WindowFooter.displayName = "WindowFooter"

export {
  Window,
  WindowHeader,
  WindowTrafficLights,
  WindowTitle,
  WindowSubtitle,
  WindowToolbar,
  WindowBody,
  WindowSidebar,
  WindowSidebarItem,
  WindowContent,
  WindowFooter,
}
