# 插件来源清单

本仓库是一个自用整合，代码分三部分：**框架本体**、**第三方开源插件**、**自己写的插件**。
下表来源均取自本机插件目录里的 `package.json`、`.git/config` 和 `README`，不是凭印象补的。
所有第三方插件的版权归各自作者，使用与二次分发请遵循原仓库的 LICENSE。

## 一、框架

| 组件 | 版本 | 来源 |
|---|---|---|
| TRSS-Yunzai（`app.js`、`lib/`、`renderers/`、`resources/`、`config/`） | 3.1.3 | https://github.com/TimeRainStarSky/Yunzai |

## 二、框架自带插件

这三个目录随框架一起分发，不是单独安装的第三方插件。

| 目录 | 作用 |
|---|---|
| `plugins/adapter` | OneBot v11 / ICQQ / Satori 等协议端适配 |
| `plugins/system` | 主人命令、重启、状态、好友与群管理 |
| `plugins/other` | 插件安装、更新、版本、发日志 |

## 三、第三方开源插件

| 目录 | 插件名 | 作者 | 本地版本 | 主仓库 | 本机实际拉取地址 |
|---|---|---|---|---|---|
| `miao-plugin` | miao-plugin | Yoimiya-Kokomi | 2.3.3（运行时自报 2.5.23） | https://github.com/yoimiya-kokomi/miao-plugin | https://gitcode.com/yoimiya-kokomi/miao-plugin.git |
| `xiaoyao-cvs-plugin` | xiaoyao-cvs-plugin | Ctrlcvs | — | https://github.com/Ctrlcvs/xiaoyao-cvs-plugin | 同左 |
| `Atlas` | Atlas 图鉴 | Nwflower | — | https://gitee.com/Nwflower/atlas | https://gitee.com/Nwflower/atlas |
| `genshin` | Yunzai-genshin | TimeRainStarSky | — | https://gitee.com/TimeRainStarSky/Yunzai-genshin | 同左 |
| `StarRail-plugin` | StarRail-plugin | hewang1an | 1.0.0 | https://gitee.com/hewang1an/StarRail-plugin | 同左（GitHub 镜像：https://github.com/TsukinaKasumi/StarRail-plugin） |
| `ZZZ-Plugin` | ZZZ-Plugin | ZZZure | 2.5.4 | https://github.com/ZZZure/ZZZ-Plugin | 同左 |
| `earth-k-plugin` | earth-plugin | SunRyK | 2.0.0 | https://gitee.com/SmallK111407/earth-k-plugin | https://gitee.com/Steveeee-e/earth-k-plugin（镜像） |
| `expand-plugin` | expand-plugin | SunRyK | 1.0.1 | https://gitee.com/SmallK111407/expand-plugin | 同左 |

说明：

- `miao-plugin` 的 `package.json` 版本号还停在 2.3.3，但实际运行版本以启动日志为准（当前 2.5.23），这是插件自己没同步版本字段，不是装错了。
- `earth-k-plugin` 的 `package.json` 里 `name` 写的是 `earth-plugin`，目录名才是 `earth-k-plugin`。
- 本仓库里的 `miao-plugin` 有改动（面板服务增加「米游社」选项、无 CK 时自动回退），详见根目录 `README.md` 的「本机改动」一节。

## 四、自己写的插件

以下是本机自建、不属于任何上游仓库的插件。

| 目录 | 功能 | 依赖 |
|---|---|---|
| `AI聊天` | 免 `#` 直接对话；配队攻略直答（85 角色 / 127 条）、料理与食物效果直答、家常菜谱（314 道）、天气饮食建议 | 智谱 GLM（`open.bigmodel.cn`），`config.json` 里填自己的 key |
| `扫码登录` | `#扫码登录` 出米游社二维码，手机 App 确认后自动把 Cookie 写入 Redis；配套 `#绑定uid`、`#我的ck`、`#删除ck` | `qrcode`（`D:\QQBot\qrdeps`） |
| `每日新闻` | 每天 10:00 向指定群推送一条国际新闻；`#今日新闻` 手动拉取。数据来自中国新闻网 RSS，只取标题和链接，不做改写 | 无 |
| `所有帮助` | `#所有帮助` 汇总当前加载的全部插件指令，渲染成一张长图 | 框架自带 puppeteer |
| `指令提示` | 指令写法不对、或需要米游社 Cookie 时给一句明确提示，避免"发了没反应" | 无 |
| `管理权限` | 最高优先级拦截机器人管理类指令（`#状态`、`#重启` 等），只放行主人和本群管理员 | 无 |
| `限速` | 全局发消息限速，默认 60 秒 30 条，超出排队不丢消息 | 无 |
| `互动` | 常见闲聊关键词本地应答，不联网 | 无 |
| `趣味` | 今日运势、抽卡吉凶等本地随机内容 | 无 |
| `趣味小功能` | 讲笑话、舔狗日记、疯狂星期四、猜数字、骰子、抛硬币、随机选择 | 文案走 `AI聊天` 配置的接口，失败退回内置语料 |

## 五、仓库里没有的东西

| 内容 | 体积 | 原因 | 怎么补 |
|---|---|---|---|
| `node_modules/` | 约 134 MB | 依赖 | `pnpm i` |
| 各插件的图片、语音、字体 | 约 2.1 GB | Git 不适合放二进制大文件 | 插件首次启动会自动下载，或从对应上游仓库拉取完整版 |
| `data/` | 约 40 MB | 含米游社 cookie、面板缓存、聊天记录 | 运行时自动生成，不需要迁移 |
| `temp/`、`logs/` | 约 43 MB | 渲染缓存与日志 | 运行时自动生成 |

所以仓库里只有代码（约 46 MB），克隆下来能看结构、能对照改法，但要真正跑起来，仍需按上表把资源和依赖补齐。

## 六、许可证

- 框架与各第三方插件的许可证见其原仓库 `LICENSE` 文件。
- 本仓库对第三方代码未做授权变更，仅作个人备份与自用组合。
- 第四节列出的自研插件由本仓库作者编写，可自由取用。
