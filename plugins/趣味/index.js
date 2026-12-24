/**
 * 趣味互动插件：本地随机，不联网，免费无限用。
 */
import plugin from "../../lib/plugins/plugin.js"

const FORTUNE_LEVELS = [
  { min: 90, level: "大吉·欧皇附体", tip: "今天适合抽卡，但别太贪" },
  { min: 78, level: "吉·顺风顺水", tip: "上午办正事，下午随便浪" },
  { min: 62, level: "小吉·平平稳稳", tip: "按计划走就行，别临时改主意" },
  { min: 45, level: "平·不咸不淡", tip: "今天适合躺着，少做决定" },
  { min: 30, level: "小凶·有点背", tip: "别急着吵架，也别急着下单" },
  { min: 0, level: "凶·建议摆烂", tip: "今天能不出门就不出门" },
]

const GOODS = [
  "抽卡", "刷素材", "早睡", "吃点好的", "找人聊天", "洗头出门", "整理桌面",
  "打个电话给家里", "运动二十分钟", "清空购物车", "看一集剧", "好好吃早饭",
  "把欠的觉补回来", "换个头像", "走楼梯代替电梯", "删掉没用的 App",
]

const BADS = [
  "熬夜", "冲动消费", "跟人较劲", "空腹喝咖啡", "半夜刷视频", "临时改方案",
  "在群里抬杠", "抽大保底", "借钱给不熟的人", "连着喝三杯奶茶",
  "下午三点后再喝咖啡", "边走路边看手机",
]

const LUCKIES = [
  "雾霾蓝", "奶白", "雾粉", "橄榄绿", "浅鹅黄", "烟灰紫", "米色", "橘调红", "天青",
]

const SIGN_TEXTS = [
  { main: "所求皆如愿，所行化坦途", good: "许愿", bad: "犹豫" },
  { main: "慢一点的人，往往走得最远", good: "稳步推进", bad: "抢跑" },
  { main: "该来的会来，别催", good: "等待", bad: "反复确认" },
  { main: "先照顾自己，再谈其他", good: "休息", bad: "硬撑" },
  { main: "花会沿路盛开，你以后的路也是", good: "出门走走", bad: "盯着屏幕发呆" },
  { main: "手里的事做完，比想明白更重要", good: "动手", bad: "空想" },
  { main: "翻过这座山，风景就换了一种", good: "坚持一天", bad: "中途掉头" },
  { main: "把能控的做好，剩下的交给时间", good: "收尾", bad: "焦虑" },
  { main: "你比想象中扛得住", good: "接新任务", bad: "自我否定" },
  { main: "今天的一小步，是明天的一大截", good: "列清单", bad: "拖延" },
]

const FOODS = [
  "麻辣烫（多加菜少加面）", "蛋炒饭 + 一碗汤", "兰州拉面", "黄焖鸡米饭", "猪脚饭",
  "一份盖饭 + 冰可乐", "饺子 20 个", "砂锅粥", "螺蛳粉（开窗）", "烧烤 6 串 + 烤馒头",
  "番茄鸡蛋面", "米饭 + 回锅肉 + 青菜", "手工水饺 + 小米粥", "鸡排饭", "重庆小面",
  "关东煮 + 饭团", "牛腩粉", "台式卤肉饭", "咖喱鸡饭", "一份沙拉 + 鸡胸（骗自己）",
]

const JOKES = [
  "我抽卡最欧的一次，是抽到了保底。",
  "有个旅行者问我要不要树脂，我说不要，他说那你去打材料吧。",
  "深渊十二层打完，我发现我忘了带奶。",
  "我妈问我为什么对着电脑笑，我说在打深渊。",
  "老板说公司是家，我说那我能不能睡到中午。",
  "减肥第一天，我把奶茶换成了无糖奶茶。",
  "我把闹钟定在 7 点，它响了，我们互相道了个歉。",
  "手机电量 1% 的时候，我的效率达到了人生巅峰。",
  "别人熬夜是为了梦想，我熬夜是为了把剧看完。",
  "存钱计划：每月存 2000。执行情况：每月花 2500。",
  "我这个人不挑食，只挑便宜的。",
  "体检报告说我缺乏运动，我把它折叠起来放进了抽屉——这也算运动。",
  "我妈让我早睡，我说好的，然后继续刷到两点。",
  "计划本买回来三个月，最厚的一页还是封面。",
  "每次说'再玩五分钟'，五分钟都以小时为单位。",
  "外卖备注'不要辣'，收到的菜还是辣的，可能厨师也有自己的坚持。",
  "我跟自己说今天一定早睡，然后看了一眼时间：凌晨一点半。",
  "所谓自律，就是把'明天再说'改成了'后天再说'。",
  "闹钟设了五个，最后一个响的时候我已经在梦里上班了。",
  "我的钱包和我的毅力一样，都是空的。",
]

const RPS = { 石头: "剪刀", 剪刀: "布", 布: "石头" }
const RPS_EMOJI = { 石头: "✊", 剪刀: "✌️", 布: "🖐️" }

function seedOf (str) {
  let h = 2166136261
  for (const ch of str) {
    h ^= ch.codePointAt(0)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rngFrom (seed) {
  let s = seed || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}

function pickWith (rand, arr) {
  return arr[Math.floor(rand() * arr.length) % arr.length]
}

function todayKey () {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** 同一人同一天结果固定 */
function buildFortune (qq) {
  const rand = rngFrom(seedOf(qq + "|" + todayKey()))
  const score = 32 + Math.floor(rand() * 66)
  const lv = FORTUNE_LEVELS.find(l => score >= l.min)
  const stars = "★".repeat(Math.max(1, Math.round(score / 20))) + "☆".repeat(Math.max(0, 5 - Math.round(score / 20)))
  return {
    title: "今日运势",
    score: String(score),
    stars,
    level: lv.level,
    main: lv.tip,
    good: pickWith(rand, GOODS),
    bad: pickWith(rand, BADS),
    lucky: pickWith(rand, LUCKIES),
    number: String(1 + Math.floor(rand() * 99)),
    who: "小洛 · " + todayKey(),
    footer: "每天零点刷新，仅供娱乐",
  }
}

async function renderCard (e, data, tpl = "fortune/card") {
  try {
    if (!e.runtime?.render) return false
    return await e.runtime.render("趣味", tpl, data, { retType: "base64" }) || false
  } catch (err) {
    Bot.makeLog("debug", `趣味卡片渲染失败：${err.message}`, "趣味")
    return false
  }
}

export class Fun extends plugin {
  constructor () {
    super({
      name: "趣味互动",
      dsc: "运势、抽签、猜拳、吃什么、笑话、随机数、骰子",
      event: "message",
      priority: 6000,
      rule: [
        { reg: /^#?(今日运势|运势|今天运势)$/, fnc: "fortune" },
        { reg: /^#?抽签$/, fnc: "draw" },
        { reg: /^#?猜拳\s*(\S*)$/, fnc: "rps" },
        { reg: /^#?(今天吃什么|吃什么推荐)$/, fnc: "eat" },
        { reg: /^#?(冷笑话|讲个冷笑话|来点笑话)$/, fnc: "joke" },
        { reg: /^#?随机数\s*(\d{1,9})?\s*(\d{1,9})?$/, fnc: "dice" },
        { reg: /^#?(骰子|roll|掷骰子)$/, fnc: "roll" },
        { reg: /^#?趣味帮助$/, fnc: "help" },
      ],
    })
  }

  async fortune () {
    const data = buildFortune(String(this.e.user_id))
    const img = await renderCard(this.e, data)
    if (img) return this.reply(img)
    return this.reply(`今日运势：${data.score} 分（${data.level}）\n${data.main}\n宜：${data.good}　忌：${data.bad}`)
  }

  async draw () {
    const rand = rngFrom(Date.now() ^ seedOf(String(this.e.user_id)))
    const s = pickWith(rand, SIGN_TEXTS)
    const data = {
      title: "求签",
      score: String(60 + Math.floor(rand() * 40)),
      stars: "★★★★☆",
      level: "上上签 · 心诚则灵",
      main: s.main,
      good: s.good,
      bad: s.bad,
      lucky: pickWith(rand, LUCKIES),
      number: String(1 + Math.floor(rand() * 99)),
      who: "小洛 · 许愿池",
      footer: "抽签仅供娱乐，事在人为",
    }
    const img = await renderCard(this.e, data)
    if (img) return this.reply(img)
    return this.reply(`【签】${s.main}\n宜：${s.good}　忌：${s.bad}`)
  }

  async rps () {
    const mine = (this.e.msg.match(/猜拳\s*(\S*)/)?.[1] || "").trim()
    const keys = Object.keys(RPS)
    const user = keys.find(k => mine.includes(k)) || (mine === "1" ? "石头" : mine === "2" ? "剪刀" : mine === "3" ? "布" : "")
    if (!user) {
      return this.reply("发 #猜拳 石头 / 剪刀 / 布，我陪你玩一局")
    }
    const bot = keys[Math.floor(Math.random() * 3)]
    let res
    if (bot === user) res = "平局，再来一把"
    else if (RPS[bot] === user) res = "我赢了，认罚吧"
    else res = "你赢了，厉害"

    return this.reply(`${RPS_EMOJI[user]} 你出 ${user}\n${RPS_EMOJI[bot]} 我出 ${bot}\n${res}`)
  }

  async eat () {
    const f = FOODS[Math.floor(Math.random() * FOODS.length)]
    return this.reply(`今天吃：${f}\n不想吃就再发一次，我换一个`)
  }

  async joke () {
    return this.reply(JOKES[Math.floor(Math.random() * JOKES.length)])
  }

  async dice () {
    const m = this.e.msg.match(/随机数\s*(\d{1,9})?\s*(\d{1,9})?/)
    let min = Number(m?.[1] || 1)
    let max = Number(m?.[2] || 100)
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
      return this.reply("格式：#随机数 1 100")
    }
    const n = Math.floor(Math.random() * (max - min + 1)) + min
    return this.reply(`🎲 ${min} ~ ${max} 之间：${n}`)
  }

  async roll () {
    const n = 1 + Math.floor(Math.random() * 100)
    const face = 1 + Math.floor(Math.random() * 6)
    return this.reply(`骰子：${face} 点\n百分制运气：${n} / 100`)
  }

  async help () {
    return this.reply(
      "趣味指令（都能直接用，不带 # 也行）：\n"
      + "今日运势　抽签　猜拳 石头/剪刀/布\n"
      + "今天吃什么　冷笑话　随机数 1 100　骰子",
    )
  }
}
