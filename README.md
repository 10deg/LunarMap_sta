# LunarMap Lite 0.4.5

LunarMap Lite 是无需安装的离线月面地图，支持地貌搜索、标注、测量和 PNG 导出。全月图和月球正背面影像从本地文件夹加载。需要观测时间与星历时可使用 [LunarMap Static](https://github.com/10deg/LunarMap_sta/tree/main)，也可以直接打开[在线地图](https://10deg.github.io/LunarMap_sta/)。

本分支维护 Lite 网页和 Windows 启动器源码。0.4.5 使用照明率 68% 的盈凸月图标，保留地照，月盘外透明。当前[离线包及校验清单](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.4) 仍为 v0.4.4，内置的三份底图可直接用于 0.4.5。

## 本地运行

1. 在仓库根目录运行 `python3 Lite/build.py`，使用 Python 3 标准库生成 `Lite/LunarMapLite.html`。
2. 首次检出时，从 [v0.4.4 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.4/LunarMapLite-0.4.4-Kernels-Launcher-x64.zip) 提取 `kernels/` 到 `Lite/kernels/`。保留本地构建的 HTML。
3. 打开 `Lite/LunarMapLite.html` 并选择 `Lite/kernels/`，或按[构建说明](Lite/BUILD.md)编译并运行 Windows x64 启动器。

## 维护

- 在 `Lite/src/web/` 修改页面，每次修改后重新运行构建命令。启动器源码和构建步骤见 [Lite/BUILD.md](Lite/BUILD.md)。
- `web/touch.js` 和 `data/catalog.json.gz` 随本分支维护。跨版本改动需分别同步到 [`main`](https://github.com/10deg/LunarMap_sta/tree/main) 和 [`gh-pages`](https://github.com/10deg/LunarMap_sta/tree/gh-pages)。推送本分支不会自动发布离线包或在线版。
- 构建生成的 HTML、启动器成品和大型图包均留在本地。可选的底图制作脚本 `Lite/src/bake500.py` 另需原制图工作区的 `tools/bake.py`、`kernels/SLDEM-base.lmap`、原始 DEM 和金字塔数据，日常页面构建无需这些文件。
