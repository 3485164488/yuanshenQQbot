/**
 * 指令提示：对当前这套 miao-plugin 里不存在、或者必须要米游社 Cookie 的指令给一句说明，
 * 避免"发了指令机器人一点反应都没有"。
 */
import plugin from "../../lib/plugins/plugin.js"

const HINT_BIND = [
  "这套插件没有 #绑定 / #我的ck / #米游社登录 这些写法，改用：",
  "#扫码登录 —— 机器人发二维码，用米游社 App 扫一下",
  "#绑定uid 你的游戏UID —— 扫完再补这一步",
].join("\n")

const HINT_COOKIE = [
  "这条指令要先登录米游社账号：",
  "1) 发 #扫码登录，用米游社 App 扫机器人发的二维码",
  "2) 扫完发 #绑定uid 100000000（换成你自己的 UID）",
].join("\n")

const HINT_MISSING = [
  "这个指令这套插件里没有，所以没反应。",
  "想看角色：直接发 #角色名（比如 #刻晴、#胡桃）；强度参考：#深渊使用率、#深渊出场率；完整菜单：@我 发 #帮助。",
].join("\n")

export class MissCmdHint extends plugin {
  constructor() {
    super({
      name: "指令提示",
      dsc: "对不存在或需要 Cookie 的指令给出说明",
      event: "message",
      priority: 9000,
      rule: [
        {
          reg: "^#?(绑定|uid|我的ck|米游社登录|扫码登录)",
          fnc: "hintBind",
          log: false,
        },
        {
          reg: "^#?(体力|树脂|原石|我的角色|抽卡记录|抽卡分析)",
          fnc: "hintCookie",
          log: false,
        },
        {
          reg: "^#?\\s*(?!深渊|星铁|星轨|崩铁|sr)[^*%％\\s]\\S{0,9}(配队|配对)\\s*$",
          fnc: "hintMissing",
          log: false,
        },
        {
          reg: "^#?(刷新|更新)(全部|所有)?抽卡记录$",
          fnc: "hintRecord",
          log: false,
        },
        {
          reg: "^[%％].+",
          fnc: "hintPercent",
          log: false,
        },
      ],
    })
  }

  async hintBind() {
    return this.reply(HINT_BIND)
  }

  async hintCookie() {
    return this.reply(HINT_COOKIE)
  }

  async hintMissing() {
    return this.reply(HINT_MISSING)
  }

  async hintRecord() {
    return this.reply([
      "抽卡记录需要先把祈愿历史链接导进来：",
      "1) 游戏里打开「祈愿 - 历史记录」，复制页面链接（带 authkey= 的那一长串）",
      "2) 直接把链接发到群里，机器人会自动导入",
      "3) 再发 #全部抽卡记录 就能看统计",
    ].join("\n"))
  }

  async hintPercent() {
    return this.reply([
      "这套插件不认 % 前缀，星铁命令请换成这两种写法：",
      "绑定： #星铁绑定uid → 机器人问你 UID → 直接发 UID 数字",
      "查询： *黄泉攻略 / *星铁体力 / 星铁花火攻略",
      "注意：查星铁面板和体力，同样要先 #扫码登录 米游社（星铁和原神共用一份登录状态）。",
    ].join("\n"))
  }
}
