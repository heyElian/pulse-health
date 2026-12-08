# 轻脉健康 · Apple Health 私有可视化工作台

一套轻量级、无渐变扁平 iOS 风格的 Apple 健康数据可视化 Web 应用。基于 **PHP 流式解析 + 浏览器 IndexedDB 本地存储**，**服务端不留存任何用户数据**，适合直接部署为公开或私有的开源 Web 工具。

**在线演示**：https://aacert.com/Health/

![首页](docs/screenshots/landing.jpg)

![健康数据概览](docs/screenshots/overview.jpg)

## 功能

### 导入与隐私

- **分片上传**：默认 768 KB 分片，即使服务端 `upload_max_filesize = 2M`，也能顺利导入数十 MB 的 Apple Health 导出包（`.zip` 或解压后的 `export.xml` 均可）。
- **服务端零留存**：上传文件仅在系统临时目录中分片合并，由 PHP `XMLReader` 流式解析，完成后在 `finally` 块中**立即删除临时文件**；不写数据库、不缓存用户记录。遗弃的临时文件会在 30 分钟后被自动清扫。
- **浏览器本地持久化**：解析结果 Gzip 压缩后返回前端，存入用户自己浏览器的 `IndexedDB`，单日明细、心电图、GPX 轨迹均可零延迟本地切换，并支持一键清空。
- **内置模拟数据**：首页带纯前端生成的匿名模拟数据，无需真实导出包即可体验全部交互。

### 数据面板

- **健康概览**：个人资料（出生日期、性别、血型、身高、体重、BMI）、最新生命体征、数据范围与记录统计；自动提示异常（如历史 BMI 离群值、Apple Watch 高心率通知次数、与心电图关联的症状记录）。
- **全天节律多轨对比**：步数（按小时跨源去重）、心率区间/静息心率、HRV、血氧、呼吸频率、睡眠共享同一条十字准线，支持横向拖拽缩放；点击任意一天打开单日抽屉，查看 24 小时散点与睡眠结构（深睡/核心/REM/清醒分期）。
- **耳机听歌时长与声景**：解析 `HeadphoneAudioExposure` 的设备名与监听时长，可按耳机型号合并或区分来源设备、任意选择起止日期，查看 24 小时圆形聆听时钟与每日时长/分贝走势；同时涵盖环境音暴露与降噪数据。
- **心电波形与 R-R 卡尺**：解析 Apple Watch 心电图 CSV（512 Hz 采样），支持 25 / 50 mm/s 走纸速度、5 / 10 / 20 mm/mV 增益，双针卡尺测算毫秒间距与等效心率，并自动估算平均心率。
- **体能训练与 GPX 轨迹回放**：运动记录列表 + GPX 路径平移缩放、海拔/速度剖面联动定位，含距离、爬升、配速等统计。
- **纯音听力图**：解析 AirPods 纯音测听（audiogram）记录，左右耳分频对比。
- **更多指标**：手腕温度、步行速度/步长/左右不对称/双支撑占比、步行稳定性、最大摄氧量（VO2 Max）、房颤负荷、六分钟步行距离、日照时间、活动/静息能量、爬楼层数、骑行距离等，凡导出包中有的主流 `HKQuantityType` 均有覆盖。

## 界面截图

| 全天节律多轨对比 | 耳机听歌时长与声景 |
| --- | --- |
| ![全天节律多轨对比](docs/screenshots/rhythm.jpg) | ![耳机听歌时长与声景](docs/screenshots/headphone.jpg) |
| **心电波形与 R-R 卡尺** | **体能训练与 GPX 轨迹** |
| ![心电波形与 R-R 卡尺](docs/screenshots/ecg.jpg) | ![体能训练与 GPX 轨迹](docs/screenshots/workouts.jpg) |

## 使用方法

1. iPhone 打开「健康」App，点击右上角个人头像。
2. 滑到底部，点击「导出所有健康资料」，确认导出。
3. 将生成的 `.zip` 保存到「文件」，然后在本站首页拖入上传区即可。

解析完成后数据只存在你自己的浏览器里；换浏览器或清空站点数据后需重新导入。

## 服务器要求

| 项目 | 要求 |
| --- | --- |
| PHP | **7.4+**（代码使用了箭头函数等 7.4 语法；推荐 PHP 8.x） |
| 必需扩展 | `ext-zip`（`ZipArchive`）、`ext-xmlreader`（`XMLReader`）、`ext-simplexml`、`ext-json` |
| 可选扩展 | `ext-zlib`（开启后接口响应自动 Gzip 压缩，传输更快） |
| Web 服务器 | Nginx / Apache / 宝塔面板等任意可跑 PHP 的环境；本地体验可用 PHP 内置服务器 |
| 数据库 | **不需要**，服务端无状态 |
| 目录权限 | 项目目录无需可写；仅要求系统临时目录（`sys_get_temp_dir()`）可写，用于分片合并与解析，文件用后即删 |
| 上传限制 | 采用 768 KB 分片上传，`upload_max_filesize` / `post_max_size` 只需大于单片大小（默认 2M 即可），无需为大导出包调高 |
| 内存与超时 | 导入时程序会自动尝试设置 `memory_limit = 512M`、`set_time_limit(240)`；若主机禁用了 `ini_set` / `set_time_limit`（部分虚拟主机），请确保 PHP 配置中 `memory_limit` ≥ 256M（大导出包建议 512M）、`max_execution_time` 足够长 |
| HTTPS | 强烈建议启用：健康数据虽不落盘，但上传过程仍应加密传输 |
| 浏览器 | 支持 `IndexedDB` 的现代浏览器（Safari / Chrome / Edge / Firefox 近年版本均可） |

部署后可访问 `api.php?action=health` 自检：返回 JSON 中的 `extensions.zip` 与 `extensions.xmlreader` 均为 `true` 即表示环境就绪。

## 部署

将项目文件上传至网站目录即可，无需安装步骤、无需构建：

```
index.php            # 页面入口（产品首页 + 数据面板）
api.php              # 接口：health 自检 / upload_chunk 分片上传 / import 解析
lib/HealthParser.php # Apple Health 导出包流式解析器
assets/app.js        # 前端逻辑与图表
assets/style.css     # 样式
```

本地快速体验：

```bash
php -S 127.0.0.1:8080
```

然后浏览器打开 http://127.0.0.1:8080 即可。

## 许可证

[MIT](LICENSE)
