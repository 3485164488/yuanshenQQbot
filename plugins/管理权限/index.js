/**
 * 管理权限守卫
 *
 * 作用：把机器人管理类指令锁给「主人」和「本群管理员」，
 *       普通人发出来直接被拦下，连原插件都不会执行。
 *
 * 为什么单独做成一个插件：
 *   各个第三方插件对权限检查写得参差不齐（有的 rule 里写了 permission，
 *   有的只在函数里判断，有的根本没判断），插件一升级改动就丢。
 *   这里统一在最高优先级拦一道，配置写在 config.json 里，改完重启即可。
 *
 * 分两档：
 *   masterOnly    只有主人能用（重启、更新、装插件、看日志这类）
 *   adminAllowed  主人 + 该群的管理员/群主能用（状态、插件面板这类）
 *
 * 命中后返回 true，Yunzai 会停止后续插件处理，原指令不会跑。
 */
import plugin from "../../lib/plugins/plugin.js"
import fs from "node:fs"

const CFG_PATH = "./plugins/管理权限/config.json"

const DEFAULT_CFG = {
  enabled: true,
  masterOnly: [],
  adminAllowed: [],
  replyMaster: "这个只有机器人主人能用哦。",
  replyAdmin: "这个只有群管理或者机器人主人能用哦。",
}

let cfg = { ...DEFAULT_CFG }
try {
  if (fs.existsSync(CFG_PATH)) {
    cfg = { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(CFG_PATH, "utf8")) }
  }
} catch (err) {
  Bot.makeLog("error", `管理权限配置读取失败：${err.message}`, "管理权限")
}

function compile (list) {
  const out = []
  for (const item of list || []) {
    try {
      out.push({ src: item, re: new RegExp(item) })
    } catch (err) {
      Bot.makeLog("error", `管理权限正则写错了：${item}（${err.message}）`, "管理权限")
    }
  }
  return out
}

const masterRules = compile(cfg.masterOnly)
const adminRules = compile(cfg.adminAllowed)

/** 群主或群管理员 */
function isGroupAdmin (e) {
  if (!e.isGroup) return false
  const role = e.sender?.role
  return role === "owner" || role === "admin"
}

export class AdminGuard extends plugin {
  constructor () {
    super({
      name: "管理权限守卫",
      dsc: "管理类指令只给主人和群管理用",
      event: "message",
      priority: 1,
      rule: [
        { reg: /^#权限(列表|查看|说明)$/, fnc: "list", permission: "master" },
        { reg: /^[#/]/, fnc: "guard", log: false },
      ],
    })
  }

  async guard () {
    if (!cfg.enabled) return false
    const e = this.e
    const msg = (e.msg || "").trim()
    if (!msg) return false
    if (e.isMaster) return false

    const hitMaster = masterRules.find(r => r.re.test(msg))
    const hitAdmin = hitMaster ? null : adminRules.find(r => r.re.test(msg))
    if (!hitMaster && !hitAdmin) return false

    // 群管理员可以过第二档
    if (hitAdmin && isGroupAdmin(e)) return false

    await this.reply(hitMaster ? cfg.replyMaster : cfg.replyAdmin, e.isGroup)
    return true
  }

  async list () {
    const fmt = (arr) => arr.length ? arr.map(r => `  ${r.src}`).join("\n") : "  （空）"
    return this.reply(
      `管理权限守卫：${cfg.enabled ? "开启" : "关闭"}\n\n`
      + `【只有主人能用】\n${fmt(masterRules)}\n\n`
      + `【主人 + 本群管理能用】\n${fmt(adminRules)}\n\n`
      + `改规则去 plugins/管理权限/config.json，改完重启机器人。`,
      true,
    )
  }
}
