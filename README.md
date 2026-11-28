<div align="center">

<img src="./src/assets/app-icon.png" width="84" height="84" alt="PicPik" />

<h1>PicPik</h1>

<p>本地桌面选片工具。拖入照片文件夹，粘贴客户发来的选片编号，自动筛出并复制对应原片。</p>

<p>
  <a href="https://github.com/RicKy041229/PicPik-Desktop/releases/latest">
    <img src="https://img.shields.io/github/v/release/RicKy041229/PicPik-Desktop?style=flat-square&color=5e56eb" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-52525b?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Built%20with-Antigravity-5e56eb?style=flat-square" alt="Built with Antigravity" />
  <a href="#开源协议">
    <img src="https://img.shields.io/badge/license-MIT-15803d?style=flat-square" alt="MIT License" />
  </a>
</p>

<p>
  <a href="#下载与安装">下载安装</a> ·
  <a href="#主要功能">主要功能</a> ·
  <a href="#使用方式">使用方式</a> ·
  <a href="#识别异常反馈">问题反馈</a> ·
  <a href="#本地开发">本地开发</a>
</p>

</div>

---

## 背景

影楼后期和独立摄影师在交付选片时，客户从微信或聊天记录里发来的编号通常格式不一，例如：

> 选好了：0104, 0105 还有 DSC_0023，5月15日博山 3781，把0093和0094也加进去

在资源管理器或访达里按住 `Ctrl` / `Cmd` 逐张点选不仅费时，中途误触空白处还会取消所有已选中的文件。PicPik 用于直接从这类非标准文本里提取编号、对照原片目录完成筛选，并把选中的文件复制到输出目录。

## 主要功能

- 从杂乱文本中提取照片编号，支持中英文标点混用、空格、换行、常见相机前缀（如 `DSC_`、`IMG_`），以及夹杂日期或口语说明的聊天记录
- 全程在本地完成文件扫描与复制，不需要联网，也不上传原片或目录信息
- 支持常见图片和相机 RAW 格式：`JPG / JPEG / PNG / HEIC / HEIF / WEBP / TIFF / BMP / AVIF`，以及 `ARW / CR2 / CR3 / NEF / DNG / RAF / ORF / RW2 / PEF / SR2 / RAW`
- 内置剪贴板快捷粘贴、实时匹配统计，以及按「全部 / 已匹配 / 未找到」筛选核对漏选编号
- 默认输出到原目录下的 `<原文件夹名>_已选好` 子目录，也支持在顶栏自定义输出路径；遇到同名文件时会提示跳过或覆盖
- 基于 Tauri 与 Rust 构建，支持 Windows（免安装单文件）与 macOS（Apple Silicon / Intel）

## 使用方式

1. 将存放原片的文件夹拖入左侧区域，或点击选择文件夹。
2. 在「筛选编号」输入框中粘贴客户发来的编号文本（也可直接点右上角「粘贴」按钮）。
3. 在右侧列表确认「已匹配」和「未找到」的编号。
4. 如需更改保存位置，可在顶栏切换输出目录；确认后点击「一键选片」，等待复制完成即可打开输出文件夹。

## 下载与安装

前往 [Releases 页面](https://github.com/RicKy041229/PicPik-Desktop/releases) 下载对应系统的安装包：

| 平台 | 文件名 | 安装说明 |
| :--- | :--- | :--- |
| Windows (64-bit) | `PicPik-x.x.x-windows-x64.exe` | 免安装单文件，下载后双击即可运行 |
| macOS (Apple Silicon / M 系列) | `PicPik-x.x.x-macos-arm64.dmg` | 打开 DMG，将 PicPik 拖入 `Applications` 目录 |
| macOS (Intel) | `PicPik-x.x.x-macos-x64.dmg` | 打开 DMG，将 PicPik 拖入 `Applications` 目录 |

## 识别异常反馈

如果遇到客户文本漏选或误识别的情况：

1. 点击窗口右上角的「设置」，选择「导出日志」。
2. 在 [GitHub Issues](https://github.com/RicKy041229/PicPik-Desktop/issues) 提交问题并附上导出的日志文件（也可发送至 `ruiqi233@gmail.com`）。

日志仅记录输入的文本与匹配结果，不读取照片内容，本地默认最多保留 3 个月。

## 本地开发

环境要求：Node.js 22+、pnpm 12+、Rust（stable）。

```bash
# 安装前端依赖
pnpm install

# 启动开发环境
pnpm tauri dev

# 运行 Rust 单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 构建当前平台发行包
pnpm tauri build
```

## 开源协议

本项目基于 [MIT License](https://opensource.org/licenses/MIT) 开源。
