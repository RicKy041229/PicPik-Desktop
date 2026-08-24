import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { Settings } from "lucide-react";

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

const BASE_WIDTH = 1060;
const BASE_HEIGHT = 760;

export default function App() {
  const [sourceDir, setSourceDir] = useState("");
  const [outputDir, setOutputDir] = useState("");
  const [outputReady, setOutputReady] = useState(false);
  const [files, setFiles] = useState<PhotoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [folderSize, setFolderSize] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [notFound, setNotFound] = useState<string[]>([]);
  const [pattern, setPattern] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("请选择照片文件夹");
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictFiles, setConflictFiles] = useState<string[]>([]);
  const [pendingSelected, setPendingSelected] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progress, setProgress] = useState<ProgressPayload>({
    current: 0,
    total: 0,
    filename: "",
  });
  const [progressState, setProgressState] = useState<ProgressState>("idle");
  const [uiScale, setUiScale] = useState(1);
  const scanTimer = useRef<number | undefined>(undefined);
  const patternRef = useRef(pattern);
  const lastScaleRef = useRef(0);
  patternRef.current = pattern;

  useEffect(() => {
    const updateUiScale = async () => {
      const isWindows = navigator.userAgent.includes("Windows");
      if (!isWindows) {
        if (lastScaleRef.current !== 1) {
          lastScaleRef.current = 1;
          setUiScale(1);
        }
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const screenWidth = window.screen?.width || 1920;
      let nextScale = 0.84;

      if (screenWidth >= 2560 && dpr >= 2) {
        nextScale = 0.9;
      } else if (screenWidth >= 1920) {
        nextScale = 0.86;
      } else if (screenWidth >= 1440) {
        nextScale = 0.84;
      } else {
        nextScale = 0.82;
      }

      if (Math.abs(nextScale - lastScaleRef.current) < 0.01) {
        return;
      }

      lastScaleRef.current = nextScale;
      setUiScale(nextScale);

      const windowInstance = getCurrentWebviewWindow();
      await windowInstance.setSize(
        new LogicalSize(
          Math.round(BASE_WIDTH * nextScale),
          Math.round(BASE_HEIGHT * nextScale),
        ),
      );
    };

    void updateUiScale();
    const handleResize = () => {
      void updateUiScale();
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  async function runScan(folderPath: string, patternText: string) {
    setBusy(true);
    setProgressState("idle");
    setProgress({ current: 0, total: 0, filename: "" });
    try {
      const result = await invoke<ScanResult>("scan_photos", {
        source: folderPath,
        patternText,
        rawRegex: false,
      });
      setSourceDir(result.source_dir);
      setOutputDir(result.output_dir);
      setOutputReady(false);
      setFiles(result.files);
      setTotal(result.total);
      setFolderSize(result.folder_size);
      setMatchedCount(result.matched_count);
      setNotFound(result.not_found);
      setCopyResult(null);
      setMessage(
        `匹配 ${result.matched_count} 张，未找到 ${result.not_found.length} 个编号`,
      );

      if (patternText.trim()) {
        void invoke("record_scan_log", {
          inputText: patternText,
          rawRegex: false,
          matchedCount: result.matched_count,
          notFound: result.not_found,
          matchedFiles: result.files.map((file) => file.name),
        }).catch(() => {
          // 日志失败不影响选片主流程
        });
      }
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleDroppedPaths(paths: string[]) {
    if (!paths.length) return;
    if (paths.length > 1) {
      setMessage("请一次只拖入一个文件夹");
      return;
    }
    await runScan(paths[0], patternRef.current);
  }

  async function chooseFolder() {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "选择照片文件夹",
    });
    if (typeof selected === "string") {
      await runScan(selected, pattern);
    }
  }

  function scheduleScan(nextPattern: string) {
    window.clearTimeout(scanTimer.current);
    scanTimer.current = window.setTimeout(() => {
      if (sourceDir) {
        void runScan(sourceDir, nextPattern);
      }
    }, 300);
  }

  async function doCopy(selected: string[], mode: "overwrite" | "skip") {
    setBusy(true);
    setProgressState("running");
    setMessage(mode === "overwrite" ? "正在覆盖复制，请稍候…" : "正在复制，请稍候…");
    setProgress({ current: 0, total: selected.length, filename: "" });

    try {
      const result = await invoke<CopyResult>("copy_selected", {
        source: sourceDir,
        files: selected,
        mode,
      });
      setCopyResult(result);
      setOutputDir(result.output_dir);
      setOutputReady(true);
      setProgress({ current: selected.length, total: selected.length, filename: "" });
      setProgressState("success");
      setMessage(
        `复制完成：成功 ${result.succeeded.length} 张，失败 ${result.failed.length} 张，跳过 ${result.skipped.length} 张`,
      );
    } catch (error) {
      setProgressState("error");
      setMessage(`复制失败：${String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function copySelected() {
    const selected = files.filter((file) => file.matched).map((file) => file.path);
    if (!sourceDir || !selected.length) return;

    setBusy(true);
    setMessage("正在检查输出文件夹…");

    try {
      const check = await invoke<ConflictCheck>("check_copy_conflicts", {
        source: sourceDir,
        files: selected,
      });

      if (!check.existing.length) {
        await doCopy(selected, "skip");
        return;
      }

      setConflictFiles(check.existing);
      setPendingSelected(selected);
      setConflictOpen(true);
    } catch (error) {
      setMessage(`检查输出文件夹失败：${String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function chooseCopyMode(mode: "overwrite" | "skip" | "cancel") {
    setConflictOpen(false);
    if (mode === "cancel") {
      setConflictFiles([]);
      setPendingSelected([]);
      setMessage("已取消复制");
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
      setMessage(`打开输出文件夹失败：${String(error)}`);
    }
  }

  async function exportLogs() {
    setBusy(true);
    try {
      const result = await invoke<ExportLogResult>("export_logs");
      setSettingsOpen(false);
      setMessage(`日志已导出，共 ${result.exported_files} 个日志文件`);
    } catch (error) {
      setMessage(`导出日志失败：${String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  function clearAll() {
    window.clearTimeout(scanTimer.current);
    setSourceDir("");
    setOutputDir("");
    setOutputReady(false);
    setFiles([]);
    setTotal(0);
    setFolderSize(0);
    setMatchedCount(0);
    setNotFound([]);
    setPattern("");
    setCopyResult(null);
    setConflictOpen(false);
    setConflictFiles([]);
    setPendingSelected([]);
    setMessage("请选择照片文件夹");
    setProgress({ current: 0, total: 0, filename: "" });
    setProgressState("idle");
  }

  useEffect(() => {
    let disposed = false;
    let unlistenProgress: (() => void) | undefined;
    let unlistenDrop: (() => void) | undefined;

    void (async () => {
      unlistenProgress = await listen<ProgressPayload>("copy-progress", (event) => {
        setProgress(event.payload);
      });

      unlistenDrop = await getCurrentWebviewWindow().onDragDropEvent((event) => {
        const type = event.payload.type;
        if (type === "enter" || type === "over") {
          setDragOver(true);
        } else if (type === "leave" || type === "drop") {
          setDragOver(false);
        }

        if (type === "drop") {
          void handleDroppedPaths(event.payload.paths);
        }
      });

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

  const outputRows = files;
  const missingRows = notFound.map((token) => ({
    key: `missing-${token}`,
    name: token,
    matchedToken: "—",
    kind: "missing" as const,
  }));
  const foundRows = outputRows.map((file) => ({
    key: file.path,
    name: file.name,
    matchedToken: file.matched_token,
    kind: "found" as const,
  }));
  const tableRows = [...missingRows, ...foundRows];
  const folderName = sourceDir.split(/[\\/]/).filter(Boolean).pop() || "照片文件夹";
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
      ? "bg-red-500"
      : notFound.length > 0
        ? "bg-orange-500"
        : progressState === "success"
          ? "bg-green-500"
          : "bg-blue-500";
  const progressLabel =
    progressState === "success"
      ? "复制完成"
      : progressState === "error"
        ? "复制失败"
        : "正在复制";

  return (
    <div
      className="flex overflow-hidden bg-white text-neutral-900"
      style={{
        width: BASE_WIDTH,
        height: BASE_HEIGHT,
        transform: `scale(${uiScale})`,
        transformOrigin: "top left",
      }}
    >
      <aside className="flex w-72 shrink-0 flex-col gap-4 border-r border-neutral-200 bg-neutral-50 p-5">
        <div>
          <h1 className="flex items-baseline gap-2 text-xl font-bold">
            PicPik
            <span className="text-xs font-medium text-neutral-400">@ricky29</span>
          </h1>
          <p className="mt-1 text-sm text-neutral-500">拖入文件夹，输入编号，一键复制。</p>
        </div>

        <button
          type="button"
          onClick={chooseFolder}
          className={`flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 text-center ${
            dragOver
              ? "border-blue-500 bg-blue-50"
              : "border-neutral-300 bg-white hover:border-blue-500 hover:bg-blue-50"
          }`}
        >
          {sourceDir ? (
            <>
              <span className="text-3xl">📁</span>
              <span className="break-all font-medium">{folderName}</span>
              <span className="text-xs text-neutral-500">
                {folderSizeText} · {total} 张照片
              </span>
            </>
          ) : (
            <>
              <span className="text-3xl">📁</span>
              <span className="font-medium">把照片文件夹拖到这里</span>
              <span className="text-xs text-neutral-400">也可以点击选择文件夹</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={clearAll}
          className="h-9 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-700 hover:bg-neutral-100"
        >
          一键清空
        </button>

        <label className="text-sm font-medium">筛选编号</label>
        <textarea
          className="min-h-40 resize-y rounded-lg border border-neutral-300 bg-white p-3 text-sm outline-none focus:border-blue-500"
          placeholder={"例如：\n1001\n0234 0567\n889"}
          value={pattern}
          onChange={(event) => {
            const nextPattern = event.target.value;
            setPattern(nextPattern);
            scheduleScan(nextPattern);
          }}
        />

        <button
          type="button"
          disabled={busy || matchedCount === 0}
          onClick={copySelected}
          className="h-11 rounded-lg bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
        >
          一键选片
        </button>

        {outputReady && outputDir && (
          <button
            type="button"
            onClick={() => void openOutputFolder()}
            className="h-9 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-700 hover:bg-neutral-100"
          >
            打开输出文件夹
          </button>
        )}

        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="mt-auto h-9 rounded-lg border border-neutral-200 bg-white text-sm text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
        >
          关于 PicPik
        </button>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="text-sm text-neutral-600">{message}</div>
          <div className="flex items-center gap-3">
            <div className="text-sm text-neutral-500">输出：{outputDir || "尚未选择"}</div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
              title="设置"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto rounded-xl border border-neutral-200">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-neutral-100">
              <tr>
                <th className="px-4 py-3 font-medium text-neutral-600">文件 / 编号</th>
                <th className="px-4 py-3 font-medium text-neutral-600">匹配到</th>
                <th className="w-24 px-4 py-3 text-center font-medium text-neutral-600">状态</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row) => (
                <tr key={row.key} className="border-t border-neutral-200 hover:bg-neutral-50">
                  <td className="px-4 py-2.5">
                    {row.name}
                    {row.kind === "missing" && (
                      <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-500">
                        编号
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-600">{row.matchedToken}</td>
                  <td className="px-4 py-2.5 text-center">
                    {row.kind === "missing" ? (
                      <span className="font-medium text-red-600">未找到</span>
                    ) : (
                      <span className="font-medium text-black">已匹配</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!tableRows.length && (
            <div className="flex min-h-[160px] items-center justify-center text-neutral-400">
              还没有选片结果
            </div>
          )}
        </div>

        {progressState !== "idle" && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-600">
                {progressLabel} {progress.current}/{progress.total}
              </span>
              <span className="font-medium text-neutral-700">{progressPercent}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200">
              <div
                className={`h-full rounded-full transition-all duration-300 ${progressColor}`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            {progress.filename && (
              <div className="mt-2 truncate text-xs text-neutral-500">
                {progress.filename}
              </div>
            )}
          </div>
        )}
      </main>

      {conflictOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">发现重复照片</h2>
            <p className="mt-2 text-sm text-neutral-600">
              输出文件夹中已经存在以下文件，请选择如何处理：
            </p>

            <div className="mt-4 max-h-44 overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-50 p-3">
              {conflictFiles.map((name) => (
                <div key={name} className="truncate py-1 text-sm text-neutral-700">
                  {name}
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void chooseCopyMode("cancel")}
                className="h-9 rounded-lg border border-neutral-300 bg-white px-4 text-sm text-neutral-700 hover:bg-neutral-100"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void chooseCopyMode("skip")}
                className="h-9 rounded-lg border border-neutral-300 bg-white px-4 text-sm text-neutral-700 hover:bg-neutral-100"
              >
                跳过已有
              </button>
              <button
                type="button"
                onClick={() => void chooseCopyMode("overwrite")}
                className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
              >
                覆盖已有
              </button>
            </div>
          </div>
        </div>
      )}

      {aboutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-baseline gap-2">
              <h2 className="text-lg font-bold">PicPik</h2>
              <span className="text-sm text-neutral-400">@ricky29</span>
            </div>
            <p className="mt-2 text-sm text-neutral-600">
              按编号筛选并复制照片的桌面工具。
            </p>

            <div className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500">版本</span>
                <span className="text-neutral-800">1.0.2</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500">开发者</span>
                <span className="text-neutral-800">ricky29</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500">反馈邮箱</span>
                <span className="text-neutral-800">ruiqi233@gmail.com</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAboutOpen(false)}
              className="mt-5 h-9 w-full rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold">设置</h2>
            <p className="mt-2 text-sm text-neutral-600">
              日志仅记录编号输入原文与输出结果，最多保留最近 3 个月。
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={() => void exportLogs()}
              className="mt-5 h-10 w-full rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              导出日志并打开日志所在文件夹
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="mt-2 h-9 w-full rounded-lg border border-neutral-300 bg-white text-sm text-neutral-700 hover:bg-neutral-100"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
