# LunarMap Lite

直接打开本目录的 LunarMapLite.html 并选择 kernels，或在 Windows x64 下运行 LunarMapLauncher.exe 自动加载。默认底图为 500 m Q80 全月图与正背面 64P Q70 影像。正面和月背均使用从 100M 重采样的图包。分别将 `exports/{side}-64P/LROC-{side}-64P-from-100m-Q70.lroc` 复制为 `Lite/kernels/LROC-{side}-64P-Q70.lroc`，其中 `{side}` 为 `near` 或 `far`。每面只保留一份。z6–z8 扩展图层与 Static 共用文件格式，按需从项目根目录的 kernels 取用。

## 维护

- 编辑 `Lite/src/web` 或共用手势脚本 `web/touch.js` 后运行 `python3 Lite/build.py`（从项目根目录执行）。构建将手势脚本和地名库一起嵌入 HTML，离线运行无需另外复制脚本。
- launcher 中保留 Windows 启动器及本地服务源码。使用 Zig 0.14.1 和 resinator 运行 `sh Lite/launcher/build.sh`。可通过 ZIG、RESINATOR 指定工具路径。启动器在内存中替换 HTML 的三个片段，修改图包加载逻辑时需同时检查 generate.py 中的匹配项。
- 交付目录只需 HTML、启动器和 kernels 下三个默认底图文件。其余为本地开发材料。
