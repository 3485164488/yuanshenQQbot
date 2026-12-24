// 菜谱同步脚本：从开源项目 HowToCook 拉取全部菜谱，解析成机器人用的结构
// 用法（在 D:\QQBot\Yunzai 目录下）：node plugins/AI聊天/sync-recipes.mjs
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "recipes-extra.json")
const CDN = "https://cdn.jsdelivr.net/gh/Anduin2017/HowToCook@master/"
const UA = { "User-Agent": "Mozilla/5.0" }

const MATERIAL_KEY = /必备原料|原料|材料|备料/
const CALC_KEY = /计算/
const STEP_ORDER = ["操作", "开始制作", "制作", "步骤", "做法", "流程", "烹饪", "简易版本"]
const TOOL = /刀|锅|铲|勺|碗|筷|盘|案板|砧板|烤箱|电饭|微波|保鲜|锡纸|厨房纸|手套|温度计/

async function get (url, retry = 2) {
  for (let i = 0; i < retry; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) })
      if (r.ok) return await r.text()
    } catch {}
    await new Promise(r => setTimeout(r, 700))
  }
  return null
}

function clean (s) {
  return String(s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function matName (s) {
  let t = clean(s)
  if (/^注/.test(t) || t.includes("注：")) return ""
  t = t.split("。")[0]
  t = t.split("=")[0]
  if (t.includes("：")) t = t.split("：").pop()
  t = t.replace(/[（(][^）)]*[）)]/g, "")
  t = t.replace(/\s*\d+\s*(克|千克|g|kg|ml|毫升|升|个|片|勺|根|只|条|颗|滴).*$/i, "")
  t = t.replace(/^\d+[gGmMlL千]?\s*/, "")
  t = t.replace(/^(约|大概)/, "").replace(/^的/, "")
  t = t.trim()
  if (/^(总量|合计|小计|总计)$/.test(t)) return ""
  if (t.length < 2 || t.length > 12) return ""
  return t
}

function tidySteps (items) {
  const merged = []
  for (let s of items) {
    s = clean(s).replace(/[，,]?\s*备用[。.]?$/, "")
    if (!s) continue
    if (/^可选[:：]/.test(s)) continue
    if (merged.length && s.length < 10) {
      merged[merged.length - 1] += "，" + s
      continue
    }
    merged.push(s)
  }
  return merged.map(s => s.slice(0, 80))
}

function parse (name, md) {
  const lines = md.split(/\r?\n/)
  const secs = []
  let cur = null
  for (const raw of lines) {
    const line = raw.trim()
    if (/^#{1,4}\s/.test(line)) {
      cur = { title: clean(line.replace(/^#+\s*/, "")), items: [] }
      secs.push(cur)
      continue
    }
    const m = line.match(/^(?:[-*+]|\d+[.、)])\s+(.+)$/)
    if (!m || !cur) continue
    cur.items.push(m[1])
  }

  const matSet = []
  const pushMat = (titleRe) => {
    for (const s of secs) {
      if (!titleRe.test(s.title)) continue
      for (const it of s.items) {
        const n = matName(it)
        if (!n) continue
        if (TOOL.test(n)) continue
        if (matSet.some(x => x.includes(n) || n.includes(x))) continue
        matSet.push(n)
      }
    }
  }
  pushMat(MATERIAL_KEY)
  if (matSet.length < 3) pushMat(CALC_KEY)

  const simpleSec = secs.find(s => s.title.includes("简易") && s.items.length >= 3)
  let stepItems = simpleSec ? simpleSec.items : null
  if (!stepItems) {
    for (const key of STEP_ORDER) {
      const hit = secs.find(s => s.title.includes(key) && s.items.length >= 2)
      if (hit) { stepItems = hit.items; break }
    }
  }
  if (!stepItems) return null

  const steps = tidySteps(stepItems)
  if (steps.length < 2) return null

  const tipSec = secs.find(s => /附加|注意|小贴士|技巧/.test(s.title) && s.items.length)
  let tip = tipSec ? clean(tipSec.items[0]).slice(0, 80) : ""
  if (/[：:]$/.test(tip)) tip = ""

  return {
    name,
    material: matSet.slice(0, 8).join("、") || "（原文没单列材料，按步骤里提到的备）",
    steps: steps.slice(0, 9),
    tip,
    src: "HowToCook",
  }
}

const tree = JSON.parse(await get("https://data.jsdelivr.com/v1/packages/gh/Anduin2017/HowToCook@master"))
const flat = []
const walk = (n, p) => { for (const f of n.files || []) { const q = p ? `${p}/${f.name}` : f.name; if (f.type === "directory") walk(f, q); else flat.push(q) } }
for (const f of tree.files || []) { if (f.type === "directory") walk(f, f.name); else flat.push(f.name) }
const paths = flat.filter(p => p.startsWith("dishes/") && p.endsWith(".md"))
console.log("待下载:", paths.length)

const result = []
let idx = 0
let fail = 0
async function worker () {
  while (idx < paths.length) {
    const p = paths[++idx - 1]
    const name = decodeURIComponent(p.split("/").pop().replace(/\.md$/, ""))
    const txt = await get(CDN + p.split("/").map(encodeURIComponent).join("/"))
    if (!txt) { fail++; continue }
    const r = parse(name, txt)
    if (r) result.push(r)
  }
}
await Promise.all(Array.from({ length: 6 }, worker))
result.sort((a, b) => a.name.localeCompare(b.name, "zh"))

fs.writeFileSync(OUT, JSON.stringify({
  updated: new Date().toISOString().slice(0, 10),
  source: "https://github.com/Anduin2017/HowToCook（开源，Unlicense）",
  note: "解析自原项目 markdown：材料取主名最多 8 项，步骤取主流程最多 9 步、单步 80 字内",
  count: result.length,
  list: result,
}, null, 1), "utf8")

console.log(`完成：${result.length} 道，下载失败 ${fail} -> ${OUT}`)
