/**
 * 米游社扫码登录 + UID 绑定
 * 流程：发 #扫码登录 → 机器人发二维码 → 手机米游社 App 扫码确认
 *      → 自动拿到 Cookie 写进 Redis → miao-plugin 直接可用
 */
import plugin from "../../lib/plugins/plugin.js"
import QRCode from "file:///D:/QQBot/qrdeps/node_modules/qrcode/lib/index.js"
import fs from "node:fs"

const HOST = "https://passport-api.mihoyo.com"
const APP_ID = "bll8iq97cem8"
const DEVICE_ID = "3f2a1b9c8d7e6f5a4b3c2d1e0f9a8b7c"
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 miHoYoBBS/2.71.1"

const K_CK = qq => `Yunzai:mys:ck:${qq}`
const K_CKUID = qq => `Yunzai:mys:ckuid:${qq}`
const K_UID = qq => `Yunzai:mys:uid:${qq}`
const TMP = "D:/QQBot/下载/qrcode"

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** 带超时的 fetch，避免米游社接口长时间挂住拖慢整个流程 */
async function fetchJson (url, opts = {}, timeoutMs = 6000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal })
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function headers (extra = {}) {
  return {
    "Content-Type": "application/json",
    "x-rpc-app_id": APP_ID,
    "x-rpc-device_id": DEVICE_ID,
    "User-Agent": UA,
    ...extra,
  }
}

async function createQR () {
  const json = await fetchJson(`${HOST}/account/ma-cn-passport/app/createQRLogin`, {
    method: "POST",
    headers: headers(),
    body: "{}",
  }, 8000)
  if (json.retcode !== 0 || !json.data?.ticket) {
    throw new Error(json.message || "创建二维码失败")
  }
  return json.data
}

async function queryQR (ticket) {
  return await fetchJson(`${HOST}/account/ma-cn-passport/app/queryQRLoginStatus?ticket=${encodeURIComponent(ticket)}`, {
    method: "POST",
    headers: headers(),
    body: "{}",
  }, 4000)
}

/** 用 stoken 换 ltoken */
async function getLToken (uid, stoken, mid) {
  try {
    const json = await fetchJson(`${HOST}/account/auth/api/getLTokenBySToken`, {
      method: "GET",
      headers: headers({
        Cookie: `stuid=${uid};stoken=${stoken};mid=${mid || ""}`,
      }),
    }, 6000)
    if (json.retcode === 0 && json.data?.ltoken) {
      return json.data.ltoken
    }
    return ""
  } catch {
    return ""
  }
}

const HELP = [
  "米游社扫码登录",
  "",
  "1. 手机装好米游社 App 并登录你的账号",
  "2. 群里发 #扫码登录，机器人会发一张二维码",
  "3. 用米游社 App 扫这张码（右上角 + → 扫一扫）",
  "4. 手机上点确认，机器人会自动保存 Cookie",
  "5. 再发一次游戏 UID：#绑定uid 100000000",
  "",
  "其他指令：#我的ck、#删除ck、#扫码登录",
  "说明：扫码只保存登录凭证，不保存你的密码；Cookie 到期或改密码后重新扫一次即可。",
].join("\n")

export class MysScanLogin extends plugin {
  constructor () {
    super({
      name: "米游社扫码登录",
      dsc: "扫码绑定米游社账号，供 miao-plugin 查体力/面板/素材",
      event: "message",
      priority: 4900,
      rule: [
        { reg: "^#?(扫码登录|米游社扫码登录|扫码绑定|扫码ck)$", fnc: "scanLogin", log: false },
        { reg: "^#?绑定uid\\s*(\\d{8,12})$", fnc: "bindUid", log: false },
        { reg: "^#?(我的ck|cookie状态|ck状态)$", fnc: "showCk", log: false },
        { reg: "^#?(删除|解绑)(ck|cookie)$", fnc: "delCk", log: false },
        { reg: "^#?(ck|cookie|扫码)帮助$", fnc: "help", log: false },
      ],
    })
    this.tasks = new Map()
  }

  async scanLogin () {
    const qq = String(this.e.user_id)
    if (this.tasks.has(qq)) {
      return this.reply("你上一条扫码还没结束，等它过期或者先在手机上确认一下。")
    }

    let qr
    try {
      qr = await createQR()
    } catch (err) {
      return this.reply(`生成二维码失败：${err.message}\n可能是米游社接口临时抽风，过一会儿再试。`)
    }

    fs.mkdirSync(TMP, { recursive: true })
    const file = `${TMP}/qrcode-${qq}-${Date.now()}.png`
    try {
      await QRCode.toFile(file, qr.url, { width: 420, margin: 1 })
    } catch (err) {
      return this.reply(`二维码生成失败：${err.message}`)
    }

    const seg = globalThis.segment
    const tip = "用米游社 App 扫上面的二维码，扫完在手机上点确认。\n60 秒内有效。"
    await this.reply(seg ? [seg.image(file), "\n" + tip] : `${file}\n${tip}`)

    this.tasks.set(qq, { ticket: qr.ticket, dead: false, file })
    this.poll(qq, qr.ticket).catch(() => {})
  }

  async poll (qq, ticket) {
    const e = this.e
    let scannedTip = false
    let waited = 0
    try {
      // 首轮 0.7 秒快速探测，之后每 1.2 秒一次，总时长约 60 秒
      while (waited < 60000) {
        const step = waited < 1000 ? 700 : 1200
        await sleep(step)
        waited += step
        const task = this.tasks.get(qq)
        if (!task || task.dead || task.ticket !== ticket) return

        let res
        try {
          res = await queryQR(ticket)
        } catch {
          continue
        }
        if (res.retcode !== 0 || !res.data) continue

        const status = res.data.status
        if (status === "Scanned" && !scannedTip) {
          scannedTip = true
          await e.reply("已经扫到了，在手机上点一下确认就好。")
        }
        if (status === "Confirmed") {
          await this.finishLogin(qq, res.data, e)
          return
        }
      }
      await e.reply("二维码过期了，重新发 #扫码登录 再来一次。")
    } finally {
      const task = this.tasks.get(qq)
      if (task && task.ticket === ticket) {
        if (task.file) {
          try { fs.unlinkSync(task.file) } catch {}
        }
        this.tasks.delete(qq)
      }
    }
  }

  async finishLogin (qq, data, e) {
    const token = data.tokens?.find(t => t.token)?.token || {}
    const userInfo = data.user_info || token.user_info || {}
    // 只记录字段名，不记录任何凭证值，方便后续排查结构变化
    console.log("[扫码登录] token 字段:", Object.keys(token).join(","), "| user_info 字段:", Object.keys(userInfo).join(","))
    const uid = String(userInfo.aid || userInfo.account_id || "")
    const mid = String(userInfo.mid || "")
    const cookieToken = userInfo.cookie_token || ""
    const stoken = String(token.token || userInfo.stoken || "")

    if (!uid) {
      await e.reply("扫码确认了，但没拿到账号信息，重新发 #扫码登录 再试一次。")
      return
    }

    const ltoken = stoken ? await getLToken(uid, stoken, mid) : ""

    const parts = [`ltuid_v2=${uid}`, `account_id=${uid}`]
    if (ltoken) parts.push(`ltoken_v2=${ltoken}`)
    if (cookieToken) parts.push(`cookie_token_v2=${cookieToken}`)
    if (mid) parts.push(`mid=${mid}`)
    if (stoken) parts.push(`stoken_v2=${stoken}`)
    const ck = parts.join("; ")

    const store = globalThis.redis
    if (!store) {
      await e.reply("登录成功，但 Redis 没连上，保存失败。")
      return
    }
    await store.set(K_CK(qq), ck)
    await store.set(K_CKUID(qq), uid)

    const gameUid = await store.get(K_UID(qq))
    if (gameUid) {
      await e.reply(`扫码成功，米游社账号 ${uid} 已保存。\n游戏 UID 是 ${gameUid}，现在可以试 #今日素材。`)
    } else {
      await e.reply(`扫码成功，米游社账号 ${uid} 已保存。\n最后一步：发 #绑定uid 你的游戏UID，比如 #绑定uid 100000000`)
    }

    if (!ltoken) {
      await e.reply("提示：这次没换到 ltoken，部分接口可能查不了。重新扫一次通常就好了。")
    }
  }

  async bindUid () {
    const qq = String(this.e.user_id)
    const uid = (/(\d{8,12})/.exec(this.e.msg) || [])[1]
    if (!uid) return this.reply("格式：#绑定uid 100000000")
    await redis.set(K_UID(qq), uid)
    const ck = await redis.get(K_CK(qq))
    if (!ck) {
      return this.reply(`UID ${uid} 记下了。还差扫码：发 #扫码登录，用米游社 App 扫一下就好。`)
    }
    return this.reply(`UID ${uid} 已绑定，账号也登录好了。可以试 #今日素材。`)
  }

  async showCk () {
    const qq = String(this.e.user_id)
    const ck = await redis.get(K_CK(qq))
    const uid = await redis.get(K_UID(qq))
    const ckUid = await redis.get(K_CKUID(qq))
    if (!ck) {
      return this.reply(`还没绑定米游社账号。\n${uid ? `游戏 UID：${uid}\n` : ""}发 #扫码登录，用米游社 App 扫一下就绑好了。`)
    }
    return this.reply([
      "当前绑定：",
      `米游社账号：${ckUid || "未知"}`,
      `游戏 UID：${uid || "未绑定（发 #绑定uid 补上）"}`,
      `凭证长度：${ck.length} 字符`,
    ].join("\n"))
  }

  async delCk () {
    const qq = String(this.e.user_id)
    await redis.del(K_CK(qq))
    await redis.del(K_CKUID(qq))
    const t = this.tasks.get(qq)
    if (t) {
      t.dead = true
      this.tasks.delete(qq)
    }
    return this.reply("已删除保存的米游社登录凭证（游戏 UID 保留）。")
  }

  async help () {
    return this.reply(HELP)
  }
}
