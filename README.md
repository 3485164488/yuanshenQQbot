# yuanshenQQbot

基于 [TRSS-Yunzai](https://github.com/TimeRainStarSky/Yunzai) 搭建的原神 / 星穹铁道 / 绝区零 QQ 机器人，自用配置与插件组合。

**每个插件的来源、作者、版本都整理在 [`PLUGINS.md`](./PLUGINS.md)，本文只做概览。**

## 这个仓库里有什么

- `app.js`、`lib/`、`config/`、`renderers/`、`resources/` —— TRSS-Yunzai 框架本体（原说明见 `README-TRSS-Yunzai.md`）
- `plugins/` —— 当前在用的 21 个插件源码
- `PLUGINS.md` —— 插件来源清单（框架 / 第三方 / 自研，逐个标注仓库地址）
- 已脱敏的配置：账号位用 `YOUR_BOT_QQ` / `YOUR_MASTER_QQ` 占位，AI 密钥用 `YOUR_ZHIPU_API_KEY` 占位

## 插件构成

| 类别 | 插件 | 作用 |
|---|---|---|
| 第三方 | `miao-plugin` | 原神核心：角色面板、深渊、角色数据 |
| 第三方 | `xiaoyao-cvs-plugin` | 图鉴合集、米游社签到、体力、ck 刷新 |
| 第三方 | `Atlas` | 原神 / 星铁 / 绝区零图鉴 |
| 第三方 | `genshin` | UID 绑定、签到、体力、兑换码、抽卡记录 |
| 第三方 | `StarRail-plugin` | 星铁攻略图、面板、模拟抽卡 |
| 第三方 | `ZZZ-Plugin` | 绝区零角色、便签、抽卡记录、图鉴 |
| 第三方 | `earth-k-plugin` | 互动玩法：猜原神、你画我猜、故事接龙、一站到底、大话骰 |
| 第三方 | `expand-plugin` | 攻略图、明日素材、抽卡记录帮助 |
| 自研 | `AI聊天` | 免 `#` 聊天、配队直答、料理效果、菜谱、天气饮食建议 |
| 自研 | `扫码登录` | 米游社扫码绑定 cookie |
| 自研 | `每日新闻` | 每天 10:00 推国际新闻，`#今日新闻` 手动拉 |
| 自研 | `所有帮助` | `#所有帮助` 汇总全部指令出长图 |
| 自研 | `指令提示` | 指令写错或缺 ck 时给提示 |
| 自研 | `管理权限` | 管理指令只给主人和本群管理员 |
| 自研 | `限速` | 60 秒 30 条防刷屏 |
| 自研 | `互动`、`趣味`、`趣味小功能` | 闲聊与趣味小功能 |
| 框架 | `adapter`、`other`、`system` | 协议适配、插件安装、系统命令 |

各插件的主仓库、镜像地址、作者与版本，见 [`PLUGINS.md`](./PLUGINS.md)。

## 本机改动

相对上游原版，以下文件做过修改（原版备份在插件目录的 `.bak` 或 `D:\QQBot\备份\`）：

**miao-plugin — 面板服务增加「米游社」**

- `models/serv/Serv.js`：序号 `5` 映射到 `mysPanel` / `mysPanelHSR`；新增 `allowMys` 参数；米游社取不到数据时自动回退 MiniGG / Mihomo
- `config/system/cfg_system.js`：`面板服务` 校验从 `0-4` 放宽到 `0-5`
- `guoba.support.js`：配置页下拉框补「5 - 米游社」
- `models/serv/ProfileReq.js`：无米游社 CK 时静默失败，交给上层回退，不再弹「请把角色放到展柜」的误导提示
- `config/cfg.js`：`profileServer` 与 `srProfileServer` 设为 `5`

**扫码登录 — 降低扫码延迟**

- 轮询从每 2.5 秒改为首轮 0.7 秒、之后 1.2 秒
- 米游社请求全部加超时（创建二维码 8 秒 / 查询状态 4 秒 / 换 ltoken 6 秒）
- 二维码与提示合并成一条消息，二维码改存独立目录并在完成后删除

**AI聊天 — 内容扩充**

- `data/ys-foods.json`：329 条料理，185 条含官方使用效果
- `data/recipes-extra.json`：305 条家常菜谱（合并内置共 314 道）
- `data/douyin-guides.json`：85 角色 / 127 条配队

## 没有放进仓库的东西

| 内容 | 原因 | 怎么补 |
|---|---|---|
| `node_modules/` | 依赖包，几百 MB | `pnpm i` |
| 图鉴 / 立绘 / 语音等资源 | 约 2.1 GB，都是 png、webp、mp3、字体 | 插件首次启动会自动拉取，或从插件原仓库下载 |
| `data/`、`temp/`、`logs/` | 运行数据、缓存、日志，含 cookie 与聊天记录 | 不用补，运行时自动生成 |

原目录 2.75 GB 里 2.1 GB 是图片和音频资源，没有放进 Git，代码部分约 46 MB。

## 部署

```bash
git clone <你的仓库地址>
cd yuanshenQQbot
pnpm i
# 改 config/other.yaml，把 YOUR_BOT_QQ / YOUR_MASTER_QQ 换成真实账号
# 改 plugins/AI聊天/config.json，把 YOUR_ZHIPU_API_KEY 换成自己的智谱 key
node app.js
```

还需要一个 QQ 协议端（NapCat / LLOneBot / ICQQ 均可）连到 OneBot v11，默认连 `127.0.0.1:3000`。

## 说明

- 私有仓库，供个人备份与迁移使用；插件版权归各自作者所有，本仓库只做组合、配置与少量自改。
- 配置里的 `masterQQ`、`apiKey` 等都已替换成占位符，克隆后需自行填写。
- 自改过的文件都保留了 `.bak` 备份，方便对比原始版本。
