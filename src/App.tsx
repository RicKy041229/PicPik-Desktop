import { useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Toaster, toast } from "sonner";
import {
  AlertCircle,
  AlertTriangle,
  ClipboardPaste,
  Copy,
  FileDown,
  FolderCheck,
  FolderOutput,
  FolderUp,
  Info,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { version as PKG_VERSION } from "../package.json";
import { Modal } from "./components/Modal";
import { AnimatedCheck, AnimatedCount } from "./components/MotionPrimitives";
import { AppLogo, TitleBar } from "./components/TitleBar";
import { Tooltip, TooltipProvider } from "./components/Tooltip";

type PhotoItem = {
  name: string;
  path: string;
  matched: boolean;
  matched_token: string;
};

type ScanResult = {
  source_dir: string;
  output_dir: string;
  total: number;
  folder_size: number;
  matched_count: number;
  unmatched_count: number;
  not_found: string[];
  files: PhotoItem[];
};

type CopyResult = {
  output_dir: string;
  succeeded: string[];
  failed: [string, string][];
  skipped: string[];
};

type ConflictCheck = {
  output_dir: string;
  existing: string[];
};

type ExportLogResult = {
  export_path: string;
  log_dir: string;
  exported_files: number;
};

type ProgressPayload = {
  current: number;
  total: number;
  filename: string;
};

type ProgressState = "idle" | "running" | "success" | "error";
type ResultFilter = "all" | "found" | "missing";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function splitFileName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) {
    return { stem: name, ext: "" };
  }
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

function ViewfinderCorners({
  tone = "neutral",
}: {
  tone?: "neutral" | "brand" | "active";
}) {
  const colorClass =
    tone === "active"
      ? "border-[#5e56eb]"
      : tone === "brand"
        ? "border-[#5e56eb]/35"
        : "border-[#18181b]/16";

  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 left-2 h-2 w-2 rounded-tl-[2px] border-t border-l transition-colors ${colorClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 right-2 h-2 w-2 rounded-tr-[2px] border-t border-r transition-colors ${colorClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 left-2 h-2 w-2 rounded-bl-[2px] border-b border-l transition-colors ${colorClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-2 bottom-2 h-2 w-2 rounded-br-[2px] border-r border-b transition-colors ${colorClass}`}
      />
    </>
  );
}

export default function App() {
  const [sourceDir, setSourceDir] = useState("");
  const [defaultOutputDir, setDefaultOutputDir] = useState("");
  const [customOutputDir, setCustomOutputDir] = useState("");
  const [outputReady, setOutputReady] = useState(false);
  const [files, setFiles] = useState<PhotoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [folderSize, setFolderSize] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [notFound, setNotFound] = useState<string[]>([]);
  const [pattern, setPattern] = useState("");
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [busy, setBusy] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictFiles, setConflictFiles] = useState<string[]>([]);
  const [pendingSelected, setPendingSelected] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [appVersion, setAppVersion] = useState(PKG_VERSION);
  const [progress, setProgress] = useState<ProgressPayload>({
    current: 0,
    total: 0,
    filename: "",
  });
  const [progressState, setProgressState] = useState<ProgressState>("idle");
  const [folderConfirmTick, setFolderConfirmTick] = useState(0);
  const [folderJustLoaded, setFolderJustLoaded] = useState(false);
  const [justPasted, setJustPasted] = useState(false);
  const [justCopied, setJustCopied] = useState(false);
  const scanTimer = useRef<number | undefined>(undefined);
  const settledLogTimer = useRef<number | undefined>(undefined);
  const folderConfirmTimer = useRef<number | undefined>(undefined);
  const pasteTimer = useRef<number | undefined>(undefined);
  const copyDoneTimer = useRef<number | undefined>(undefined);
  const scanSeqRef = useRef(0);
  const copyingRef = useRef(false);
  const lastLoggedSignatureRef = useRef("");
  const lastSourceDirRef = useRef("");
  const sourceDirRef = useRef(sourceDir);
  const customOutputDirRef = useRef(customOutputDir);
  const patternRef = useRef(pattern);
  sourceDirRef.current = sourceDir;
  customOutputDirRef.current = customOutputDir;
  patternRef.current = pattern;

  const outputDir = customOutputDir || defaultOutputDir;
  const isCustomOutput = Boolean(
    customOutputDir && customOutputDir !== defaultOutputDir,
  );

  function normalizePathForCompare(path: string): string {
    const trimmed = path.trim().replace(/[\\/]+$/, "");
    return isWindows ? trimmed.toLowerCase() : trimmed;
  }

  useEffect(() => {
    return () => {
      window.clearTimeout(scanTimer.current);
      window.clearTimeout(settledLogTimer.current);
      window.clearTimeout(folderConfirmTimer.current);
      window.clearTimeout(pasteTimer.current);
      window.clearTimeout(copyDoneTimer.current);
    };
  }, []);

  function persistScanLog(
    inputText: string,
    matched: number,
    missing: string[],
    matchedFiles: string[],
  ) {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    const signature = `${sourceDirRef.current}::${trimmed}::${matched}::${missing.join(",")}`;
    if (signature === lastLoggedSignatureRef.current) return;
    lastLoggedSignatureRef.current = signature;

    void invoke("record_scan_log", {
      inputText,
      rawRegex: false,
      matchedCount: matched,
      notFound: missing,
      matchedFiles,
    }).catch(() => {
      // 日志失败不影响选片主流程
    });
  }

  function triggerFolderConfirmation() {
    setFolderConfirmTick((prev) => prev + 1);
    setFolderJustLoaded(true);
    window.clearTimeout(folderConfirmTimer.current);
    folderConfirmTimer.current = window.setTimeout(() => {
      setFolderJustLoaded(false);
    }, 1300);
  }

  const isWindows =
    typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|Macintosh/i.test(navigator.userAgent);

  async function runScan(
    folderPath: string,
    patternText: string,
    confirmImport = false,
  ) {
    if (copyingRef.current) return;
    const seq = ++scanSeqRef.current;
    window.clearTimeout(settledLogTimer.current);
    setBusy(true);
    setProgressState("idle");
    setProgress({ current: 0, total: 0, filename: "" });
    try {
      const result = await invoke<ScanResult>("scan_photos", {
        source: folderPath,
        patternText,
        rawRegex: false,
      });
      if (seq !== scanSeqRef.current || copyingRef.current) {
        return;
      }
      const folderChanged = result.source_dir !== lastSourceDirRef.current;
      lastSourceDirRef.current = result.source_dir;
      sourceDirRef.current = result.source_dir;
      setSourceDir(result.source_dir);
      setDefaultOutputDir(result.output_dir);
      if (folderChanged) {
        // Switching to a new shoot resets custom output so photos never land in a previous client's folder
        setCustomOutputDir("");
        customOutputDirRef.current = "";
      }
      setOutputReady(false);
      setJustCopied(false);
      setFiles(result.files);
      setTotal(result.total);
      setFolderSize(result.folder_size);
      setMatchedCount(result.matched_count);
      setNotFound(result.not_found);
      setCopyResult(null);
      if (folderChanged || confirmImport) {
        triggerFolderConfirmation();
      }

      // Only record uncopied scan logs once input settles for 2.5s and there are missed tokens
      if (patternText.trim() && result.not_found.length > 0) {
        const matchedNames = result.files.map((file) => file.name);
        settledLogTimer.current = window.setTimeout(() => {
          if (seq === scanSeqRef.current) {
            persistScanLog(
              patternText,
              result.matched_count,
              result.not_found,
              matchedNames,
            );
          }
        }, 2500);
      }
    } catch (error) {
      if (seq !== scanSeqRef.current || copyingRef.current) {
        return;
      }
      const errText = String(error);
      toast.error(errText);
    } finally {
      if (seq === scanSeqRef.current && !copyingRef.current) {
        setBusy(false);
      }
    }
  }

  async function handleDroppedPaths(paths: string[]) {
    if (copyingRef.current || !paths.length) return;
    if (paths.length > 1) {
      toast.warning("请一次只拖入一个文件夹");
      return;
    }
    window.clearTimeout(scanTimer.current);
    await runScan(paths[0], patternRef.current, true);
  }

  async function chooseFolder() {
    if (!isTauriRuntime() || copyingRef.current) return;
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "选择照片文件夹",
    });
    if (typeof selected === "string" && !copyingRef.current) {
      window.clearTimeout(scanTimer.current);
      await runScan(selected, patternRef.current, true);
    }
  }

  async function chooseOutputFolder() {
    if (!isTauriRuntime() || copyingRef.current || !sourceDirRef.current) return;
    const selected = await openDialog({
      directory: true,
      multiple: false,
      defaultPath: customOutputDirRef.current || defaultOutputDir || sourceDirRef.current,
      title: "选择输出文件夹",
    });
    if (typeof selected !== "string" || copyingRef.current) return;

    if (
      normalizePathForCompare(selected) ===
      normalizePathForCompare(sourceDirRef.current)
    ) {
      toast.warning("输出目录不能与原照片文件夹相同");
      return;
    }

    if (
      defaultOutputDir &&
      normalizePathForCompare(selected) ===
        normalizePathForCompare(defaultOutputDir)
    ) {
      setCustomOutputDir("");
      customOutputDirRef.current = "";
    } else {
      setCustomOutputDir(selected);
      customOutputDirRef.current = selected;
    }
    setOutputReady(false);
  }

  function resetOutputFolder() {
    if (copyingRef.current) return;
    setCustomOutputDir("");
    customOutputDirRef.current = "";
    setOutputReady(false);
  }

  function scheduleScan(nextPattern: string) {
    if (copyingRef.current) return;
    window.clearTimeout(scanTimer.current);
    window.clearTimeout(settledLogTimer.current);
    scanTimer.current = window.setTimeout(() => {
      const currentSource = sourceDirRef.current;
      if (currentSource && !copyingRef.current) {
        void runScan(currentSource, nextPattern);
      }
    }, 260);
  }

  async function pasteFromClipboard() {
    if (copyingRef.current) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        toast.info("剪贴板是空的");
        return;
      }
      setPattern(text);
      scheduleScan(text);
      setJustPasted(true);
      window.clearTimeout(pasteTimer.current);
      pasteTimer.current = window.setTimeout(() => setJustPasted(false), 1200);
    } catch {
      toast.error(
        isMac
          ? "读取剪贴板失败，请直接按 ⌘V 粘贴"
          : "读取剪贴板失败，请直接按 Ctrl+V 粘贴",
      );
    }
  }

  async function doCopy(selected: string[], mode: "overwrite" | "skip") {
    window.clearTimeout(scanTimer.current);
    window.clearTimeout(settledLogTimer.current);
    scanSeqRef.current += 1;
    copyingRef.current = true;
    setIsCopying(true);
    setBusy(true);
    setProgressState("running");
    setProgress({ current: 0, total: selected.length, filename: "" });

    try {
      const targetOutput = customOutputDirRef.current || null;
      const result = await invoke<CopyResult>("copy_selected", {
        source: sourceDirRef.current,
        files: selected,
        mode,
        outputDir: targetOutput,
      });
      setCopyResult(result);
      if (!targetOutput) {
        setDefaultOutputDir(result.output_dir);
      }
      setProgress({
        current: selected.length,
        total: selected.length,
        filename: "",
      });

      const succeededCount = result.succeeded.length;
      const skippedCount = result.skipped.length;
      const failedCount = result.failed.length;
      const allFailed =
        failedCount > 0 && succeededCount === 0 && skippedCount === 0;

      const summaryParts = [`成功 ${succeededCount} 张`];
      if (skippedCount > 0) {
        summaryParts.push(`跳过 ${skippedCount} 张`);
      }
      if (failedCount > 0) {
        summaryParts.push(`失败 ${failedCount} 张`);
      }

      if (allFailed) {
        const firstReason = result.failed[0]?.[1];
        const summary = firstReason
          ? `复制失败（共 ${failedCount} 张）：${firstReason}`
          : `复制失败，共 ${failedCount} 张未能写入`;
        setOutputReady(false);
        setJustCopied(false);
        setProgressState("error");
        toast.error(summary);
      } else if (failedCount > 0) {
        const summary = `复制完成（部分失败）：${summaryParts.join("，")}`;
        setOutputReady(true);
        setJustCopied(false);
        setProgressState("error");
        toast.warning(summary);
      } else {
        const summary =
          skippedCount === 0
            ? `复制完成，共 ${succeededCount} 张`
            : `复制完成：${summaryParts.join("，")}`;
        setOutputReady(true);
        setProgressState("success");
        setJustCopied(true);
        window.clearTimeout(copyDoneTimer.current);
        copyDoneTimer.current = window.setTimeout(() => {
          setJustCopied(false);
        }, 2200);
        toast.success(summary);
      }
    } catch (error) {
      const errText = `复制失败：${String(error)}`;
      setOutputReady(false);
      setJustCopied(false);
      setProgressState("error");
      toast.error(errText);
    } finally {
      copyingRef.current = false;
      setIsCopying(false);
      setBusy(false);
    }
  }

  async function copySelected() {
    if (copyingRef.current) return;
    const selected = files
      .filter((file) => file.matched)
      .map((file) => file.path);
    const currentSource = sourceDirRef.current;
    if (!currentSource || !selected.length) return;

    window.clearTimeout(scanTimer.current);
    window.clearTimeout(settledLogTimer.current);
    scanSeqRef.current += 1;

    // Record the final confirmed scan log when user commits to picking
    persistScanLog(
      patternRef.current,
      matchedCount,
      notFound,
      files.map((file) => file.name),
    );

    copyingRef.current = true;
    setIsCopying(true);
    setBusy(true);

    let handedOffToCopy = false;
    try {
      const check = await invoke<ConflictCheck>("check_copy_conflicts", {
        source: currentSource,
        files: selected,
        outputDir: customOutputDirRef.current || null,
      });

      if (!check.existing.length) {
        handedOffToCopy = true;
        await doCopy(selected, "skip");
        return;
      }

      setConflictFiles(check.existing);
      setPendingSelected(selected);
      setConflictOpen(true);
    } catch (error) {
      const errText = `检查输出文件夹失败：${String(error)}`;
      toast.error(errText);
    } finally {
      if (!handedOffToCopy) {
        copyingRef.current = false;
        setIsCopying(false);
        setBusy(false);
      }
    }
  }

  async function chooseCopyMode(mode: "overwrite" | "skip" | "cancel") {
    setConflictOpen(false);
    if (mode === "cancel") {
      setConflictFiles([]);
      setPendingSelected([]);
      return;
    }

    const selected = pendingSelected;
    setConflictFiles([]);
    setPendingSelected([]);
    await doCopy(selected, mode);
  }

  async function openOutputFolder() {
    if (!outputDir) return;
    try {
      await invoke("open_output_folder", { path: outputDir });
    } catch (error) {
      const errText = `打开输出文件夹失败：${String(error)}`;
      toast.error(errText);
    }
  }

  async function exportLogs() {
    setBusy(true);
    try {
      const result = await invoke<ExportLogResult>("export_logs");
      setSettingsOpen(false);
      const summary = `日志已导出，共 ${result.exported_files} 个日志文件`;
      toast.success(summary);
    } catch (error) {
      const errText = `导出日志失败：${String(error)}`;
      toast.error(errText);
    } finally {
      setBusy(false);
    }
  }

  function clearAll() {
    if (copyingRef.current) return;
    scanSeqRef.current += 1;
    window.clearTimeout(scanTimer.current);
    window.clearTimeout(settledLogTimer.current);
    window.clearTimeout(folderConfirmTimer.current);
    window.clearTimeout(copyDoneTimer.current);
    lastSourceDirRef.current = "";
    sourceDirRef.current = "";
    customOutputDirRef.current = "";
    lastLoggedSignatureRef.current = "";
    setBusy(false);
    setFolderJustLoaded(false);
    setJustCopied(false);
    setSourceDir("");
    setDefaultOutputDir("");
    setCustomOutputDir("");
    setOutputReady(false);
    setFiles([]);
    setTotal(0);
    setFolderSize(0);
    setMatchedCount(0);
    setNotFound([]);
    setPattern("");
    setResultFilter("all");
    setCopyResult(null);
    setConflictOpen(false);
    setConflictFiles([]);
    setPendingSelected([]);
    setProgress({ current: 0, total: 0, filename: "" });
    setProgressState("idle");
  }

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let disposed = false;
    let unlistenProgress: (() => void) | undefined;
    let unlistenDrop: (() => void) | undefined;

    void (async () => {
      try {
        const version = await getVersion();
        if (!disposed && version) {
          setAppVersion(version);
        }
      } catch {
        // Fallback to package.json version outside desktop runtime
      }

      unlistenProgress = await listen<ProgressPayload>(
        "copy-progress",
        (event) => {
          setProgress(event.payload);
        },
      );

      unlistenDrop = await getCurrentWebviewWindow().onDragDropEvent(
        (event) => {
          if (copyingRef.current) {
            setDragOver(false);
            return;
          }
          const type = event.payload.type;
          if (type === "enter" || type === "over") {
            setDragOver(true);
          } else if (type === "leave" || type === "drop") {
            setDragOver(false);
          }

          if (type === "drop") {
            void handleDroppedPaths(event.payload.paths);
          }
        },
      );

      if (disposed) {
        unlistenProgress?.();
        unlistenDrop?.();
      }
    })();

    return () => {
      disposed = true;
      unlistenProgress?.();
      unlistenDrop?.();
    };
  }, []);

  const missingRows = notFound.map((token) => ({
    key: `missing-${token}`,
    name: token,
    matchedToken: "—",
    kind: "missing" as const,
  }));
  const foundRows = files.map((file) => ({
    key: file.path,
    name: file.name,
    matchedToken: file.matched_token,
    kind: "found" as const,
  }));
  const tableRows = [...missingRows, ...foundRows];
  const filteredRows =
    resultFilter === "all"
      ? tableRows
      : tableRows.filter((row) => row.kind === resultFilter);

  const folderName =
    sourceDir.split(/[\\/]/).filter(Boolean).pop() || "照片文件夹";
  const outputFolderName =
    outputDir.split(/[\\/]/).filter(Boolean).pop() || "";

  const folderSizeText = (() => {
    if (folderSize < 1024) return `${folderSize} B`;
    if (folderSize < 1024 * 1024) return `${(folderSize / 1024).toFixed(1)} KB`;
    if (folderSize < 1024 * 1024 * 1024) {
      return `${(folderSize / 1024 / 1024).toFixed(1)} MB`;
    }
    return `${(folderSize / 1024 / 1024 / 1024).toFixed(2)} GB`;
  })();

  const progressPercent =
    progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : progressState === "success"
        ? 100
        : 0;

  const progressColor =
    progressState === "error"
      ? "bg-[#dc2626]"
      : notFound.length > 0
        ? "bg-[#b45309]"
        : progressState === "success"
          ? "bg-[#15803d]"
          : "bg-[#5e56eb]";

  const progressLabel =
    progressState === "success"
      ? "复制完成"
      : progressState === "error"
        ? "复制失败"
        : "正在复制";

  const hasContentToClear = Boolean(sourceDir || pattern || tableRows.length);
  const canPick = !busy && matchedCount > 0;

  const filterTabs: { id: ResultFilter; label: string; count: number }[] = [
    { id: "all", label: "全部", count: tableRows.length },
    { id: "found", label: "已匹配", count: foundRows.length },
    { id: "missing", label: "未找到", count: missingRows.length },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        {/* Seamless Two-Plane Desktop Shell (Linear / Things / Sequoia style — zero "+" crosshair) */}
        <div className="flex h-full w-full overflow-hidden bg-[#fafaf8] text-[#18181b] ring-1 ring-inset ring-black/[0.08] select-none">
          {/* Full-Height Unbroken Left Control Sidebar */}
          <aside className="flex w-[356px] shrink-0 flex-col border-r border-black/[0.07] bg-[#f3f3f1]">
            {/* Top 52px Draggable Brand Zone — reserves traffic-light space on macOS Overlay titlebar */}
            <div
              data-tauri-drag-region
              className={`flex h-[52px] shrink-0 items-center gap-3 ${
                isMac ? "pr-6 pl-[80px]" : "px-6"
              }`}
            >
              <AppLogo className="pointer-events-none h-7 w-7" />
              <div className="pointer-events-none flex items-baseline gap-2">
                <span className="text-[15px] leading-none font-semibold text-[#18181b]">
                  PicPik
                </span>
                <span className="font-mono text-[12px] leading-none text-[#71717a]">
                  @ricky29
                </span>
              </div>
            </div>

            {/* Sidebar Controls */}
            <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 pt-2 pb-6">
            {/* Balanced Folder Drop / Select Zone (176px -> ~194px at 110% zoom) + Clear Button (48px) */}
            <div className="flex shrink-0 flex-col gap-3">
              <motion.button
                type="button"
                disabled={isCopying}
                whileTap={isCopying ? undefined : { scale: 0.985 }}
                transition={{ duration: 0.12, ease: EASE_OUT }}
                onClick={chooseFolder}
                className={`group relative flex h-[176px] w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-xl px-5 py-5 text-center transition-[background-color,border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 disabled:cursor-not-allowed disabled:opacity-65 ${
                  dragOver
                    ? "brand-drop-surface-active border-[1.5px] border-dashed border-[#5e56eb] ring-2 ring-[#5e56eb]/20"
                    : folderJustLoaded
                      ? "brand-drop-loaded border-[1.5px] border-solid border-[#5e56eb]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_2px_8px_rgba(24,24,27,0.08)]"
                      : sourceDir
                        ? "brand-drop-loaded border-[1.5px] border-solid border-[#5e56eb]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_1px_4px_rgba(24,24,27,0.05)] hover:border-[#5e56eb]/60"
                        : "brand-drop-surface border-[1.5px] border-dashed border-[#5e56eb]/45 hover:border-[#5e56eb]/70"
                }`}
              >
                {/* Icon Anchor + Radial Expansion Wave from Icon Center */}
                <div className="relative flex items-center justify-center">
                  <AnimatePresence>
                    {folderConfirmTick > 0 && folderJustLoaded && (
                      <motion.span
                        key={`radial-fill-${folderConfirmTick}`}
                        aria-hidden="true"
                        initial={{ scale: 0.08, opacity: 0.9 }}
                        animate={{ scale: 1, opacity: [0.9, 0.55, 0] }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: 0.58,
                          ease: EASE_OUT,
                          opacity: {
                            duration: 0.58,
                            times: [0, 0.45, 1],
                            ease: "linear",
                          },
                        }}
                        className="pointer-events-none absolute top-1/2 left-1/2 z-0 -mt-[220px] -ml-[220px] h-[440px] w-[440px] rounded-full bg-[radial-gradient(circle,rgba(94,86,235,0.28)_0%,rgba(94,86,235,0.16)_48%,rgba(70,128,245,0.08)_74%,transparent_100%)]"
                      />
                    )}
                  </AnimatePresence>
                  <AnimatePresence>
                    {folderConfirmTick > 0 && folderJustLoaded && (
                      <motion.span
                        key={`radial-ring-${folderConfirmTick}`}
                        aria-hidden="true"
                        initial={{ scale: 0.1, opacity: 0.7 }}
                        animate={{ scale: 1, opacity: [0.7, 0.35, 0] }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: 0.52,
                          ease: EASE_OUT,
                          opacity: {
                            duration: 0.52,
                            times: [0, 0.4, 1],
                            ease: "linear",
                          },
                        }}
                        className="pointer-events-none absolute top-1/2 left-1/2 z-0 -mt-[220px] -ml-[220px] h-[440px] w-[440px] rounded-full border-[1.5px] border-[#5e56eb]/40"
                      />
                    )}
                  </AnimatePresence>

                  <motion.span
                    animate={
                      dragOver
                        ? { y: -3, scale: 1.05 }
                        : folderJustLoaded
                          ? { y: 0, scale: [1, 1.08, 1] }
                          : { y: 0, scale: 1 }
                    }
                    transition={{
                      duration: folderJustLoaded ? 0.32 : 0.18,
                      delay: folderJustLoaded ? 0.1 : 0,
                      ease: EASE_OUT,
                    }}
                    className={`relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-[background-color,border-color,color,box-shadow] duration-200 ${
                      dragOver
                        ? "brand-gradient-bg border-transparent text-white shadow-[0_2px_6px_rgba(24,24,27,0.12)]"
                        : folderJustLoaded
                          ? "border-transparent bg-[#15803d] text-white shadow-[0_2px_6px_rgba(24,24,27,0.12)] delay-100"
                          : sourceDir
                            ? "brand-gradient-bg border-transparent text-white shadow-[0_1px_4px_rgba(24,24,27,0.1)]"
                            : "border-[#5e56eb]/20 bg-white text-[#5e56eb] shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                    }`}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {folderJustLoaded ? (
                        <motion.span
                          key={`folder-ok-${folderConfirmTick}`}
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.92 }}
                          transition={{
                            duration: 0.16,
                            delay: 0.12,
                            ease: EASE_OUT,
                          }}
                          className="flex items-center justify-center"
                        >
                          <AnimatedCheck size={18} strokeWidth={1.5} />
                        </motion.span>
                      ) : sourceDir ? (
                        <motion.span
                          key="folder-loaded"
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.92 }}
                          transition={{ duration: 0.14, ease: EASE_OUT }}
                          className="flex items-center justify-center"
                        >
                          <FolderCheck size={18} strokeWidth={1.5} />
                        </motion.span>
                      ) : (
                        <motion.span
                          key="folder-empty"
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.92 }}
                          transition={{ duration: 0.14, ease: EASE_OUT }}
                          className="flex items-center justify-center"
                        >
                          <FolderUp size={18} strokeWidth={1.5} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.span>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {sourceDir ? (
                    <motion.div
                      key={`${sourceDir}-${folderConfirmTick}`}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{
                        duration: 0.24,
                        delay: folderJustLoaded ? 0.18 : 0,
                        ease: EASE_OUT,
                      }}
                      className="relative z-10 w-full space-y-1"
                    >
                      <div
                        className="line-clamp-2 break-all text-[15px] leading-5 font-medium text-[#18181b]"
                        title={sourceDir}
                      >
                        {folderName}
                      </div>
                      <div className="font-mono text-[12px] leading-4 text-[#52525b] tabular-nums">
                        {total} 张 · {folderSizeText}
                      </div>
                      <div className="pt-1 text-[12px] leading-4 font-medium text-[#5e56eb] transition-colors group-hover:text-[#4c44d8]">
                        {folderJustLoaded ? "已导入" : "点击更换"}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="empty-folder-hint"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="relative z-10 space-y-1"
                    >
                      <div className="text-[15px] leading-5 font-medium text-[#18181b]">
                        {dragOver ? "松开导入" : "拖入照片文件夹"}
                      </div>
                      <div className="text-[12px] leading-4 text-[#52525b]">
                        或{" "}
                        <span className="font-medium text-[#5e56eb]">
                          点击选择
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.button>

              <button
                type="button"
                disabled={busy || !hasContentToClear}
                onClick={clearAll}
                className="flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-black/[0.1] bg-white px-4 text-[14px] font-medium text-[#52525b] shadow-[0_1px_2px_rgba(24,24,27,0.04)] transition-[background-color,border-color,color] hover:border-black/[0.18] hover:bg-[#fafaf8] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw size={16} strokeWidth={1.5} />
                <span>一键清空</span>
              </button>
            </div>

            {/* Pattern Input Box — balanced height (~216px at default window) filling remaining sidebar cleanly */}
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="pattern-input"
                  className="text-[13px] leading-5 font-medium text-[#18181b]"
                >
                  筛选编号
                </label>

                <Tooltip content="粘贴剪贴板">
                  <button
                    type="button"
                    disabled={isCopying}
                    onClick={() => void pasteFromClipboard()}
                    className={`flex h-7 items-center gap-2 rounded-md border px-2 text-[12px] leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 disabled:cursor-not-allowed disabled:opacity-45 ${
                      justPasted
                        ? "border-[#15803d]/30 bg-[#15803d]/[0.07] text-[#15803d]"
                        : "border-black/[0.1] bg-white text-[#52525b] hover:border-[#5e56eb]/40 hover:text-[#5e56eb]"
                    }`}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {justPasted ? (
                        <span
                          key="pasted"
                          className="inline-flex items-center gap-2"
                        >
                          <AnimatedCheck size={16} strokeWidth={1.5} />
                          <span>已粘贴</span>
                        </span>
                      ) : (
                        <motion.span
                          key="paste"
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.92 }}
                          transition={{ duration: 0.14, ease: EASE_OUT }}
                          className="inline-flex items-center gap-2"
                        >
                          <ClipboardPaste size={16} strokeWidth={1.5} />
                          <span>粘贴</span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </button>
                </Tooltip>
              </div>

              <textarea
                id="pattern-input"
                disabled={isCopying}
                className="min-h-[140px] w-full flex-1 resize-none rounded-lg border border-black/[0.15] bg-white p-3 font-mono text-[14px] leading-6 text-[#18181b] shadow-[inset_0_1px_2px_rgba(24,24,27,0.06)] select-text cursor-text placeholder:font-sans placeholder:text-[13px] placeholder:leading-6 placeholder:text-[#a1a1aa] transition-[border-color,box-shadow] hover:border-black/[0.24] focus:border-[#5e56eb] focus:outline-none focus:ring-2 focus:ring-[#5e56eb]/18 disabled:cursor-not-allowed disabled:bg-[#f7f7f5] disabled:opacity-60"
                placeholder={"粘贴或输入编号，例如：\n1001, 1002\n0234 0567\nDSC_0889"}
                value={pattern}
                onChange={(event) => {
                  const nextPattern = event.target.value;
                  setPattern(nextPattern);
                  scheduleScan(nextPattern);
                }}
              />
            </div>

            {/* Primary CTA — tall, generous 60px flagship action button */}
            <div className="flex shrink-0 flex-col gap-2">
              <motion.button
                type="button"
                whileTap={canPick ? { scale: 0.985 } : undefined}
                transition={{ duration: 0.12, ease: EASE_OUT }}
                disabled={!canPick && !justCopied}
                onClick={() => {
                  if (canPick) void copySelected();
                }}
                className={`flex h-[60px] w-full items-center justify-center gap-2 rounded-xl px-5 text-[16px] font-medium transition-[filter,transform,background-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/40 ${
                  justCopied
                    ? "bg-[#15803d] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_8px_rgba(24,24,27,0.12)]"
                    : progressState === "running"
                      ? "brand-gradient-bg cursor-wait text-white opacity-90"
                      : canPick
                        ? "brand-gradient-bg text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(24,24,27,0.12)] hover:brightness-[1.04]"
                        : "cursor-not-allowed border border-black/[0.06] bg-[#e7e7e4] text-[#71717a]"
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {justCopied ? (
                    <motion.span
                      key="cta-done"
                      initial={{ opacity: 0, y: 4, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="inline-flex items-center gap-2"
                    >
                      <AnimatedCheck size={18} strokeWidth={1.5} />
                      <span>已完成</span>
                    </motion.span>
                  ) : progressState === "running" ? (
                    <motion.span
                      key="cta-running"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="inline-flex items-center gap-2"
                    >
                      <Loader2
                        size={18}
                        strokeWidth={1.5}
                        className="animate-spin"
                      />
                      <span>复制中…</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="cta-idle"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="inline-flex items-center gap-2"
                    >
                      <Copy size={18} strokeWidth={1.5} />
                      <span>一键选片</span>
                      {matchedCount > 0 && (
                        <span
                          className={`rounded-[4px] px-2 py-0.5 font-mono text-[13px] leading-4 tabular-nums ${
                            canPick
                              ? "bg-white/20 text-white"
                              : "bg-black/[0.06] text-[#52525b]"
                          }`}
                        >
                          {matchedCount}
                        </span>
                      )}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>

              <AnimatePresence>
                {outputReady && outputDir && (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    onClick={() => void openOutputFolder()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#5e56eb]/30 bg-[#5e56eb]/[0.06] px-4 text-[13px] font-medium text-[#4c44d8] transition-colors hover:border-[#5e56eb]/45 hover:bg-[#5e56eb]/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
                  >
                    <FolderOutput size={16} strokeWidth={1.5} />
                    <span>打开输出文件夹</span>
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Minimal Footer About Icon */}
            <div className="flex shrink-0 items-center">
              <Tooltip content={`关于 PicPik · v${appVersion}`} side="right">
                <button
                  type="button"
                  onClick={() => setAboutOpen(true)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#71717a] transition-colors hover:bg-black/[0.06] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
                  aria-label="关于 PicPik"
                >
                  <Info size={16} strokeWidth={1.5} />
                </button>
              </Tooltip>
            </div>
            </div>
          </aside>

          {/* Right Main Result Column — open 52px borderless header + workspace cards */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#fafaf8]">
            <TitleBar
              hasSource={Boolean(sourceDir)}
              outputDir={outputDir}
              outputFolderName={outputFolderName}
              isCustomOutput={isCustomOutput}
              outputReady={outputReady}
              isCopying={isCopying}
              onChooseOutputFolder={() => void chooseOutputFolder()}
              onResetOutputFolder={resetOutputFolder}
              onOpenOutputFolder={() => void openOutputFolder()}
              onOpenSettings={() => setSettingsOpen(true)}
              isWindows={isWindows}
            />

            <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-hidden px-6 pt-2 pb-6">
            {/* Spacious Metrics & Animated Filter Strip */}
            <div className="flex shrink-0 items-center justify-between gap-4 rounded-xl border border-black/[0.08] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
              <div className="flex items-center gap-8 tabular-nums">
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 text-[#71717a]">
                    原片
                  </span>
                  <AnimatedCount
                    value={total}
                    className="font-mono text-[22px] leading-none font-medium text-[#18181b]"
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="h-7 w-px bg-black/[0.08]"
                />
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 text-[#71717a]">
                    已匹配
                  </span>
                  <AnimatedCount
                    value={matchedCount}
                    className={`font-mono text-[22px] leading-none font-medium ${
                      matchedCount > 0 ? "text-[#5e56eb]" : "text-[#18181b]"
                    }`}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="h-7 w-px bg-black/[0.08]"
                />
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] leading-4 text-[#71717a]">
                    未找到
                  </span>
                  <AnimatedCount
                    value={notFound.length}
                    className={`font-mono text-[22px] leading-none font-medium ${
                      notFound.length > 0 ? "text-[#dc2626]" : "text-[#71717a]"
                    }`}
                  />
                </div>
              </div>

              {/* Segmented Filter Control */}
              <div
                role="tablist"
                aria-label="结果筛选"
                className="flex items-center rounded-lg bg-[#f3f3f0] p-1"
              >
                {filterTabs.map((tab) => {
                  const active = resultFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => setResultFilter(tab.id)}
                      className={`relative flex h-8 items-center gap-2 rounded-[4px] px-3 text-[13px] leading-4 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 ${
                        active
                          ? "text-[#18181b]"
                          : "text-[#71717a] hover:text-[#18181b]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="result-filter-pill"
                          transition={{ duration: 0.18, ease: EASE_OUT }}
                          className="absolute inset-0 rounded-[4px] bg-white shadow-[0_1px_2px_rgba(24,24,27,0.06)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                      <span className="relative z-10 font-mono text-[12px] text-[#71717a] tabular-nums">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Result Contact-Sheet Table Card */}
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-black/[0.08] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)]">
              <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead className="sticky top-0 z-10 border-b border-black/[0.08] bg-[#f7f7f5]">
                    <tr className="h-11">
                      <th className="px-5 text-[12px] font-medium text-[#52525b]">
                        文件 / 编号
                      </th>
                      <th className="w-44 px-5 text-[12px] font-medium text-[#52525b]">
                        匹配到
                      </th>
                      <th className="w-28 px-5 text-right text-[12px] font-medium text-[#52525b]">
                        状态
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredRows.map((row) => {
                      const parts =
                        row.kind === "found"
                          ? splitFileName(row.name)
                          : { stem: row.name, ext: "" };
                      return (
                        <tr
                          key={row.key}
                          tabIndex={0}
                          className={`h-12 transition-colors focus-visible:outline-none focus-visible:shadow-[inset_2px_0_0_#5e56eb] ${
                            row.kind === "missing"
                              ? "bg-[#dc2626]/[0.035] hover:bg-[#dc2626]/[0.06] focus-visible:bg-[#dc2626]/[0.07]"
                              : "hover:bg-[#fafaf8] focus-visible:bg-[#f3f3f0]"
                          }`}
                        >
                          <td className="px-5 py-2 font-mono text-[14px] leading-5 text-[#18181b] select-text">
                            <span className="break-all">
                              {parts.stem}
                              {parts.ext && (
                                <span className="text-[#71717a]">
                                  {parts.ext}
                                </span>
                              )}
                            </span>
                            {row.kind === "missing" && (
                              <span className="ml-2 inline-block rounded-[4px] bg-black/[0.06] px-2 py-0.5 font-sans text-[12px] leading-4 text-[#52525b]">
                                编号
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2 font-mono text-[13px] leading-5 text-[#52525b] tabular-nums select-text">
                            {row.matchedToken}
                          </td>
                          <td className="px-5 py-2 text-right">
                            {row.kind === "missing" ? (
                              <span className="inline-flex items-center justify-end gap-2 text-[13px] leading-5 font-medium text-[#dc2626]">
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full bg-[#dc2626]"
                                />
                                未找到
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-end gap-2 text-[13px] leading-5 font-medium text-[#18181b]">
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 rounded-full bg-[#15803d]"
                                />
                                已匹配
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Light-table contact-sheet empty state (Soft Brand Blue-Violet) */}
                {!tableRows.length && (
                  <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="relative flex h-16 w-24 items-center justify-center rounded-lg border border-black/[0.08] bg-[#fafaf8]">
                      <ViewfinderCorners tone="brand" />
                      <div className="grid grid-cols-3 gap-1">
                        <span className="h-4 w-4 rounded-[2px] border border-black/[0.08] bg-white" />
                        <span className="h-4 w-4 rounded-[2px] brand-gradient-bg opacity-55" />
                        <span className="h-4 w-4 rounded-[2px] border border-black/[0.08] bg-white" />
                        <span className="h-4 w-4 rounded-[2px] border border-black/[0.08] bg-white" />
                        <span className="h-4 w-4 rounded-[2px] border border-black/[0.08] bg-white" />
                        <span className="h-4 w-4 rounded-[2px] brand-gradient-bg opacity-55" />
                      </div>
                    </div>

                    <p className="mt-4 text-[14px] leading-5 font-medium text-[#18181b] tabular-nums">
                      {sourceDir
                        ? `已载入 ${total} 张照片`
                        : "还没有选片结果"}
                    </p>
                    <p className="mt-1 text-[13px] leading-5 text-[#71717a]">
                      {sourceDir
                        ? "在左侧粘贴编号开始匹配"
                        : "支持 JPG、PNG、HEIC 及相机 RAW 格式"}
                    </p>
                  </div>
                )}

                {tableRows.length > 0 && filteredRows.length === 0 && (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                    <p className="text-[14px] font-medium text-[#18181b]">
                      {resultFilter === "missing"
                        ? "没有未找到的编号"
                        : "暂无结果"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setResultFilter("all")}
                      className="rounded-md px-2 py-1 text-[13px] font-medium text-[#5e56eb] transition-colors hover:text-[#4c44d8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
                    >
                      查看全部
                    </button>
                  </div>
                )}
              </div>

              {copyResult && (
                <div className="flex h-9 shrink-0 items-center justify-between border-t border-black/[0.07] bg-[#fafaf8] px-5 font-mono text-[12px] text-[#71717a] tabular-nums">
                  <span>
                    上次复制：成功 {copyResult.succeeded.length} 张
                    {copyResult.skipped.length > 0
                      ? ` · 跳过 ${copyResult.skipped.length} 张`
                      : ""}
                    {copyResult.failed.length > 0
                      ? ` · 失败 ${copyResult.failed.length} 张`
                      : ""}
                  </span>
                  <span className="truncate">{outputFolderName}</span>
                </div>
              )}
            </section>

            {/* Animated Bottom Copy Progress Drawer */}
            <AnimatePresence>
              {progressState !== "idle" && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.99 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className={`shrink-0 rounded-xl border bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors duration-200 ${
                    progressState === "success"
                      ? "border-[#15803d]/30"
                      : progressState === "error"
                        ? "border-[#dc2626]/30"
                        : "border-black/[0.08]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[13px] leading-5">
                    <div className="flex items-center gap-2 font-medium text-[#18181b] tabular-nums">
                      <AnimatePresence mode="wait" initial={false}>
                        {progressState === "success" ? (
                          <motion.span
                            key="prog-success"
                            initial={{ opacity: 0, scale: 0.92 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.16, ease: EASE_OUT }}
                            className="flex items-center justify-center text-[#15803d]"
                          >
                            <AnimatedCheck size={16} strokeWidth={1.5} />
                          </motion.span>
                        ) : progressState === "error" ? (
                          <motion.span
                            key="prog-error"
                            initial={{ opacity: 0, scale: 0.92 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.16, ease: EASE_OUT }}
                            className="flex items-center justify-center text-[#dc2626]"
                          >
                            <AlertCircle size={16} strokeWidth={1.5} />
                          </motion.span>
                        ) : (
                          <motion.span
                            key="prog-running"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.14, ease: EASE_OUT }}
                            className="flex items-center justify-center text-[#5e56eb]"
                          >
                            <Loader2
                              size={16}
                              strokeWidth={1.5}
                              className="animate-spin"
                            />
                          </motion.span>
                        )}
                      </AnimatePresence>
                      <span>{progressLabel}</span>
                      <span className="font-mono text-[12px] font-normal text-[#71717a]">
                        {progress.current} / {progress.total}
                      </span>
                    </div>
                    <span className="font-mono text-[13px] font-medium text-[#18181b] tabular-nums">
                      {progressPercent}%
                    </span>
                  </div>

                  <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-black/[0.07]">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: progressPercent / 100 }}
                      transition={{ duration: 0.24, ease: EASE_OUT }}
                      className={`relative h-full w-full origin-left overflow-hidden rounded-full ${progressColor}`}
                    >
                      {progressState === "running" && (
                        <span
                          aria-hidden="true"
                          className="progress-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.42),transparent)]"
                        />
                      )}
                    </motion.div>
                  </div>

                  <AnimatePresence mode="wait">
                    {progress.filename && (
                      <motion.div
                        key={progress.filename}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.12 }}
                        className="mt-2 truncate font-mono text-[12px] leading-4 text-[#71717a]"
                      >
                        {progress.filename}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
            </main>
          </div>

        {/* Duplicate Conflict Dialog */}
        <Modal
          open={conflictOpen}
          onOpenChange={(open) => {
            if (!open) void chooseCopyMode("cancel");
          }}
          title="发现重复照片"
          description={`输出目录已有 ${conflictFiles.length} 个同名文件`}
          maxWidth="max-w-md"
          icon={
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#b45309]/10 text-[#b45309]">
              <AlertTriangle size={16} strokeWidth={1.5} />
            </span>
          }
          footer={
            <>
              <button
                type="button"
                onClick={() => void chooseCopyMode("cancel")}
                className="h-9 rounded-lg border border-black/[0.12] bg-white px-4 text-[13px] font-medium text-[#52525b] transition-colors hover:bg-[#f3f3f0] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void chooseCopyMode("skip")}
                className="h-9 rounded-lg border border-black/[0.12] bg-white px-4 text-[13px] font-medium text-[#18181b] transition-colors hover:bg-[#f3f3f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
              >
                跳过已有
              </button>
              <button
                type="button"
                onClick={() => void chooseCopyMode("overwrite")}
                className="h-9 rounded-lg bg-[#5e56eb] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#4c44d8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
              >
                覆盖已有
              </button>
            </>
          }
        >
          <div className="max-h-48 overflow-y-auto rounded-lg border border-black/[0.08] bg-[#fafaf8] p-3">
            {conflictFiles.map((name) => (
              <div
                key={name}
                className="truncate py-1 font-mono text-[12px] leading-4 text-[#52525b]"
              >
                {name}
              </div>
            ))}
          </div>
        </Modal>

        {/* About Dialog */}
        <Modal
          open={aboutOpen}
          onOpenChange={setAboutOpen}
          title="PicPik"
          description="本地按编号选片工具"
          icon={<AppLogo className="h-9 w-9 rounded-lg" />}
          footer={
            <button
              type="button"
              onClick={() => setAboutOpen(false)}
              className="h-9 rounded-lg border border-black/[0.12] bg-white px-4 text-[13px] font-medium text-[#52525b] transition-colors hover:bg-[#f3f3f0] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
            >
              关闭
            </button>
          }
        >
          <div className="divide-y divide-black/[0.06] rounded-lg border border-black/[0.08] bg-[#fafaf8] px-4 text-[13px] leading-5">
            <div className="flex items-center justify-between py-3">
              <span className="text-[#71717a]">版本</span>
              <span className="font-mono text-[#18181b] tabular-nums">
                {appVersion}
              </span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#71717a]">开发者</span>
              <span className="font-mono text-[#18181b]">ricky29</span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#71717a]">反馈邮箱</span>
              <span className="font-mono text-[#18181b] select-text">
                ruiqi233@gmail.com
              </span>
            </div>
          </div>
        </Modal>

        {/* Settings Dialog */}
        <Modal
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          title="设置"
          footer={
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="h-9 rounded-lg border border-black/[0.12] bg-white px-4 text-[13px] font-medium text-[#52525b] transition-colors hover:bg-[#f3f3f0] hover:text-[#18181b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35"
            >
              关闭
            </button>
          }
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-black/[0.08] bg-[#fafaf8] p-4">
              <div className="text-[13px] leading-5 font-medium text-[#18181b]">
                匹配日志
              </div>
              <p className="mt-1 text-[12px] leading-5 text-[#52525b]">
                只记录输入的编号和匹配结果，不读取照片内容，最多保留 3 个月。
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void exportLogs()}
              className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e56eb]/35 ${
                busy
                  ? "cursor-not-allowed border border-black/[0.06] bg-[#e7e7e4] text-[#71717a]"
                  : "bg-[#5e56eb] text-white hover:bg-[#4c44d8]"
              }`}
            >
              <FileDown size={16} strokeWidth={1.5} />
              <span>导出日志</span>
            </button>
          </div>
        </Modal>

        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "font-sans text-[13px]",
          }}
        />
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}
