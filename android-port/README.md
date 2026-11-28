# LexiPDF Android 移植与迁移子项目 (`android-port/`)

本目录用于**独立管理 LexiPDF 的 Android 原生移植、封装、打包与适配工程**，与根目录下的 Web 主项目（`v0.4.0`）保持 **100% 物理与 Git 隔离**。

## 目录隔离原则

1. **零侵入主项目**：不修改根目录的 `package.json`、`src/`、`tests/`、`vite.config.ts`、`index.html`、`.gitignore`、`.github/`、`plans/`、`resolutions/` 等任何主项目文件。
2. **独立依赖与配置**：Android 移植所需的 Capacitor、原生插件、桥接源码、构建脚本、独立 `.gitignore`、方案计划与审查记录均收敛在 `android-port/` 内。
3. **单向消费构建产物**：仅只读复制主项目 `../dist/` 至 `android-port/web-dist/` 并注入原生桥接脚本，完成 Android 原生能力接管。

## 目录结构

```text
android-port/
├── README.md                                     # 本子项目说明与隔离边界
├── plans/
│   ├── 00-android-port-overview.md               # Android 移植总方案与已敲定的 6 项架构决策
│   ├── 01-android-phase1-capacitor-shell.md      # Phase 1：独立 Capacitor 工程、状态栏/返回键与本地出包
│   └── 02-android-phase2-native-bridge.md        # Phase 2：外部打开 PDF、原生分享导出与选择性去 CORS
├── resolutions/
│   ├── 00-boundary-rules.md                      # 零侵入主项目边界规范与协作决议
│   ├── 01-architecture-review.md                 # 架构评审决议（5 项核心修正与纯阅读范围收敛）
│   └── 02-android-phase1-resolution.md           # Phase 1 架构审查与签收记录
```

## Phase 1 本地构建

准备 Node.js 20.19+、Java 21、Android SDK Platform 35、Build Tools 35.0.0、Platform Tools，以及 Web 主项目已构建的 `../dist/`。在 `android-port/` 内运行以下命令。

```sh
npm ci
npm run check:env
npm run typecheck
npm test
npm run build:apk:debug
```

本地 Gradle 构建默认离线。首次填充依赖缓存时运行 `LEXIPDF_GRADLE_ONLINE=1 npm run build:apk:debug`。构建脚本同步 Web 产物和 Capacitor 插件，验证 APK 签名，并归档到 `release-artifacts/LexiPDF-debug.apk`。只需同步产物时，运行 `npm run sync:web && npm run cap:sync`。

Release 构建使用 `npm run build:apk:release`。可将 `keystore.properties.example` 复制为 `keystore.properties` 并填写本机签名配置，也可设置 `LEXIPDF_KEYSTORE_PATH`、`LEXIPDF_KEYSTORE_PASSWORD`、`LEXIPDF_KEY_ALIAS` 和 `LEXIPDF_KEY_PASSWORD`。环境变量优先，签名文件的相对路径以 `android-port/` 为起点。
