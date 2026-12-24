/**
 * 发送限速：限制机器人整体的发消息频率（默认每 60 秒最多 30 条）。
 * 超出配额的发言会排队顺延，不会丢消息；队列塞满时才丢弃并记日志。
 * 参数可在同目录 config.json 里改：limit（条数）、windowSeconds（窗口秒数）、maxQueue（排队上限）。
 */
import fs from "node:fs"
import { AsyncLocalStorage } from "node:async_hooks"
import plugin from "../../lib/plugins/plugin.js"

let userConf = {}
try {
  userConf = JSON.parse(fs.readFileSync(new URL("./config.json", import.meta.url), "utf8"))
} catch {}

const rawLimit = Number(userConf.limit)
/** limit <= 0 表示不限制 */
const LIMIT = Number.isFinite(rawLimit) ? (rawLimit > 0 ? Math.floor(rawLimit) : Infinity) : 30
const WINDOW = Math.max(1, Number(userConf.windowSeconds) || 60) * 1000
const MAX_QUEUE = Math.max(1, Number(userConf.maxQueue) || 200)

/** 已发送的时间戳（滑动窗口） */
const stamps = []
/** 待发送队列 */
const queue = []
/** 当前是否有一条正在发送中 */
let busy = false
/** 限额恢复的定时器 */
let timer = null
/** 因队列满被丢弃的条数 */
let dropped = 0
let dropWarnAt = 0

const als = new AsyncLocalStorage()

function log(text) {
  try {
    globalThis.Bot?.makeLog?.("mark", text, "限速")
  } catch {}
}

function prune(now = Date.now()) {
  while (stamps.length && now - stamps[0] >= WINDOW) stamps.shift()
}

function drain() {
  if (busy || !queue.length) return
  const now = Date.now()
  prune(now)
  if (stamps.length >= LIMIT) {
    const wait = Math.max(stamps[0] + WINDOW - now + 10, 20)
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      drain()
    }, wait)
    timer.unref?.()
    return
  }
  const job = queue.shift()
  stamps.push(Date.now())
  busy = true
  // 单条发送最多等 20 秒，卡住也不能把整条队列堵死
  const timeout = new Promise(resolve => {
    const t = setTimeout(() => resolve(null), 20000)
    t.unref?.()
  })
  Promise.race([Promise.resolve().then(() => als.run(true, job.fn)), timeout])
    .then(job.resolve, job.reject)
    .finally(() => {
      busy = false
      drain()
    })
}

/**
 * 所有发送都从这里过闸：配额内立刻发，超了排队。
 * als 判断是否属于"正在发送的那一条"内部的嵌套调用（比如 sendMsg 里再调 sendGroupMsg），嵌套不再计数。
 */
function gate(fn) {
  if (!Number.isFinite(LIMIT) || als.getStore()) return fn()
  return new Promise(resolve => {
    if (queue.length >= MAX_QUEUE) {
      dropped++
      const now = Date.now()
      if (now - dropWarnAt > 10000) {
        dropWarnAt = now
        log(`待发队列已满（${MAX_QUEUE} 条），丢弃消息，累计 ${dropped} 条`)
      }
      return resolve(null)
    }
    queue.push({ fn, resolve, reject: resolve })
    drain()
  })
}

const SEND_METHODS = [
  "sendMsg",
  "sendGroupMsg",
  "sendFriendMsg",
  "sendTempMsg",
  "sendGroupForwardMsg",
  "sendFriendForwardMsg",
  "sendForwardMsg",
]

const wrapped = new WeakSet()

function wrapAdapter(adapter) {
  if (!adapter || typeof adapter !== "object" || wrapped.has(adapter)) return
  for (const name of SEND_METHODS) {
    const orig = adapter[name]
    if (typeof orig !== "function") continue
    adapter[name] = function (...args) {
      return gate(() => orig.apply(this, args))
    }
  }
  wrapped.add(adapter)
}

function install() {
  const list = globalThis.Bot?.adapter
  if (!Array.isArray(list)) return
  let added = 0
  for (const adapter of list) {
    if (wrapped.has(adapter)) continue
    wrapAdapter(adapter)
    wrapped.has(adapter) && added++
  }
  if (added) log(`已接管 ${added} 个适配器的发送通道（${
    list
      .filter(a => wrapped.has(a))
      .map(a => a.name || a.path)
      .join("、")
  }）`)
}

install()
try {
  globalThis.Bot?.on?.("connect", install)
  globalThis.Bot?.on?.("message", install)
} catch {}
const guard = setInterval(install, 30000)
guard.unref?.()

log(
  Number.isFinite(LIMIT)
    ? `发送限速已启用：每 ${WINDOW / 1000} 秒最多 ${LIMIT} 条，排队上限 ${MAX_QUEUE} 条`
    : "发送限速已关闭（limit = 0）",
)

export class RateLimit extends plugin {
  constructor() {
    super({
      name: "发送限速",
      dsc: "限制机器人发消息频率（默认每分钟 30 条），超出的排队顺延",
      event: "message",
      priority: 8000,
      rule: [
        {
          reg: "^#?限速(状态|统计)?$",
          fnc: "status",
          permission: "master",
          log: false,
        },
      ],
    })
  }

  async status() {
    const now = Date.now()
    prune(now)
    const used = stamps.length
    if (!Number.isFinite(LIMIT)) {
      return this.reply(`发送限速：未启用（limit = 0），本分钟已发 ${used} 条`)
    }
    const rest = Math.max(LIMIT - used, 0)
    const nextWait = used >= LIMIT ? Math.ceil((stamps[0] + WINDOW - now) / 1000) : 0
    const lines = [
      `发送限速：每 ${WINDOW / 1000} 秒最多 ${LIMIT} 条`,
      `本窗口已发 ${used} 条，剩余额度 ${rest} 条，排队 ${queue.length} 条`,
    ]
    if (nextWait > 0) lines.push(`额度已用完，下一条约 ${nextWait} 秒后发出`)
    if (dropped > 0) lines.push(`累计丢弃 ${dropped} 条（队列满）`)
    return this.reply(lines.join("\n"))
  }
}
