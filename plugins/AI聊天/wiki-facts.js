/**
 * 米游社 wiki 资料检索层
 *
 * 数据来源：
 *   data/ys-characters.json  —— 米游社原神 wiki 角色列表（api-static.mihoyo.com，140 条）
 *   data/ys-artifacts.json   —— 圣遗物套装官方文案（取自 miao-plugin 数据，65 套）
 *   data/ys-attr-weight.json —— 角色词条侧重（miao-plugin 伤害计算权重，125 个角色）
 *
 * 作用：给 AI 聊天注入"能查证的硬事实"，查不到的明确说没有，不许模型自己编。
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const BASE = path.dirname(fileURLToPath(import.meta.url))
const DATA = path.join(BASE, "data")

function readJson (file) {
  try {
    const p = path.join(DATA, file)
    if (!fs.existsSync(p)) return null
    return JSON.parse(fs.readFileSync(p, "utf8"))
  } catch {
    return null
  }
}

let CHARS = []
let ARTS = []
let WEIGHTS = {}
let GUIDES = {}
let loadedAt = 0

function ensure () {
  if (loadedAt && Date.now() - loadedAt < 30 * 60 * 1000) return
  CHARS = readJson("ys-characters.json")?.list || []
  ARTS = readJson("ys-artifacts.json")?.list || []
  WEIGHTS = readJson("ys-attr-weight.json")?.list || {}
  GUIDES = readJson("douyin-guides.json") || {}
  loadedAt = Date.now()
}

// 玩家的口头叫法 → 角色正式名。七神的「神名」是问得最多的。
const CHAR_ALIAS = {
  钟离: ["岩神", "摩拉克斯", "帝君"],
  温迪: ["风神", "巴巴托斯"],
  雷电将军: ["雷神", "巴尔泽布"],
  纳西妲: ["草神", "布耶尔", "小吉祥草王"],
  芙宁娜: ["水神", "芙芙"],
  玛薇卡: ["火神"],
  安娜丝塔夏: ["冰神", "冰之女皇", "至冬女皇", "冰之魔神", "女皇"],
  哥伦比娅: ["少女"],
  阿蕾奇诺: ["仆人"],
  达达利亚: ["公子"],
  流浪者: ["散兵"],
  枫原万叶: ["万叶"],
  珊瑚宫心海: ["心海"],
  神里绫华: ["绫华"],
  神里绫人: ["绫人"],
  荒泷一斗: ["一斗"],
  九条裟罗: ["九条"],
  八重神子: ["神子"],
  艾尔海森: ["海森"],
  那维莱特: ["那维"],
  艾梅莉埃: ["调香师"],
  克洛琳德: ["琳德"],
  妮露: ["妮怒"],
}

// 单字名（琴、雅、柳）容易在闲聊里误命中，必须有角色语境才认
const CHAR_CONTEXT = /圣遗物|配装|套装|主堆|词条|用什么|带什么|配队|队伍|阵容|练|抽|值得|攻略|几星|几命|元素|武器|强度|好用|厉害|打深渊|毕业/
const ATTR_CN = {
  hp: "生命", atk: "攻击", def: "防御", cpct: "暴击率", cdmg: "暴击伤害",
  mastery: "元素精通", dmg: "元素伤害", phy: "物理伤害", recharge: "元素充能", heal: "治疗",
}
const ELEM_ART = [
  ["火", /火元素伤害加成/], ["水", /水元素伤害加成/], ["冰", /冰元素伤害加成/],
  ["雷", /雷元素伤害加成/], ["风", /风元素伤害加成/], ["岩", /岩元素伤害加成/],
  ["草", /草元素伤害加成/], ["物理", /物理伤害加成/],
]

/** 消息里提到的原神角色（最长名优先，单字名需角色语境） */
export function findCharacters (text, limit = 3) {
  ensure()
  if (!text || CHARS.length === 0) return []
  const msg = String(text)
  const ctx = CHAR_CONTEXT.test(msg)
  const sorted = [...CHARS].sort((a, b) => b.name.length - a.name.length)
  const out = []
  const used = []
  for (const c of sorted) {
    if (out.length >= limit) break
    if (!c.name || c.name.length < 2) {
      if (c.name && c.name.length === 1 && ctx && msg.includes(c.name)) out.push(c)
      continue
    }
    if (!msg.includes(c.name)) continue
    // 已被更长名字覆盖（如"枫原万叶"里不再重复匹配）
    if (used.some(u => u.includes(c.name))) continue
    used.push(c.name)
    out.push(c)
  }
  // 口头叫法再补一轮（冰神、岩神、雷神、仆人……），但要有角色语境才认
  const aliasCtx = CHAR_CONTEXT.test(msg) || /是谁|谁啊|叫什么|全名|全称|七神|什么神|哪个神|什么身份/.test(msg)
  if (aliasCtx && out.length < limit) {
    for (const [name, alias] of Object.entries(CHAR_ALIAS)) {
      if (out.length >= limit) break
      if (out.some(c => c.name === name)) continue
      if (name === "雷电将军" && /加速器|加速/.test(msg)) continue
      if (!alias.some(a => msg.includes(a))) continue
      const c = CHARS.find(x => x.name === name)
      if (c) out.push(c)
    }
  }
  return out
}

function diffCount (a, b) {
  let n = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++
  return n
}

/** 名字打错一两个字也能认出来（#安娜斯塔夏攻略 → 安娜丝塔夏） */
export function fuzzyCharacter (name, maxDiff = 1) {
  ensure()
  if (!name) return null
  const exact = findCharacters(name)
  if (exact.length) return exact[0]
  const cands = CHARS.filter(c => c.name && c.name.length === name.length && diffCount(c.name, name) <= maxDiff)
  return cands[0] || null
}

/** 消息里提到的圣遗物套装 */export function findArtifacts (text, limit = 4) {
  ensure()
  if (!text) return []
  const msg = String(text)
  const out = []
  for (const a of ARTS) {
    if (out.length >= limit) break
    if (!a.name) continue
    if (msg.includes(a.name)) out.push(a)
  }
  // 有些人口头简称（如"千岩套"只写"千岩"），再补一轮前缀匹配
  if (!out.length) {
    for (const a of ARTS) {
      if (out.length >= limit) break
      const short = a.name.replace(/(的终幕礼|的盛怒|的勇士|的魔女|之旗印|牢固|之影|之注连|形状|砗磲|猎人|剧团|余响|华馆|角斗士)$/, "")
      if (short.length >= 2 && short !== a.name && msg.includes(short)) out.push(a)
    }
  }
  return out
}

// 2 件套文案基本就是纯属性加成，用它判断套装主属性最准；
// 4 件套文案里常顺带提"生命值高于50%"这类条件，拿它判断会把勇士之心当成生命套
const TAG_RULES = [
  ["hp", /生命值(上限)?(提升|提高)/],
  ["atk", /攻击力(提升|提高)/],
  ["def", /防御力(提升|提高)/],
  ["recharge", /元素充能效率(提升|提高)/],
  ["mastery", /元素精通(提升|提高)/],
  ["heal", /治疗加成(提升|提高)/],
  ["cpct", /暴击率(提升|提高)/],
  ["cdmg", /暴击伤害(提升|提高)/],
]

function tagsOf (art) {
  const s = String(art.two || "")
  const t = new Set()
  for (const [k, re] of TAG_RULES) if (re.test(s)) t.add(k)
  const m = s.match(/([火水冰雷风岩草])元素伤害加成/)
  if (m) t.add(`elem:${m[1]}`)
  if (/物理伤害加成/.test(s)) t.add("elem:物理")
  return t
}

// 三星/四星过渡套装，满级角色基本不穿，放进候选只会干扰判断
const LOW_STAR_ARTIFACT = new Set([
  "冒险家", "幸运儿", "游医", "教官", "战狂", "流放者", "学士", "勇士之心", "武人", "赌徒",
  "行者之心", "守护之心", "奇迹",
  "祭火之人", "祭水之人", "祭冰之人", "祭雷之人", "祭风之人", "祭岩之人", "祭草之人",
])

/** 按角色词条侧重，挑出最相关的几套（效果文案仍是原文） */
export function recommendArtifacts (char, n = 8) {
  ensure()
  if (!char) return []
  const w = WEIGHTS[char.name] || {}
  const scored = ARTS.map(a => {
    if (LOW_STAR_ARTIFACT.has(a.name)) return { art: a, score: 0 }
    const t = tagsOf(a)
    let score = 0
    for (const [k, v] of Object.entries(w)) {
      if (!v) continue
      if (k === "dmg") {
        if (t.has(`elem:${char.element}`)) score += v
        continue
      }
      if (k === "phy") {
        if (t.has("elem:物理")) score += v
        continue
      }
      if (t.has(k)) score += v
    }
    return { art: a, score }
  }).filter(x => x.score > 0)
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, n).map(x => x.art)
}

/** 角色一句话事实 */
export function charLine (c) {
  const parts = []
  if (c.star) parts.push(c.star)
  if (c.element) parts.push(`${c.element}元素`)
  if (c.weapon) parts.push(c.weapon)
  if (c.region) parts.push(c.region)
  return `${c.name}：${parts.join("｜")}${c.title ? `｜${c.title}` : ""}`
}

/** 词条侧重文本，如「生命 100、元素充能 55」 */
export function weightLine (name) {
  ensure()
  const w = WEIGHTS[name]
  if (!w) return ""
  const arr = Object.entries(w).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  if (!arr.length) return ""
  return arr.map(([k, v]) => `${ATTR_CN[k] || k} ${v}`).join("、")
}

/** 抖音攻略库里能对上的角色 */
export function findGuides (chars, limit = 4) {
  ensure()
  const map = GUIDES.guides || {}
  const out = []
  for (const c of chars || []) {
    const list = map[c.name]
    if (list && list.length) out.push({ name: c.name, list: list.slice(0, limit) })
  }
  return out
}

export function guideCount () {
  ensure()
  const map = GUIDES.guides || {}
  return Object.keys(map).length
}

/**
 * 组装要注入 system 的资料块。
 * 返回 { text, hasChar, hasArtifact }
 */
export function buildContext (question) {
  ensure()
  const empty = { text: "", hasChar: false, hasArtifact: false }
  if (!question || CHARS.length === 0) return empty
  const q = String(question)
  const chars = findCharacters(q)
  const arts = findArtifacts(q)
  // 配队和配装是两回事：「怎么配队」不许当成圣遗物问题
  const asksTeam = /配队|队伍|阵容|队友|队里|和谁|跟谁|搭配谁|组队|怎么配|怎么组|进什么队/.test(q)
  const asksBuild = /圣遗物|配装|套装|词条|主堆|毕业|带什么圣遗物|用什么圣遗物/.test(q)
  const mentionsArtifact = /圣遗物|套装|件套|套适合|套给|套谁|套能/.test(q)

  // 提到了圣遗物却没在库里对上名字：提醒模型别硬猜，更别把它当角色
  if (!chars.length && !arts.length) {
    if (mentionsArtifact) {
      return {
        text: "【米游社 wiki 资料】没查到你提到的这个圣遗物套装名（库里只有 65 套官方套装）。它肯定不是角色名，效果也不许自己编，就直接说不认识、让他确认名字。",
        hasChar: false,
        hasArtifact: false,
      }
    }
    // 剧情人物 / 世界观：库里只有可玩角色，没有 NPC 身份资料
    if (/全名|全称|真名|本名|叫什么|是谁|什么身份|什么职位|第几席|第几席|七神|执政|女皇|龙王|愚人众|执行官|坎瑞亚|天理|深渊|魔神|先驱/.test(q)) {
      return {
        text: "【资料】这个说法在库里没对上任何可玩角色，没有剧情资料。别报真名、职位、身份、所属和彼此关系，直接说“这个我没把握，别信我”，也不许把某个执行官的名字安到女皇头上。",
        hasChar: false,
        hasArtifact: false,
      }
    }
    // 崩铁光锥、遗器，绝区零驱动盘、音擎：库里没有这批数据
    if (/光锥|遗器|驱动盘|音擎|邦布/.test(q)) {
      return {
        text: "【资料】库里只有原神的圣遗物数据，崩坏：星穹铁道的遗器/光锥、绝区零的驱动盘/音擎都没有收。别编具体名称和效果，直说这块没有资料。",
        hasChar: false,
        hasArtifact: false,
      }
    }
    return empty
  }

  const lines = ["【米游社 wiki 原神资料（事实以此为准，不许改写）】"]

  for (const c of chars) lines.push(`· ${charLine(c)}`)
  for (const c of chars) {
    const id = GUIDES.identity?.[c.name]
    if (id) lines.push(`· ${c.name}的身份：${id}`)
  }
  for (const c of chars) {
    const w = weightLine(c.name)
    if (w) lines.push(`· ${c.name}的词条侧重（官方伤害计算权重，数越大越该堆）：${w}`)
    else if (asksBuild) lines.push(`· ${c.name}的词条侧重：库里没有，别猜。`)
  }

  // 问配队：给抖音热门攻略里的实际队伍，别拿词条权重去凑队友
  if (asksTeam) {
    const gs = findGuides(chars)
    if (gs.length) {
      lines.push("【抖音热门配队攻略（视频作者观点，不是官方定论；括号里的年份是发布时间，版本更新后可能有变，答的时候带一句“按 XXXX 年的攻略”即可）】")
      for (const { name, list } of gs) {
        lines.push(`· ${name}：`)
        for (const it of list) {
          const hot = it.like >= 10000 ? `，${(it.like / 10000).toFixed(1)} 万赞` : ""
          lines.push(`  - ${it.team}：${it.point}（${it.year} 年${hot}）`)
        }
      }
      lines.push("· 配队就按上面这些讲：说清是哪几个角色、各自干什么、为什么这么搭。库里没收录的角色或队伍，就说“这个我没查到攻略”，不许自己拼。配队不是配装，别拿词条权重去推队友——“钟离堆生命所以配胡桃”这种是错的。")
    } else if (chars.length) {
      lines.push(`· 配队：库里没收录 ${chars.map(c => c.name).join("、")} 的抖音攻略，别自己拼队伍，直说没查到，让他换个问法或问具体角色。`)
    }
  }

  // 明确点名的套装：给原文效果
  for (const a of arts) {
    lines.push(`· 圣遗物「${a.name}」2件套：${a.two}；4件套：${a.four}`)
  }

  // 问配装但没点名套装：给按词条权重筛出来的候选（原文效果）
  if (asksBuild && chars.length && !arts.length) {
    const rec = recommendArtifacts(chars[0], 8)
    if (rec.length) {
      lines.push(`· 和${chars[0].name}词条对得上的套装（2/4件效果是游戏原文，供你判断，不是官方推荐）：`)
      for (const a of rec) lines.push(`  - 「${a.name}」2件：${a.two}；4件：${a.four}`)
      lines.push("· 这些只是按词条筛的，哪套真合适要看队伍和打法。拿不准就说拿不准，别硬给一套。")
    }
  }

  return { text: lines.join("\n"), hasChar: chars.length > 0, hasArtifact: arts.length > 0 }
}

export function dataStats () {
  ensure()
  return {
    chars: CHARS.length,
    artifacts: ARTS.length,
    weights: Object.keys(WEIGHTS).length,
    loadedAt,
  }
}
