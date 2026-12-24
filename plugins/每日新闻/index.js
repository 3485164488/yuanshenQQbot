/**
 * 每日新闻（信息条目）
 *
 * 两个作用：
 *   1. 每天固定时间（默认 10:00）自动往指定群发一条国际新闻
 *   2. 群里发 #今日新闻 可以立刻手动拉一条
 *
 * 新闻全部来自中国新闻网的真实 RSS，只取标题、时间、链接，不做任何改写，
 * 抓不到就不发，绝不用模型编新闻。
 */
import plugin from "../../lib/plugins/plugin.js"
import fs from "node:fs"
import path from "node:path"

const CFG_PATH = "./plugins/每日新闻/config.json"
const STATE_PATH = "./data/每日新闻-state.json"

const DEFAULT_CFG = {
  enabled: true,
  hour: 10,
  minute: 0,
  groups: [],
  count: 6,
  onlyToday: false,
  includeLink: false,
  title: "📰 今日国际要闻",
  sources: [
    "https://www.chinanews.com.cn/rss/world.xml",
    "https://www.chinanews.com.cn/rss/scroll-news.xml",
  ],
  manualCooldownSeconds: 180,
}

let cfg = { ...DEFAULT_CFG }
try {
  if (fs.existsSync(CFG_PATH)) cfg = { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(CFG_PATH, "utf8")) }
} catch (err) {
  Bot.makeLog("error", `每日新闻配置读取失败：${err.message}`, "每日新闻")
}

function loadState () {
  try {
    if (fs.existsSync(STATE_PATH)) return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"))
  } catch {}
  return {}
}

function saveState (state) {
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true })
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8")
  } catch (err) {
    Bot.makeLog("error", `每日新闻状态写入失败：${err.message}`, "每日新闻")
  }
}

const state = loadState()
let lastManual = 0

/* ---------- RSS 解析 ---------- */

function tag (block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))
  if (!m) return ""
  return m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim()
}

function plain (text) {
  return String(text || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#\d+;/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

async function fetchRss (url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const text = await res.text()
  const items = []
  for (const m of text.matchAll(/<item[\s\S]*?<\/item>/gi)) {
    const block = m[0]
    const title = plain(tag(block, "title"))
    if (!title) continue
    const time = Date.parse(tag(block, "pubDate")) || 0
    items.push({
      title,
      link: tag(block, "link"),
      time,
      desc: plain(tag(block, "description")).slice(0, 80),
    })
  }
  return items
}

/** 依次抓源，凑够数量就停 */
async function collect () {
  const seen = new Set()
  const out = []
  const now = Date.now()
  const dayAgo = now - 24 * 3600 * 1000

  for (const url of cfg.sources) {
    if (out.length >= cfg.count) break
    let items = []
    try {
      items = await fetchRss(url)
    } catch (err) {
      Bot.makeLog("error", `每日新闻抓取失败 ${url}：${err.message}`, "每日新闻")
      continue
    }
    items.sort((a, b) => b.time - a.time)
    for (const it of items) {
      if (out.length >= cfg.count) break
      if (cfg.onlyToday && it.time && it.time < dayAgo) continue
      const key = it.title.replace(/[\s\p{P}]/gu, "").slice(0, 24)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(it)
    }
  }
  return out
}

function render (items) {
  const now = new Date()
  const dateStr = `${now.getMonth() + 1}月${now.getDate()}日`
  const lines = [`${cfg.title} · ${dateStr}`, ""]
  items.forEach((it, i) => {
    lines.push(`${i + 1}. ${it.title}`)
    if (cfg.includeLink && it.link) lines.push(`　${it.link}`)
  })
  lines.push("", "（来源：中国新闻网 · 只搬运标题，不改写）")
  return lines.join("\n")
}

async function pushToGroups (content) {
  const sent = []
  for (const gid of cfg.groups || []) {
    try {
      const group = Bot.pickGroup(Number(gid) || gid)
      await group.sendMsg(content)
      sent.push(gid)
    } catch (err) {
      Bot.makeLog("error", `每日新闻推送到 ${gid} 失败：${err.message}`, "每日新闻")
    }
  }
  return sent
}

async function runOnce (reason) {
  const items = await collect()
  if (!items.length) {
    Bot.makeLog("error", `每日新闻${reason}：所有源都没抓到内容，这次不发`, "每日新闻")
    return null
  }
  const content = render(items)
  await pushToGroups(content)
  return content
}

/* ---------- 定时 ---------- */

function todayKey () {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

const LATE_LIMIT_HOUR = 22 // 过了 22 点就不再补发，免得半夜收新闻
const MAX_FAIL = 3 // 一天最多试 3 次，抓不到就等明天

let timer = null
let running = false

async function tick () {
  if (running) return
  if (!cfg.enabled) return
  const now = new Date()
  const key = todayKey()
  // 今天发过、或者今天已经放弃，就不再动
  if (state.lastSentDay === key) return
  if (state.giveUpDay === key) return

  const cur = now.getHours() * 60 + now.getMinutes()
  const target = Number(cfg.hour) * 60 + Number(cfg.minute)
  if (cur < target) return // 还没到点
  if (cur > LATE_LIMIT_HOUR * 60) return // 太晚，今天不补

  // 到了点还没发（含开机晚了、错过那三分钟窗口的情况）：先占标记，防止重复发
  const late = cur > target + 2
  state.lastSentDay = key
  saveState(state)

  running = true
  let content = null
  try {
    content = await runOnce(late ? "补发" : "定时推送")
  } finally {
    running = false
  }

  if (content) {
    state.failDay = ""
    state.failCount = 0
    saveState(state)
    Bot.makeLog("info", `每日新闻已推送 ${cfg.groups.length} 个群${late ? `（补发，比 ${String(cfg.hour).padStart(2, "0")}:${String(cfg.minute).padStart(2, "0")} 晚了 ${cur - target} 分钟）` : ""}`, "每日新闻")
    return
  }

  // 没抓到：撤掉标记，累计失败次数，到上限今天就停
  state.lastSentDay = ""
  if (state.failDay !== key) {
    state.failDay = key
    state.failCount = 0
  }
  state.failCount = (state.failCount || 0) + 1
  if (state.failCount >= MAX_FAIL) state.giveUpDay = key
  saveState(state)
  Bot.makeLog("error", `每日新闻没抓到内容（今天第 ${state.failCount} 次失败）${state.giveUpDay === key ? "，今天不再重试" : "，稍后再试"}`, "每日新闻")
}

function startTimer () {
  if (timer) return
  Bot.makeLog("info", `每日新闻定时器已启动：每天 ${String(cfg.hour).padStart(2, "0")}:${String(cfg.minute).padStart(2, "0")} 推送，错过窗口会在当天 ${LATE_LIMIT_HOUR}:00 前补发`, "每日新闻")
  // 启动一分钟先查一次，开机晚于 10:00 也能当天补上
  setTimeout(() => { tick().catch(err => Bot.makeLog("error", `每日新闻启动检查失败：${err.message}`, "每日新闻")) }, 60 * 1000)
  timer = setInterval(() => {
    tick().catch(err => Bot.makeLog("error", `每日新闻定时检查失败：${err.message}`, "每日新闻"))
  }, 30000)
  timer.unref?.()
}

if (cfg.enabled) startTimer()

/* ---------- 指令 ---------- */

export class DailyNews extends plugin {
  constructor () {
    super({
      name: "每日新闻",
      dsc: "#今日新闻 每天定时推送国际要闻",
      event: "message",
      priority: 500,
      rule: [
        { reg: /^#?(今日|今天|每日|国际)新闻$/, fnc: "manual" },
        { reg: /^#新闻(状态|设置)$/, fnc: "status", log: false },
      ],
    })
  }

  async manual () {
    const e = this.e
    if (!cfg.enabled) return this.reply("每日新闻现在是关着的，改 config.json 里 enabled 就能开。", e.isGroup)
    const gap = cfg.manualCooldownSeconds * 1000
    if (Date.now() - lastManual < gap) {
      return this.reply(`刚拉过一次，等 ${Math.ceil((gap - (Date.now() - lastManual)) / 1000)} 秒再试。`, e.isGroup)
    }
    lastManual = Date.now()
    const items = await collect()
    if (!items.length) return this.reply("几个新闻源这会儿都没连上，晚点再试试。", e.isGroup)
    return this.reply(render(items), e.isGroup)
  }

  async status () {
    const gs = (cfg.groups || []).join("、") || "（没配群）"
    return this.reply(
      `每日新闻：${cfg.enabled ? "开着" : "关着"}\n`
      + `时间：每天 ${String(cfg.hour).padStart(2, "0")}:${String(cfg.minute).padStart(2, "0")}\n`
      + `推送群：${gs}\n`
      + `条数：${cfg.count} 条\n`
      + `上次自动推送：${state.lastSentDay || "还没发过"}\n`
      + `补发：开机晚了错过时间点，会在当天 ${LATE_LIMIT_HOUR}:00 前补一次\n`
      + `源：中国新闻网国际频道 + 滚动要闻`,
      true,
    )
  }
}
