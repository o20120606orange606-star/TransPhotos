import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../../data')
const CONFIG_FILE = path.join(DATA_DIR, 'ai_config.json')

// 联网搜索可选后端
export const SEARCH_PROVIDERS = ['glm', 'bocha', 'tavily', 'serper', 'duckduckgo']

// 默认配置：接入任意 OpenAI 兼容服务，只需改 baseUrl / model / apiKey
const DEFAULT_AI_CONFIG = {
  enabled: false,
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.3,
  maxTokens: 800,
  toolsEnabled: true,
  visionEnabled: false,
  visionModel: '',
  webSearchEnabled: false,
  searchProvider: 'tavily',
  searchApiKey: '',
  dailyPerUser: 20,
  dailyTotalTokens: 300000,
  maxConcurrency: 2,
  maxQueueSize: 20,
  queueTimeoutSec: 90,
  welcome: '你好，我是站内 AI 助手。可以帮你查照片、机场信息、数据库内容，也能解答上传与审核规则。',
  systemPromptExtra: ''
}

const clampNum = (v, min, max, fallback) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

const normalize = (raw) => {
  const src = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: src.enabled === true,
    baseUrl: String(src.baseUrl || DEFAULT_AI_CONFIG.baseUrl).trim().replace(/\/+$/, ''),
    apiKey: String(src.apiKey || '').trim(),
    model: String(src.model || DEFAULT_AI_CONFIG.model).trim(),
    temperature: clampNum(src.temperature, 0, 1.5, DEFAULT_AI_CONFIG.temperature),
    maxTokens: Math.round(clampNum(src.maxTokens, 100, 4000, DEFAULT_AI_CONFIG.maxTokens)),
    toolsEnabled: src.toolsEnabled !== false,
    visionEnabled: src.visionEnabled === true,
    visionModel: String(src.visionModel || '').trim().slice(0, 120),
    webSearchEnabled: src.webSearchEnabled === true,
    searchProvider: SEARCH_PROVIDERS.includes(src.searchProvider) ? src.searchProvider : DEFAULT_AI_CONFIG.searchProvider,
    searchApiKey: String(src.searchApiKey || '').trim(),
    dailyPerUser: Math.round(clampNum(src.dailyPerUser, 0, 1000, DEFAULT_AI_CONFIG.dailyPerUser)),
    dailyTotalTokens: Math.round(clampNum(src.dailyTotalTokens, 0, 100000000, DEFAULT_AI_CONFIG.dailyTotalTokens)),
    maxConcurrency: Math.round(clampNum(src.maxConcurrency, 1, 20, DEFAULT_AI_CONFIG.maxConcurrency)),
    maxQueueSize: Math.round(clampNum(src.maxQueueSize, 0, 200, DEFAULT_AI_CONFIG.maxQueueSize)),
    queueTimeoutSec: Math.round(clampNum(src.queueTimeoutSec, 5, 600, DEFAULT_AI_CONFIG.queueTimeoutSec)),
    welcome: String(src.welcome ?? DEFAULT_AI_CONFIG.welcome).slice(0, 500),
    systemPromptExtra: String(src.systemPromptExtra ?? '').slice(0, 4000)
  }
}

export function getAIConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return { ...DEFAULT_AI_CONFIG }
  try {
    return normalize(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')))
  } catch {
    return { ...DEFAULT_AI_CONFIG }
  }
}

export function saveAIConfig(patch) {
  const merged = normalize({ ...getAIConfig(), ...(patch && typeof patch === 'object' ? patch : {}) })
  // 未提交密钥时保留原有密钥，避免前端回填掩码后把密钥覆盖掉
  const prev = getAIConfig()
  if (patch && patch.apiKey === undefined) merged.apiKey = prev.apiKey
  if (patch && patch.searchApiKey === undefined) merged.searchApiKey = prev.searchApiKey
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
  const tmp = CONFIG_FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2))
  fs.renameSync(tmp, CONFIG_FILE)
  return merged
}

const maskKey = (key) => {
  if (!key) return ''
  if (key.length <= 8) return '****'
  return `${key.slice(0, 3)}****${key.slice(-4)}`
}

// 后台读取：密钥只返回掩码，绝不回传明文
export function getAdminAIConfig() {
  const cfg = getAIConfig()
  return {
    ...cfg,
    apiKey: '',
    apiKeyMask: maskKey(cfg.apiKey),
    hasApiKey: !!cfg.apiKey,
    searchApiKey: '',
    searchApiKeyMask: maskKey(cfg.searchApiKey),
    hasSearchApiKey: !!cfg.searchApiKey
  }
}

// 前台读取：只暴露必要信息
export function getPublicAIConfig() {
  const cfg = getAIConfig()
  return {
    enabled: cfg.enabled && !!cfg.apiKey,
    welcome: cfg.welcome,
    dailyPerUser: cfg.dailyPerUser,
    toolsEnabled: cfg.toolsEnabled,
    visionEnabled: cfg.visionEnabled,
    webSearchEnabled: cfg.webSearchEnabled
  }
}
