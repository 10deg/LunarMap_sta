# LunarMap 0.4.7

LunarMap Static 是 [Tsukikage](https://github.com/10deg/Tsukikage) 离线月面地图服务的衍生项目，采用静态底图，省去高程数据及相关功能，降低了运行时的计算需求，也便于开发体积更小的版本。用户可以浏览全月地形晕渲图和 LROC 实拍拼图、搜索中英文地名、查看地貌轮廓和观测信息、测量球面距离及导出 PNG。

LunarMap Lite 是 LunarMap Static 的轻量分支，省去星历功能，随包附带全月晕渲图和月球正背面实拍图。解压后可直接用浏览器打开，Windows x64 用户也可通过随附的启动器自动加载底图。

[LunarMap 在线版](https://10deg.github.io/LunarMap_sta/) 基于 Lite，通过 GitHub Pages 提供。用手机、平板或电脑打开链接即可看图，无需安装程序或选择底图目录。首次打开默认显示月球正面。浏览器先加载当前视野所需的瓦片，平移、缩放或切换底图时再按需加载。在线版支持中英文地貌搜索、标注、测量和 PNG 导出，可临时导入本地底图。在线底图需要联网，观测时间和星历功能请使用 Static。

## 0.4.7 源码更新

Static、Lite 和在线版的源码已更新至 0.4.7。当前[离线下载包](#下载与启动)仍为 v0.4.6，已有底图可以继续使用。

- **地貌标签**　把观测目标加入「观测计划」，或为不同月相建立标签组。可同时高亮多个组，也可只看带标签的地貌。支持拖动排序和用 JSON 在不同版本间合并或覆盖标签。
- **地貌标注**　调整标注密度时优先保留主要地貌。平移和缩放时，名称尽量沿用原来的位置，画面边缘只露出部分轮廓的地貌也更容易辨认。
- **地貌详情**　移除鼠标旁的悬停提示。点击地貌查看资料，切换地貌时「命名与来源」沿用上一次的展开或折叠状态。
- **地图图标**　新图标取景于柏拉图环形坑。Static 使用蓝灰色分级地形图，Lite 和在线版使用浅蓝灰色简图。

[查看地貌标签用法](#地貌标签)

## 0.4.6 更新

- **环形坑标注与轮廓**　Static、Lite 和在线版共用 V5.1 校准数据。放大查看小坑时，搜索定位、地貌标注、点选和圆形轮廓使用同一显示中心。查看地貌资料或复制坐标时，仍使用 IAU 原始坐标。
- **触屏缩放**　双击倍率读数，可在当前视野中心按底图原始像素查看细节。在全月图上，双击层级数字也有同样效果。单击读数或用手指滑过读数时，倍率保持不变。
- **工具栏**　修复了触屏操作时关闭测量或标尺后按钮仍显示悬停底色的问题。「清除标记点」只在有手动标记时显示。
- **在线版全屏**　触屏设备右上角的退出按钮改为 44 × 44 像素的图标，减少对月面的遮挡。

| 版本 | 校准数据的加载方式 |
|---|---|
| Static | 本地服务读取独立校准表 `data/crater_labels_v5_1.bin`，原始地名库保存在 `data/catalog.json.gz`。 |
| Lite | 构建时将校准表与地名库分别嵌入 `LunarMapLite.html`，打开地图时可选择底图目录，也可通过 Windows 启动器自动加载。 |
| 在线版 | 打开页面时并行加载 `catalog.bin` 和 `crater_labels_v5_1.bin`，底图瓦片仍按视野加载。 |

前往[下载与启动](#下载与启动)获取 v0.4.6 离线包和 SHA-256 校验清单。已有底图可以继续使用。

## 特别致谢

- **地貌数据**　官方地名、分类、位置、直径和命名资料来自 [IAU 行星命名录](https://planetarynames.wr.usgs.gov/Page/MOON/target)。中文译名和词条资料来自中国科学院国家天文台、国家天文科学数据中心的[月球与行星地名库（LPND）](https://lpnd.bao.ac.cn/)。
- **项目灵感**　感谢 Christian Legrand 和 Patrick Chevalley 开发的 [Virtual Moon Atlas（VMA）](https://www.ap-i.net/avl/en/start)。VMA 启发了本项目的设计，也为地貌目录补充了分类和条目。
- **地貌标注算法**　感谢 Jim Mosher 开发的 [Lunar Terminator Visualization Tool（LTVT）](https://github.com/fermigas/ltvt/wiki)。本项目的地貌标注算法参考了 LTVT 的实现思路。
- **月面底图**　本项目使用 [SLDEM2015](https://imbrium.mit.edu/DATA/SLDEM2015/) 和极区 LOLA 高程数据制作全月晕渲图，并使用 LROC 广角相机（WAC）的[正面晨光](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_064P)与[月背暮光](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_064P)拼图作为实拍底图。感谢 NASA、GSFC、MIT、JAXA、亚利桑那州立大学及 SELENE、LRO 和 LROC 团队。

更多项目和资料见[致谢与数据来源](ACKNOWLEDGEMENTS.md)。

## 地图操作

- 顶栏左侧可设置地貌标注、搜索地名。底图和投影可直接切换。点击左上角图标或标题可在新标签页打开 GitHub 项目，离线看图无需联网。
- 搜索地貌并点选结果后，地图会跳转到目标并临时优先显示其名称。即使标注密度低、缩放倍率小、名称需要避让，或已关闭地貌标注及对应分类，搜索目标仍会显示。平移、缩放后，目标在视野内时仍可见。取消选择或改选其他地貌后恢复原有显示规则。
- LROC 的投影选项为「月球正面」和「月球背面」。正面默认亮度为 **120%**，背面和全月图为 **100%**。本次打开期间各底图分别记住亮度。触屏轻点滑条右侧的「复位」，鼠标双击滑条，即可恢复当前底图的默认亮度。
- 点击顶栏的月面显示设置按钮可调整底图和标注显示。点击地图空白处仍保留设置窗口，按 Esc 或点击关闭按钮可收起。
- 打开地貌详情后，可在浮窗中查看资料。拖动标题栏可移动窗口，图钉按钮可固定位置。在线版在手机竖屏下使用可折叠的底部详情栏，在平板横屏下使用靠边浮窗。右下角显示经纬度，可一键复制。
- Static 的观测时间和月相摘要在右下角。点击相应摘要可展开观测信息或月球信息。点击右上角箭头收起顶栏时，两栏一并隐藏，经纬度仍可见。再次展开顶栏后，两栏恢复为摘要。Lite 仅保留经纬度和复制按钮。

### 触屏与鼠标操作

手机竖屏时，测量、标签、标尺、缩放、视角复位、全屏和导出按钮在底图与投影选项下方单独显示一行。月球正面和背面显示缩放倍率，全月图同时显示缩放层级和倍率。在线版全屏时，轻点右上角的退出全屏图标即可返回。

- **平移与缩放**　单指拖动平移。双指捏合或张开时，地图围绕两指中点缩放，移动两指可同时平移。抬起一根手指后，另一根可继续拖动。拖动和缩放不会打开地貌详情。
- **原始像素**　触屏双击倍率读数，或用鼠标双击倍率数字。键盘用户可将焦点移到倍率按钮后按 Enter。此时底图的一个像素对应屏幕的一个物理像素，墨卡托投影按水平方向计算。
- **地貌详情**　轻点地貌只高亮，再点同一地貌打开详情。双击或长按约半秒也可直接打开。轻点另一处地貌切换高亮，轻点空白处取消选中并关闭详情。
- **触屏测量**　轻点「测量」后单指拖动，测量两点间的月面距离。再点一次，图标变为圆规，从圆心向外拖动画圆并读取半径。第三次点按关闭测量。切换工具或关闭测量会清除图形，双指缩放和平移会保留测量结果。
- **鼠标操作**　单击地貌打开详情，拖动空白处平移，滚轮以光标为中心缩放。单击「测量」开启或关闭工具。开启后拖动测距，按住 Shift 拖动画圆，按住中键拖动可平移地图。

### 地貌标签

1. **加入观测计划**　选中地貌，在「选中对象」中选择默认的「观测计划」或新建标签，点击「加入标签」。同一地貌可以加入多个标签组。
2. **在地图上查看**　点击测量工具右侧的标签图标，依次切换「高亮」「仅标签地貌」「关闭」。点右侧箭头可同时勾选多个标签组，分别设置颜色和形状。默认的「原生」沿用地貌的标记点和轮廓，只改变高亮颜色。
3. **管理和排序**　上方「标签组管理」可新增、改名、删除和排列标签组。下方「标签管理」可选择一个组，调整地貌顺序或移除单个地貌。拖动可手动排序，切换到名称等排序后再选「手动排序」，可找回上次拖动的顺序。「复位」恢复添加顺序。
4. **在不同版本间同步**　标签保存在当前浏览器中。换设备或换版本前，在「地貌标签」窗口导出 JSON，再到目标地图导入。「合并」保留本机同名组的样式，补入新地貌。「覆盖」替换本机全部标签，建议先导出备份。

### 手动标记（Static 与 Lite）

1. **添加与移动**　开启地貌标注后，按住 Shift 单击月面添加标记点。按住标记文字拖动，圆点会随文字一起移动，鼠标与圆点保持原有间距，便于对准地貌细节。
2. **编辑**　双击标记，或选中标记后点击右栏名称旁的「编辑标记」。每个标记可单独设置名称、字体、字号、颜色、粗体、文字描边颜色和宽度。描边宽度可设为 0–6 px，设为 0 即关闭。
3. **保存画面与清除**　标记仅在当前页面保留。刷新或关闭页面前，可导出 PNG 保存带标记的画面。点击右栏「清除标记点」可清除全部手动标记，地貌标注仍会保留。清除后按钮自动隐藏。

## 下载与启动

离线版 **v0.4.6** · [发布说明](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.6) · [下载 SHA-256 校验清单](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/SHA256SUMS-0.4.6.txt)

两个离线版均已更新环形坑标注和轮廓，支持触屏双击倍率读数。正面与月背底图沿用 v0.4.3 的修正版，已有图包可继续使用。

两个版本都支持离线搜索、地貌标注、测量和 PNG 导出。请使用支持 AVIF 的新版浏览器。Windows 程序未签名，无需另装 Python。

| 版本 | 全月底图 | LROC 正面与月背 | 观测信息 |
|---|---|---|---|
| **[Static Windows x64 · 下载 ZIP](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/LunarMapStatic-0.4.6-Windows-x64.zip)** | z0–z5，16,384 × 8,192，约 666 m/px | [正面 64P TIFF 单独下载](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-near-64P-from-100m.PYR.TIF)、[月背 64P TIFF 单独下载](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-far-64P-from-100m.PYR.TIF) | 2000–2050 年星历 |
| **[Lite 跨平台 · 下载 ZIP](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.6/LunarMapLite-0.4.6-Kernels-Launcher-x64.zip)** | 21,824 × 10,912，约 500 m/px | 内置正面和月背 64P 修正版 | 无星历 |

解压前可将 ZIP 的 SHA-256 与校验清单对照。Windows 用户可在 ZIP 所在目录打开 PowerShell，运行 `Get-FileHash -Algorithm SHA256 *0.4.6*.zip`。

### 正面与月背 64P 修正版

LunarMap 使用 LROC WAC [正面晨光 100M](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M)和[月背暮光 100M](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_100M)原图，经 Lanczos 降采样生成两份 64P 底图。它们沿用官方 064P 的正射坐标网格和尺寸（7,334 × 7,334，盘心约 474 m/px），影像像素与官方下载版不同。底图重采样不改变 IAU 原始坐标。

- **正面**　沿用 v0.4.2 修正版。对照 100M 原图，官方 064P 在阿方萨斯、帕里和伯特月溪附近有约 1.2–1.4 km 的向西偏移。重新采样减小了这几处的偏移。
- **月背**　v0.4.3 新增。原月背图的偏移较小。以 100M 原图为参照，在 2,561 处抽样对比新旧网页瓦片，估算的影像相对偏移中位数从约 50 米降至约 1.5 米。这个数值反映两幅图的配准差异，不能用来推断绝对定位精度。

| 影像 | Static 金字塔 TIFF | Lite 图包（AVIF Q70） |
|---|---|---|
| 正面晨光 | [正面 TIFF · 72 MiB](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-near-64P-from-100m.PYR.TIF) | [正面 .lroc · 11 MiB](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LROC-near-64P-from-100m-Q70.lroc) |
| 月背暮光 | [月背 TIFF · 72 MiB](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-far-64P-from-100m.PYR.TIF) | [月背 .lroc · 19 MiB](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LROC-far-64P-from-100m-Q70.lroc) |

- **Static**　ZIP 不含实拍图。按需下载一面或两面的 TIFF，放入 `kernels`，点击「月面显示 → 重新扫描」。如果已有同一面的旧 064P 金字塔图，请先关闭程序，将旧图移出该目录。
- **Lite**　自 v0.4.3 起已内置两份修正版。更新旧版时，先关闭启动器，将下载的正面和月背图包分别改名为 `LROC-near-64P-Q70.lroc` 和 `LROC-far-64P-Q70.lroc`，替换 `kernels` 内同名文件。每面只保留一份。仅更新底图时，v0.4.2 用户只需替换月背图包。使用触屏手势请升级完整程序。
- **网页版**　[直接查看月背](https://10deg.github.io/LunarMap_sta/#180,0,0,1,orthoFar,1,far)。网页与 Lite 使用相同的瓦片，按视野和缩放级别加载。

### Lite 版

**LROC 放大查看**　选择月球正面或月背实拍图，滚动鼠标滚轮，顶栏倍率最高可达 **500×**。随包的 64P 影像和扩展 TIFF 均支持此倍率。超过原始像素比例后，画面保留清晰的像素边界，继续放大不会增加影像细节。双击顶栏倍率可恢复到原始像素比例。500× 上限仅适用于 Lite 的 LROC 实拍图。

**先完整解压 ZIP**（约 72 MB），保留以下目录结构。Windows 启动器和 HTML 共用同一份底图。

```text
LunarMapLauncher.exe          Windows x64 可选启动器
LunarMapLite.html             跨平台地图页面
kernels/
├── SLDEM-500m-Q80.lmap       全月晕渲图
├── LROC-near-64P-Q70.lroc    正面晨光图
└── LROC-far-64P-Q70.lroc     月背暮光图
```

- **Windows x64 自动加载**　双击 `LunarMapLauncher.exe`，默认浏览器会自动打开地图并读取同级的 `kernels`。启动器仅在本机运行服务，刷新页面无需重选目录。看图时请保持启动器运行，可最小化窗口。点击「重新打开地图」可再次打开页面，点击「打开 kernels」可管理底图。点击「退出」或关闭窗口后，页面将无法继续读取新图块。
- **直接打开 HTML（macOS、Linux、Windows）**　双击 `LunarMapLite.html`，点击「选择 kernels 文件夹」，选中解压后的 `kernels`。若浏览器不支持选择文件夹，点击「选择底图文件」，一次选中所需的基础图和扩展文件。文件仅在本机读取。刷新或重新打开页面后需再次选择。

#### Lite 扩展底图

保留随包的三个文件，把扩展文件直接放在 `kernels` 内，与 `.lmap`、`.lroc` 并列，无需改名或解包。Lite 不需要星历文件。

- **全月晕渲图**　默认最高层为 500 m/px、AVIF Q80。可[下载 z6.atlas](https://raw.githubusercontent.com/10deg/LunarMap_sta/main/kernels/z6.atlas)（85.76 MB，约 333 m/px），保存为 `kernels/z6.atlas`。已有 `z7.atlas`（约 167 m/px）或 `z8.atlas`（约 59 m/px）也可直接添加，允许跳过中间层。z7、z8 需自备。放大地图后程序会按比例自动选层。
- **LROC 实拍图**　随包的两张 64P Q70 影像各为 7,334 × 7,334 像素。需要更高分辨率时，可从[正面晨光](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M)或[月背暮光](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_100M)产品页的 Extra Downloads 下载原始 TIFF，推荐带缩放层的金字塔版（`.PYR.TIF`）。可只添加一个半球。请勿使用 PDS `.IMG`、截图或重新编码的图片。

**使新底图生效**　通过启动器打开时，刷新浏览器页面即可。直接打开 HTML 时，进入「月面显示 → 重新选择底图目录」，再次选择完整的 `kernels` 文件夹。用文件多选方式时请一并选中原有底图。加载后在顶栏「底图」中切换全月图或不同分辨率的 LROC 影像。

### Static 版

1. 将 ZIP 完整解压到新文件夹。**只解压最外层一次**，保留 `_internal/app.zip` 和 `_internal/python313.zip` 原样。
2. 双击 `LunarMapStatic.exe`，浏览器会打开离线地图。在终端按 Ctrl+C 关闭服务。
3. 内置全月图为 z0–z5，全部采用 Q80。相比 0.3.5 的七层基础图，最高内置采样从约 333 m/px 改为约 666 m/px。需要原来的采样密度时，[下载 z6.atlas](https://raw.githubusercontent.com/10deg/LunarMap_sta/main/kernels/z6.atlas)（85.76 MB）并放入程序旁的 `kernels` 文件夹。

升级时保留新版星历和基础图包，只迁移自备的分层文件及 LROC TIFF。请勿复制旧版 `_internal` 或用旧合并包覆盖新版底图。

## Static 版的观测时间

支持 2000–2050 年。随附的七个星历文件合计 9.82 MB。为保持加载兼容，两个裁剪文件使用原文件名。

- `de440s.bsp` 仅保留太阳、地球、月球与地月质心的相关时间段。
- `moon_pa_de440_200625.bpc` 仅保留所需时间段的月球姿态系数。
- 为时区换算、光行时与月相计算保留了边界余量。地球定向文件维持原覆盖范围，范围外沿用原程序的地球姿态模型。

## Static 版的全月图分层

Static 按文件内容识别图层。请保留 `kernels` 中的星历和 `SLDEM-base.lmap`。**Windows ZIP 仅带 z0–z5。** 仓库的 `kernels` 目录另有 z6，直接从源码启动时默认可用到 z6。z7、z8 需自备。如已有独立的 z6、z7、z8，可将其中任意一层或多层放入 `kernels`，点击「月面显示 → 重新扫描」。无需解压或改名。

| 层级 | 文件 | 分辨率 | 赤道采样 |
|---|---|---:|---:|
| 内置 z0–z5 | `SLDEM-base.lmap`（34.03 MB） | 16,384 × 8,192 | 666.3 m/px |
| 选装 z6 | [下载 z6.atlas](https://raw.githubusercontent.com/10deg/LunarMap_sta/main/kernels/z6.atlas)（85.76 MB） | 32,768 × 16,384 | 333.1 m/px |
| 选装 z7 | `z7.atlas` | 65,536 × 32,768 | 166.6 m/px |
| 选装 z8 | `z8.atlas` | 184,320 × 92,160 | 59.2 m/px |

跳过中间层也可使用高分辨率图，跨层缩放时可能需要一次加载更多像素。程序兼容旧版合并包。多个合并包同时存在时优先使用层数最多的版本，同层以合并包为准。

## Static 底图下载与选择

正面与月背的 LROC 实拍影像均为选装，独立于全月图分层。下表列出正背面修正版和三种正面原图，完整列表见程序中的「月面显示 → 图源」。将任意一份 TIFF 放入 `kernels` 即可切换。

| 文件 | 大小 | 分辨率与范围 | 选择建议 |
|---|---:|---|---|
| [LunarMap 正面 64P 修正版](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-near-64P-from-100m.PYR.TIF) | 约 72 MiB | 7334 × 7334，月球正面正射 | 由 100M 原图重采样，适合日常浏览和查看地貌标注 |
| [LunarMap 月背 64P 修正版](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.3/LunarMap-far-64P-from-100m.PYR.TIF) | 约 72 MiB | 7334 × 7334，月球背面正射 | 由月背暮光 100M 原图重采样，适合与正面修正版配套使用 |
| [LROC 100M 金字塔 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.PYR.TIF) | 约 1.51 GiB | 34748 × 34748，月球正面正射 | 低配置电脑优先选用。九级金字塔，缩小时直接读取较小的图块 |
| [LROC 100M 普通 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.TIF) | 约 1.12 GiB | 34748 × 34748，月球正面正射 | 与金字塔版原生采样相同，节省约 400 MiB，缩小时需要更多读取和计算 |
| [LROC 2011 旧版 TIFF](https://lroc.im-ldi.com/ptif/download_file?fName=wac_nearside.tif) | 约 549 MiB | 24000 × 24000，月球正面正射 | 适合看整个月盘，细节少于 100M |

**LROC 100M 两种 TIFF 任选一份。** [WAC Nearside Dawn 官方产品页](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M) 的 Extra Downloads 包含普通版和金字塔版。两者盘心采样都是 100 m/px，带地理定位信息。金字塔版预存多个缩放层级，适合频繁缩放。普通版仅存原始分辨率，本地服务缩小时按条带抽样。请使用 TIFF，勿选 PDS 的 .IMG。

**LROC 2011 版**来自 [Nearside Spectacular!](https://lroc.im-ldi.com/images/293)。约 1,300 幅影像拍摄于 2010 年 12 月，赤道太阳入射角从 69° 变到 82°，斜照突出地形起伏。这份历史拼图盘心约 144.8 m/px，缺少地理标签，程序使用官方文件头指纹、文件大小和月盘尺寸匹配标注。

上表影像均为北向上的正射视图，正面中心为 0°N 0°E，月背中心为 0°N 180°E，月缘有径向压缩。拍摄时的亮度和阴影固定。改变观测时间只更新星历和几何标注。影像来源为 NASA/GSFC/Arizona State University。

### LROC 正面与月背图

在「月面显示 → 图源」选择「月球正面」或「月球背面」。点击产品编号查看官方说明，点击文件大小下载官方 TIFF。正面和月背 64P 修正版请使用上表的 GitHub 链接。✓ 表示该版本已载入。下载后把原图放入程序旁的 `kernels`，点击「重新扫描」。仅需下载想用的半球和分辨率，每档任选金字塔或普通版即可。

[正面晨光图](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_064P)和[月背暮光图](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_100M)均提供 004P、008P、016P、032P、064P、128P、256P、100M 八档。节省空间可选 **064P 金字塔版**，每张 7,334 × 7,334，约 72 MiB，盘心约 474 m/px。查看小地貌可选 **100M 金字塔版**，每张 34,748 × 34,748，约 1.51 GiB，盘心 100 m/px。

程序通过 GeoTIFF 的正射投影、中心经度、像素比例和定位点识别半球与分辨率。正面中心经度为 0°，月背为 180°。两个半球分别记住上次的底图和视角。在正射视图中搜索另一面的地貌并选中结果时，会切到对应半球。若未安装该半球影像，则使用可用的 SLDEM 全月图。

## Static 自动识别与切换

- 启动时扫描 `kernels`，运行中新加底图可点「月面显示 → 重新扫描」。Windows 更换正在使用的地图前请先关闭程序。选择「底图」切换，同一浏览器、同一本机地址会记住上次选择和视角。底图不会被复制。没有底图也可以启动。
- 如果安装了多张 LROC 图，切换到正射投影时优先恢复上次使用的影像，首次优先选用金字塔版。未安装对应底图的投影不可选。
- 识别依据为文件内容，改名仍可使用。全月图核对容器范围、各层 LMN1 网格、索引和样本图块，完整单文件优先。新版 LROC 图检查 TIFF 结构、投影、月球半径、像素比例和定位点。请下载原文件，避免截图、裁剪或重新编码。
- 「临时导入」支持选择一个 .lmap、原版全月 ZIP、一个或多个扩展文件或一张 LROC TIFF。临时文件仅在本页有效。长期使用请放入 `kernels`。

## 启动 Static 源码版

在项目根目录使用 Python 3.10–3.12 创建虚拟环境，安装 `requirements.txt` 后执行 `python -B run.py`。底图放在 `run.py` 同级的 `kernels` 内。也可使用本地 .venv 与 macOS 的「启动月面地图.command」或 Windows 的 `start-windows.cmd`。默认地址为 [本机地图](http://127.0.0.1:8788/)，端口被占用时以终端提示为准。

## 启动 Lite 源码版

从 [`lite` 分支](https://github.com/10deg/LunarMap_sta/tree/lite) 获取源码，在仓库根目录运行 `python3 Lite/build.py`。从上方 Lite 离线包中提取 `kernels` 文件夹到 `Lite/`，打开生成的 `Lite/LunarMapLite.html` 并选择该文件夹。详见 [Lite 构建说明](https://github.com/10deg/LunarMap_sta/blob/lite/Lite/BUILD.md)。

## 看图

- 鼠标滚轮以光标为中心缩放，拖动平移。按 Esc 退出全屏。搜索中英文名后点选结果。点选地貌可读中英文名、位置、直径、类别、备注及现有命名资料。Static 可展开「月球信息」查看全部 17 项。观测位置初始为北纬 30°、东经 120°，时区 UTC+8。
- 搜索框左侧的「地貌标注」箭头展开设置。几何标注默认收起，点击后在标注设置下方展开。勾选「仅环形坑轮廓」可隐藏其他地貌轮廓。默认密度随窗口和候选地貌数量变化，手动调节后固定，复位恢复自动。MAX 在已启用的分类里解除直径筛选，低倍率下耗时会增加。
- 直线测距和画圆测量采用 1737.4 km 球半径，忽略高程起伏。工具栏下载按钮导出当前画布 PNG，含可见标注。

## Static 数据规格

| 内容 | 实际配置 |
| --- | --- |
| 安装第 9 层后的全月底图 | 等距圆柱，东经为正，北向上，184320 × 92160，512 像素/度。SLDEM2015 与极区 LOLA 拼接，低分辨率反照率调色，固定西向 12° 晕渲 |
| z8 | 256 列 × 128 行，每块 720 × 720，AVIF Q50，libaom speed 6 |
| z0–7 | 每块 256 × 256，AVIF Q80，speed 5。z7 与 z8 地址对应同一范围 |
| 名录 | 地名库保留 10,612 条记录，界面显示 21 类、10,561 条。其中 9,096 条含轮廓，9,085 条含命名资料 |
| 星历 | DE440s 日地月裁剪版等 7 个本地 SPICE 文件，2000–2050 年 |

Static Windows ZIP 内置第 6 层的赤道采样间距约 666.3 m，选装第 9 层后约 59.2 m。实际可辨细节受地形源、反照率、晕渲和有损压缩影响。等距圆柱在高纬有拉伸，极区原始条纹可能可见。未分发运行时 DEM、地形剖面、实时光照、照片库、栅格叠加层或可旋转的三维球体。

浏览器使用 Canvas 2D。主画布和标注层跟随屏幕像素比，最高 2 倍，单张约 419 万像素封顶。底图按当前视野所需像素选择图层。连续滚轮缩放时优先使用 1 倍预览，停止约 180 毫秒后请求清晰图块，标注始终用画布原生像素绘制。PNG 保存当前画布的物理像素。中心图块优先，最多同时读取 4 块，移动时取消离开视野的请求，复用标注画布。解码图块以 32 MiB 为回收目标，可见图块受保护，浏览器自身和应用总内存另计。HTTP 响应禁用持久缓存。
