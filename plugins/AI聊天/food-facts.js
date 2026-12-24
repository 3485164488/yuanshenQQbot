// 原神料理/食物事实查询：直接读米游社 wiki 原文，不让模型自己编效果
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const P = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "ys-foods.json")
let cache = null
let at = 0

function ensure () {
  if (cache && Date.now() - at < 30 * 60 * 1000) return cache
  try {
    const j = JSON.parse(fs.readFileSync(P, "utf8"))
    cache = (j.list || []).filter(x => x && x.name)
  } catch {
    cache = []
  }
  at = Date.now()
  return cache
}

function scoreOf (text, name) {
  // 用户常把菜名打错字或打乱顺序，用字符重合率兜底
  const set = [...new Set(name)]
  let hit = 0
  for (const ch of set) if (text.includes(ch)) hit++
  return hit / set.length
}

/** 从一句话里找料理（精确包含优先，其次容忍错字/顺序） */
export function findFood (text) {
  if (!text) return null
  const list = ensure()
  if (!list.length) return null
  const t = String(text)

  // 1. 精确包含，取最长的那个（避免「烤鱼」抢「宫廷烤鱼」）
  let best = null
  for (const f of list) {
    if (f.name.length < 2) continue
    if (t.includes(f.name)) {
      if (!best || f.name.length > best.name.length) best = f
    }
  }
  if (best) return best

  // 2. 短句里容忍错字/顺序错误，要求字数够多且重合率高
  if (t.length > 30) return null
  let cand = null
  let candScore = 0
  for (const f of list) {
    if (f.name.length < 4) continue
    const s = scoreOf(t, f.name)
    if (s >= 0.85 && (s > candScore || (s === candScore && f.name.length > cand.name.length))) {
      cand = f
      candScore = s
    }
  }
  return cand
}

const TYPE_HINT = {
  回复类: "吃了给角色回血",
  恢复类: "吃了给角色回血",
  攻击类: "吃了提升攻击力",
  防御类: "吃了提升防御力",
  暴击类: "吃了提升暴击率",
  冒险类: "探索用的，跟体力/移动/采集有关",
}

/** 格式化一条料理事实 */
export function foodLine (f) {
  if (!f) return ""
  const tag = [f.star, f.type].filter(Boolean).join(" · ")
  const out = [`【${f.name}】${tag ? "（" + tag + "）" : ""}`]
  if (f.effect) {
    out.push(`使用效果：${f.effect}`)
  } else if (f.type) {
    out.push(`使用效果：官方词条只标了类型「${f.type}」（${TYPE_HINT[f.type] || "和同类料理一个作用"}），具体数值还没收录，我不瞎报`)
  } else {
    out.push("使用效果：我这边没抓到官方数据，不敢瞎报")
  }
  if (f.materials) out.push(`加工材料：${f.materials}`)
  if (f.get) out.push(`获取方式：${f.get}`)
  out.push("（来自米游社 wiki）")
  return out.join("\n")
}

export function foodCount () {
  return ensure().length
}

/** 是不是在问吃的东西 */
export const FOOD_ASK = /食物|料理|菜谱|食谱|料理效果|吃了|吃啥|吃什么好|甜甜|烤鸡|煎肉|炖肉|糕点|酒|饮料|药|buff|效果是什么|效果是啥/

/** 问具体效果/数值，库里没有就不能瞎说 */
export const FACT_ASK = /效果是什么|效果是啥|有什么用|干什么用|作用是|增加多少|恢复多少|提升多少|减少多少|加多少|多少点|多少攻击|多少防御|多少生命|几星|在哪个|在哪里买|在哪买|怎么获得|怎么得|用什么材料|材料是|配方|精炼|属性是什么/
