# LexiPDF Desktop Entry

轻量级跨平台 Electron 桌面入口：在 Linux 下直接复用系统 Electron（零额外依赖），Windows x64 提供安装版和便携版。

## Linux（Arch / Wayland / Niri）

### 安装桌面入口
```bash
npm run desktop:install
```
安装与卸载使用 Node.js。安装依赖 xdg-utils 的 `xdg-mime` 检查已有 PDF 默认阅读器。若无法恢复已有默认设置，安装器会回滚入口文件并报告错误。

安装完成后会生成：
- `~/.local/bin/lexipdf`（指向本仓库 `desktop/lexipdf`）
- `~/.local/share/applications/lexipdf.desktop`（注册 `MimeType=application/pdf;` 为可选打开方式，不修改系统默认 PDF 阅读器）
- `~/.local/share/icons/hicolor/*/apps/lexipdf.{png,svg}`

安装记录保存在 `${XDG_DATA_HOME:-~/.local/share}/lexipdf-entry-v1.json`，包含链接目标和文件摘要。安装遇到未知或已修改的同名文件会中止，卸载会保留这些文件。旧版安装通过指向当前仓库的链接、原始桌面入口及图标内容识别。请使用相同的 XDG 路径进行安装和卸载。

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

批量打开时，可读文件按传入顺序交给阅读器。若文件缺失或无法读取，界面会提示失败数量。

开发模式仅接受本机回环地址，并检查页面是否包含 LexiPDF 标题与开发入口。请使用自己启动的开发服务器。桌面端为翻译和同步请求按目标 URL 和方法临时处理跨域响应，拒绝自动重定向。若服务迁移，请在设置中直接填写最终地址。

### 桌面快捷键与界面缩放
- `Ctrl + Alt + =` / `Ctrl + Alt + -` / `Ctrl + Alt + 0`：放大 / 缩小 / 重置整个界面显示比例（75%–150%，自动持久化）；也可在**设置 → 通用 → 界面缩放**用滑块与按钮调节。
- `Ctrl + 滚轮`（在 PDF 阅读区域之外，如欢迎页/顶栏/侧边栏/设置内）或 `Ctrl + Alt + 滚轮`（任意位置）：滚轮调节界面缩放；PDF 页面内 `Ctrl + 滚轮` 与 `Ctrl + = / - / 0` 仍保留给 PDF 文档缩放。
- `F11`：切换全屏
- `Ctrl+Q`：退出应用
- `F12` / `Ctrl+Shift+I`：开关 DevTools
- 其余所有阅读快捷键（`Ctrl+=/-/0`、`Ctrl+O`、`Ctrl+F`、`Ctrl+\`、`Alt+W` 等）完全透传给 LexiPDF，不被浏览器默认快捷键抢占。

---

## Windows x64 下载

在 [GitHub Releases](https://github.com/LHexterial/PdfReader/releases) 找到以 `v` 开头的桌面版本，下载 `setup.exe` 结尾的安装版或 `portable.exe` 结尾的免安装版。两者均未签名，Windows 可能提示未知发布者。下载同版本的 `SHA256SUMS.txt`，用 PowerShell 核对文件哈希。若不匹配，请勿运行。

```powershell
Get-FileHash .\LexiPDF-0.19.0-setup.exe -Algorithm SHA256
```

便携版无需安装，阅读数据仍写入 Windows 用户目录。安装版可以从开始菜单启动。

## 自动构建

- 推送分支运行 Linux 生产构建和回归测试。
- 在 Actions 中选择 **Test and package LexiPDF → Run workflow**，可下载保留 7 天的试构建产物 `LexiPDF-Windows-x64`。手动运行不会发布。
- 发布前同步根目录及 desktop 下的 package.json 和锁文件版本。推送匹配的 `vX.Y.Z` 标签后，Windows 作业会静默安装并分别启动安装版和便携版，检查测试 PDF 窗口标题和正常退出。两个作业通过后，发布作业校验产物并创建 GitHub Release。Android 标签不会触发桌面发布。

## Windows 本地打包

`desktop/main.cjs`、`desktop/lib.cjs`、`desktop/preload.cjs` 与 `desktop/icon.ico` 已按 Windows / Linux 跨平台编写：
- 数据目录自动使用 `%APPDATA%\LexiPDF`（`--dev` 使用 `%APPDATA%\LexiPDF-dev`）。
- 支持单实例聚焦与资源管理器双击 `.pdf` 文件打开。

在 Windows 机器上安装并打包：
```powershell
# 1. 在仓库根目录安装前端依赖
npm ci

# 2. 在 desktop/ 目录安装独立的 Electron 打包依赖（不影响主工程）
cd desktop
npm ci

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
