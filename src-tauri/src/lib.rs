use regex::{Regex, RegexBuilder};
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
#[cfg(target_os = "macos")]
use tauri::menu::Menu;
#[cfg(target_os = "macos")]
use tauri::{RunEvent, WindowEvent};
use tauri::{AppHandle, Emitter, Manager};
#[cfg(not(target_os = "macos"))]
use tauri_plugin_opener::OpenerExt;

const PHOTO_EXTS: &[&str] = &[
    "jpg", "jpeg", "jpe", "jfif", "png", "gif", "bmp", "webp", "tif", "tiff",
    "heic", "heif", "avif", "raw", "cr2", "cr3", "nef", "arw", "dng", "orf",
    "rw2", "sr2", "pef", "raf", "ico",
];

#[derive(Serialize)]
struct PhotoItem {
    name: String,
    path: String,
    matched: bool,
    matched_token: String,
}

#[derive(Serialize)]
struct ScanResult {
    source_dir: String,
    output_dir: String,
    total: usize,
    folder_size: u64,
    matched_count: usize,
    unmatched_count: usize,
    not_found: Vec<String>,
    files: Vec<PhotoItem>,
}

#[derive(Serialize)]
struct CopyResult {
    output_dir: String,
    succeeded: Vec<String>,
    failed: Vec<(String, String)>,
    skipped: Vec<String>,
}

#[derive(Serialize)]
struct ConflictCheck {
    output_dir: String,
    existing: Vec<String>,
}

#[derive(Serialize)]
struct ExportLogResult {
    export_path: String,
    log_dir: String,
    exported_files: usize,
}

#[derive(Serialize, Clone)]
struct ProgressPayload {
    current: usize,
    total: usize,
    filename: String,
}

fn strip_photo_extension(token: &str) -> String {
    let lower = token.to_ascii_lowercase();
    for ext in PHOTO_EXTS {
        let dotted = format!(".{ext}");
        if lower.ends_with(&dotted) {
            return token[..token.len() - dotted.len()].to_string();
        }

        if lower.ends_with(ext) && token.len() > ext.len() {
            let cut = token.len() - ext.len();
            let prefix = &token[..cut];
            if prefix
                .chars()
                .last()
                .map(|value| value.is_ascii_alphanumeric())
                .unwrap_or(false)
            {
                return prefix.to_string();
            }
        }
    }
    token.to_string()
}

fn expand_digit_token(token: &str) -> Vec<String> {
    if (token.len() == 7 || token.len() == 8)
        && token.chars().all(|value| value.is_ascii_digit())
    {
        vec![token[..4].to_string(), token[4..].to_string()]
    } else {
        vec![token.to_string()]
    }
}

fn clean_token(raw: &str) -> Option<String> {
    let trimmed = raw.trim_matches(|value: char| !value.is_ascii_alphanumeric());
    if trimmed.is_empty() || !trimmed.chars().any(|value| value.is_ascii_digit()) {
        return None;
    }

    let cleaned = strip_photo_extension(trimmed);
    if cleaned.is_empty() || !cleaned.chars().any(|value| value.is_ascii_digit()) {
        return None;
    }
    Some(cleaned)
}

fn remove_date_tokens(text: &str) -> String {
    static DATE_FULL: OnceLock<Regex> = OnceLock::new();
    static DATE_SHORT: OnceLock<Regex> = OnceLock::new();
    let date_full =
        DATE_FULL.get_or_init(|| Regex::new(r"(\d*)(\d{1,2})月(\d{1,2})[日号]?").unwrap());
    let date_short =
        DATE_SHORT.get_or_init(|| Regex::new(r"(\d*)(\d{1,2})月[日号]?").unwrap());
    let cleaned = date_full.replace_all(text, "$1 ");
    date_short.replace_all(cleaned.as_ref(), "$1 ").to_string()
}

fn token_to_regex(token: &str) -> String {
    if token.chars().all(|value| value.is_ascii_digit()) {
        format!(
            r"(?:^|[^0-9])(?:0*)({})(?:[^0-9]|$)",
            regex::escape(token)
        )
    } else {
        regex::escape(token)
    }
}

fn extract_tokens(text: &str) -> Vec<String> {
    static TOKEN_REGEX: OnceLock<Regex> = OnceLock::new();
    let cleaned = remove_date_tokens(text);
    let token_regex = TOKEN_REGEX.get_or_init(|| Regex::new(r"[A-Za-z0-9]+").unwrap());
    let mut tokens: Vec<String> = Vec::new();

    for value in token_regex.find_iter(&cleaned) {
        if let Some(token) = clean_token(value.as_str()) {
            tokens.extend(expand_digit_token(&token));
        }
    }

    tokens.sort_by_key(|token| (-(token.len() as isize), token.to_lowercase()));
    tokens.dedup();
    tokens
}

fn compile_matcher(text: &str, raw_regex: bool) -> Result<Option<regex::Regex>, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(None);
    }

    let source = if raw_regex {
        text.to_string()
    } else {
        let tokens = extract_tokens(text);
        if tokens.is_empty() {
            return Ok(None);
        }

        let alternatives = tokens
            .iter()
            .map(|token| token_to_regex(token))
            .collect::<Vec<_>>()
            .join("|");
        format!("(?:{alternatives})")
    };

    RegexBuilder::new(&source)
        .case_insensitive(true)
        .build()
        .map(Some)
        .map_err(|error| format!("正则表达式无效：{error}"))
}

fn is_photo(path: &Path) -> bool {
    let Some(extension) = path.extension().and_then(|value| value.to_str()) else {
        return false;
    };
    let extension = extension.to_lowercase();
    PHOTO_EXTS.contains(&extension.as_str())
}

fn source_directory(path: &Path) -> PathBuf {
    if path.is_dir() {
        path.to_path_buf()
    } else {
        path.parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| path.to_path_buf())
    }
}

fn output_directory(source: &Path) -> PathBuf {
    let name = source
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("已选照片");
    source.join(format!("{name}_已选好"))
}

fn resolve_output_directory(source: &Path, custom_output_dir: Option<&str>) -> PathBuf {
    if let Some(custom) = custom_output_dir
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        PathBuf::from(custom)
    } else {
        output_directory(source)
    }
}

fn is_same_path(a: &Path, b: &Path) -> bool {
    if let (Ok(ca), Ok(cb)) = (fs::canonicalize(a), fs::canonicalize(b)) {
        return ca == cb;
    }
    #[cfg(target_os = "windows")]
    {
        let sa = a
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        let sb = b
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        sa == sb
    }
    #[cfg(not(target_os = "windows"))]
    {
        a == b
    }
}

fn unique_target(output_dir: &Path, source: &Path) -> PathBuf {
    let file_name = source
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("photo");
    let stem = source
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("photo");
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{value}"))
        .unwrap_or_default();

    let mut target = output_dir.join(file_name);
    let mut index = 1;
    while target.exists() {
        target = output_dir.join(format!("{stem}_{index}{extension}"));
        index += 1;
    }
    target
}

fn scan_photos_sync(
    source: String,
    pattern_text: String,
    raw_regex: bool,
) -> Result<ScanResult, String> {
    let raw_source = Path::new(&source);
    if !raw_source.is_dir() {
        return Err("请拖入文件夹，而不是单个文件".to_string());
    }

    let source = source_directory(raw_source);
    let output_dir = output_directory(&source);
    let matcher = compile_matcher(&pattern_text, raw_regex)?;
    let requested_tokens = if raw_regex {
        Vec::new()
    } else {
        extract_tokens(&pattern_text)
    };

    let mut matched: Vec<PhotoItem> = Vec::new();
    let mut found_tokens: HashSet<String> = HashSet::new();
    let mut folder_size = 0u64;
    let mut total = 0usize;

    let entries = fs::read_dir(&source).map_err(|error| format!("无法读取文件夹：{error}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() || !is_photo(&path) {
            continue;
        }
        total += 1;
        if let Ok(metadata) = fs::metadata(&path) {
            folder_size += metadata.len();
        }

        let stem = path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        let matched_token = matcher
            .as_ref()
            .and_then(|regex| {
                regex
                    .captures(stem)
                    .and_then(|captures| {
                        captures
                            .iter()
                            .skip(1)
                            .find_map(|value| value)
                            .or_else(|| captures.get(0))
                            .map(|value| value.as_str().to_string())
                    })
            })
            .unwrap_or_default();

        let item = PhotoItem {
            name: path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("")
                .to_string(),
            path: path.to_string_lossy().to_string(),
            matched: !matched_token.is_empty(),
            matched_token,
        };

        if item.matched {
            found_tokens.insert(item.matched_token.clone());
            matched.push(item);
        }
    }

    matched.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    let matched_count = matched.len();
    let unmatched_count = total - matched_count;
    let mut not_found: Vec<String> = requested_tokens
        .into_iter()
        .filter(|token| !found_tokens.contains(token))
        .collect();
    not_found.sort_by_key(|token| (-(token.len() as isize), token.to_lowercase()));

    Ok(ScanResult {
        source_dir: source.to_string_lossy().to_string(),
        output_dir: output_dir.to_string_lossy().to_string(),
        total,
        folder_size,
        matched_count,
        unmatched_count,
        not_found,
        files: matched,
    })
}

#[tauri::command]
async fn scan_photos(
    source: String,
    pattern_text: String,
    raw_regex: bool,
) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scan_photos_sync(source, pattern_text, raw_regex))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn copy_selected(
    app: AppHandle,
    source: String,
    files: Vec<String>,
    mode: String,
    output_dir: Option<String>,
) -> Result<CopyResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let source = source_directory(Path::new(&source));
        let output_dir = resolve_output_directory(&source, output_dir.as_deref());
        if is_same_path(&source, &output_dir) {
            return Err("输出目录不能与原照片文件夹相同".to_string());
        }
        fs::create_dir_all(&output_dir).map_err(|error| format!("无法创建输出文件夹：{error}"))?;

        let total = files.len();
        let mut succeeded = Vec::new();
        let mut failed = Vec::new();
        let mut skipped = Vec::new();

        for (index, file) in files.iter().enumerate() {
            let source_path = PathBuf::from(file);
            let filename = source_path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("")
                .to_string();

            // Show the file currently being processed before writing to disk
            let _ = app.emit(
                "copy-progress",
                ProgressPayload {
                    current: index,
                    total,
                    filename: filename.clone(),
                },
            );

            let plain_target = output_dir.join(&filename);
            if mode == "skip" && plain_target.exists() {
                skipped.push(file.clone());
            } else {
                let target = if mode == "overwrite" {
                    plain_target
                } else {
                    unique_target(&output_dir, &source_path)
                };

                if is_same_path(&source_path, &target) {
                    failed.push((file.clone(), "目标路径与原文件相同".to_string()));
                } else {
                    match fs::copy(&source_path, &target) {
                        Ok(_) => succeeded.push(file.clone()),
                        Err(error) => failed.push((file.clone(), error.to_string())),
                    }
                }
            }

            // Advance progress only after the file has actually finished copying or skipping
            let _ = app.emit(
                "copy-progress",
                ProgressPayload {
                    current: index + 1,
                    total,
                    filename,
                },
            );
        }

        Ok(CopyResult {
            output_dir: output_dir.to_string_lossy().to_string(),
            succeeded,
            failed,
            skipped,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn check_copy_conflicts(
    source: String,
    files: Vec<String>,
    output_dir: Option<String>,
) -> Result<ConflictCheck, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let source = source_directory(Path::new(&source));
        let output_dir = resolve_output_directory(&source, output_dir.as_deref());
        if is_same_path(&source, &output_dir) {
            return Err("输出目录不能与原照片文件夹相同".to_string());
        }
        let mut existing = Vec::new();

        for file in files {
            let file_name = PathBuf::from(&file)
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("")
                .to_string();
            if !file_name.is_empty() && output_dir.join(&file_name).exists() {
                existing.push(file_name);
            }
        }

        existing.sort_by_key(|name| name.to_lowercase());
        existing.dedup();

        Ok(ConflictCheck {
            output_dir: output_dir.to_string_lossy().to_string(),
            existing,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(target_os = "macos")]
fn open_folder_in_finder(path: &str) -> Result<(), String> {
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSString, NSURL};

    let path = NSString::from_str(path);
    let url = NSURL::fileURLWithPath(&path);
    let workspace = NSWorkspace::sharedWorkspace();

    if workspace.openURL(&url) {
        Ok(())
    } else {
        Err("无法打开输出文件夹".to_string())
    }
}

#[tauri::command]
fn open_output_folder(app: AppHandle, path: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let _ = &app;
        open_folder_in_finder(&path)
    }

    #[cfg(not(target_os = "macos"))]
    {
        app.opener()
            .open_path(path, None::<&str>)
            .map_err(|error| error.to_string())
    }
}

fn log_directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_log_dir()
        .map_err(|error| format!("无法获取日志目录：{error}"))
}

fn prune_old_logs(app: &AppHandle) -> Result<(), String> {
    let dir = log_directory(app)?;
    if !dir.exists() {
        return Ok(());
    }

    let now = SystemTime::now();
    let retention = Duration::from_secs(90 * 24 * 60 * 60);

    for entry in fs::read_dir(&dir).map_err(|error| format!("无法读取日志目录：{error}"))? {
        let entry = entry.map_err(|error| format!("无法读取日志文件：{error}"))?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("log") {
            continue;
        }

        if let Ok(metadata) = fs::metadata(&path) {
            if let Ok(modified) = metadata.modified() {
                if let Ok(age) = now.duration_since(modified) {
                    if age > retention {
                        let _ = fs::remove_file(path);
                    }
                }
            }
        }
    }

    Ok(())
}

#[tauri::command]
fn record_scan_log(
    app: AppHandle,
    input_text: String,
    raw_regex: bool,
    matched_count: usize,
    not_found: Vec<String>,
    matched_files: Vec<String>,
) -> Result<(), String> {
    let dir = log_directory(&app)?;
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建日志目录：{error}"))?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let day = timestamp / 86400;
    let log_file = dir.join(format!("picpik_{day}.log"));
    let entry = serde_json::json!({
        "ts": timestamp,
        "input": input_text,
        "raw_regex": raw_regex,
        "matched_count": matched_count,
        "not_found": not_found,
        "matched_files": matched_files,
    });

    let mut line = serde_json::to_string(&entry).map_err(|error| format!("无法生成日志：{error}"))?;
    line.push('\n');

    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_file)
        .map_err(|error| format!("无法写入日志：{error}"))?;
    file.write_all(line.as_bytes())
        .map_err(|error| format!("无法写入日志：{error}"))?;

    prune_old_logs(&app)?;
    Ok(())
}

fn open_log_folder(app: &AppHandle, path: &Path) -> Result<(), String> {
    let path = path.to_string_lossy();

    #[cfg(target_os = "macos")]
    {
        let _ = app;
        open_folder_in_finder(&path)
    }

    #[cfg(not(target_os = "macos"))]
    {
        app.opener()
            .open_path(path.to_string(), None::<&str>)
            .map_err(|error| error.to_string())
    }
}

fn is_daily_scan_log(path: &Path) -> bool {
    if path.extension().and_then(|value| value.to_str()) != Some("log") {
        return false;
    }
    path.file_name()
        .and_then(|value| value.to_str())
        .map(|name| name.starts_with("picpik_"))
        .unwrap_or(false)
}

fn collect_daily_scan_logs(dir: &Path) -> Result<Vec<PathBuf>, String> {
    let mut log_files = Vec::new();
    for entry in fs::read_dir(dir).map_err(|error| format!("无法读取日志目录：{error}"))? {
        let entry = entry.map_err(|error| format!("无法读取日志文件：{error}"))?;
        let path = entry.path();
        if path.is_file() && is_daily_scan_log(&path) {
            log_files.push(path);
        }
    }
    log_files.sort();
    Ok(log_files)
}

#[tauri::command]
async fn export_logs(app: AppHandle) -> Result<ExportLogResult, String> {
    let app_for_task = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        prune_old_logs(&app_for_task)?;

        let dir = log_directory(&app_for_task)?;
        fs::create_dir_all(&dir).map_err(|error| format!("无法创建日志目录：{error}"))?;

        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let export_path = dir.join(format!("PicPik_logs_{timestamp}.log"));
        let log_files = collect_daily_scan_logs(&dir)?;

        let mut output = String::new();
        for path in &log_files {
            let name = path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("log");
            let content = fs::read_to_string(path).unwrap_or_default();
            output.push_str(&format!("--- {name}\n"));
            output.push_str(&content);
            if !content.ends_with('\n') {
                output.push('\n');
            }
        }

        fs::write(&export_path, output).map_err(|error| format!("无法导出日志：{error}"))?;

        Ok::<(PathBuf, ExportLogResult), String>((
            dir.clone(),
            ExportLogResult {
                export_path: export_path.to_string_lossy().to_string(),
                log_dir: dir.to_string_lossy().to_string(),
                exported_files: log_files.len(),
            },
        ))
    })
    .await
    .map_err(|error| error.to_string())??;

    let (dir, export_result) = result;
    open_log_folder(&app, &dir)?;
    Ok(export_result)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            scan_photos,
            check_copy_conflicts,
            copy_selected,
            open_output_folder,
            record_scan_log,
            export_logs
        ])
        .setup(|app| {
            let main_window = app
                .get_webview_window("main")
                .expect("main window should exist");

            #[cfg(target_os = "windows")]
            {
                let _ = main_window.set_decorations(false);
            }

            #[cfg(target_os = "macos")]
            {
                let main_for_close = main_window.clone();
                main_window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = main_for_close.hide();
                    }
                });

                let menu = Menu::default(app.handle())?;
                app.handle().set_menu(menu)?;
            }

            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            let _ = main_window;

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = &event {
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }

        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn matches(pattern: &Option<regex::Regex>, name: &str) -> bool {
        pattern
            .as_ref()
            .map(|value| value.is_match(name))
            .unwrap_or(false)
    }

    #[test]
    fn parses_plain_numbers() {
        let pattern = compile_matcher("3781，3717，3726", false).unwrap();
        assert!(matches(&pattern, "DSC_3781.jpg"));
        assert!(matches(&pattern, "IMG_3717.jpg"));
        assert!(matches(&pattern, "IMG_3726.jpg"));
    }

    #[test]
    fn matches_numbers_with_leading_zeros() {
        let pattern = compile_matcher("1001 1002 1003", false).unwrap();
        assert!(matches(&pattern, "01001.jpg"));
        assert!(matches(&pattern, "01002.jpg"));
        assert!(matches(&pattern, "01003.jpg"));
        assert!(!matches(&pattern, "10010.jpg"));
    }

    #[test]
    fn parses_full_camera_filenames() {
        let pattern = compile_matcher(
            "IV7A1887.jpg\nIV7A1489.jpg\nIV7A1585.jpg",
            false,
        )
        .unwrap();
        assert!(matches(&pattern, "IV7A1887"));
        assert!(matches(&pattern, "IV7A1489"));
        assert!(!matches(&pattern, "IV7A1888"));
    }

    #[test]
    fn splits_concatenated_numbers() {
        let pattern = compile_matcher("7534.75437564、7567", false).unwrap();
        assert!(matches(&pattern, "7534"));
        assert!(matches(&pattern, "7543"));
        assert!(matches(&pattern, "7564"));
        assert!(matches(&pattern, "7567"));
    }

    #[test]
    fn ignores_date_labels() {
        let pattern = compile_matcher("5月15日博山 3781", false).unwrap();
        assert!(matches(&pattern, "3781"));
        assert!(!matches(&pattern, "15"));
    }

    #[test]
    fn extracts_numbers_from_natural_language() {
        let pattern = compile_matcher("把0093和0094加选进去", false).unwrap();
        assert!(matches(&pattern, "0093"));
        assert!(matches(&pattern, "0094"));
    }

    #[test]
    fn extracts_number_before_date_suffix() {
        let pattern = compile_matcher("19336月10日岭西酒店", false).unwrap();
        assert!(matches(&pattern, "1933"));
    }

    #[test]
    fn scan_reports_not_found_tokens() {
        let root = std::env::temp_dir().join(format!(
            "picpik-scan-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("DSC_1001.jpg"), b"x").unwrap();
        fs::write(root.join("IMG_0234.jpg"), b"x").unwrap();

        let result = scan_photos_sync(
            root.to_string_lossy().to_string(),
            "1001 9999 0234".to_string(),
            false,
        )
        .unwrap();

        assert_eq!(result.matched_count, 2);
        assert_eq!(result.not_found, vec!["9999"]);
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn scan_matches_camera_filename() {
        let root = std::env::temp_dir().join(format!(
            "picpik-camera-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("IV7A1887.jpg"), b"x").unwrap();

        let result = scan_photos_sync(
            root.to_string_lossy().to_string(),
            "IV7A1887.jpg".to_string(),
            false,
        )
        .unwrap();

        assert_eq!(result.matched_count, 1);
        assert!(result.not_found.is_empty());
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn export_logs_ignores_previously_exported_archives() {
        let root = std::env::temp_dir().join(format!(
            "picpik-logs-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("picpik_20100.log"), b"line1\n").unwrap();
        fs::write(root.join("picpik_20101.log"), b"line2\n").unwrap();
        fs::write(root.join("PicPik_logs_1700000000.log"), b"exported\n").unwrap();
        fs::write(root.join("notes.txt"), b"ignored\n").unwrap();

        let logs = collect_daily_scan_logs(&root).unwrap();
        let names: Vec<String> = logs
            .iter()
            .filter_map(|p| p.file_name().and_then(|n| n.to_str()).map(String::from))
            .collect();

        assert_eq!(names, vec!["picpik_20100.log", "picpik_20101.log"]);
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn resolve_output_directory_defaults_and_overrides() {
        let source = Path::new("/tmp/wedding_shoot");
        assert_eq!(
            resolve_output_directory(source, None),
            source.join("wedding_shoot_已选好")
        );
        assert_eq!(
            resolve_output_directory(source, Some("   ")),
            source.join("wedding_shoot_已选好")
        );
        assert_eq!(
            resolve_output_directory(source, Some("/tmp/custom_out")),
            PathBuf::from("/tmp/custom_out")
        );
    }

    #[test]
    fn same_path_detects_identical_directory() {
        let root = std::env::temp_dir().join(format!(
            "picpik-same-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        assert!(is_same_path(&root, &root));
        assert!(!is_same_path(&root, &root.join("sub")));
        fs::remove_dir_all(root).ok();
    }
}
