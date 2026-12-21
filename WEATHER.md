# 实时天气

默认的「理想」和「恶劣」使用本地参数。选择「设置 → 环境 → 实时」后，按「自动定位」授权浏览器，或直接查找城市名、输入 `纬度, 经度`，例如 `57.6, -7.1`。遇到同名城市，可用国家、行政区或坐标缩小范围。定位需要 HTTPS 或 localhost，拒绝定位不影响手动输入。

本项目面向个人非商业使用，无需 API Key、服务端或环境变量。所有第三方请求集中在 [src/weather.ts](src/weather.ts)，只在选择实时天气时使用。定位由用户发起，浏览器坐标先四舍五入至两位小数。城市名发给地名服务，选定坐标发给天气和海洋服务。天气数据、最近选择的位置和偏好保存在本浏览器的 `northlight.v1.forecast` 与 `northlight.v1`，可从「显示 → 恢复默认设置」清除之前的位置和天气。

## 接口与数据解释

| 来源 | 参数与用途 |
| --- | --- |
| [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) | `geocoding-api.open-meteo.com/v1/search`，返回最多五个中文地名候选与坐标。地名来自 [GeoNames](https://www.geonames.org/)。 |
| [Open-Meteo Forecast](https://open-meteo.com/en/docs) | `api.open-meteo.com/v1/forecast`，`current` 读取天气代码、低中高云量及总云量、能见度、海平面气压、相对湿度、10 米风速、风向、阵风、降雨、阵雨、降雪与对流有效位能 CAPE。`daily` 读取所选地点的当地日出日落。 |
| [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api) | `marine-api.open-meteo.com/v1/marine`，优先选择海洋网格。读取总浪和涌浪的有效波高、平均周期、来向。 |

- 页面在前台运行时每 20 分钟刷新一轮。天气模型更新频率与客户端轮询频率不同，两次结果可能相同。总浪和涌浪高度参与海浪频谱的能量分配，风和风向影响波浪、降水和云的运动。缺少海洋观测时根据风速平方、阵风差值与背景涌浪估算，面板会显示「估算浪高」。
- 云量、气压、CAPE 和降雨共同调节云层厚度，湿度、降雪和能见度决定雾气。按响应的 `current.interval` 将降雨和阵雨累积量转换为 mm/h，将雪量转换为 cm/h。风暴强度、波高和降水设有数值上限。切换天气模式时清除手动覆盖参数，也可在高级设置中点「跟随天气模式」还原。
- 实时数据是气象模型对当前时刻的估计。天气代码 95、96、99 与 CAPE 参与雷暴频率生成，放电的位置和时序来自本地模拟，没有接入雷达或逐次落雷观测。所选地点决定日出日落的钟点；时钟与自动场景仍取设备当地时间。极昼、极夜等无有效日出日落的情况回退到 06:00 和 18:00。这里的海况仅供视觉演绎。
- 单次请求超过 11 秒中止。海洋请求单独失败不影响气象更新。气象请求失败时保留上一次成功的天气并显示缓存地点与时间，换城市后若失败也会明确标示旧地点。没有缓存时暂用理想天气。恢复联网后会重试过期天气。查找新城市和实时更新需要网络。

## 许可和替代服务

数据经本项目转换为场景参数，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。天气数据由 [Open-Meteo](https://open-meteo.com/) 汇总，自动匹配的上游模型随位置和时间而变化。数据提供者包括 DWD、ECMWF、NOAA、ECCC、Météo-France、JMA、MET Norway、CMA、BOM、KNMI、DMI、UK Met Office、ItaliaMeteo、MeteoSwiss、Copernicus Marine Service 等，详见 [数据源与许可](https://open-meteo.com/en/licence)。

[免费接口条款](https://open-meteo.com/en/terms) 限非商业用途，调用额度为每分钟少于 600、每小时少于 5,000、每天少于 10,000。按变量和天数加权计费，实测本项目参数的一轮天气和海洋查询的 `X-RateLimit-Cost` 分别为 1.7 和 1.0，地名查询另计。商用或使用量较大时可通过 [Open-Meteo Pricing](https://open-meteo.com/en/pricing) 选择订阅并申请密钥，将密钥保存在后端，通过服务端代理调用客户接口。

另评估过 [MET Norway](https://api.met.no/doc/TermsOfService)。其 [海况接口](https://api.met.no/weatherapi/oceanforecast/2.0/documentation) 面向西北欧海域。由于项目需要跨区域定位、陆地天气和海浪联合查询，当前采用 Open-Meteo。

## 复测

在项目目录启动开发版或预览版，另开终端执行下列命令。测试依赖已安装的 Playwright 和 Chromium，项目运行本身不需要它们。

```sh
NODE_PATH="$(npm root -g)" node qa/check-ui.cjs http://127.0.0.1:5173 --live
```

省略 `--live` 可跳过联网用例。加 `--capture` 会更新 `qa/clock-font-1.jpg` 至 `qa/clock-font-6.jpg` 和 `qa/clock-settings.jpg`。测试将设备时间固定在 17:38:29，用于对比字形；联网接口仍返回实际请求时的数据。

2026-12-21 在 Mac mini M4 的无头 Chromium / ANGLE Metal 上用生产构建实测。浏览器定位注入苏格兰西岸附近测试坐标 57.6, -7.1，天气与海洋服务均返回 HTTP 200 和有效数据，单次结果为风速 13.2 m/s、浪高约 1.4 m。中文「上海」能返回多个候选。西安附近 34.34, 108.94 海洋服务返回 HTTP 200，六个波浪字段均为 `null`，面板使用估算浪高。随后模拟断网并更换坐标，正确回退至前次缓存。定位权限由测试上下文授予，未采集设备真实坐标。
