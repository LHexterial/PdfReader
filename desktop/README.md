# LexiPDF Desktop Entry

轻量级跨平台 Electron 桌面入口：在 Linux 下直接复用系统 Electron（零额外依赖），并预留独立的 Windows 打包配置。

## Linux（Arch / Wayland / Niri）

### 安装桌面入口
```bash
npm run desktop:install
```
安装完成后会生成：
- `~/.local/bin/lexipdf`（指向本仓库 `desktop/lexipdf`）
- `~/.local/share/applications/lexipdf.desktop`（注册 `MimeType=application/pdf;` 为可选打开方式，不修改系统默认 PDF 阅读器）
- `~/.local/share/icons/hicolor/*/apps/lexipdf.{png,svg}`

卸载桌面入口（保留用户数据）：
```bash
npm run desktop:uninstall
```

### 日常使用与调试
- **应用启动器 / 文件管理器**：直接搜索 **LexiPDF** 打开，或在文件管理器中右键 `.pdf` 选择用 LexiPDF 打开（单实例聚焦并在新标签页打开）。
- **命令行启动**：
  ```bash
  lexipdf                     # 加载 dist/（缺失时自动 npm run build）
  lexipdf path/to/paper.pdf   # 在当前窗口新开标签页打开指定 PDF
  lexipdf --dev               # 自动启动 Vite 开发服务器并使用独立数据目录
  lexipdf --dev=http://127.0.0.1:5173
  ```
- **自定义 Electron 路径**：支持设置环境变量 `LEXIPDF_ELECTRON=/path/to/electron`。
- **数据目录**：
  - 日常模式：`${XDG_DATA_HOME:-~/.local/share}/lexipdf`
  - 调试模式（`--dev`）：`${XDG_DATA_HOME:-~/.local/share}/lexipdf-dev`

### 桌面快捷键
- `F11`：切换全屏
- `Ctrl+Q`：退出应用
- `F12` / `Ctrl+Shift+I`：开关 DevTools
- 其余所有阅读快捷键（`Ctrl+=/-/0`、`Ctrl+O`、`Ctrl+F`、`Ctrl+\`、`Alt+W` 等）完全透传给 LexiPDF，不被浏览器默认快捷键抢占。

---

## Windows 迁移与打包

`desktop/main.cjs`、`desktop/lib.cjs`、`desktop/preload.cjs` 与 `desktop/icon.ico` 已按 Windows / Linux 跨平台编写：
- 数据目录自动使用 `%APPDATA%\LexiPDF`（`--dev` 使用 `%APPDATA%\LexiPDF-dev`）。
- 支持单实例聚焦与资源管理器双击 `.pdf` 文件打开。

在 Windows 机器上安装并打包：
```powershell
# 1. 在仓库根目录安装前端依赖
npm install

# 2. 在 desktop/ 目录安装独立的 Electron 打包依赖（不影响主工程）
cd desktop
npm install

# 3. 打包 Windows 产物（输出到 ../release/）
npm run pack:win            # 同时生成 NSIS 安装包与 Portable 便携版 .exe
npm run pack:win:nsis       # 仅生成安装版（支持开始菜单与 .pdf 关联）
npm run pack:win:portable   # 仅生成免安装便携单文件 .exe
```

也可直接开发运行（不打包）：
```powershell
cd desktop
npm run build:web
npm start
```
