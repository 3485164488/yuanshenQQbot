/**
 * AI 聊天插件（免 # 直接聊）
 *
 * 两种接法，config.json 里 provider 选一个：
 *   pollinations —— 公共免费接口，不用 key，开箱即用（默认）
 *   openai       —— 任意 OpenAI 兼容接口（如智谱 GLM-4-Flash，注册免费），填 baseURL + apiKey + model
 *
 * 触发方式（config.json 的 mention）：
 *   at      群里 @机器人 说话才回（默认，不刷屏）
 *   always  群里随便说一句就回（很吵，慎用）
 *   off     群里不主动聊，只响应私聊
 * 私聊：privateChat 为 true 时，直接说话就回
 */
import plugin from "../../lib/plugins/plugin.js"
import fs from "node:fs"
import { lookupFacts, hasFact } from "./character-facts.js"
import { buildContext, findCharacters, fuzzyCharacter, charLine, weightLine, recommendArtifacts, findGuides } from "./wiki-facts.js"
import { findFood, foodLine, FOOD_ASK, FACT_ASK } from "./food-facts.js"
import { findRecipe, recipeText, RECIPE_ASK } from "./recipes.js"
import { findCity, getWeather, weatherLine, eatAdvice, EAT_ASK, WEATHER_ASK, DEFAULT_CITY } from "./weather.js"
import { syncAll } from "./wiki-sync.mjs"

const CFG_PATH = "./plugins/AI聊天/config.json"
const DEFAULT_CFG = {
  enabled: true,
  provider: "pollinations",
  baseURL: "https://text.pollinations.ai/openai",
  apiKey: "",
  model: "openai",
  fallbackModel: "",
  mention: "at",
  privateChat: true,
  cooldownSeconds: 6,
  groupPerMinute: 6,
  system: "你是QQ群里的助手小洛，口气自然口语，别像客服。回答一般不超过80字，不说教、不列长清单、不用markdown。有人问原神、游戏、日常琐事就正常聊，不懂就说不知道。不要提自己是AI模型。",
  maxHistory: 6,
  maxReplyChars: 500,
  temperature: 0.65,
}

let cfg = { ...DEFAULT_CFG }
try {
  if (fs.existsSync(CFG_PATH)) cfg = { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(CFG_PATH, "utf8")) }
} catch (err) {
  Bot.makeLog("error", `AI聊天配置读取失败：${err.message}`, "AI聊天")
}

const histories = new Map()
const lastAsk = new Map()
const groupHits = new Map()
let lastHint = 0

function ready () {
  if (!cfg.enabled || !cfg.baseURL) return false
  if (cfg.provider === "pollinations") return true
  return Boolean(cfg.apiKey && cfg.model)
}

function historyOf (key) {
  const h = histories.get(key)
  if (!h || Date.now() - h.t > 10 * 60 * 1000) {
    const fresh = { t: Date.now(), msgs: [] }
    histories.set(key, fresh)
    return fresh
  }
  return h
}

function limitOk (e) {
  const uid = `${e.isGroup ? "g" : "p"}:${e.user_id}`
  const now = Date.now()
  const gap = cfg.cooldownSeconds * 1000
  if (now - (lastAsk.get(uid) || 0) < gap) return "太快了，喘口气"

  const scope = e.isGroup ? `g:${e.group_id}` : `p:${e.user_id}`
  const minute = Math.floor(now / 60000)
  const rec = groupHits.get(scope)
  if (!rec || rec.minute !== minute) groupHits.set(scope, { minute, count: 1 })
  else {
    if (rec.count >= cfg.groupPerMinute) return "这一分钟说得有点多，歇会儿"
    rec.count++
  }
  lastAsk.set(uid, now)
  return true
}

function clean (text, limit = 120, keepLines = false) {
  if (!text) return ""
  let t = String(text).trim()
  t = t.replace(/^(小洛|助手|AI)[:：]\s*/i, "")
  t = t.replace(/^["'“”「」]+|["'“”「」]+$/g, "")
  if (keepLines) {
    // 讲配队要分条，保留换行，只把空行压掉
    t = t.replace(/\r/g, "").replace(/\n{2,}/g, "\n").trim()
  } else {
    // 模型爱冒列表和换行，压成一段口语，别在群里刷屏
    t = t.replace(/\r/g, "")
    t = t.replace(/\n+\s*(?:\d+[.、)）]|[-*•·])\s*/g, "；")
    t = t.replace(/\n+/g, " ")
  }
  // 超长就按句号收口，保住“小萝莉话不多”的样子
  if (t.length > limit) {
    const cut = t.slice(0, limit)
    const idx = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("！"), cut.lastIndexOf("？"), cut.lastIndexOf("；"), cut.lastIndexOf("\n"))
    t = idx > limit * 0.4 ? cut.slice(0, idx + 1) : cut + "…"
  }
  if (t.length > cfg.maxReplyChars) t = t.slice(0, cfg.maxReplyChars) + "…"
  return t.trim()
}

/** 免费公共接口：GET 方式兜底，只用最后一句话 */
async function askPollinationsGet (question, limit = 120, keepLines = false) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 25000)
  try {
    const url = `https://text.pollinations.ai/${encodeURIComponent(question)}?model=openai&private=true`
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    return clean(await res.text(), limit, keepLines)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function once (url, headers, sys, msgs, model, limit = 120, keepLines = false, temp = null) {
  const body = {
    model,
    messages: [{ role: "system", content: sys }, ...msgs],
    temperature: typeof temp === "number" ? temp : (typeof cfg.temperature === "number" ? cfg.temperature : 0.65),
    max_tokens: 400,
    private: true,
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 25000)
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    const text = await res.text()
    if (!res.ok) {
      Bot.makeLog("error", `AI聊天接口 ${res.status}（${model}）：${text.slice(0, 160)}`, "AI聊天")
      return null
    }
    try {
      const data = JSON.parse(text)
      if (data?.error) {
        Bot.makeLog("error", `AI聊天返回错误（${model}）：${data.error.message || JSON.stringify(data.error).slice(0, 120)}`, "AI聊天")
        return null
      }
      return clean(data?.choices?.[0]?.message?.content, limit, keepLines) || null
    } catch {
      return clean(text, limit, keepLines) || null
    }
  } catch (err) {
    Bot.makeLog("error", `AI聊天请求失败（${model}）：${err.message}`, "AI聊天")
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function askAI (key, question) {
  const h = historyOf(key)
  h.t = Date.now()
  h.msgs.push({ role: "user", content: question })
  if (h.msgs.length > cfg.maxHistory) h.msgs = h.msgs.slice(-cfg.maxHistory)

  // 先把本地插件资料里查到的角色硬事实塞进 system，模型不许自己编
  const facts = lookupFacts(question)
  let sys = cfg.system
  try {
    const now = new Date().toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai", hour12: false, weekday: "long",
      year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    })
    sys += `\n\n【现在是 ${now}，有人问日期时间就照这个答】`
  } catch {}
  if (facts.length) {
    sys += "\n\n【下面是从资料库查到的硬事实，回答必须以此为准，一个字都不许改】\n" + facts.map(f => "· " + f).join("\n")
  } else if (/攻略|强度|配队|什么属性|啥属性|什么元素|啥元素|什么命途|啥命途|什么职业|啥职业|哪个阵营|什么阵营|圣遗物|光锥|音擎|几星|几命|强不强|好用吗|厉害吗|值得抽|要不要抽|值不值/.test(question)) {
    sys += "\n\n【资料库里没查到这个角色，别猜属性、命途、星级，照实说不太熟】"
  }

  // 米游社 wiki 原神资料（角色属性 / 圣遗物套装原文 / 词条侧重 / 抖音配队攻略）
  const wiki = buildContext(question)
  if (wiki.text) sys += "\n\n" + wiki.text

  // 配队要讲清楚，允许比闲聊长一点，而且分条
  const teamAsk = /配队|队伍|阵容|队友|队里|和谁|跟谁|怎么配|怎么组|组队|进什么队/.test(question)
  if (teamAsk) sys += "\n\n【这次问的是配队，严格按下面格式答：不要开场白、不要结尾总结、不要补充资料以外的任何内容。\n每队一行，格式为：「队伍名：角色A+角色B+角色C+角色D —— 资料里对这队的原话」。\n最多 3 队。资料里没写的角色、元素、反应一律不许提；角色名必须照抄资料，一个字都不许改——就算你不认识这个名字，也照抄，不许换成你熟悉的词。】"

  // 问吃的但资料库里没这条：只能给方向，不许编菜名、效果、数值
  if (FOOD_ASK.test(question) && !findFood(question)) {
    sys += "\n\n【有人问吃的，但你手里没有对应的料理资料。只许说「这个我没查到，不敢瞎说」或者聊聊游戏里角色爱吃的食物，绝对不许编造任何料理的名字、效果、数值、获取方式。】"
  }

  const headers = { "Content-Type": "application/json" }
  let url = cfg.baseURL
  if (cfg.provider === "pollinations") {
    headers.Referrer = "https://github.com/Arondight"
  } else {
    url = url.replace(/\/$/, "") + "/chat/completions"
    headers.Authorization = `Bearer ${cfg.apiKey}`
  }

  // 主模型限流/欠费时自动降级到备用模型，保证群里有人说话
  const models = [cfg.model || "openai"]
  if (cfg.fallbackModel && cfg.fallbackModel !== cfg.model) models.push(cfg.fallbackModel)

  for (const m of models) {
    const answer = await once(url, headers, sys, h.msgs, m, teamAsk ? 260 : 120, teamAsk, teamAsk ? 0.2 : null)
    if (answer) {
      h.msgs.push({ role: "assistant", content: answer })
      return answer
    }
  }
  if (cfg.provider === "pollinations") return await askPollinationsGet(question, teamAsk ? 260 : 120, teamAsk)
  return null
}

// 正经文书类请求不该由小萝莉来写，直接拦掉，免得一开口就是八百字公文
const WORK_TASK = /(?:帮我|给我|替我|帮忙)?(?:写|起草|润色|拟|生成|做)(?:一|个|份|篇|下)?[^，。！？]{0,14}?(?:信|报告|周报|日报|月报|方案|合同|简历|总结|论文|作业|策划|文案|代码|表格|PPT|计划书|申请书|证明|作文|演讲稿|通知|请假条|检讨)/
// 明确在问角色属性/星级这类硬事实时，资料库查不到就不让模型开口，免得它编
const CHAR_ASK = /什么属性|啥属性|什么元素|啥元素|什么命途|啥命途|什么职业|啥职业|哪个阵营|什么阵营|几星|几命|是啥|什么级别/
const TEAM_ASK = /配队|队伍|阵容|队友|队里|和谁|跟谁|搭配谁|组队|怎么配|怎么组|进什么队/

/**
 * 只问配队时直接照攻略库回答，不让模型转述。
 * 模型会把「提纳里」写成「提瓦特」、把久岐忍说成冰元素，干脆不给它改的机会。
 */
function teamReply (msg) {
  const chars = findCharacters(msg)
  if (!chars.length) return ""
  const gs = findGuides(chars, 4)
  if (!gs.length) {
    return `唔，${chars.map(c => c.name).join("、")}的配队我库里还没收，怕瞎拼一个坑你，先不说了。`
  }
  const out = []
  for (const { name, list } of gs) {
    out.push(`${name}的热门配队，我翻了抖音高赞攻略～`)
    for (const it of list.slice(0, 3)) {
      if (/配装|要点/.test(it.team)) out.push(`· 配装：${it.point}`)
      else out.push(`· ${it.team}：${it.point}`)
    }
    const years = [...new Set(list.map(i => i.year).filter(Boolean))].sort()
    if (years.length) out.push(`（${years[0]}${years.length > 1 ? "-" + years[years.length - 1] : ""} 年的打法，现在版本可能变了）`, "")
    else out.push("（抖音和攻略站上的主流打法，版本更新后可能变）", "")
  }
  return out.join("\n").trim()
}

function looksLikeChat (msg) {
  if (!msg) return false
  if (/^[#\/]/.test(msg)) return false
  if (/^\[.(图片|语音|视频|表情|文件).*\]$/.test(msg)) return false
  if (msg.length > 200) return false
  return true
}

export class AIChat extends plugin {
  constructor () {
    super({
      name: "AI聊天",
      dsc: "免 # 直接聊：群里@我或私聊我就能对话（默认接免费接口）",
      event: "message",
      priority: 5500,
      rule: [
        { reg: /^#?(问|ai|AI|聊天|小洛)[\s:：]+(.+)$/, fnc: "ask" },
        { reg: /^#?(ai聊天状态|聊天状态)$/, fnc: "status", log: false },
        { reg: /^#?(.+?)攻略$/, fnc: "wikiGuide", log: false },
        { reg: /^[\s\S]{1,200}$/, fnc: "free", log: false },
      ],
    })

    // 开机一分钟后台检查一次 wiki 数据新旧，6 天内不重复拉
    setTimeout(() => {
      syncAll().catch(err => Bot.makeLog("error", `wiki 数据同步失败：${err.message}`, "AI聊天"))
    }, 60 * 1000)
  }

  async free () {
    const e = this.e
    const msg = (e.msg || "").trim()
    if (!looksLikeChat(msg)) return false
    if (e.img?.length || e.file?.length || e.face?.length || e.record?.length) return false
    const mode = cfg.mention || "at"
    if (!e.isGroup) {
      if (!cfg.privateChat) return false
    } else if (mode === "off") {
      return false
    } else if (mode === "at" && !e.atBot) {
      return false
    }

    // 下面这些判断放在“确认该我说话”之后，群里没 @ 我就不插嘴

    if (WORK_TASK.test(msg)) {
      return this.reply("唔…这种正经文书我写不好啦，找专门弄这个的人更靠谱哦。我只会聊原神、崩铁、绝区零这些。", e.isGroup)
    }
    if (CHAR_ASK.test(msg) && lookupFacts(msg).length === 0 && !buildContext(msg).hasChar) {
      return this.reply("唔，这个角色我资料里没有，怕说错了骗你，你发「#角色名攻略」让我查一下更快哦。", e.isGroup)
    }

    // 问做菜：先查家常菜谱，再查原神料理
    if (RECIPE_ASK.test(msg)) {
      const r = findRecipe(msg)
      if (r) return this.reply(recipeText(r), e.isGroup)
    }

    // 问吃的：先查官方料理库，命中就照原文答，一个字都不编
    const foodHit = findFood(msg)
    if (foodHit) return this.reply(foodLine(foodHit), e.isGroup)

    // 问具体效果/数值/获取方式，但哪个库都没查到，就明说不确定，别让模型凭印象编
    if (FACT_ASK.test(msg) && msg.length <= 40 && lookupFacts(msg).length === 0 && !buildContext(msg).text) {
      return this.reply("这个具体效果和数值我库里没查到，不敢瞎报，怕说错了骗你～你在米游社图鉴里搜名字更准哦。", e.isGroup)
    }

    // 今天吃什么 / 天气：查真实天气再说话，不空口猜
    if (EAT_ASK.test(msg) || WEATHER_ASK.test(msg)) {
      const city = findCity(msg) || DEFAULT_CITY
      const w = await getWeather(city)
      if (w) {
        if (WEATHER_ASK.test(msg) && !EAT_ASK.test(msg)) return this.reply(weatherLine(w, city), e.isGroup)
        return this.reply(eatAdvice(w, city), e.isGroup)
      }
      if (EAT_ASK.test(msg)) {
        return this.reply("天气接口这会儿没通，我查不到当地天气，就不瞎推荐了。要不你先说说想吃清淡的还是重口的？", e.isGroup)
      }
    }

    if (!ready()) {
      if (Date.now() - lastHint < 5 * 60 * 1000) return false
      lastHint = Date.now()
      const tip = "我还差一个免费的大脑（AI 接口 key），两步就能开：看 D:\\QQBot\\AI聊天-怎么开通.txt，注册个免费的智谱 key 发我就行。"
      return this.reply(tip, e.isGroup)
    }

    const key = e.isGroup ? `g${e.group_id}:${e.user_id}` : `p${e.user_id}`
    const ok = limitOk(e)
    if (ok !== true) return false

    // 只问配队：直接照攻略库答，不给模型改写角色名的机会
    if (msg.length <= 30 && TEAM_ASK.test(msg)) {
      const t = teamReply(msg)
      if (t) return this.reply(t, e.isGroup)
    }

    const answer = await askAI(key, msg)
    if (!answer) return false
    return this.reply(answer, e.isGroup)
  }

  async ask () {
    const e = this.e
    if (!ready()) {
      return this.reply("聊天还没开通。打开 plugins/AI聊天/config.json，把 enabled 改成 true 就行。")
    }
    const question = (e.msg.match(/^#?(?:问|ai|AI|聊天|小洛)[\s:：]+([\s\S]+)$/)?.[1] || "").trim()
    if (!question) return false
    const ok = limitOk(e)
    if (ok !== true) return this.reply(ok)
    const key = e.isGroup ? `g${e.group_id}:${e.user_id}` : `p${e.user_id}`
    const answer = await askAI(key, question)
    if (!answer) return this.reply("这会儿接口没回我，等下再问一次")
    return this.reply(answer)
  }

  /** #角色名攻略：三个游戏插件认得的交给它们出图，认不得的用米游社 wiki 数据兜底 */
  async wikiGuide () {
    const e = this.e
    const m = String(e.msg || "").match(/^#?(.+?)攻略$/)
    if (!m) return false
    const nm = m[1].trim()
    if (nm.length < 2 || nm.length > 8) return false
    if (hasFact(nm)) return false // miao / StarRail / ZZZ 能出图，让它们来
    const c = fuzzyCharacter(nm)
    if (!c) return false // 名字对不上就当没这条指令，不乱回

    const head = charLine(c).replace(`${c.name}：`, "")
    const lines = [`【${c.name}】${head}`]
    if (c.name !== nm) lines.push(`（你打的是「${nm}」，我按「${c.name}」查的）`)
    const w = weightLine(c.name)
    if (w) lines.push(`词条侧重：${w}`)
    const gs = findGuides([c], 3)
    if (gs.length) {
      lines.push("", "热门配队（抖音高赞攻略，作者观点，非官方定论）：")
      for (const it of gs[0].list) lines.push(`· ${it.team}：${it.point}`)
    }
    const rec = recommendArtifacts(c, 3)
    if (rec.length) {
      lines.push("", "可能合适的套装（2/4件效果是游戏原文，按词条筛的，不是官方推荐）：")
      for (const a of rec) lines.push(`· ${a.name}｜2件：${a.two}｜4件：${a.four}`)
    }
    return this.reply(lines.join("\n"))
  }

  async status () {    return this.reply(
      `AI 聊天：${ready() ? "已开通" : "未开通"}\n`
      + `接法：${cfg.provider}（${cfg.model}）\n`
      + `群聊触发：${cfg.mention === "at" ? "@我说话" : cfg.mention === "always" ? "随便说都接" : "不接"}\n`
      + `私聊：${cfg.privateChat ? "直接说就聊" : "关闭"}\n`
      + `节奏：同一人 ${cfg.cooldownSeconds} 秒一次 / 群每分钟 ${cfg.groupPerMinute} 条`,
    )
  }
}
