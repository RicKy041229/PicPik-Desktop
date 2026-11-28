import { useEffect, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Copy,
  FolderOutput,
  Minus,
  RotateCcw,
  Settings,
  Square,
  X,
} from "lucide-react";
import { Tooltip } from "./Tooltip";
import appIconUrl from "../assets/app-icon.png";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function AppLogo({
  className = "h-7 w-7",
}: {
  className?: string;
}) {
  return (
    <img
      src={appIconUrl}
      alt="PicPik"
      draggable={false}
      className={`shrink-0 rounded-lg bg-white object-cover ring-1 ring-black/[0.06] shadow-[0_2px_6px_rgba(24,24,27,0.12),0_1px_2px_rgba(24,24,27,0.06)] ${className}`}
    />
  );
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function TitleBar({
  hasSource,
  outputDir,
  outputFolderName,
  isCustomOutput,
  outputReady,
  isCopying,
  onChooseOutputFolder,
  onResetOutputFolder,
  onOpenOutputFolder,
  onOpenSettings,
  isWindows,
}: {
  hasSource: boolean;
  outputDir: string;
  outputFolderName: string;
  isCustomOutput: boolean;
  outputReady: boolean;
  isCopying: boolean;
  onChooseOutputFolder: () => void;
  onResetOutputFolder: () => void;
  onOpenOutputFolder: () => void;
  onOpenSettings: () => void;
  isWindows: boolean;
}) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime() || !isWindows) return;
    const win = getCurrentWebviewWindow();
    let active = true;

    const syncState = async () => {
      try {
        const state = await win.isMaximized();
        if (active) setMaximized(state);
      } catch {
        // 忽略非桌面环境查询失败
      }
    };

    void syncState();
    const onResize = () => void syncState();
    window.addEventListener("resize", onResize);
    return () => {
      active = false;
      window.removeEventListener("resize", onResize);
    };
  }, [isWindows]);

  async function handleMinimize() {
    if (!isTauriRuntime()) return;
    try {
      await getCurrentWebviewWindow().minimize();
    } catch {
      // ignore
    }
  }

  async function handleToggleMaximize() {
    if (!isTauriRuntime()) return;
    try {
      const win = getCurrentWebviewWindow();
      await win.toggleMaximize();
      setMaximized(await win.isMaximized());
    } catch {
      // ignore
    }
  }

  async function handleClose() {
    if (!isTauriRuntime()) return;
    try {
      await getCurrentWebviewWindow().close();
    } catch {
      // ignore
    }
  }

  const outputTooltip = isCustomOutput
    ? `自定义输出：${outputDir}（点击更改）`
    : `默认子目录：${outputDir}（点击更改）`;

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={() => {
        if (isWindows) void handleToggleMaximize();
      }}
      className="flex h-[52px] shrink-0 items-center justify-end gap-4 pl-6 select-none"
    >
      {/* Right Workspace Actions + Clean Window Controls */}
      <div
        className="flex h-full shrink-0 items-center"
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <div
          className={`flex items-center gap-3 ${isWindows ? "pr-4" : "pr-6"}`}
        >
          {/* Progressive Output Selector — hidden before a source folder is loaded */}
          <AnimatePresence>
            {hasSource && outputDir && (
              <motion.div
                key="output-selector"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
                className="flex items-center gap-1"
              >
                <Tooltip content={outputTooltip}>
                  <button
                    type="button"
                    disabled={isCopying}
                    onClick={onChooseOutputFolder}
                    className={`flex h-8 max-w-[260px] shrink-0 items-center gap-2 rounded-lg border px-3 text-[12px] leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 disabled:cursor-not-allowed disabled:opacity-50 ${
                      isCustomOutput
                        ? "border-[#5e56eb]/30 bg-[#5e56eb]/[0.06] text-[#4c44d8] hover:border-[#5e56eb]/50"
                        : "border-black/[0.08] bg-white text-[#52525b] shadow-[0_1px_2px_rgba(24,24,27,0.03)] hover:border-black/[0.18] hover:text-[#18181b]"
                    }`}
                  >
                    <FolderOutput
                      size={16}
                      strokeWidth={1.5}
                      className={`shrink-0 ${
                        isCustomOutput ? "text-[#5e56eb]" : "text-[#71717a]"
                      }`}
                    />
                    <span className="shrink-0 text-[#71717a]">输出</span>
                    <span className="truncate font-mono text-[#18181b]">
                      {outputFolderName}
                    </span>
                  </button>
                </Tooltip>

                {isCustomOutput && (
                  <Tooltip content="恢复默认子目录">
                    <button
                      type="button"
                      disabled={isCopying}
                      onClick={onResetOutputFolder}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#71717a] transition-colors hover:bg-black/[0.06] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 disabled:cursor-not-allowed disabled:opacity-45"
                      aria-label="恢复默认子目录"
                    >
                      <RotateCcw size={16} strokeWidth={1.5} />
                    </button>
                  </Tooltip>
                )}

                {outputReady && (
                  <Tooltip content="打开输出文件夹">
                    <button
                      type="button"
                      onClick={onOpenOutputFolder}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5e56eb] transition-colors hover:bg-[#5e56eb]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
                      aria-label="打开输出文件夹"
                    >
                      <ArrowUpRight size={16} strokeWidth={1.5} />
                    </button>
                  </Tooltip>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <Tooltip content="设置">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#3f3f46] transition-colors hover:bg-black/[0.06] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
              aria-label="设置"
            >
              <Settings size={18} strokeWidth={1.8} />
            </button>
          </Tooltip>
        </div>

        {isWindows && (
          <div className="flex h-full items-center">
            <button
              type="button"
              onClick={() => void handleMinimize()}
              className="flex h-full w-[60px] shrink-0 items-center justify-center text-[#3f3f46] transition-colors hover:bg-black/[0.06] hover:text-[#18181b]"
              aria-label="最小化"
            >
              <Minus size={18} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => void handleToggleMaximize()}
              className="flex h-full w-[60px] shrink-0 items-center justify-center text-[#3f3f46] transition-colors hover:bg-black/[0.06] hover:text-[#18181b]"
              aria-label={maximized ? "还原窗口" : "最大化"}
            >
              {maximized ? (
                <Copy size={15} strokeWidth={1.9} className="-scale-x-100" />
              ) : (
                <Square size={14} strokeWidth={1.9} />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleClose()}
              className="flex h-full w-[60px] shrink-0 items-center justify-center text-[#3f3f46] transition-colors hover:bg-[#dc2626] hover:text-white"
              aria-label="关闭窗口"
            >
              <X size={18} strokeWidth={1.9} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
