# 致谢与数据来源

LunarMap Static 是基于 [Tsukikage 月面地图服务](https://github.com/10deg/Tsukikage) 的衍生项目。地图交互、地貌标注、地名目录与观测计算沿用并改编自上游项目。代码许可见 [MIT 许可证](LICENSE)。

## 地貌目录与标注

- 本项目使用 [IAU 行星命名录](https://planetarynames.wr.usgs.gov/Page/MOON/target) 中的官方地名、地貌分类、位置、直径与命名资料。该名录由 IAU 行星系统命名工作组和 USGS Astrogeology 维护。
- 本项目使用[月球与行星地名库 LPND](https://lpnd.bao.ac.cn/) 中的中文译名和词条资料，感谢中国科学院国家天文台、国家天文科学数据中心。
- 本项目的设计受到 Christian Legrand 和 Patrick Chevalley 的 [Virtual Moon Atlas](https://www.ap-i.net/avl/en/start) 启发，合并地貌目录时也参考了其中的分类和条目。
- 地貌标注算法参考了 Jim Mosher 的 [Lunar Terminator Visualization Tool（LTVT）](https://github.com/fermigas/ltvt/wiki)。
- Lunar 100 观测目标编号与名称来自 Charles A. Wood 发表在 2004 年 4 月《Sky & Telescope》上的观测清单，参见 [The Lunar 100](https://skyandtelescope.org/observing/the-lunar-100/)。

## 外部影像

用户可从 NASA、GSFC 和 Arizona State University 的 LROC 团队下载 [WAC Nearside Dawn 100M](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_NEARSIDE_DAWN_O000N0000_100M)、[WAC Farside Dusk 100M](https://data.lroc.im-ldi.com/lroc/view_rdr_product/WAC_ROI_FARSIDE_DUSK_O000N1800_100M) 或 [2011 年 Nearside Spectacular!](https://lroc.im-ldi.com/images/293)。程序读取用户选择的 TIFF，并按正射投影叠加标注。

## 内置全月图

本项目使用 [SLDEM2015](https://imbrium.mit.edu/DATA/SLDEM2015/) 与极区 LOLA 高程数据制作基础图包，采用 [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720) 的月面色彩资料调色。感谢 NASA、GSFC、MIT、JAXA/SELENE 及 LRO 团队。Static 随附固定光向晕渲的前六层图块。Lite 随附约 500 m/px 的全月晕渲图及 LROC WAC 正面晨光、月背暮光 64P 拼图（NASA/GSFC/Arizona State University）。两个版本均不含原始高程数据。

## 星历与运行环境

- [NASA/JPL NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/) 的 SPICE 工具及星历内核用于计算月球位置、月相和观测几何，DE440s 日地月轨道和月球姿态文件为项目裁剪的子集，保留原始系数。随程序提供的文件列于 [SHA256SUMS](SHA256SUMS)。
- Windows 便携版使用 [CPython](https://www.python.org/)、[NumPy](https://numpy.org/) 和 [SpiceyPy](https://github.com/AndrewAnnex/SpiceyPy)。相关许可见 [licenses](licenses/)。

LunarMap 的正面 64P 修正版（自 v0.4.2 起）和月背 64P 修正版（自 v0.4.3 起）分别从 LROC WAC Nearside Dawn 100M 和 Farside Dusk 100M 原图重采样生成。影像来源为 NASA / GSFC / Arizona State University。重采样与 AVIF 编码由本项目完成。Lite 内置两份修正版，Static 可单独下载金字塔 TIFF。
