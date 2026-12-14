# LunarMap static 0.3.0

LunarMap static 是基于 [Tsukikage](https://github.com/10deg/Tsukikage) 月面地图服务的衍生项目，保留离线地图浏览和观测计算。详见[致谢与数据来源](ACKNOWLEDGEMENTS.md)。

本项目支持全月地形晕渲和 LROC 月球正面实拍拼图。可搜索中英文地名，显示轮廓、观测信息和几何标注，测量球面距离，导出 PNG。

## Windows x64 便携版

1. [下载 Windows x64 便携版 ZIP](https://github.com/10deg/LunarMap_sta/releases/download/v0.3.0/LunarMapStatic-0.3.0-Windows-x64.zip)（约 68.4 MiB） · [查看 0.3.0 发布说明](https://github.com/10deg/LunarMap_sta/releases/tag/v0.3.0)
2. **只解压程序 ZIP**。程序包内有星历、地名库和运行环境，底图单独下载。任选下表一种或多种底图，将原文件直接放进与 `LunarMapStatic.exe` 同级的 `kernels` 文件夹，保留已有的七个星历文件。
3. 双击 `LunarMapStatic.exe`。无需安装 Python，使用支持 AVIF 的浏览器。程序仅监听本机，关闭服务请在终端按 Ctrl+C。此版本未签名。

```text
LunarMapStatic/
  LunarMapStatic.exe
  kernels/
    WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.PYR.TIF
    wac_nearside.tif
    …随程序提供的星历文件
```

## 底图下载与选择

| 文件 | 大小 | 分辨率与范围 | 选择建议 |
|---|---:|---|---|
| [LROC 100M 金字塔 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.PYR.TIF) | 约 1.51 GiB | 34748 × 34748，月球正面正射 | 低配置电脑优先选用。九级金字塔，缩小时直接读取较小的图块 |
| [LROC 100M 普通 TIFF](https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/EXTRAS/BROWSE/WAC_ROI/WAC_ROI_NEARSIDE_DAWN/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M.TIF) | 约 1.12 GiB | 34748 × 34748，月球正面正射 | 与金字塔版原生采样相同，节省约 400 MiB，缩小时需要更多读取和计算 |
| [LROC 2011 旧版 TIFF](https://lroc.im-ldi.com/ptif/download_file?fName=wac_nearside.tif) | 约 549 MiB | 24000 × 24000，月球正面正射 | 三版中最省空间，适合看整个月盘，细节少于 100M |

**LROC 100M 两种 TIFF 任选一份。** [WAC Nearside Dawn 官方产品页](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M) 的 Extra Downloads 包含普通版和金字塔版。两者盘心采样都是 100 m/px，带地理定位信息。金字塔版预存多个缩放层级，适合频繁缩放。普通版仅存原始分辨率，本地服务缩小时按条带抽样。请使用 TIFF，勿选 PDS 的 .IMG。

**LROC 2011 版**来自 [Nearside Spectacular!](https://lroc.im-ldi.com/images/293)。约 1,300 幅影像拍摄于 2010 年 12 月，赤道太阳入射角从 69° 变到 82°，斜照突出地形起伏。这份历史拼图盘心约 144.8 m/px，缺少地理标签，程序使用官方文件头指纹、文件大小和月盘尺寸匹配标注。

所有 LROC 图均为北向上、中心 0°N 0°E 的正射视图，月缘有径向压缩，不能查看月背。拍摄时的亮度和阴影固定。改变观测时间只更新星历和几何标注。影像来源为 NASA/GSFC/Arizona State University。

## 已有全月图的兼容性

本项目不提供 SLDEM 全月底图下载。已有 .lmap、原版无压缩全月图 ZIP 或九个 .atlas 分层文件的用户可将任意一套直接放入 kernels。全月图支持等距圆柱和墨卡托，LROC 影像使用正射投影。

## 自动识别与切换

- 启动时扫描 `kernels`，运行中新加底图可点「月面显示 → 重新扫描」。Windows 更换正在使用的地图前请先关闭程序。选择「底图」切换，同一浏览器、同一本机地址会记住上次选择和视角。底图不会被复制。没有底图也可以启动。
- 识别依据为文件内容，改名仍可使用。全月图核对容器范围、九层 LMN1 网格、索引和样本图块，完整单文件优先。100M 版检查 TIFF 结构、投影、月球半径、像素比例和定位点。请下载原文件，避免截图、裁剪或重新编码。
- 「临时导入」支持选择一个 .lmap、原版全月 ZIP、九个分层文件或一张 LROC TIFF。临时文件仅在本页有效。长期使用请放入 `kernels`。

## 启动源码版

在项目根目录使用 Python 3.10–3.12 创建虚拟环境，安装 `requirements.txt` 后执行 `python -B run.py`。底图放在 `run.py` 同级的 `kernels` 内。也可使用本地 .venv 与 macOS 的「启动月面地图.command」或 Windows 的 `start-windows.cmd`。默认地址为 [本机地图](http://127.0.0.1:8788/)，端口被占用时以终端提示为准。

## 看图

- 鼠标滚轮以光标为中心缩放，拖动平移。搜索中英文名后点选结果。点选地貌可读中英文名、位置、直径、类别、备注及现有命名资料。展开「月球信息」查看全部 17 项。观测位置初始为北纬 30°、东经 120°，时区 UTC+8。
- 搜索框左侧的「地貌标注」箭头展开设置。几何标注默认收起，点击后在标注设置下方展开。勾选「仅环形坑轮廓」可隐藏其他地貌轮廓。默认密度随窗口和候选地貌数量变化，手动调节后固定，复位恢复自动。MAX 在已启用的分类里解除直径筛选，低倍率下耗时会增加。Shift 单击添加标记，双击编辑，拖动可移动。自定义标记随当前页面保留，刷新前可导出。
- 开启测量，拖动量球面距离，Shift 拖动量圆半径。采用 1737.4 km 球半径，忽略高程起伏。工具栏下载按钮导出当前画布 PNG，含可见标注。
- [哥白尼坑原生采样视图](http://127.0.0.1:8788/#-20.08,9.62,8,1.40625) 在 1 倍屏上对应一个源像素一个画布像素。继续放大仅做插值。视角复位可返回全月。底图光向固定，改变观测时间会更新月球信息、日下点、天平动点和可选晨昏线，地形明暗保持不变。

## 数据规格

| 内容 | 实际配置 |
| --- | --- |
| 全月底图 | 等距圆柱，东经为正，北向上，184320 × 92160，512 像素/度。SLDEM2015 与极区 LOLA 拼接，低分辨率反照率调色，固定西向 12° 晕渲 |
| z8 | 256 列 × 128 行，每块 720 × 720，AVIF Q46，libaom speed 6 |
| z0–7 | 每块 256 × 256，AVIF Q45，speed 5。z7 与 z8 地址对应同一范围 |
| 名录 | 10,612 条地貌，9,096 条含轮廓，9,085 条含命名资料。源数据缺失字段保留空值 |
| 星历 | DE440s 等 7 个本地 SPICE 文件，计算时段受随附数据覆盖范围限制 |

赤道采样间距约 59.2 m，实际可辨细节受地形源、反照率、晕渲和有损压缩影响。等距圆柱在高纬有拉伸，极区原始条纹可能可见。未分发运行时 DEM、地形剖面、实时光照、照片库、栅格叠加层或可旋转的三维球体。

浏览器使用 Canvas 2D。主画布和标注层跟随屏幕像素比，最高 2 倍，单张约 419 万像素封顶。底图按当前视野所需像素选择图层。连续滚轮缩放时优先使用 1 倍预览，停止约 180 毫秒后请求清晰图块，标注始终用画布原生像素绘制。PNG 保存当前画布的物理像素。中心图块优先，最多同时读取 4 块，移动时取消离开视野的请求，复用标注画布。解码图块以 32 MiB 为回收目标，可见图块受保护，浏览器自身和应用总内存另计。HTTP 响应禁用持久缓存。

## 容量

Windows 程序解压后约 111 MiB。若需将程序和底图合计控制在 1 GiB 以内，可选 2011 版 LROC 正面图，合计约 660 MiB。
