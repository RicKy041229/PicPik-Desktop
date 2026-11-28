import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  icon,
  maxWidth = "max-w-sm",
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  icon?: ReactNode;
  maxWidth?: "max-w-sm" | "max-w-md";
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
                className="fixed inset-0 z-50 bg-[#18181b]/32"
              />
            </Dialog.Overlay>

            <Dialog.Content asChild>
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className={`pointer-events-auto w-full ${maxWidth} overflow-hidden rounded-2xl border border-black/[0.1] bg-white shadow-[0_16px_48px_rgba(0,0,0,0.14)] focus:outline-none`}
                >
                  <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
                    <div className="flex items-center gap-3">
                      {icon}
                      <div>
                        <Dialog.Title className="text-[16px] leading-5 font-semibold text-[#18181b]">
                          {title}
                        </Dialog.Title>
                        {description && (
                          <Dialog.Description className="mt-1 text-[13px] leading-4 text-[#71717a]">
                            {description}
                          </Dialog.Description>
                        )}
                      </div>
                    </div>

                    <Dialog.Close asChild>
                      <button
                        type="button"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#71717a] transition-colors hover:bg-[#f3f3f0] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
                        aria-label="关闭"
                      >
                        <X size={16} strokeWidth={1.5} />
                      </button>
                    </Dialog.Close>
                  </div>

                  <div className="px-6 pb-6">{children}</div>

                  {footer && (
                    <div className="flex items-center justify-end gap-2 border-t border-black/[0.07] bg-[#fafaf8] px-6 py-4">
                      {footer}
                    </div>
                  )}
                </motion.div>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
