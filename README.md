# LunarMap Lite 0.4.7

LunarMap Lite 是无需安装的离线月面地图，支持地貌搜索、标注、测量和 PNG 导出。全月图和月球正背面影像从本地文件夹加载。需要观测时间与星历时可使用 [LunarMap Static](https://github.com/10deg/LunarMap_sta/tree/main)，也可以直接打开[在线地图](https://10deg.github.io/LunarMap_sta/)。

本分支维护 Lite 网页和 Windows 启动器源码。已有的三份底图可以继续使用。

[下载 v0.4.6 离线包](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/LunarMapLite-0.4.6-Kernels-Launcher-x64.zip) · [发布说明](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.6) · [SHA-256 校验清单](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/SHA256SUMS-0.4.6.txt)

## 0.4.7 源码更新

当前下载包为 v0.4.6。要使用下列功能，请按[本地运行](#本地运行)构建 0.4.7 页面，沿用原有底图。

- **地貌标签**　把观测目标加入「观测计划」，或为不同月相建立标签组。可同时高亮多个组，也可只看带标签的地貌。支持拖动排序和用 JSON 在不同版本间合并或覆盖标签。
- **地貌标注**　调整标注密度时优先保留主要地貌。平移和缩放时，名称尽量沿用原来的位置，画面边缘只露出部分轮廓的地貌也更容易辨认。
- **地貌详情**　移除鼠标旁的悬停提示。点击地貌查看资料，切换地貌时「命名与来源」沿用上一次的展开或折叠状态。
- **地图图标**　新图标取景于柏拉图环形坑。Lite 与在线版共用浅蓝灰色地形图标。

## 地貌标签

1. **加入观测计划**　选中地貌，在「选中对象」中选择默认的「观测计划」或新建标签，点击「加入标签」。同一地貌可以加入多个标签组。
2. **在地图上查看**　点击测量工具右侧的标签图标，依次切换「高亮」「仅标签地貌」「关闭」。点右侧箭头可同时勾选多个标签组，分别设置颜色和形状。默认的「原生」沿用地貌的标记点和轮廓，只改变高亮颜色。
3. **管理和排序**　上方「标签组管理」可新增、改名、删除和排列标签组。下方「标签管理」可选择一个组，调整地貌顺序或移除单个地貌。拖动可手动排序，切换到名称等排序后再选「手动排序」，可找回上次拖动的顺序。「复位」恢复添加顺序。
4. **在不同版本间同步**　标签保存在当前浏览器中。换设备或换版本前，在「地貌标签」窗口导出 JSON，再到目标地图导入。「合并」保留本机同名组的样式，补入新地貌。「覆盖」替换本机全部标签，建议先导出备份。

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
