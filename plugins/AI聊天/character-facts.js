/**
 * 角色事实卡：从框架已装的原神/星铁/绝区零插件数据里取准数据，
 * 用来给 AI 聊天兜底，避免模型凭记忆瞎编角色属性。
 *
 * 数据来源（只读，不改动插件）：
 *   崩铁  plugins/StarRail-plugin/resources/panel/data/character.json
 *   原神  plugins/miao-plugin/resources/meta-gs/character/data.json
 *   绝区零 plugins/ZZZ-Plugin/resources/map/PartnerId2Data.json
 */
import fs from "node:fs"

const FILES = {
  sr: "./plugins/StarRail-plugin/resources/panel/data/character.json",
  gs: "./plugins/miao-plugin/resources/meta-gs/character/data.json",
  zzz: "./plugins/ZZZ-Plugin/resources/map/PartnerId2Data.json",
}

const GS_ELEM = { cryo: "冰", pyro: "火", hydro: "水", electro: "雷", anemo: "风", geo: "岩", dendro: "草" }
const GS_WEAPON = { sword: "单手剑", claymore: "双手剑", polearm: "长柄武器", bow: "弓", catalyst: "法器" }
// 绝区零内部编码：1 强攻 2 击破 3 异常 4 支援 5 防护 6 命破
const ZZZ_ROLE = { 1: "强攻", 2: "击破", 3: "异常", 4: "支援", 5: "防护", 6: "命破" }
// 200 物理 201 火 202 冰 203 雷 205 以太；204/300 等新编码暂不认，宁可不写也不写错
const ZZZ_ELEM = { 200: "物理", 201: "火", 202: "冰", 203: "雷", 205: "以太" }

const entries = []
// 全部角色名（含单字名），只用来判断"三个插件认不认识这个角色"，不参与消息匹配
const allNames = new Set()

function pushEntry (name, aliasList, fact) {
  if (!name || name.includes("NICKNAME") || name === "旅行者") return
  const keys = new Set([name, ...(aliasList || [])])
  for (const k of keys) {
    if (!k) continue
    allNames.add(k)
    if (k.length < 2) continue // 单字名（琴/雅/柳/本）误命中率太高，不进匹配表
    entries.push({ key: k, fact })
  }
}

function readJson (p) {
  try {
    if (!fs.existsSync(p)) return null
    return JSON.parse(fs.readFileSync(p, "utf8"))
  } catch {
    return null
  }
}

function loadStarRail () {
  const data = readJson(FILES.sr)
  if (!data) return
  for (const c of Object.values(data)) {
    if (!c || !c.name) continue
    const parts = ["崩坏：星穹铁道", `${c.rarity}星`]
    if (c.element) parts.push(`${c.element}属性`)
    if (c.path) parts.push(`${c.path}命途`)
    pushEntry(c.name, [], `${c.name}（${parts.join("｜")}）`)
  }
}

function loadGenshin () {
  const data = readJson(FILES.gs)
  if (!data) return
  for (const c of Object.values(data)) {
    if (!c || !c.name) continue
    const elem = GS_ELEM[c.elem]
    const weapon = GS_WEAPON[c.weapon]
    const parts = ["原神", `${c.star}星`]
    if (elem) parts.push(`${elem}元素`)
    if (weapon) parts.push(weapon)
    pushEntry(c.name, [c.abbr], `${c.name}（${parts.join("｜")}）`)
  }
}

function loadZZZ () {
  const data = readJson(FILES.zzz)
  if (!data) return
  for (const c of Object.values(data)) {
    if (!c || !c.name) continue
    const role = ZZZ_ROLE[c.WeaponType]
    const elem = ZZZ_ELEM[c.ElementType]
    const parts = ["绝区零", `${c.Rarity}级`]
    if (elem) parts.push(`${elem}属性`)
    if (role) parts.push(`${role}职业`)
    if (c.Camp) parts.push(`阵营${c.Camp}`)
    const alias = c.full_name && c.full_name !== c.name ? [c.full_name] : []
    pushEntry(c.name, alias, `${c.name}（${parts.join("｜")}）`)
  }
}

loadStarRail()
loadGenshin()
loadZZZ()

// 长名字优先匹配，避免“安比”抢先命中“零号·安比”
entries.sort((a, b) => b.key.length - a.key.length)

/** 从一条消息里找出提到的角色，返回去重后的事实卡（最多 6 条） */
export function lookupFacts (text, limit = 6) {
  if (!text || entries.length === 0) return []
  const msg = String(text)
  const out = []
  const seen = new Set()
  for (const e of entries) {
    if (out.length >= limit) break
    if (!msg.includes(e.key)) continue
    if (seen.has(e.fact)) continue
    seen.add(e.fact)
    out.push(e.fact)
  }
  return out
}

export function factCount () {
  return new Set(entries.map(e => e.fact)).size
}

/** miao / StarRail / ZZZ 三个插件认不认识这个角色（含单字名、别名） */
export function hasFact (name) {
  if (!name) return false
  return allNames.has(String(name).trim())
}
