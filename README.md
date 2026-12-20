# LunarMap Lite 0.4.6

LunarMap Lite 是无需安装的离线月面地图，支持地貌搜索、标注、测量和 PNG 导出。全月图和月球正背面影像从本地文件夹加载。需要观测时间与星历时可使用 [LunarMap Static](https://github.com/10deg/LunarMap_sta/tree/main)，也可以直接打开[在线地图](https://10deg.github.io/LunarMap_sta/)。

本分支维护 Lite 网页和 Windows 启动器源码。已有的三份底图可以继续使用。

[下载 v0.4.6 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/LunarMapLite-0.4.6-Kernels-Launcher-x64.zip) · [发布说明](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.6) · [SHA-256 校验清单](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/SHA256SUMS-0.4.6.txt)

## 0.4.6 更新

- **环形坑标注与轮廓**　放大查看小坑时，搜索定位、标注、点选和圆形轮廓使用同一校准中心。查看地貌资料或复制坐标时，仍使用 IAU 原始坐标。
- **触屏缩放**　双击倍率读数，按底图原始像素查看当前区域。单击读数或用手指滑过读数时，倍率保持不变。也可用鼠标双击倍率数字，或用键盘将焦点移到倍率按钮后按 Enter。
- **工具栏**　修复了触屏操作时关闭测量或标尺后按钮仍显示悬停底色的问题。「清除标记点」只在有手动标记时显示，清空后自动隐藏。

## 本地运行

1. 在仓库根目录运行 `python3 Lite/build.py`，使用 Python 3 标准库生成 `Lite/LunarMapLite.html`。
2. 首次检出时，从 [v0.4.6 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/LunarMapLite-0.4.6-Kernels-Launcher-x64.zip) 提取 `kernels/` 到 `Lite/kernels/`。保留本地构建的 HTML。
3. 打开 `Lite/LunarMapLite.html` 并选择 `Lite/kernels/`，或按[构建说明](Lite/BUILD.md)编译并运行 Windows x64 启动器。

## 维护

- 在 `Lite/src/web/` 修改页面，每次修改后重新运行构建命令。启动器源码和构建步骤见 [Lite/BUILD.md](Lite/BUILD.md)。
- `web/touch.js`、`data/catalog.json.gz` 和 `data/crater_labels_v5_1.bin` 随本分支维护。跨版本改动需分别同步到 [`main`](https://github.com/10deg/LunarMap_sta/tree/main) 和 [`gh-pages`](https://github.com/10deg/LunarMap_sta/tree/gh-pages)。推送本分支不会自动发布离线包或在线版。
- 构建生成的 HTML、启动器成品和大型图包通过离线包分发，不提交到源码分支。可选的底图制作脚本 `Lite/src/bake500.py` 另需原制图工作区的 `tools/bake.py`、`kernels/SLDEM-base.lmap`、原始 DEM 和金字塔数据，日常页面构建无需这些文件。
