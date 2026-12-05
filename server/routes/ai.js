import { getAIConfig, getAdminAIConfig, getPublicAIConfig, saveAIConfig, SEARCH_PROVIDERS } from '../ai/config.js'
import { buildSystemPrompt } from '../ai/prompt.js'
import { getToolDefinitions, executeTool } from '../ai/tools.js'
import { SEARCH_BACKENDS, runWebSearch } from '../ai/search.js'
import { buildPhotoImagePart } from '../ai/vision.js'
import { runChat, testConnection } from '../ai/provider.js'
import { aiQueue } from '../ai/queue.js'
import { checkQuota, recordUsage, getUsageSnapshot, getAdminUsageStats } from '../ai/usage.js'

const MAX_MESSAGES = 6
const MAX_MESSAGE_CHARS = 2000

// 常用 OpenAI 兼容服务商预设：后台选服务商即自动填好 Base URL 与候选模型
const AI_PROVIDERS = [
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'], note: '中文效果好、价格低' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'], note: '需海外网络环境' },
  { id: 'dashscope', name: '阿里云百炼（通义千问）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen-vl-plus'], note: '国内直连，OpenAI 兼容模式' },
  { id: 'moonshot', name: 'Moonshot（Kimi）', baseUrl: 'https://api.moonshot.cn/v1', models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'], note: '长文本见长' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'], note: 'glm-4-flash 有免费额度' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'], note: '聚合多家开源模型' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', models: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001'], note: '一个 Key 调多家模型' },
  { id: 'custom', name: '自定义 / 其他兼容服务', baseUrl: '', models: [], note: '自填 Base URL，模型名可手动输入或拉取列表' }
]

// 联网搜索后端元信息，供后台下拉展示
const SEARCH_PROVIDER_LIST = SEARCH_PROVIDERS.map(id => ({ id, ...SEARCH_BACKENDS[id] }))

// 输入清洗：只允许 user/assistant 角色，限制条数与长度，防止上下文投毒
const sanitizeMessages = (raw) => {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_MESSAGES)
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }))
    .filter(m => m.content.trim().length > 0)
}

const sseInit = (res) => {
  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  if (typeof res.flushHeaders === 'function') res.flushHeaders()
}

const sseSend = (res, event, data) => {
  if (res.writableEnded) return
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

// 队列快照：并发数以当前配置为准，避免服务启动后还没请求时显示成默认值
const queueSnapshot = () => {
  aiQueue.configure(getAIConfig().maxConcurrency)
  return aiQueue.stats()
}

export function registerAIRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, superAdminMiddleware, snapshot } = deps

  // 前台状态：是否启用、欢迎语、剩余额度
  app.get('/api/ai/status', authMiddleware, (req, res) => {
    const pub = getPublicAIConfig()
    const usage = getUsageSnapshot(req.user.id)
    res.json({
      success: true,
      enabled: pub.enabled,
      welcome: pub.welcome,
      toolsEnabled: pub.toolsEnabled,
      visionEnabled: pub.visionEnabled,
      webSearchEnabled: pub.webSearchEnabled,
      quota: {
        limit: pub.dailyPerUser,
        used: usage.todayCount,
        remaining: pub.dailyPerUser > 0 ? Math.max(0, pub.dailyPerUser - usage.todayCount) : -1
      }
    })
  })

  // 对话主接口：SSE 流式
  app.post('/api/ai/chat', authMiddleware, async (req, res) => {
    const config = getAIConfig()

    if (!config.enabled) {
      return res.status(503).json({ error: 'AI 助手尚未启用' })
    }
    if (!config.apiKey) {
      return res.status(503).json({ error: 'AI 助手未配置密钥，请联系管理员' })
    }

    const messages = sanitizeMessages(req.body?.messages)
    if (!messages.length || messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({ error: '请提供有效的提问内容' })
    }

    const quota = checkQuota(req.user.id, config)
    if (quota) {
      return res.status(429).json({ error: quota.message, code: quota.code })
    }

    // 先建立 SSE，再排队 —— 这样用户能立刻看到自己的排队位置
    sseInit(res)

    const controller = new AbortController()
    let finished = false
    let ticket = null

    const { id, promise } = aiQueue.acquire({
      concurrency: config.maxConcurrency,
      maxQueueSize: config.maxQueueSize,
      timeoutMs: config.queueTimeoutSec * 1000,
      onUpdate: (info) => sseSend(res, 'queue', info)
    })

    // 客户端断开时撤销排队并中止上游请求，避免继续烧 token
    // 注意：必须监听 res 而不是 req —— req 的 close 在请求体读完后就触发，
    // 会导致流式响应刚开始就被自己中断
    res.on('close', () => {
      if (finished) return
      aiQueue.cancel(id)
      controller.abort()
    })

    try {
      ticket = await promise
    } catch (err) {
      finished = true
      if (err.code !== 'QUEUE_CANCELLED') sseSend(res, 'error', { message: err.message })
      if (!res.writableEnded) res.end()
      return
    }

    // 排到位置：通知前端可以开始，并刷新一次队列状态
    sseSend(res, 'queue', { position: 0, ahead: 0, etaMs: 0, ...aiQueue.stats() })

    try {
      const snap = snapshot()
      let photo = null
      if (req.body?.photoId) {
        const target = String(req.body.photoId).trim()
        photo = (snap.photos || []).find(p => String(p.id) === target) || null
      }

      // 图像理解：把当前照片压缩后以多模态形式附在最后一条用户消息上
      let imageAttached = false
      if (config.visionEnabled && photo) {
        const part = await buildPhotoImagePart(photo)
        if (part) {
          const last = messages[messages.length - 1]
          last.content = [
            { type: 'text', text: last.content },
            part
          ]
          imageAttached = true
        }
      }

      const systemPrompt = buildSystemPrompt({ config, user: req.user, snapshot: snap, photo, hasImage: imageAttached })
      const payload = [{ role: 'system', content: systemPrompt }, ...messages]

      sseSend(res, 'meta', {
        enabled: true,
        toolsEnabled: config.toolsEnabled,
        webSearch: config.webSearchEnabled,
        vision: imageAttached
      })

      // 附带照片时优先使用视觉模型，未单独配置则沿用主模型
      const chatConfig = imageAttached && config.visionModel
        ? { ...config, model: config.visionModel }
        : config

      const result = await runChat({
        config: chatConfig,
        messages: payload,
        tools: config.toolsEnabled ? getToolDefinitions(config) : [],
        executeTool,
        toolCtx: { user: req.user, snapshot, config },
        signal: controller.signal,
        onDelta: (chunk) => sseSend(res, 'delta', { t: chunk })
      })

      if (result.citations.length) {
        sseSend(res, 'citations', result.citations)
      }

      recordUsage(req.user.id, result.tokens)
      const usage = getUsageSnapshot(req.user.id)
      sseSend(res, 'done', {
        tokens: result.tokens,
        tools: result.usedTools,
        remaining: config.dailyPerUser > 0 ? Math.max(0, config.dailyPerUser - usage.todayCount) : -1
      })
    } catch (err) {
      if (err.aborted) {
        sseSend(res, 'error', { message: '请求已中断' })
      } else {
        console.error('[AI] 对话失败:', err.message)
        sseSend(res, 'error', { message: err.status ? err.message : 'AI 服务暂时不可用，请稍后重试' })
      }
    } finally {
      finished = true
      if (ticket) ticket.release()
      if (!res.writableEnded) res.end()
    }
  })

  // 后台读取服务商预设（前台选择用，不含任何密钥）
  app.get('/api/admin/ai-providers', authMiddleware, adminMiddleware, (req, res) => {
    res.json({ success: true, providers: AI_PROVIDERS, searchProviders: SEARCH_PROVIDER_LIST })
  })

  // 后台测试联网搜索（仅超管），便于确认 Key 与网络是否可用
  app.post('/api/admin/ai-search-test', authMiddleware, superAdminMiddleware, async (req, res) => {
    const current = getAIConfig()
    const config = {
      ...current,
      webSearchEnabled: true,
      searchProvider: req.body?.searchProvider || current.searchProvider,
      searchApiKey: String(req.body?.searchApiKey || '').trim() || current.searchApiKey
    }
    if (SEARCH_BACKENDS[config.searchProvider]?.keyRequired && !config.searchApiKey) {
      return res.json({ success: false, error: '请先填写搜索 API Key 再测试' })
    }
    const query = String(req.body?.query || 'Trans Photos 交通摄影社区').slice(0, 100)
    const result = await runWebSearch({ config, query, limit: 3 })
    if (!result.ok) {
      return res.json({ success: false, error: `${result.providerName || '搜索服务'}：${result.error}` })
    }
    res.json({
      success: true,
      providerName: result.providerName,
      count: result.items.length,
      sample: result.items.map(it => ({ title: it.title, url: it.url }))
    })
  })

  // 拉取服务商的可用模型列表（OpenAI 兼容 GET /models）
  app.post('/api/admin/ai-models', authMiddleware, superAdminMiddleware, async (req, res) => {
    const current = getAIConfig()
    const baseUrl = String(req.body?.baseUrl || current.baseUrl || '').trim().replace(/\/+$/, '')
    const apiKey = String(req.body?.apiKey || '').trim() || current.apiKey

    if (!/^https?:\/\//i.test(baseUrl)) {
      return res.status(400).json({ success: false, error: 'Base URL 需以 http:// 或 https:// 开头' })
    }
    if (!apiKey) {
      return res.status(400).json({ success: false, error: '请先填写 API Key' })
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const r = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal
      })
      const raw = await r.text()
      if (!r.ok) {
        return res.json({ success: false, error: `拉取失败（HTTP ${r.status}）：${String(raw).slice(0, 200)}` })
      }
      let list = []
      try {
        const json = JSON.parse(raw)
        list = (json.data || json.models || []).map(m => (typeof m === 'string' ? m : m?.id)).filter(Boolean)
      } catch { /* 非标准返回则视为无模型 */ }
      const models = [...new Set(list)].sort()
      if (!models.length) {
        return res.json({ success: false, error: '该服务未返回模型列表，请手动填写模型名' })
      }
      res.json({ success: true, models: models.slice(0, 300) })
    } catch (e) {
      res.json({
        success: false,
        error: e.name === 'AbortError' ? '拉取超时，请检查 Base URL 与服务器网络' : `拉取失败：${e.message}`
      })
    } finally {
      clearTimeout(timer)
    }
  })

  // 后台读取配置（管理员可看，密钥仅掩码）
  app.get('/api/admin/ai-config', authMiddleware, adminMiddleware, (req, res) => {
    res.json({ success: true, config: getAdminAIConfig(), usage: getAdminUsageStats(), queue: queueSnapshot() })
  })

  // 后台实时查看并发占用与排队情况
  app.get('/api/admin/ai-queue', authMiddleware, adminMiddleware, (req, res) => {
    res.json({ success: true, queue: queueSnapshot() })
  })

  // 后台保存配置（仅超管）
  app.post('/api/admin/ai-config', authMiddleware, superAdminMiddleware, (req, res) => {
    const saved = saveAIConfig(req.body || {})
    res.json({ success: true, config: getAdminAIConfig(), saved: { enabled: saved.enabled, model: saved.model } })
  })

  // 后台测试连通性（仅超管）
  app.post('/api/admin/ai-test', authMiddleware, superAdminMiddleware, async (req, res) => {
    const config = getAIConfig()
    const result = await testConnection(config)
    res.json({ success: result.ok, message: result.message })
  })
}
