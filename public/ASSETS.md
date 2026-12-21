# 北岬 · 资源与许可

- 渲染使用 [Three.js](https://threejs.org/) r180，含几何合并工具和 SimplexNoise。保留 [MIT 许可与署名](./THREE-LICENSE.txt)。
- 岩石和抹灰墙纹理由 Poly Haven 按 CC0 公开，详见[纹理来源清单](./island/SOURCES.md)。模型及其几何由项目中的 TypeScript 生成。
- 时钟的标准字形通过 system-ui 获取，衬线使用 Bodoni 72、ui-serif、Georgia 或浏览器回退。另四款用自绘 Path2D 轮廓。项目未复制或转换系统字体。
- 云层三维噪声由 scripts/cloud-noise.py 烘焙。泡沫纹理、海面、云影、星月、风雨、闪电、照明和声景由程序生成，运行时没有视频、海景底图或音频文件。
- 实时模式将 [Open-Meteo](https://open-meteo.com/) 天气和海况转换为环境参数。数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用，[提供方名单](https://open-meteo.com/en/licence)含多个气象和海洋模型。地名来自 [GeoNames](https://www.geonames.org/)。接口按个人非商业用途接入，详情见源码目录 WEATHER.md。
