# LunarMap static 与 LunarMap Lite 0.4.0

LunarMap static 是 [Tsukikage 月面地图服务](https://github.com/10deg/Tsukikage) 的衍生项目，可离线使用。支持浏览全月地形晕渲图和 LROC 实拍拼图，搜索中英文地名、查看地貌轮廓和观测信息、测量球面距离及导出 PNG。

## 特别致谢

- **地貌数据**　官方地名、分类、位置、直径和命名资料来自 [IAU 行星命名录](https://planetarynames.wr.usgs.gov/Page/MOON/target)。中文译名和词条资料来自中国科学院国家天文台、国家天文科学数据中心的[月球与行星地名库（LPND）](https://lpnd.bao.ac.cn/)。
- **项目灵感**　感谢 Christian Legrand 和 Patrick Chevalley 开发的 [Virtual Moon Atlas（VMA）](https://www.ap-i.net/avl/en/start)。VMA 启发了本项目的设计，也为地貌目录补充了分类和条目。
- **地貌标注算法**　感谢 Jim Mosher 开发的 [Lunar Terminator Visualization Tool（LTVT）](https://github.com/fermigas/ltvt/wiki)。本项目的地貌标注算法参考了 LTVT 的实现思路。

更多项目和资料见[致谢与数据来源](ACKNOWLEDGEMENTS.md)。

## Windows x64 下载

两个版本都支持离线搜索、地貌标注、测量和 PNG 导出。请使用支持 AVIF 的新版浏览器。Windows 程序未签名，无需另装 Python。

| 版本 | 全月底图 | LROC 正面与月背 | 观测信息 |
|---|---|---|---|
| [sta 便携版 ZIP](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.0/LunarMapStatic-0.4.0-Windows-x64.zip) | z0–z5，16,384 × 8,192，约 666 m/px | 自备 TIFF | 2000–2050 年星历 |
| [Lite 单文件 EXE](https://github.com/10deg/LunarMap_sta/releases/download/v0.4.0/LunarMapLite-0.4.0-Windows-x64.exe) | 21,824 × 10,912，约 500 m/px | 内置双面 64P | 无星历 |

[0.4.0 发布说明与 SHA-256](https://github.com/10deg/LunarMap_sta/releases/tag/v0.4.0)

### Lite 全幅版

双击 `LunarMapLite-0.4.0-Windows-x64.exe`，程序会在 `%LOCALAPPDATA%\LunarMapLite` 展开本地页面，再由系统默认浏览器打开。首次运行请预留约 110 MB 空间。无需启动本地服务。若浏览器没有自动打开，可在该目录手动打开页面。

顶栏可直接切换底图与投影，选中地貌时打开详情浮窗。全月图最高层为 AVIF Q80，LROC 正面晨光和月背暮光拼图为 64P Q70，每面 7,334 × 7,334 像素。只需下载一个 EXE。下文的 `kernels` 目录、图层扩展和星历配置适用于 sta。

### sta 便携版

1. 将 ZIP 完整解压到新文件夹。**只解压最外层一次**，保留 `_internal/app.zip` 和 `_internal/python313.zip` 原样。
2. 双击 `LunarMapStatic.exe`，浏览器会打开离线地图。在终端按 Ctrl+C 关闭服务。
3. 0.4.0 将内置全月图改为 z0–z5 全部 Q80。相比 0.3.5 的七层基础图，最高内置采样从约 333 m/px 改为约 666 m/px。需要原来的采样密度时，[下载 z6.atlas](https://raw.githubusercontent.com/10deg/LunarMap_sta/v0.4.0/kernels/z6.atlas)（85.76 MB）并放入程序旁的 `kernels` 文件夹。

升级时保留新版星历和基础图包，只迁移自备的分层文件及 LROC TIFF。请勿复制旧版 `_internal` 或用旧合并包覆盖新版底图。

## 观测时间

支持 2000–2050 年。随附的七个星历文件合计 9.82 MB。为保持加载兼容，两个裁剪文件使用原文件名。

- `de440s.bsp` 仅保留太阳、地球、月球与地月质心的相关时间段。
- `moon_pa_de440_200625.bpc` 仅保留所需时间段的月球姿态系数。
- 为时区换算、光行时与月相计算保留了边界余量。地球定向文件维持原覆盖范围，范围外沿用原程序的地球姿态模型。

## 全月图分层

sta 按文件内容识别图层。请保留 `kernels` 中的星历和 `SLDEM-base.lmap`。**Windows ZIP 仅带 z0–z5。** 仓库的 `kernels` 目录另有 z6，直接从源码启动时默认可用到 z6。z7、z8 需自备。如已有独立的 z6、z7、z8，可将其中任意一层或多层放入 `kernels`，点击「月面显示 → 重新扫描」。无需解压或改名。

| 层级 | 文件 | 分辨率 | 赤道采样 |
|---|---|---:|---:|
| 内置 z0–z5 | `SLDEM-base.lmap`（34.03 MB） | 16,384 × 8,192 | 666.3 m/px |
| 选装 z6 | [下载 z6.atlas](https://raw.githubusercontent.com/10deg/LunarMap_sta/v0.4.0/kernels/z6.atlas)（85.76 MB） | 32,768 × 16,384 | 333.1 m/px |
| 选装 z7 | `z7.atlas` | 65,536 × 32,768 | 166.6 m/px |
| 选装 z8 | `z8.atlas` | 184,320 × 92,160 | 59.2 m/px |

跳过中间层也可使用高分辨率图，跨层缩放时可能需要一次加载更多像素。程序兼容旧版合并包。多个合并包同时存在时优先使用层数最多的版本，同层以合并包为准。

## 底图下载与选择

正面与月背的 LROC 实拍影像均为选装，独立于全月图分层。下表列出三种正面图，完整列表见程序中的「月面显示 → 图源」。将任意一份 TIFF 原图放入 `kernels` 即可切换。

| 文件 | 大小 | 分辨率与范围 | 选择建议 |
|---|---:|---|---|
| [LROC 100M 金字塔 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.PYR.TIF) | 约 1.51 GiB | 34748 × 34748，月球正面正射 | 低配置电脑优先选用。九级金字塔，缩小时直接读取较小的图块 |
| [LROC 100M 普通 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.TIF) | 约 1.12 GiB | 34748 × 34748，月球正面正射 | 与金字塔版原生采样相同，节省约 400 MiB，缩小时需要更多读取和计算 |
| [LROC 2011 旧版 TIFF](https://lroc.im-ldi.com/ptif/download_file?fName=wac_nearside.tif) | 约 549 MiB | 24000 × 24000，月球正面正射 | 三版中最省空间，适合看整个月盘，细节少于 100M |

**LROC 100M 两种 TIFF 任选一份。** [WAC Nearside Dawn 官方产品页](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M) 的 Extra Downloads 包含普通版和金字塔版。两者盘心采样都是 100 m/px，带地理定位信息。金字塔版预存多个缩放层级，适合频繁缩放。普通版仅存原始分辨率，本地服务缩小时按条带抽样。请使用 TIFF，勿选 PDS 的 .IMG。

**LROC 2011 版**来自 [Nearside Spectacular!](https://lroc.im-ldi.com/images/293)。约 1,300 幅影像拍摄于 2010 年 12 月，赤道太阳入射角从 69° 变到 82°，斜照突出地形起伏。这份历史拼图盘心约 144.8 m/px，缺少地理标签，程序使用官方文件头指纹、文件大小和月盘尺寸匹配标注。

以上三张正面图均为北向上、中心 0°N 0°E 的正射视图，月缘有径向压缩。拍摄时的亮度和阴影固定。改变观测时间只更新星历和几何标注。影像来源为 NASA/GSFC/Arizona State University。

### LROC 正面与月背图

在「月面显示 → 图源」选择「月球正面」或「月球背面」。点击产品编号查看官方说明，点击文件大小下载对应 TIFF。✓ 表示该版本已载入。下载后把原图放入程序旁的 `kernels`，点击「重新扫描」。仅需下载想用的半球和分辨率，每档任选金字塔或普通版即可。

[正面晨光图](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_064P)和[月背暮光图](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_100M)均提供 004P、008P、016P、032P、064P、128P、256P、100M 八档。节省空间可选 **064P 金字塔版**，每张 7,334 × 7,334，约 72 MiB，盘心约 474 m/px。查看小地貌可选 **100M 金字塔版**，每张 34,748 × 34,748，约 1.51 GiB，盘心 100 m/px。

程序通过 GeoTIFF 的正射投影、中心经度、像素比例和定位点识别半球与分辨率。正面中心经度为 0°，月背为 180°。两个半球分别记住上次的底图和视角。在正射视图中搜索另一面的地貌并选中结果时，会切到对应半球。若未安装该半球影像，则使用可用的 SLDEM 全月图。

## 自动识别与切换

- 启动时扫描 `kernels`，运行中新加底图可点「月面显示 → 重新扫描」。Windows 更换正在使用的地图前请先关闭程序。选择「底图」切换，同一浏览器、同一本机地址会记住上次选择和视角。底图不会被复制。没有底图也可以启动。
- 如果安装了多张 LROC 图，切换到正射投影时优先恢复上次使用的影像，首次优先选用金字塔版。未安装对应底图的投影不可选。
- 识别依据为文件内容，改名仍可使用。全月图核对容器范围、各层 LMN1 网格、索引和样本图块，完整单文件优先。新版 LROC 图检查 TIFF 结构、投影、月球半径、像素比例和定位点。请下载原文件，避免截图、裁剪或重新编码。
- 「临时导入」支持选择一个 .lmap、原版全月 ZIP、一个或多个扩展文件或一张 LROC TIFF。临时文件仅在本页有效。长期使用请放入 `kernels`。

## 启动源码版

在项目根目录使用 Python 3.10–3.12 创建虚拟环境，安装 `requirements.txt` 后执行 `python -B run.py`。底图放在 `run.py` 同级的 `kernels` 内。也可使用本地 .venv 与 macOS 的「启动月面地图.command」或 Windows 的 `start-windows.cmd`。默认地址为 [本机地图](http://127.0.0.1:8788/)，端口被占用时以终端提示为准。

## 看图

- 鼠标滚轮以光标为中心缩放，拖动平移。按 Esc 退出全屏。搜索中英文名后点选结果。点选地貌可读中英文名、位置、直径、类别、备注及现有命名资料。展开「月球信息」查看全部 17 项。观测位置初始为北纬 30°、东经 120°，时区 UTC+8。
- 搜索框左侧的「地貌标注」箭头展开设置。几何标注默认收起，点击后在标注设置下方展开。勾选「仅环形坑轮廓」可隐藏其他地貌轮廓。默认密度随窗口和候选地貌数量变化，手动调节后固定，复位恢复自动。MAX 在已启用的分类里解除直径筛选，低倍率下耗时会增加。Shift 单击添加标记，双击编辑，拖动可移动。自定义标记随当前页面保留，刷新前可导出。
- 开启测量，拖动量球面距离，Shift 拖动量圆半径。采用 1737.4 km 球半径，忽略高程起伏。工具栏下载按钮导出当前画布 PNG，含可见标注。

## 数据规格

| 内容 | 实际配置 |
| --- | --- |
| 安装第 9 层后的全月底图 | 等距圆柱，东经为正，北向上，184320 × 92160，512 像素/度。SLDEM2015 与极区 LOLA 拼接，低分辨率反照率调色，固定西向 12° 晕渲 |
| z8 | 256 列 × 128 行，每块 720 × 720，AVIF Q50，libaom speed 6 |
| z0–7 | 每块 256 × 256，AVIF Q80，speed 5。z7 与 z8 地址对应同一范围 |
| 名录 | 地名库保留 10,612 条记录，界面显示 21 类、10,561 条。其中 9,096 条含轮廓，9,085 条含命名资料 |
| 星历 | DE440s 日地月裁剪版等 7 个本地 SPICE 文件，2000–2050 年 |

sta Windows ZIP 内置第 6 层的赤道采样间距约 666.3 m，选装第 9 层后约 59.2 m。实际可辨细节受地形源、反照率、晕渲和有损压缩影响。等距圆柱在高纬有拉伸，极区原始条纹可能可见。未分发运行时 DEM、地形剖面、实时光照、照片库、栅格叠加层或可旋转的三维球体。

浏览器使用 Canvas 2D。主画布和标注层跟随屏幕像素比，最高 2 倍，单张约 419 万像素封顶。底图按当前视野所需像素选择图层。连续滚轮缩放时优先使用 1 倍预览，停止约 180 毫秒后请求清晰图块，标注始终用画布原生像素绘制。PNG 保存当前画布的物理像素。中心图块优先，最多同时读取 4 块，移动时取消离开视野的请求，复用标注画布。解码图块以 32 MiB 为回收目标，可见图块受保护，浏览器自身和应用总内存另计。HTTP 响应禁用持久缓存。
