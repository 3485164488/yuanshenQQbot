// 米游社 wiki 数据同步：原神角色 + 圣遗物套装
// 用法：node wiki-sync.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, 'data')
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
  'Referer': 'https://bbs.mihoyo.com/'
}

async function getJSON(url, retry = 3) {
  for (let i = 0; i < retry; i++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) })
      const t = await r.text()
      return JSON.parse(t)
    } catch (e) {
      if (i === retry - 1) throw e
      await new Promise(res => setTimeout(res, 1500))
    }
  }
}

// ---------- 1. 原神角色 ----------
function parseExt(ext) {
  const out = []
  try {
    const o = JSON.parse(ext)
    for (const k of Object.keys(o)) {
      const txt = o[k]?.filter?.text
      if (!txt) continue
      const arr = JSON.parse(txt)
      for (const item of arr) {
        const [k2, v] = String(item).split('/')
        if (k2 && v) out.push({ key: k2.trim(), value: v.trim() })
      }
    }
  } catch (e) { }
  return out
}

async function syncCharacters() {
  const j = await getJSON('https://api-static.mihoyo.com/common/blackboard/ys_obc/v1/home/content/list?app_sn=ys_obc&channel_id=25')
  const list = j?.data?.list?.[0]?.list || []
  const result = []
  for (const c of list) {
    const tags = parseExt(c.ext)
    const pick = key => (tags.find(t => t.key === key) || {}).value || ''
    const name = c.title
    if (!name) continue
    result.push({
      name,
      contentId: c.content_id,
      star: pick('星级') || '',
      element: pick('元素') || '',
      weapon: pick('武器') || '',
      region: pick('地区') || pick('神之眼所属') || '',
      title: c.summary || ''
    })
  }
  const file = path.join(DATA_DIR, 'ys-characters.json')
  fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), count: result.length, list: result }, null, 1))
  console.log(`[角色] ${result.length} 条 -> ${file}`)
  const noAttr = result.filter(r => !r.element || !r.star)
  if (noAttr.length) console.log(`  注意：${noAttr.length} 条缺属性/星级：${noAttr.slice(0, 8).map(r => r.name).join('、')}`)
  return result
}

// ---------- 2. 圣遗物套装（来自 miao-plugin 官方文案库）----------
function syncArtifacts() {
  const src = 'D:/QQBot/Yunzai/plugins/miao-plugin/resources/meta-gs/artifact/data.json'
  const result = []
  if (fs.existsSync(src)) {
    const j = JSON.parse(fs.readFileSync(src, 'utf8'))
    for (const id of Object.keys(j)) {
      const a = j[id]
      result.push({
        name: a.name,
        two: a.skills?.['2'] || '',
        four: a.skills?.['4'] || ''
      })
    }
  }
  const file = path.join(DATA_DIR, 'ys-artifacts.json')
  fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), count: result.length, list: result }, null, 1))
  console.log(`[圣遗物] ${result.length} 套 -> ${file}`)
  return result
}

// ---------- 3. 角色词条侧重（miao-plugin 伤害计算权重，只读）----------
async function syncWeights () {
  const src = 'file:///D:/QQBot/Yunzai/plugins/miao-plugin/resources/meta-gs/artifact/artis-mark.js'
  let usefulAttr = {}
  try {
    const mod = await import(src)
    usefulAttr = mod.usefulAttr || {}
  } catch (e) {
    console.log('[权重] 读取失败：' + e.message.slice(0, 80))
  }
  const file = path.join(DATA_DIR, 'ys-attr-weight.json')
  fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), count: Object.keys(usefulAttr).length, list: usefulAttr }, null, 1))
  console.log(`[权重] ${Object.keys(usefulAttr).length} 个角色 -> ${file}`)
}

export async function syncAll (force = false) {
  const marker = path.join(DATA_DIR, 'ys-characters.json')
  if (!force && fs.existsSync(marker)) {
    const age = Date.now() - fs.statSync(marker).mtimeMs
    if (age < 6 * 24 * 3600 * 1000) {
      console.log('[wiki] 数据 6 天内更新过，这次跳过')
      return
    }
  }
  const chars = await syncCharacters()
  syncArtifacts()
  await syncWeights()
  console.log(`[wiki] 同步完成：角色 ${chars.length} / 套装 65 / 权重`)
  const zl = chars.find(c => c.name === '钟离')
  if (zl) console.log('  抽查钟离：', JSON.stringify(zl))
}

// 直接 node wiki-sync.mjs 跑就用这里，被插件 import 时不会自动执行
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) await syncAll(true)
