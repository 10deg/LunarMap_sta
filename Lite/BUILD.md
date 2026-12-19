# LunarMap Lite

直接打开本目录的 LunarMapLite.html 并选择 kernels，或在 Windows x64 下运行 LunarMapLauncher.exe 自动加载。默认底图为 500 m Q80 全月图与正背面 64P Q70 影像。正面和月背均使用从 100M 重采样的图包。首次构建时，可从 [v0.4.4 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.4/LunarMapLite-0.4.4-Kernels-Launcher-x64.zip) 提取 `kernels/` 到 `Lite/`。如需单独替换正背面图包，请参阅 [64P 修正版说明](https://github.com/10deg/LunarMap_sta/blob/main/README.md#正面与月背-64p-修正版)。每面保留一份。z6–z8 扩展图层与 Static 共用文件格式，可按需放入 `Lite/kernels/`。

## 维护

- 编辑 `Lite/src/web` 或共用手势脚本 `web/touch.js` 后运行 `python3 Lite/build.py`（从项目根目录执行）。构建将手势脚本和地名库一起嵌入 HTML，离线运行无需另外复制脚本。
- launcher 中保留 Windows 启动器及本地服务源码。使用 Zig 0.14.1 和 resinator 运行 `sh Lite/launcher/build.sh`。可通过 ZIG、RESINATOR 指定工具路径。启动器在内存中替换 HTML 的三个片段，修改图包加载逻辑时需同时检查 generate.py 中的匹配项。
- 交付目录只需 HTML、启动器和 kernels 下三个默认底图文件。其余为本地开发材料。
