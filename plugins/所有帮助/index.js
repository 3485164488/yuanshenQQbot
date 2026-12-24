/**
 * 所有帮助：汇总当前加载的全部插件指令，输出成一张长图。
 * 数据来自框架插件加载器里已注册的 rule，新装插件重启后自动收录。
 */
import plugin from "../../lib/plugins/plugin.js"
import loader from "../../lib/plugins/loader.js"
import renderer from "../../lib/puppeteer/puppeteer.js"
import path from "node:path"

const _path = process.cwd()
const TPL = path.join(_path, "plugins", "所有帮助", "resources", "allHelp.html")
/** 单个插件最多列多少条，防止 miao-plugin 这类上千条的把图拉太长 */
const MAX_PER = 60

/** 文本里有多少个汉字 */
const cnCount = s => (String(s).match(/[\u4e00-\u9fa5]/g) || []).length

/** 判断一段文本是不是"正则残渣"，是的话不适合直接给人看 */
function isRegLike(s) {
  if (!s) return true
  if (/^[/^]/.test(s)) return true
  if (/\\[dsSwWbB]/.test(s)) return true
  if (cnCount(s) === 0 && !/[#*]/.test(s)) return true
  const sym = (String(s).match(/[\[\]{}|]/g) || []).length
  if (sym >= 3 && cnCount(s) < 3) return true
  return false
}

/** 判断这个名字值不值得显示给人看（过滤纯符号、单字母这类残渣） */
function isMeaningful(s) {
  const t = String(s ?? "").trim()
  if (t.length < 2) return false
  if (/^[#*·\-_.?、，,。]+$/.test(t)) return false
  const body = t.replace(/^[#*]+/, "").trim()
  if (!body) return false
  if (!/[\u4e00-\u9fa5A-Za-z0-9]/.test(body)) return false
  if (cnCount(body) === 0 && body.length < 3) return false
  return true
}

/** 从正则里提取一段能给人看的指令文本，如 /^#猜原神$|#猜(.*)/ → #猜原神 */
function regToName(reg) {
  let s = String(reg ?? "")
  s = s.replace(/^\/?/, "").replace(/\/[a-z]*$/i, "")
  const parts = s.split("|")
  const pick = parts.find(p => /[\u4e00-\u9fa5#*]/.test(p)) ?? parts[0] ?? ""
  return pick
    .replace(/\(\?:?[^)]*\)/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[\\^$.(){}?+]/g, "")
    .replace(/#\*/g, "#")
    .replace(/^\*+/, "*")
    .trim()
}

export class AllHelp extends plugin {
  constructor() {
    super({
      name: "所有帮助",
      dsc: "汇总所有插件的指令，输出一张长图",
      event: "message",
      priority: 500,
      rule: [{ reg: "^#所有帮助$", fnc: "allHelp" }],
    })
  }

  async allHelp(e) {
    const map = new Map()
    let cmdCount = 0
    let trimmed = false

    for (const item of loader.priority ?? []) {
      const p = item.plugin
      const rules = Array.isArray(p?.rule) ? p.rule : []
      if (!rules.length) continue

      const key = item.key || item.namespace || "未命名插件"
      if (!map.has(key)) map.set(key, { plugin: key, dsc: "", rules: [], seen: new Set() })
      const group = map.get(key)

      if (!group.dsc) {
        const d = String(p.dsc ?? "").trim()
        if (d && d !== "简单开发示例") group.dsc = d
      }

      for (const r of rules) {
        const rawName = String(r.name ?? "").trim()
        let dsc = String(r.dsc ?? r.describe ?? r.desc ?? "").trim()
        if (dsc === "简单开发示例") dsc = ""

        let name = ""
        if (rawName && !isRegLike(rawName) && isMeaningful(rawName)) name = rawName
        if (!name) {
          const fromReg = regToName(r.reg)
          if (fromReg && !isRegLike(fromReg) && isMeaningful(fromReg)) name = fromReg
        }
        if (!name && dsc && !isRegLike(dsc) && isMeaningful(dsc)) {
          name = dsc
          dsc = ""
        }
        if (!name) continue

        // 统一清理正则残留：.* 之类留下的星号直接抹掉（星铁 *十连 这种保留开头星号）
        name = name.replace(/#\*/g, "#").replace(/\*{2,}/g, "*").trim()
        if (!name.startsWith("*")) name = name.replace(/[*＊]/g, "").trim()
        if (!name) continue

        if (group.seen.has(name)) continue
        group.seen.add(name)
        group.rules.push({ name, dsc })
      }
    }

    const groups = []
    for (const g of map.values()) {
      if (!g.rules.length) continue
      let more = 0
      if (g.rules.length > MAX_PER) {
        more = g.rules.length - MAX_PER
        g.rules.length = MAX_PER
        trimmed = true
      }
      cmdCount += g.rules.length + more
      groups.push({ plugin: g.plugin, dsc: g.dsc, rules: g.rules, more })
    }

    if (!groups.length) {
      await e.reply("没有收集到插件指令，可能插件还没加载完，稍后再试。")
      return
    }

    groups.sort((a, b) => a.plugin.localeCompare(b.plugin, "zh"))

    const data = {
      tplFile: TPL,
      groups,
      groupCount: groups.length,
      cmdCount,
      maxPer: MAX_PER,
      trimmed,
      time: new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
    }

    try {
      const img = await renderer.screenshot("所有帮助", data)
      if (img) {
        await e.reply(img)
        return
      }
    } catch (err) {
      logger.error("[所有帮助] 图片生成失败", err)
    }

    const lines = [`共 ${groups.length} 个插件、${cmdCount} 条指令（图片生成失败，先发文字版）：`]
    for (const g of groups.slice(0, 20)) {
      lines.push(`【${g.plugin}】${g.rules.slice(0, 5).map(r => r.name).join("、")}`)
    }
    await e.reply(lines.join("\n"))
  }
}
