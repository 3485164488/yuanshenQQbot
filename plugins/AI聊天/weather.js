// 天气 + 今天吃什么：open-meteo 免费接口，不用 key
// 地名用内置坐标表，避免公用地名接口把「保山」认成朝鲜那座

const CITIES = {
  北京: [39.90, 116.41], 上海: [31.23, 121.47], 广州: [23.13, 113.26], 深圳: [22.54, 114.06],
  天津: [39.08, 117.20], 重庆: [29.56, 106.55], 成都: [30.57, 104.07], 杭州: [30.27, 120.16],
  南京: [32.06, 118.80], 武汉: [30.59, 114.31], 西安: [34.34, 108.94], 长沙: [28.23, 112.94],
  郑州: [34.75, 113.63], 济南: [36.65, 117.12], 青岛: [36.07, 120.38], 沈阳: [41.81, 123.43],
  大连: [38.91, 121.61], 长春: [43.82, 125.32], 哈尔滨: [45.80, 126.53], 石家庄: [38.04, 114.51],
  太原: [37.87, 112.55], 呼和浩特: [40.84, 111.75], 合肥: [31.82, 117.23], 福州: [26.07, 119.30],
  厦门: [24.48, 118.09], 南昌: [28.68, 115.86], 南宁: [22.82, 108.32], 海口: [20.04, 110.20],
  三亚: [18.25, 109.51], 贵阳: [26.65, 106.63], 昆明: [25.04, 102.71], 兰州: [36.06, 103.83],
  西宁: [36.62, 101.78], 银川: [38.49, 106.23], 乌鲁木齐: [43.83, 87.62], 拉萨: [29.65, 91.14],
  苏州: [31.30, 120.58], 无锡: [31.49, 120.31], 宁波: [29.87, 121.55], 温州: [28.00, 120.70],
  佛山: [23.02, 113.12], 东莞: [23.02, 113.75], 珠海: [22.27, 113.58], 中山: [22.52, 113.39],
  惠州: [23.11, 114.42], 汕头: [23.35, 116.68], 湛江: [21.27, 110.36], 桂林: [25.27, 110.29],
  柳州: [24.33, 109.41], 洛阳: [34.62, 112.45], 烟台: [37.46, 121.45], 徐州: [34.20, 117.28],
  常州: [31.81, 119.97], 南通: [31.98, 120.89], 嘉兴: [30.75, 120.76], 绍兴: [30.00, 120.58],
  泉州: [24.87, 118.68], 赣州: [25.83, 114.93], 宜昌: [30.69, 111.29], 襄阳: [32.01, 112.12],
  绵阳: [31.47, 104.68], 宜宾: [28.77, 104.63], 遵义: [27.73, 106.93],
  大理: [25.61, 100.27], 丽江: [26.87, 100.23], 景洪: [22.01, 100.80], 西双版纳: [22.01, 100.80],
  香格里拉: [27.83, 99.70], 腾冲: [25.02, 98.49], 芒市: [24.43, 98.58], 瑞丽: [24.01, 97.85],
  曲靖: [25.49, 103.80], 玉溪: [24.35, 102.55], 昭通: [27.34, 103.72], 普洱: [22.78, 100.97],
  临沧: [23.88, 100.09], 楚雄: [25.04, 101.55], 蒙自: [23.37, 103.38], 文山: [23.37, 104.24],
  保山: [25.11, 99.16], 龙陵: [24.59, 98.69], 施甸: [24.72, 99.19], 昌宁: [24.83, 99.60],
  隆阳: [25.11, 99.16], 香港: [22.32, 114.17], 澳门: [22.20, 113.54], 台北: [25.03, 121.57],
}

export const DEFAULT_CITY = "保山"

const WMO = {
  0: "晴", 1: "晴间多云", 2: "多云", 3: "阴", 45: "有雾", 48: "雾凇",
  51: "小毛毛雨", 53: "毛毛雨", 55: "密集毛毛雨", 56: "冻毛毛雨", 57: "强冻毛毛雨",
  61: "小雨", 63: "中雨", 65: "大雨", 66: "冻雨", 67: "强冻雨",
  71: "小雪", 73: "中雪", 75: "大雪", 77: "米雪",
  80: "阵雨", 81: "强阵雨", 82: "暴雨", 85: "阵雪", 86: "强阵雪",
  95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "强雷暴伴冰雹",
}
const RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]
const SNOW_CODES = [71, 73, 75, 77, 85, 86]

const cache = new Map()

/** 从一句话里找城市：名字长的优先，一样长就取位置靠后的（「保山龙陵」认龙陵） */
export function findCity (text) {
  if (!text) return null
  let best = null
  let bestIdx = -1
  for (const k of Object.keys(CITIES)) {
    const i = text.lastIndexOf(k)
    if (i < 0) continue
    if (!best || k.length > best.length || (k.length === best.length && i > bestIdx)) {
      best = k
      bestIdx = i
    }
  }
  return best
}

export async function getWeather (city) {
  const c = CITIES[city] || CITIES[DEFAULT_CITY]
  const key = city
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < 15 * 60 * 1000) return hit.d

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c[0]}&longitude=${c[1]}`
    + "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m"
    + "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code"
    + "&timezone=Asia%2FShanghai&forecast_days=1"
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(12000) })
    if (!r.ok) return null
    const j = await r.json()
    const d = j.current
    const y = j.daily
    if (!d || !y) return null
    const out = {
      temp: d.temperature_2m,
      feel: d.apparent_temperature,
      hum: d.relative_humidity_2m,
      code: d.weather_code,
      wind: d.wind_speed_10m,
      max: y.temperature_2m_max?.[0],
      min: y.temperature_2m_min?.[0],
      rain: y.precipitation_sum?.[0],
      dayCode: y.weather_code?.[0],
    }
    cache.set(key, { t: Date.now(), d: out })
    return out
  } catch {
    return null
  }
}

export function skyText (code) {
  return WMO[code] || "天气不明"
}

/** 纯天气播报 */
export function weatherLine (w, city) {
  if (!w) return ""
  const span = (w.min != null && w.max != null) ? `，今天 ${w.min}~${w.max}℃` : ""
  return `${city}现在 ${w.temp}℃、${skyText(w.code)}${span}，湿度 ${w.hum}%，风 ${w.wind} km/h。`
}

/** 按天气推今天吃什么 */
export function eatAdvice (w, city) {
  if (!w) return ""
  const avg = (w.max != null && w.min != null) ? (w.max + w.min) / 2 : w.temp
  const wet = RAIN_CODES.includes(w.code) || RAIN_CODES.includes(w.dayCode) || (w.rain || 0) > 0.5
  const snowy = SNOW_CODES.includes(w.code) || SNOW_CODES.includes(w.dayCode)
  const humid = w.hum >= 80
  const spread = (w.max != null && w.min != null) ? w.max - w.min : 0

  let mood = ""
  let dishes = ""
  let tip = ""

  if (snowy) {
    mood = "在下雪，冷得厉害"
    dishes = "羊肉汤锅或者牛骨汤，热汤下去从胃里暖到脚"
    tip = "汤里放点白萝卜，去膻又解腻"
  } else if (wet) {
    mood = "在下雨，湿气重"
    dishes = "一锅热汤面或者砂锅，最好带点姜"
    tip = "淋了雨回来先喝碗热的，别急着吃凉的"
  } else if (avg <= 8) {
    mood = "天挺冷"
    dishes = "羊肉火锅最合适，或者一锅炖菜"
    tip = "配点萝卜、山药，暖胃还不上火"
  } else if (avg <= 15) {
    mood = "有点凉"
    dishes = "羊肉汤锅或者砂锅、煲汤，吃点热乎的"
    tip = "配点萝卜、青菜，暖胃又解腻"
  } else if (avg <= 24 && !humid) {
    mood = "气候宜人"
    dishes = "吃点羊肉火锅也不上火，或者家常炒菜配个汤"
    tip = "这种天最适合吃点有味道的，别浪费"
  } else if (avg <= 24 && humid) {
    mood = "温温的但有点潮"
    dishes = "清淡些，冬瓜汤、蒸鱼配青菜"
    tip = "潮气重，少吃太油太辣的"
  } else if (avg <= 28) {
    mood = "有点热"
    dishes = "凉拌菜、清粥配上小炒，别吃太撑"
    tip = "多喝水，少碰滚烫的汤锅"
  } else {
    mood = "挺热的"
    dishes = "绿豆汤、凉面、凉拌黄瓜这类清爽的"
    tip = "别贪冰，冰的喝多了胃受不了"
  }

  const lines = [
    `${city}现在 ${w.temp}℃、${skyText(w.code)}，今天 ${w.min}~${w.max}℃。`,
    `${mood}，${dishes}。`,
  ]
  if (tip) lines.push(tip + "。")
  if (spread >= 10) lines.push(`早晚温差 ${Math.round(spread)}℃，出门记得带件外套。`)
  return lines.join("\n")
}

export const EAT_ASK = /今天吃什么|今天适合吃什么|吃什么好|吃啥好|今天吃啥|今天吃点啥|适合吃什么|今天该吃|晚饭吃|午饭吃|早饭吃/
export const WEATHER_ASK = /天气|气温|多少度|冷不冷|热不热|下雨|下雪|要不要带伞/
