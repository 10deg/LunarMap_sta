# LunarMap Lite

`codex/lite` 独立维护 LunarMap Lite 离线版，初始源码对应 [v0.4.4](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.4)。Lite 可直接在浏览器中打开，也可通过 Windows x64 启动器自动加载本地底图。

## 本地运行

1. 在仓库根目录运行 `python3 Lite/build.py`，使用 Python 3 标准库生成 `Lite/LunarMapLite.html`。
2. 首次检出时，从 [v0.4.4 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.4/LunarMapLite-0.4.4-Kernels-Launcher-x64.zip) 提取 `kernels/` 到 `Lite/kernels/`。Windows 用户还可提取 `LunarMapLauncher.exe` 到 `Lite/`。保留本地构建的 HTML。
3. 打开 `Lite/LunarMapLite.html` 并选择 `Lite/kernels/`，或运行启动器。

## 维护

- 在 `Lite/src/web/` 修改页面，每次修改后重新运行构建命令。启动器源码和构建步骤见 [Lite/BUILD.md](Lite/BUILD.md)。
- `web/touch.js` 和 `data/catalog.json.gz` 随本分支维护。涉及其他版本的改动需分别同步到 [Static](https://github.com/10deg/LunarMap_sta/tree/main) 和 [在线版](https://10deg.github.io/LunarMap_sta/)。本分支没有自动发布流程。
- 构建生成的 HTML、启动器成品和大型图包均留在本地。可选的底图制作脚本 `Lite/src/bake500.py` 另需原制图工作区的 `tools/bake.py`、`kernels/SLDEM-base.lmap`、原始 DEM 和金字塔数据，日常页面构建无需这些文件。
