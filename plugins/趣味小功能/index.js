/**
 * 趣味小功能：讲笑话 / 舔狗日记 / 疯狂星期四 / 今日运势 / 猜数字 / 骰子 / 抛硬币 / 随机选择
 * 文案走 AI聊天 插件里配置的接口（智谱 GLM-4-Flash），接口不可用时退回内置语料。
 */
import plugin from "../../lib/plugins/plugin.js"
import fs from "node:fs"

const AI_CFG_PATH = "./plugins/AI聊天/config.json"

function aiCfg () {
  try {
    return JSON.parse(fs.readFileSync(AI_CFG_PATH, "utf8"))
  } catch {
    return {}
  }
}

async function ai (prompt, maxTokens = 260) {
  const c = aiCfg()
  if (!c.enabled || !c.apiKey || !c.baseURL) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 25000)
  try {
    const res = await fetch(String(c.baseURL).replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.apiKey}` },
      body: JSON.stringify({
        model: c.model,
        messages: [
          { role: "system", content: "你是中文段子手，口语化、接地气、不低俗、不用markdown、直接给内容不要解释。不要用东北方言（别出现“哎哟、今儿个、咋、整、老铁、贼”这类词），也不要台湾腔。" },
          { role: "user", content: prompt },
        ],
        temperature: 0.95,
        max_tokens: maxTokens,
      }),
      signal: ctrl.signal,
    })
    const j = await res.json()
    const text = (j?.choices?.[0]?.message?.content || "").trim()
    return text || null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const JOKES = [
  "我跟老板说要涨工资，老板说：你先把活儿干好。我把活儿干好了，他说：你先把态度摆正。",
  "减肥第一天：从明天开始。第二天：从下周开始。第三天：从下个月开始。第四天：算了。",
  "朋友问我怎么存钱的，我说很简单，把钱存进购物车里，然后删掉。",
  "我同事说他一天喝八杯水，我说你记录得真细，他说：不，我数的是奶茶。",
  "打游戏最怕的不是菜，是队友说'听我的'。",
  "我妈问我为什么总熬夜，我说白天太忙了，她说：忙着刷手机？",
  "体检报告上写着'建议加强锻炼'，我改成了'建议换个体检中心'。",
  "老板画的饼太大，我这种小胃口吃不下，还是给我点现金吧。",
  "有人问我情商高不高，我说高，高到从不当面说真话。",
  "今天天气预报说有雨，我带了伞，结果一天没下——原来是我把伞放家里了。",
  "我的人生规划：先赚钱，再脱单，最后发现自己只想躺着。",
  "别人上班是为了梦想，我上班是为了下个月的房租和外卖。",
  "我：这个月一定早睡。手机：不，你不想。",
  "健身房办卡的时候我雄心壮志，卡到期的时候我连门朝哪开都忘了。",
  "问：怎么快速致富？答：把花呗额度当工资花，你会发现原来自己很有钱——三天。",
  "我最擅长的运动是翻身，一天能翻几十次。",
  "同事问我周末干嘛，我说补觉，他说补多久，我说补到周一。",
  "别人减肥是为了美，我减肥是为了能穿上那件我买了三年的衣服。",
  "我妈说我房间里全是垃圾，我说那叫藏品，她说那你别睡藏品堆里。",
  "今天走了两万步，不是因为锻炼，是因为找停车位。",
]

const FORTUNE = ["大吉", "中吉", "小吉", "平", "小凶", "凶"]

const YI = ["打游戏", "早睡", "点外卖", "表白", "摸鱼", "抽卡", "跑步", "吃火锅", "整理房间", "看番"]
const JI = ["加班", "熬夜", "冲动消费", "跟人争论", "开盲盒", "借钱", "发朋友圈", "吃辣"]

const pick = arr => arr[Math.floor(Math.random() * arr.length)]

const games = new Map()

// 手性碳题库：ans 为正确选项下标（0=A 1=B 2=C 3=D）
const CHIRAL = [
  {
    q: "CH3—CH(OH)—CH2—CH3 分子中有几个手性碳原子？",
    opts: ["0 个", "1 个", "2 个", "3 个"],
    ans: 1,
    tip: "2 号碳连着 H、OH、CH3、C2H5 四个不同基团，是唯一的手性碳。",
  },
  {
    q: "CH3—CH2—CH2—CH3（正丁烷）中有几个手性碳原子？",
    opts: ["0 个", "1 个", "2 个", "4 个"],
    ans: 0,
    tip: "每个碳上都有两个相同的氢，没有碳连四个不同基团，所以是 0 个。",
  },
  {
    q: "判断手性碳原子的条件，下列说法正确的是？",
    opts: ["碳上连四个不同的原子或基团", "碳上有四个氢原子", "碳上连两个相同的甲基", "碳必须是不饱和的"],
    ans: 0,
    tip: "手性碳（不对称碳）判定标准就是：同一碳上连四个互不相同的基团。",
  },
  {
    q: "CH3—CH(Cl)—CH3 中有几个手性碳原子？",
    opts: ["0 个", "1 个", "2 个", "3 个"],
    ans: 0,
    tip: "中间碳连着两个相同的 CH3，不满足四个基团不同，所以是 0 个。",
  },
  {
    q: "乳酸 CH3—CH(OH)—COOH 有几个手性碳原子？",
    opts: ["0 个", "1 个", "2 个", "3 个"],
    ans: 1,
    tip: "α 碳连 H、OH、CH3、COOH 四个不同基团，是 1 个手性碳，所以乳酸有左旋和右旋两种。",
  },
  {
    q: "一个分子中有 1 个手性碳原子，它一定具有什么性质？",
    opts: ["一定能发生银镜反应", "存在一对对映异构体", "一定是气体", "一定溶于水"],
    ans: 1,
    tip: "一个手性碳就意味着一对对映体（左旋体和右旋体），这是手性碳最直接的结果。",
  },
  {
    q: "下列哪个分子一定没有手性碳原子？",
    opts: ["CH3—CH2—OH", "CH3—CH(OH)—CH2CH3", "CH3—CH(Cl)—COOH", "CH3—CH(NH2)—COOH"],
    ans: 0,
    tip: "乙醇的碳上都有两个相同的氢，没有手性碳；其余三个都含一个手性碳。",
  },
  {
    q: "2-丁醇 CH3—CH(OH)—CH2—CH3 的一对对映体，物理性质上最主要的差别是？",
    opts: ["沸点差别很大", "旋光方向相反", "密度差一倍", "溶解性完全不同"],
    ans: 1,
    tip: "对映体除旋光方向相反外，多数物理性质相同，化学性质在非手性环境中也基本相同。",
  },
]

const chiralState = new Map()

export class FunPack extends plugin {
  constructor () {
    super({
      name: "趣味小功能",
      dsc: "讲笑话、舔狗日记、疯狂星期四、今日运势、猜数字、骰子、抛硬币",
      event: "message",
      priority: 4600,
      rule: [
        { reg: "^#?(讲个)?笑话$", fnc: "joke" },
        { reg: "^#?舔狗日记$", fnc: "lick" },
        { reg: "^#?(疯狂星期四|v我50|V我50)$", fnc: "kfc" },
        { reg: "^#?今日运势$", fnc: "fortune" },
        { reg: "^#?猜数字$", fnc: "guessStart" },
        { reg: "^#?猜\\s*(\\d{1,3})$", fnc: "guessTry" },
        { reg: "^#?(骰子|掷骰子)(\\s*\\d{1,3})?$", fnc: "dice" },
        { reg: "^#?抛硬币$", fnc: "coin" },
        { reg: "^#?随机选择\\s*(.+)$", fnc: "randomPick" },
        { reg: "^#?手性碳$", fnc: "chiralStart" },
        { reg: "^#?答\\s*[ABCD]$", fnc: "chiralAnswer" },
        { reg: "^#?小功能帮助$", fnc: "help" },
      ],
    })
  }

  async joke () {
    const t = await ai("讲一个短笑话，20到60字，好笑一点，别带脏话。")
    return this.reply(t || pick(JOKES))
  }

  async lick () {
    const today = new Date().toLocaleDateString("zh-CN")
    const t = await ai(`以第一人称写一段"舔狗日记"，${today}，3到5行，每行不超50字，自嘲但可爱，结尾带点小情绪。`)
    return this.reply(t || `${today}\n今天又给她点了奶茶，备注写"少冰"，因为我记得她说过一次。\n她没回。\n但我看到外卖已送达，那就好。`)
  }

  async kfc () {
    const t = await ai("写一段\"疯狂星期四\"的催钱文案，60到100字，越离谱越好，最后一定出现\"V我50\"。")
    return this.reply(t || "今天是疯狂星期四，我算了算这个月的账：房租、外卖、话费、还有三笔游戏充值。\n余额已经不多了，但我还是决定——为自己疯狂一把。\n所以，V我50。")
  }

  async fortune () {
    const t = await ai("用30到60字算一卦今天的运势，口语化，带一点具体建议，不要迷信过头。")
    if (t) return this.reply(t)
    const lv = pick(FORTUNE)
    return this.reply(`今日运势：${lv}\n宜：${pick(YI)}、${pick(YI)}\n忌：${pick(JI)}\n（图一乐，别当真）`)
  }

  _key (e) {
    return `${e.isGroup ? "g" + e.group_id : "p"}:${e.user_id}`
  }

  async guessStart () {
    const key = this._key(this.e)
    const n = Math.floor(Math.random() * 100) + 1
    games.set(key, { n, tries: 0 })
    return this.reply("我想了一个 1~100 的数，发 #猜 50 这样来猜。最多 8 次，猜中了请你……口头表扬。")
  }

  async guessTry () {
    const e = this.e
    const key = this._key(e)
    const g = games.get(key)
    const val = Number((/#?猜\s*(\d{1,3})/.exec(e.msg) || [])[1])
    if (!g) return false
    if (!val || val < 1 || val > 100) return this.reply("1 到 100 之间，别乱猜。")
    g.tries++
    if (val === g.n) {
      games.delete(key)
      return this.reply(`中了！就是 ${g.n}，你用了 ${g.tries} 次。`)
    }
    if (g.tries >= 8) {
      games.delete(key)
      return this.reply(`8 次用完了，答案是 ${g.n}。下次重来发 #猜数字。`)
    }
    return this.reply(val < g.n ? `小了，往大了猜（还剩 ${8 - g.tries} 次）` : `大了，往小了猜（还剩 ${8 - g.tries} 次）`)
  }

  async dice () {
    const m = /(\d{1,3})\s*$/.exec(this.e.msg)
    const sides = Math.min(1000, Math.max(2, Number(m?.[1] || 6)))
    const v = Math.floor(Math.random() * sides) + 1
    return this.reply(`🎲 ${v}（1~${sides}）`)
  }

  async coin () {
    return this.reply(Math.random() < 0.5 ? "正面" : "反面")
  }

  async randomPick () {
    const raw = (/#?随机选择\s*(.+)$/.exec(this.e.msg) || [])[1] || ""
    const items = raw.split(/[\s,，、\/]+/).filter(Boolean)
    if (items.length < 2) return this.reply("至少给两个选项，比如：#随机选择 睡觉 打游戏")
    return this.reply(`我选：${pick(items)}`)
  }

  async chiralStart () {
    const key = this.group_id ? `g${this.group_id}` : `p${this.user_id}`
    const item = pick(CHIRAL)
    chiralState.set(key, item)
    return this.reply([
      "【手性碳抢答】",
      item.q,
      "",
      item.opts.map((o, i) => `${"ABCD"[i]}. ${o}`).join("    "),
      "",
      "回复 #答A（或 #答B、#答C）作答，一题只判一次。",
    ].join("\n"))
  }

  async chiralAnswer () {
    const key = this.group_id ? `g${this.group_id}` : `p${this.user_id}`
    const item = chiralState.get(key)
    if (!item) return this.reply("现在没有进行中的手性碳题，先发 #手性碳 出一道。")
    const m = /答\s*([ABCD])/i.exec(this.e.msg)
    const choose = "ABCD".indexOf((m?.[1] || "").toUpperCase())
    chiralState.delete(key)
    if (choose === item.ans) return this.reply(`答对了 ✅\n${item.tip}`)
    return this.reply(`答错了，正确答案是 ${"ABCD"[item.ans]}。\n${item.tip}`)
  }

  async help () {
    return this.reply([
      "趣味小功能：",
      "#讲个笑话   #舔狗日记   #疯狂星期四   #今日运势",
      "#猜数字（1~100，最多8次）   #猜 50",
      "#骰子 / #骰子 20   #抛硬币   #随机选择 选项A 选项B",
      "#手性碳（化学抢答，再用 #答A 作答）",
      "",
      "文案由 AI 现写，接口不通时用内置段子库。",
    ].join("\n"))
  }
}
