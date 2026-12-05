import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../../data')
const USAGE_FILE = path.join(DATA_DIR, 'ai_usage.json')

// 结构: { days: { 'YYYY-MM-DD': { users: { '1': { count, tokens } }, tokens } } }
const KEEP_DAYS = 7

const todayKey = () => new Date().toISOString().slice(0, 10)

const readUsage = () => {
  if (!fs.existsSync(USAGE_FILE)) return { days: {} }
  try {
    const parsed = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf-8'))
    return parsed && typeof parsed === 'object' && parsed.days ? parsed : { days: {} }
  } catch {
    return { days: {} }
  }
}

const writeUsage = (data) => {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
    const keys = Object.keys(data.days).sort().slice(-KEEP_DAYS)
    const trimmed = { days: {} }
    keys.forEach(k => { trimmed.days[k] = data.days[k] })
    const tmp = USAGE_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2))
    fs.renameSync(tmp, USAGE_FILE)
  } catch (err) {
    console.error('[AI] 写入用量统计失败:', err.message)
  }
}

const getDay = (data, key) => {
  if (!data.days[key]) data.days[key] = { users: {}, tokens: 0 }
  return data.days[key]
}

// 粗略估算 token（中文约 1.5 字/token），仅用于预算熔断
export const estimateTokens = (text) => Math.ceil(String(text || '').length / 1.5)

export function getUsageSnapshot(userId) {
  const data = readUsage()
  const day = getDay(data, todayKey())
  const mine = day.users[String(userId)] || { count: 0, tokens: 0 }
  return { todayCount: mine.count, todayTokens: mine.tokens, globalTokens: day.tokens }
}

// 返回 null 表示可用，否则返回拒绝原因
export function checkQuota(userId, config) {
  const snap = getUsageSnapshot(userId)
  if (config.dailyPerUser > 0 && snap.todayCount >= config.dailyPerUser) {
    return { code: 'USER_LIMIT', message: `今天的 ${config.dailyPerUser} 次问答额度已用完，明天再来吧` }
  }
  if (config.dailyTotalTokens > 0 && snap.globalTokens >= config.dailyTotalTokens) {
    return { code: 'GLOBAL_BUDGET', message: '今日全站 AI 额度已用完，请联系管理员调整预算' }
  }
  return null
}

export function recordUsage(userId, tokens) {
  const data = readUsage()
  const day = getDay(data, todayKey())
  const uid = String(userId)
  if (!day.users[uid]) day.users[uid] = { count: 0, tokens: 0 }
  day.users[uid].count += 1
  day.users[uid].tokens += tokens
  day.tokens += tokens
  writeUsage(data)
}

export function getAdminUsageStats() {
  const data = readUsage()
  const day = getDay(data, todayKey())
  const users = Object.entries(day.users || {})
    .map(([id, v]) => ({ userId: id, count: v.count, tokens: v.tokens }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20)
  const totalCount = users.reduce((sum, u) => sum + u.count, 0)
  const recentDays = Object.keys(data.days || {}).sort().slice(-7).map(k => ({
    date: k,
    tokens: data.days[k].tokens || 0,
    requests: Object.values(data.days[k].users || {}).reduce((s, u) => s + (u.count || 0), 0)
  }))
  return { date: todayKey(), totalCount, totalTokens: day.tokens || 0, activeUsers: users.length, topUsers: users, recentDays }
}
